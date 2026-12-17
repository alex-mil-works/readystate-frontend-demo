# ReadyState

Local-first trainer for technical interview readiness (Frontend / Web).

**Знания, готовые к интервью**  
_Your knowledge, interview-ready._

## Content tree

```text
role → skeleton stages → stack (units + lessons) → steps
```

A **step** is one card inside a lesson: theory (**insight**) or an **activity** (`single_choice`, `predict_output`, `interview_phrasing`).

**Units** are silent visual groups in the map (max 6 lessons each). **Stages** are labeled; empty skeleton stages show «Скоро».

There is no checkpoint in the content model. Repeat pools (unit / stage / course) are compiled; review uses them. There is no post-lesson +2.

## Stack

- Vite 8 + React 19 + TypeScript (strict)
- React Router (Data Mode)
- Tailwind CSS v4 + shadcn/ui (preset **Maia**) + Hugeicons
- Zustand (ephemeral UI) + **Dexie** (local progress) + Progress Document v1 export/import
- Valibot (theme persist + content schemas)
- Vitest + Testing Library + happy-dom
- Playwright (smoke e2e)
- Oxlint + Prettier (import order + Tailwind classes) + Husky / lint-staged
- Layout: Feature-Sliced Design (FSD)

## Scripts

```bash
yarn dev
yarn build
yarn typecheck
yarn lint
yarn format
yarn test             # Vitest watch
yarn test:run
yarn test:coverage
yarn test:e2e              # Playwright smoke (mock content API + vite; system Chrome on macOS)
yarn check                 # typecheck + lint + format:check + test:run
yarn ui:add <name>         # shadcn add → shared/ui/primary
```

Content authoring/compile lives in **readystate-backend-demo** (committed `.courses/`).
This app loads courses via `VITE_CONTENT_API_URL` → `GET /v1/disciplines` + `/v1/courses/:role/:stack`.

## Requirements

- Node.js `>= 22.12.0`
- Yarn `4.x` (`packageManager` in `package.json`)

## Deploy (demo)

Public demo: [readystate-frontend-demo.vercel.app](https://readystate-frontend-demo.vercel.app)

| What                                      | How                                                                                     |
| ----------------------------------------- | --------------------------------------------------------------------------------------- |
| **CI** (lint, unit/component, e2e, build) | Automatic on push/PR to `main` — [`.github/workflows/ci.yml`](.github/workflows/ci.yml) |
| **Deploy**                                | Last CI job on **push to `main`** — approve environment **`Production`** → prod Vercel  |
| **Build env**                             | GitHub **Variables** + **Secrets** (not Vercel project env)                             |
| **Git → Vercel auto-deploy**              | Off — [`vercel.json`](vercel.json) `"git.deploymentEnabled": false`                     |

Full checklist: [`.github/DEPLOY.md`](.github/DEPLOY.md)

Local authoring uses `.env` (see [`.env.example`](.env.example)). Production builds use GitHub Variable `VITE_CONTENT_API_URL` and Secrets (`VERCEL_*`). Unlock code is backend Secret `ACCESS_CODE`.

## Feature-Sliced Design

Import only downward:

| Layer      | Role                                                            | Now                                                               |
| ---------- | --------------------------------------------------------------- | ----------------------------------------------------------------- |
| `app`      | bootstrap, router, providers, layouts, global styles            | `AppChromeLayout` wraps chrome routes                             |
| `pages`    | route screens (no `@/app` imports)                              | `home`, `onboarding`, `lesson`, `review`, `settings`, `not-found` |
| `widgets`  | large UI blocks                                                 | `course-map` (tiles, focus stage, `MapReviewBar`)                 |
| `features` | user actions                                                    | `select-role-stack`                                               |
| `entities` | business entities                                               | `discipline`                                                      |
| `shared`   | UI kit, utils, stores, api, validation, config, content, engine | yes (`pickRecall` in `lib/engine`)                                |

Inside a slice: `ui/` · `model/` · `api/` · `lib/` as needed.

**ReadyState extras**

- `shared/ui/primary` — raw shadcn/Maia primitives (CLI target)
- `shared/ui/kit` — thin wrappers (+ `Icon` / Hugeicons); pages import from here
- `shared/lib/content` — Valibot schemas + pure parsers (no `fs`)
- `shared/lib/engine` — pure domain (scoring/readiness), no React/Dexie
- `shared/lib/validation` — Valibot on trust boundaries
- `shared/lib/store` — Zustand for ephemeral UI only
- `shared/config` — app constants + course meta; maps from compiled JSON
- Content compiler + `.courses/` — **backend repo** (`readystate-backend-demo`)

```text
src/
  app/          # router, AppChromeLayout, providers, styles
  pages/        # home | onboarding | lesson | review | settings | not-found
  widgets/      # course-map
  features/     # select-role-stack
  entities/     # discipline
  shared/
    ui/primary | ui/kit
    lib/store | theme | validation | engine | content | progress | utils
    api/ config/ content/generated/   # runtime registry only (no committed JSON)
__tests__/
```

## App routes

| Route                                         | Screen                                    |
| --------------------------------------------- | ----------------------------------------- |
| `/`                                           | Primary workspace map, or `/onboarding`   |
| `/onboarding`                                 | Mini pick role/stack → course map         |
| `/courses/:roleId/:stackId`                   | Map (requires saved primary workspace)    |
| `/courses/:roleId/:stackId/lessons/:lessonId` | Lesson (requires saved primary workspace) |
| `/courses/:roleId/:stackId/review`            | Review session (due Recall/Speak)         |
| `/settings`                                   | Progress, transfer, curriculum unlock     |
| `*` (unmatched)                               | Soft 404 → link home                      |

Query params are reserved for other UI state (not role/stack).

## UI / theme / validation

- Tokens: `src/app/styles/tokens.css` (`--rs-*`, light + `.dark`)
- Bridge: `src/app/styles/index.css`
- Theme: `useThemeStore` + `ThemeSync` + header icons → `.dark` on `<html>`
- Persist theme: Valibot `parseThemePersist` on localStorage read
- CLI: `components.json` → `ui`: `@/shared/ui/primary`, `iconLibrary`: `hugeicons`

## Notes

- Progress: Dexie (IndexedDB) + Settings JSON export/import (replace-all). Public demo = first playable stage from API; full curriculum via Settings unlock (BE `ACCESS_CODE` → bearer). Locally, unset `ACCESS_CODE` = full course (prod deploy requires the secret).
- Map: tiles only; one focus stage expands on visit. Action tile: «Продолжить урок» / «Начать урок» (no mid-lesson resume). Lessons unlock in document order inside each stage.
- **Повторение** (`MapReviewBar`): due count, warmth legend, differentiated empty hints (no completed lesson / next due date / generic). After demo first stage: link «Открыть полный курс в настройках».
- Gate = engine progression idea, not a lesson tile. No checkpoint in the map.
- **Warmth** tracks time since the last lesson activity. Review leaves lesson timestamps unchanged.
  - Dot color follows a hidden 0–99 score with a seven-day half-life. A score of zero still shows a dot. Unstarted lessons have none.
  - The stage shows the oldest activity among started lessons. The text legend groups ages into under 3 days, 3 to under 14 days, and 14 days or more.
- **Review** draws up to 10 due Recall and Speak cards from pools. A card needs at least one `reinforces` reference and every referenced lesson must be complete. Opening or closing a card leaves it due. The first submitted answer, including a miss, schedules it once per session. Speak requires «Ответил». Intervals are 1, 3 and then 7 days. The lesson completion screen links to review when cards are due.
- **Retry** keeps the draft after the first mistake. The learner can retry once or reveal the solution. A two-option single-answer question shows the explanation immediately.
- **Code practice** compares text with authored solutions without executing it. `code_fragment` tolerates selected formatting differences. It cannot recognize every equivalent program. Unit tests check that every React solution can be submitted and that untouched starters cannot be submitted.
- **Activities:** single answer (`single_choice`, `predict_output`) checks on click. `multi_select`, `ordering`, `select_order`, and `fix_code` keep a draft until «Проверить». Digit keys 1–9 follow the on-screen order for single-answer cards only. Display shuffle is `displayChoices` / `displaySequence` (Fisher–Yates + Mulberry32, seed `contentUid`).
- Step roles (EN pills): Read · Solve · Recall · Speak.
- Brand: inline `ReadyState | …` in header (slogan hidden below `sm`); soft 404 for unmatched routes.
- Unknown `/courses/:role/:stack` ids → «Курс не найден» (no silent redirect to default). Unavailable stacks are disabled (no «Скоро» badge).
- Playwright smoke: `yarn test:e2e` (system Chrome on macOS 12; Vite binds `127.0.0.1:5173`).
- **Content pipeline:**
  - Backend owns committed `.courses/` + compiler → `artifacts/`
  - FE loads curriculum at runtime (`ContentBootstrap`); Dexie unchanged
  - Demo vs full is decided by the content API + unlock token (not a second FE build)
  - Unit tests seed `__tests__/fixtures/courses/` (no live API required)
- Flag: `VITE_CONTENT_API_URL`. See [`.github/DEPLOY.md`](.github/DEPLOY.md).
- Tests: external `vitest.config.ts`, environment `happy-dom`, `__tests__/`; e2e in `e2e/`.

## Worklog

| When    | What                                                                                      |
| ------- | ----------------------------------------------------------------------------------------- |
| 2026-08 | Bootstrap: Vite/React/TS, FSD, Router, Vitest, Tailwind+Maia, Zustand, Valibot, Hugeicons |
| 2026-08 | UI skeleton: catalog `/`, course map `/courses/:id`, settings; layout prefs; AppLayout    |
| 2026-08 | Content schemas + U01 compiler; lesson player; checkpoint removed                         |
| 2026-08 | Step pills Read·Solve·Recall·Speak; recall pools model locked                             |
| 2026-08 | Multi-course compiler; U01+U02 (L001–L007); course/stage YAML; QA demo                    |
| 2026-08 | Home workspace `/?role=&stack=` (default React); no course cards; map on `/`              |
| 2026-08 | Discipline compiler (Phase 0): skeleton + stack → JSON; contentUid; stage map UI          |
| 2026-08 | Frontend React migrated to `.courses/frontend/stacks/react/` (Phase 1); S01–S08 skeleton  |
| 2026-08 | QA Java discipline migration (Phase 2); semantic lesson ids; `pages/home`                 |
| 2026-08 | Canonical paths `/courses/:role/:stack` (+ `/lessons/:id`); query params freed            |
| 2026-08 | QA Java S01 filled (L001–L017); unit size 2–6; home stack title; settings slim; pools     |
| 2026-08 | Collapsible stages; wrong-answer red bar; local progress + settings reset; catalog sync   |
| 2026-08 | pickRecall engine + post-lesson +2 Recall from unit pools                                 |
| 2026-08 | FSD: AppChromeLayout in router; drop empty catalog; archive seed script                   |
| 2026-08 | YAML quote-lint: bare `null`/`~`/`{}` fail compile early with file:line                   |
| 2026-08 | Dexie progress + Progress Document v1 JSON export/import (replace-all) in Settings        |
| 2026-08 | `courses-demo` + `content:sync-demo`; Demo pill                                           |
| 2026-08 | Missing-JSON alert vs «Скоро»; bonus red bar; expand/collapse; soft gate + robots         |
| 2026-08 | Soft 404; brand inline + narrow slogan hide; view toolbar pill; Playwright smoke          |
| 2026-08 | Warmth indicator (hot/warm/cold) on map lessons + stages; `lessonTimes` in progress       |
| 2026-08 | Warmth legend; invalid role/stack page; mobile header settings icon                       |
| 2026-08 | Onboarding; workspace prefs; settings (progress / primary / session); soft gate UX        |
| 2026-08 | GitHub Actions CI + manual Vercel deploy; env in GitHub (not Vercel dashboard)            |
| 2026-10 | React S02 (L017–L028): async, event loop, DOM, fetch; S01 `this` + `reinforces` fixes     |
| 2026-10 | Authoring + compiler on BE; FE fetches `/v1/courses`; dropped `courses-demo`              |
| 2026-10 | Demo = first stage; Settings unlock; sequential locks; tiles + focus stage; review MVP    |
| 2026-11 | Habit UX: Continue/Start tile, review empty hints, +2 per-card shown, demo unlock nudge   |
| 2026-12 | Deterministic choice shuffle (`displayChoices`) for lesson and review                     |
| 2026-12 | Four graded formats in the player; post-lesson +2 removed                                 |
| Next    | Author S04 practice; content roll-out only from struggle; Flask/Express after STATUS gate |
