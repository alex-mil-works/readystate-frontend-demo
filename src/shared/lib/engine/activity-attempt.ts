import type { Activity, ChoiceOption } from '@/shared/lib/content';

import { displaySequence } from './shuffle-choices';

/** Outer trim and newline unification. Case, quotes, and inner spaces stay. */
export function normalizeTextAnswer(value: string): string {
  return value.replace(/\r\n?/g, '\n').trim();
}

/**
 * Map non-string runs only. String / template literal contents stay byte-for-byte
 * until the dedicated quote pass below.
 */
function mapOutsideStrings(source: string, mapChunk: (chunk: string) => string): string {
  let out = '';
  let index = 0;
  while (index < source.length) {
    const ch = source[index];
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      out += ch;
      index += 1;
      while (index < source.length) {
        const current = source[index];
        out += current;
        index += 1;
        if (current === '\\' && index < source.length) {
          out += source[index];
          index += 1;
          continue;
        }
        if (current === quote) break;
      }
      continue;
    }
    let end = index + 1;
    while (end < source.length) {
      const next = source[end];
      if (next === "'" || next === '"' || next === '`') break;
      end += 1;
    }
    out += mapChunk(source.slice(index, end));
    index = end;
  }
  return out;
}

/**
 * Prefer single quotes for simple `'…'` / `"…"` literals.
 * Template literal contents are copied unchanged (so `` `a "x"` `` ≠ `` `a 'x'` ``).
 */
function unifySimpleStringQuotes(source: string): string {
  let out = '';
  let index = 0;
  while (index < source.length) {
    const ch = source[index];
    if (ch === '`') {
      out += ch;
      index += 1;
      while (index < source.length) {
        const current = source[index];
        out += current;
        index += 1;
        if (current === '\\' && index < source.length) {
          out += source[index];
          index += 1;
          continue;
        }
        if (current === '`') break;
      }
      continue;
    }
    if (ch === "'" || ch === '"') {
      const quote = ch;
      const start = index;
      let closed = false;
      let content = '';
      index += 1;
      while (index < source.length) {
        const current = source[index];
        if (current === '\\' && index + 1 < source.length) {
          content += current + source[index + 1];
          index += 2;
          continue;
        }
        index += 1;
        if (current === quote) {
          closed = true;
          break;
        }
        content += current;
      }
      // Formatting tolerance must not supply a missing closing quote.
      if (!closed) return out + source.slice(start);
      if (quote === '"' && !/['"\\]/.test(content)) {
        out += `'${content}'`;
      } else {
        out += quote + content + quote;
      }
      continue;
    }
    out += ch;
    index += 1;
  }
  return out;
}

/**
 * Formatting-tolerant compare for small editable snippets (`check: code_fragment`).
 * Collapses horizontal spacing and line-ending semicolons outside strings.
 * Does not rename identifiers, does not delete a line break before `=>`, and does
 * not rewrite string / template contents.
 *
 * Freeze: do not add more operator-gluing regexes here. Prefer tighter prompts /
 * accepted lists. Past regressions: `= >`, `? ?`, `+ +`, bare `[ \t]+>`.
 */
export function normalizeCodeFragment(value: string): string {
  const trimmed = normalizeTextAnswer(value);
  const spaced = mapOutsideStrings(trimmed, (chunk) =>
    chunk
      .replace(/[ \t\f\v]+/g, ' ')
      .replace(/ *\n */g, '\n')
      .replace(/[ \t]*;[ \t]*(?=\n|$)/g, '')
      .replace(/[ \t]*=>[ \t]*/g, '=>')
      .replace(/[ \t]*\?\?[ \t]*/g, '??')
      // Spaces around bare `=`; leave `==` / `===` / `=>` / `= >` alone.
      .replace(/([^\s=!<>])[ \t]*=[ \t]*([^=>\s])/g, '$1=$2')
      // Never glue `? ?` into `??` or `+ +` into `++`.
      .replace(/(?<!\?)[ \t]*\?[ \t]*(?![ \t]*\?)/g, '?')
      .replace(/[ \t]*:[ \t]*/g, ':')
      .replace(/(?<!\+)[ \t]*\+[ \t]*(?![ \t]*\+)/g, '+')
      .replace(/\.\.\.[ \t]+/g, '...')
      .replace(/\([ \t]+/g, '(')
      .replace(/[ \t]+\)/g, ')')
      .replace(/\[[ \t]+/g, '[')
      .replace(/[ \t]+\]/g, ']')
      .replace(/\{[ \t]+/g, '{')
      .replace(/[ \t]+\}/g, '}')
      .replace(/\)[ \t]*\{/g, '){')
      .replace(/[ \t]*,[ \t]*/g, ',')
      // Safe JSX layout: tag boundaries only (text nodes with real characters stay).
      // Do not strip spaces before bare `>` — that re-glues illegal `= >` into `=>`.
      .replace(/>\s+</g, '><')
      .replace(/[ \t]+\/>/g, '/>')
      // `(prev)=>` and `prev=>` are equivalent for a single simple parameter.
      .replace(/\(([A-Za-z_$][\w$]*)\)=>/g, '$1=>'),
  );
  return unifySimpleStringQuotes(spaced).trim();
}

export function normalizeFixCodeAnswer(
  activity: Extract<Activity, { kind: 'fix_code' }>,
  value: string,
): string {
  return activity.check === 'code_fragment'
    ? normalizeCodeFragment(value)
    : normalizeTextAnswer(value);
}

export function answersMatchFixCode(
  activity: Extract<Activity, { kind: 'fix_code' }>,
  value: string,
): boolean {
  const typed = normalizeFixCodeAnswer(activity, value);
  return activity.accepted.some((answer) => normalizeFixCodeAnswer(activity, answer) === typed);
}

export type SubmittedAttempt =
  | { kind: 'single'; optionId: string }
  | { kind: 'multi'; optionIds: readonly string[] }
  | { kind: 'order'; ids: readonly string[] }
  | { kind: 'text'; value: string };

export type AttemptDraft = {
  multiIds: string[];
  orderIds: string[];
  bankIds: string[];
  text: string;
  moved: boolean;
};

/** In-session only — not persisted to Dexie yet. */
export type SessionOutcome =
  'first_correct' | 'second_correct' | 'failed' | 'revealed' | 'self_reported';

export type FixCodeInputMode = 'short' | 'multiline' | 'number';

/** Explicit `input` wins; otherwise infer from starter / accepted answers. */
export function fixCodeInputMode(
  activity: Extract<Activity, { kind: 'fix_code' }>,
): FixCodeInputMode {
  if (activity.input) return activity.input;
  if (
    activity.starter.includes('\n') ||
    activity.accepted.some((answer) => answer.includes('\n'))
  ) {
    return 'multiline';
  }
  if (
    activity.accepted.length > 0 &&
    activity.accepted.every((answer) => /^-?\d+(\.\d+)?$/.test(normalizeTextAnswer(answer)))
  ) {
    return 'number';
  }
  return 'short';
}

export type CardAttempt = {
  draft: AttemptDraft;
  submitted?: SubmittedAttempt;
  /** First wrong check while the card stays editable. */
  softWrong?: SubmittedAttempt;
  incorrectChecks: number;
  /** Final lock: correct, second miss, or «Посмотреть разбор». */
  revealed: boolean;
  outcome?: SessionOutcome;
  speakConfirmed?: boolean;
};

export type GradeResult =
  | { correct: true }
  | { correct: false; kind: 'single' | 'text' }
  | { correct: false; kind: 'multi'; missed: ChoiceOption[]; extra: ChoiceOption[] }
  | { correct: false; kind: 'order'; firstMismatchIndex: number }
  | {
      correct: false;
      kind: 'select';
      extra: boolean;
      missing: boolean;
      misplaced: boolean;
      firstMismatchIndex?: number;
    };

export function emptyDraft(): AttemptDraft {
  return {
    multiIds: [],
    orderIds: [],
    bankIds: [],
    text: '',
    moved: false,
  };
}

export function emptyAttempt(draft: AttemptDraft = emptyDraft()): CardAttempt {
  return { draft, incorrectChecks: 0, revealed: false };
}

export function isAttemptLocked(attempt: CardAttempt | undefined): boolean {
  return attempt?.revealed === true;
}

export function singleOptionCount(activity: Activity): number {
  if (activity.kind === 'single_choice') return activity.options.length;
  if (activity.kind === 'predict_output') return activity.choices.length;
  return 0;
}

/** Binary single-answer cards reveal on the first miss; other graded formats get one retry. */
export function allowsRetry(activity: Activity): boolean {
  if (activity.kind === 'single_choice' || activity.kind === 'predict_output') {
    return singleOptionCount(activity) > 2;
  }
  return (
    activity.kind === 'multi_select' ||
    activity.kind === 'ordering' ||
    activity.kind === 'select_order' ||
    activity.kind === 'fix_code'
  );
}

function finishOutcome(incorrectChecks: number, revealedManually: boolean): SessionOutcome {
  if (revealedManually) return 'revealed';
  if (incorrectChecks === 0) return 'first_correct';
  if (incorrectChecks === 1) return 'second_correct';
  return 'failed';
}

/** Opening layout for formats that keep a draft before «Проверить». */
export function seedCardAttempt(activity: Activity): CardAttempt | null {
  if (activity.kind === 'ordering') {
    const orderIds = displaySequence(activity).map((item) => item.id);
    return emptyAttempt({ ...emptyDraft(), orderIds });
  }
  if (activity.kind === 'select_order') {
    return emptyAttempt({
      ...emptyDraft(),
      bankIds: displaySequence(activity).map((item) => item.id),
    });
  }
  if (activity.kind === 'fix_code') {
    return emptyAttempt({ ...emptyDraft(), text: activity.starter });
  }
  if (activity.kind === 'multi_select') {
    return emptyAttempt();
  }
  return null;
}

export function visibleDraft(activity: Activity, attempt: CardAttempt | undefined): AttemptDraft {
  return attempt?.draft ?? seedCardAttempt(activity)?.draft ?? emptyDraft();
}

export function canSubmitAttempt(activity: Activity, draft: AttemptDraft): boolean {
  switch (activity.kind) {
    case 'multi_select':
      return draft.multiIds.length > 0;
    case 'ordering':
      return draft.moved;
    case 'select_order':
      return draft.orderIds.length === activity.answerIds.length;
    case 'fix_code': {
      if (normalizeTextAnswer(draft.text).length === 0) return false;
      const starterRaw = normalizeTextAnswer(activity.starter);
      if (starterRaw.length === 0) return true;
      // Same rules as grading so `;`-only / spacing-only edits stay blocked for fragments.
      return (
        normalizeFixCodeAnswer(activity, draft.text) !==
        normalizeFixCodeAnswer(activity, activity.starter)
      );
    }
    default:
      return false;
  }
}

export function submissionFromDraft(
  activity: Activity,
  draft: AttemptDraft,
): SubmittedAttempt | null {
  switch (activity.kind) {
    case 'multi_select':
      return { kind: 'multi', optionIds: draft.multiIds };
    case 'ordering':
    case 'select_order':
      return { kind: 'order', ids: draft.orderIds };
    case 'fix_code':
      return { kind: 'text', value: draft.text };
    default:
      return null;
  }
}

export function gradeAttempt(activity: Activity, submitted: SubmittedAttempt): GradeResult {
  if (activity.kind === 'single_choice' && submitted.kind === 'single') {
    const option = activity.options.find((entry) => entry.id === submitted.optionId);
    return option?.correct === true ? { correct: true } : { correct: false, kind: 'single' };
  }
  if (activity.kind === 'predict_output' && submitted.kind === 'single') {
    const option = activity.choices.find((entry) => entry.id === submitted.optionId);
    return option?.correct === true ? { correct: true } : { correct: false, kind: 'single' };
  }
  if (activity.kind === 'multi_select' && submitted.kind === 'multi') {
    const chosen = new Set(submitted.optionIds);
    const missed = activity.options.filter(
      (option) => option.correct === true && !chosen.has(option.id),
    );
    const extra = activity.options.filter(
      (option) => option.correct !== true && chosen.has(option.id),
    );
    if (missed.length === 0 && extra.length === 0) return { correct: true };
    return { correct: false, kind: 'multi', missed, extra };
  }
  if (activity.kind === 'ordering' && submitted.kind === 'order') {
    const answer = activity.answerIds;
    if (
      submitted.ids.length === answer.length &&
      submitted.ids.every((id, index) => id === answer[index])
    ) {
      return { correct: true };
    }
    const firstMismatchIndex = submitted.ids.findIndex((id, index) => id !== answer[index]);
    return {
      correct: false,
      kind: 'order',
      firstMismatchIndex: firstMismatchIndex < 0 ? 0 : firstMismatchIndex,
    };
  }
  if (activity.kind === 'select_order' && submitted.kind === 'order') {
    const answer = activity.answerIds;
    const chosen = new Set(submitted.ids);
    const missing = answer.some((id) => !chosen.has(id));
    const extra = submitted.ids.some((id) => !answer.includes(id));
    const misplaced =
      !missing &&
      !extra &&
      (submitted.ids.length !== answer.length ||
        submitted.ids.some((id, index) => id !== answer[index]));
    if (!missing && !extra && !misplaced) return { correct: true };
    const firstMismatchIndex = misplaced
      ? Math.max(
          0,
          submitted.ids.findIndex((id, index) => id !== answer[index]),
        )
      : undefined;
    return { correct: false, kind: 'select', extra, missing, misplaced, firstMismatchIndex };
  }
  if (activity.kind === 'fix_code' && submitted.kind === 'text') {
    return answersMatchFixCode(activity, submitted.value)
      ? { correct: true }
      : { correct: false, kind: 'text' };
  }

  return { correct: false, kind: 'single' };
}

export function applySingleSelection(
  attempts: Record<string, CardAttempt>,
  key: string,
  activity: Activity,
  optionId: string,
): Record<string, CardAttempt> {
  const prev = attempts[key] ?? emptyAttempt();
  if (isAttemptLocked(prev)) return attempts;
  if (activity.kind !== 'single_choice' && activity.kind !== 'predict_output') return attempts;

  const submitted: SubmittedAttempt = { kind: 'single', optionId };
  const grade = gradeAttempt(activity, submitted);
  if (grade.correct) {
    return {
      ...attempts,
      [key]: {
        ...prev,
        draft: emptyDraft(),
        submitted,
        softWrong: undefined,
        revealed: true,
        outcome: finishOutcome(prev.incorrectChecks, false),
      },
    };
  }

  const incorrectChecks = prev.incorrectChecks + 1;
  if (!allowsRetry(activity) || incorrectChecks >= 2) {
    return {
      ...attempts,
      [key]: {
        ...prev,
        draft: emptyDraft(),
        submitted,
        softWrong: undefined,
        incorrectChecks,
        revealed: true,
        outcome: 'failed',
      },
    };
  }

  return {
    ...attempts,
    [key]: {
      ...prev,
      draft: emptyDraft(),
      submitted: undefined,
      softWrong: submitted,
      incorrectChecks,
    },
  };
}

export function withDraft(
  attempts: Record<string, CardAttempt>,
  key: string,
  draft: AttemptDraft,
): Record<string, CardAttempt> {
  const prev = attempts[key] ?? emptyAttempt();
  if (isAttemptLocked(prev)) return attempts;
  return {
    ...attempts,
    [key]: { ...prev, draft, softWrong: undefined },
  };
}

export function applyCheck(
  attempts: Record<string, CardAttempt>,
  key: string,
  activity: Activity,
  draft: AttemptDraft,
  submitted: SubmittedAttempt,
): Record<string, CardAttempt> {
  const prev = attempts[key] ?? emptyAttempt();
  if (isAttemptLocked(prev)) return attempts;
  const grade = gradeAttempt(activity, submitted);
  if (grade.correct) {
    return {
      ...attempts,
      [key]: {
        ...prev,
        draft,
        submitted,
        softWrong: undefined,
        revealed: true,
        outcome: finishOutcome(prev.incorrectChecks, false),
      },
    };
  }
  const incorrectChecks = prev.incorrectChecks + 1;
  if (!allowsRetry(activity) || incorrectChecks >= 2) {
    return {
      ...attempts,
      [key]: {
        ...prev,
        draft,
        submitted,
        softWrong: undefined,
        incorrectChecks,
        revealed: true,
        outcome: 'failed',
      },
    };
  }
  return {
    ...attempts,
    [key]: {
      ...prev,
      draft,
      submitted: undefined,
      softWrong: submitted,
      incorrectChecks,
    },
  };
}

/** «Попробовать ещё» — keep the miss count, clear soft feedback. */
export function retryAfterSoftWrong(
  attempts: Record<string, CardAttempt>,
  key: string,
): Record<string, CardAttempt> {
  const prev = attempts[key];
  if (!prev || isAttemptLocked(prev) || !prev.softWrong) return attempts;
  return {
    ...attempts,
    [key]: { ...prev, softWrong: undefined },
  };
}

/** «Посмотреть разбор» after a soft miss. */
export function revealAfterSoftWrong(
  attempts: Record<string, CardAttempt>,
  key: string,
): Record<string, CardAttempt> {
  const prev = attempts[key];
  if (!prev?.softWrong || isAttemptLocked(prev)) return attempts;
  return {
    ...attempts,
    [key]: {
      ...prev,
      submitted: prev.softWrong,
      softWrong: undefined,
      revealed: true,
      outcome: 'revealed',
    },
  };
}

export function confirmSpeak(
  attempts: Record<string, CardAttempt>,
  key: string,
): Record<string, CardAttempt> {
  const prev = attempts[key] ?? emptyAttempt();
  if (prev.speakConfirmed) return attempts;
  return {
    ...attempts,
    [key]: { ...prev, speakConfirmed: true, revealed: true, outcome: 'self_reported' },
  };
}

/** @deprecated Use applySingleSelection with the activity. */
export function withSingleSelection(
  attempts: Record<string, CardAttempt>,
  key: string,
  optionId: string,
): Record<string, CardAttempt> {
  const prev = attempts[key] ?? emptyAttempt();
  if (isAttemptLocked(prev)) return attempts;
  return {
    ...attempts,
    [key]: {
      ...prev,
      draft: emptyDraft(),
      submitted: { kind: 'single', optionId },
      softWrong: undefined,
      revealed: true,
      outcome: finishOutcome(prev.incorrectChecks, false),
    },
  };
}

/** @deprecated Use applyCheck. */
export function withSubmission(
  attempts: Record<string, CardAttempt>,
  key: string,
  draft: AttemptDraft,
  submitted: SubmittedAttempt,
): Record<string, CardAttempt> {
  const prev = attempts[key] ?? emptyAttempt();
  if (isAttemptLocked(prev)) return attempts;
  return {
    ...attempts,
    [key]: {
      ...prev,
      draft,
      submitted,
      softWrong: undefined,
      revealed: true,
      outcome: finishOutcome(prev.incorrectChecks, false),
    },
  };
}
