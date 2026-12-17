# Pure domain engine (scoring / readiness / unlock)

No React, no Dexie. Call from features / `shared/api` after content is parsed.

## Choice display

`displayChoices` / `displayMultiOptions` / `displaySequence` — deterministic on-screen order. `activity-attempt` grades `multi_select`, `ordering`, `select_order`, and `fix_code`.

- Seed: `contentUid`, or for legacy cards `kind` + id + prompt/question (+ code).
- Options are sorted by `id` before Fisher–Yates (Mulberry32), so YAML reorder alone does not change the UI.
- Digit shortcuts (`choiceOptionIds`) and the visible list use the same order; grading still uses `option.id` / `correct`.

Related map UX (not in this folder): **warmth** bands (`hot` / `warm` / `cold`) live in
`shared/lib/progress/warmth.ts` and feed the course-map dots from progress timestamps.
Review/Continue scheduling (due pool cards) sits beside `pickRecall` / `pickReviewSession`.
