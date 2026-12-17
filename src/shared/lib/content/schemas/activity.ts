import * as v from 'valibot';

/** Role of an activity in the lesson flow (Solve / Recall / Speak). Not progress. */
export const ActivityPhaseSchema = v.picklist(['practice', 'revision', 'phrasing']);

export type ActivityPhase = v.InferOutput<typeof ActivityPhaseSchema>;

/** Optional theoretical hints (Recall): shown in a popup before / while answering. */
export const ActivityHintSchema = v.object({
  title: v.string(),
  markdown: v.string(),
});

export type ActivityHint = v.InferOutput<typeof ActivityHintSchema>;

/** Optional metadata for pool (and future lesson) activities. */
const ActivityMetaFields = {
  tags: v.optional(v.array(v.string())),
  reinforces: v.optional(v.array(v.string())),
  source: v.optional(v.picklist(['original', 'web'])),
  /** Theory snippets for Recall (`phase: revision`). One or more insights. */
  hints: v.optional(v.pipe(v.array(ActivityHintSchema), v.minLength(1))),
};

const NonBlankString = v.pipe(
  v.string(),
  v.check((value) => value.trim().length > 0, 'Value must not be blank'),
);

const ChoiceOptionSchema = v.object({
  id: NonBlankString,
  text: NonBlankString,
  correct: v.optional(v.literal(true)),
});

export type ChoiceOption = v.InferOutput<typeof ChoiceOptionSchema>;

const withOneCorrect = <T extends { options: ChoiceOption[] } | { choices: ChoiceOption[] }>(
  label: string,
) =>
  v.check((entry: T) => {
    const options = 'options' in entry ? entry.options : entry.choices;
    return options.some((option) => option.correct === true);
  }, `${label} must have exactly one option with correct: true`);

export const SingleChoiceActivitySchema = v.pipe(
  v.object({
    id: NonBlankString,
    kind: v.literal('single_choice'),
    phase: ActivityPhaseSchema,
    prompt: NonBlankString,
    options: v.pipe(v.array(ChoiceOptionSchema), v.minLength(2)),
    explain: NonBlankString,
    ...ActivityMetaFields,
  }),
  withOneCorrect('single_choice'),
);

export type SingleChoiceActivity = v.InferOutput<typeof SingleChoiceActivitySchema>;

export const PredictOutputActivitySchema = v.pipe(
  v.object({
    id: NonBlankString,
    kind: v.literal('predict_output'),
    phase: ActivityPhaseSchema,
    code: v.string(),
    question: v.string(),
    choices: v.pipe(v.array(ChoiceOptionSchema), v.minLength(2)),
    explain: NonBlankString,
    ...ActivityMetaFields,
  }),
  withOneCorrect('predict_output'),
);

export type PredictOutputActivity = v.InferOutput<typeof PredictOutputActivitySchema>;

export const InterviewPhrasingActivitySchema = v.object({
  id: NonBlankString,
  kind: v.literal('interview_phrasing'),
  phase: v.literal('phrasing'),
  prompt: NonBlankString,
  rubric: v.string(),
  sampleAnswer: v.string(),
  ...ActivityMetaFields,
});

export type InterviewPhrasingActivity = v.InferOutput<typeof InterviewPhrasingActivitySchema>;

const GradedPhaseSchema = v.picklist(['practice', 'revision']);

const SequenceItemSchema = v.object({
  id: NonBlankString,
  text: NonBlankString,
});

export type SequenceItem = v.InferOutput<typeof SequenceItemSchema>;

function uniqueIds(ids: readonly string[]): boolean {
  return new Set(ids).size === ids.length;
}

const MultiOptionsSchema = v.pipe(
  v.array(ChoiceOptionSchema),
  v.minLength(3),
  v.check(
    (options) => uniqueIds(options.map((option) => option.id)),
    'Option IDs must be unique within an activity',
  ),
  v.check((options) => {
    let seenDistractor = false;
    let correctCount = 0;
    for (const option of options) {
      if (option.correct === true) {
        if (seenDistractor) return false;
        correctCount += 1;
      } else {
        seenDistractor = true;
      }
    }
    return correctCount >= 2 && options.length - correctCount >= 1;
  }, 'Correct options must be a leading block of at least two, with at least one distractor'),
);

export const MultiSelectActivitySchema = v.object({
  id: NonBlankString,
  kind: v.literal('multi_select'),
  phase: GradedPhaseSchema,
  prompt: NonBlankString,
  options: MultiOptionsSchema,
  explain: NonBlankString,
  ...ActivityMetaFields,
});

export type MultiSelectActivity = v.InferOutput<typeof MultiSelectActivitySchema>;

const SequenceFields = {
  id: NonBlankString,
  phase: GradedPhaseSchema,
  prompt: NonBlankString,
  items: v.pipe(
    v.array(SequenceItemSchema),
    v.minLength(2),
    v.check(
      (items) => uniqueIds(items.map((item) => item.id)),
      'Item IDs must be unique within an activity',
    ),
  ),
  answerIds: v.pipe(v.array(NonBlankString), v.minLength(1)),
  explain: NonBlankString,
  ...ActivityMetaFields,
};

export const OrderingActivitySchema = v.pipe(
  v.object({
    kind: v.literal('ordering'),
    ...SequenceFields,
  }),
  v.check((activity) => {
    const itemIds = activity.items.map((item) => item.id);
    return (
      activity.answerIds.length === itemIds.length &&
      uniqueIds(activity.answerIds) &&
      activity.answerIds.every((id) => itemIds.includes(id))
    );
  }, 'answerIds must list each item id once'),
);

export type OrderingActivity = v.InferOutput<typeof OrderingActivitySchema>;

export const SelectOrderActivitySchema = v.pipe(
  v.object({
    kind: v.literal('select_order'),
    ...SequenceFields,
    items: v.pipe(
      v.array(SequenceItemSchema),
      v.minLength(3),
      v.check(
        (items) => uniqueIds(items.map((item) => item.id)),
        'Item IDs must be unique within an activity',
      ),
    ),
  }),
  v.check((activity) => {
    const itemIds = new Set(activity.items.map((item) => item.id));
    return (
      activity.answerIds.length > 0 &&
      activity.answerIds.length < activity.items.length &&
      uniqueIds(activity.answerIds) &&
      activity.answerIds.every((id) => itemIds.has(id))
    );
  }, 'answerIds must be a non-empty strict subset of item ids'),
);

export type SelectOrderActivity = v.InferOutput<typeof SelectOrderActivitySchema>;

export const FixCodeActivitySchema = v.object({
  id: NonBlankString,
  kind: v.literal('fix_code'),
  phase: GradedPhaseSchema,
  prompt: NonBlankString,
  /** Surrounding snippet. The learner edits `starter`, not this whole block. */
  code: v.optional(v.string()),
  /** Fragment shown in the field. Empty when the learner must type from scratch. */
  starter: v.string(),
  accepted: v.pipe(
    v.array(NonBlankString),
    v.minLength(1),
    v.check(
      (answers) =>
        new Set(answers.map((answer) => answer.replace(/\r\n?/g, '\n').trim())).size ===
        answers.length,
      'Accepted answers must be unique after normalization',
    ),
  ),
  /**
   * Keyboard mode. When omitted, inferred from newlines in starter/accepted
   * (`multiline`) or digit-only accepted answers (`number`).
   */
  input: v.optional(v.picklist(['short', 'multiline', 'number'])),
  /**
   * How to compare the learner's text to `accepted`.
   * `exact` (default): trim + newline unify.
   * `code_fragment`: also ignore trailing `;` and light spacing around tokens.
   */
  check: v.optional(v.picklist(['exact', 'code_fragment'])),
  /** Soft hint after the first miss — no answer key. */
  hint: v.optional(NonBlankString),
  explain: NonBlankString,
  ...ActivityMetaFields,
});

export type FixCodeActivity = v.InferOutput<typeof FixCodeActivitySchema>;

export const ActivitySchema = v.variant('kind', [
  SingleChoiceActivitySchema,
  PredictOutputActivitySchema,
  InterviewPhrasingActivitySchema,
  MultiSelectActivitySchema,
  OrderingActivitySchema,
  SelectOrderActivitySchema,
  FixCodeActivitySchema,
]);

export type Activity = v.InferOutput<typeof ActivitySchema> & {
  /** Stable Dexie key segment; set by compiler from role/stack context. */
  contentUid?: string;
};

/** Where a pool activity lives in the course tree. */
export const PoolScopeSchema = v.picklist(['unit', 'stage', 'course']);

export type PoolScope = v.InferOutput<typeof PoolScopeSchema>;

/** Activity from a unit/stage/course pool (Recall / Speak bank). */
export type PoolActivity = Activity & {
  scope: PoolScope;
  courseId: string;
  stageId?: string;
  unitId?: string;
  sourcePath: string;
  /** Stable Dexie key segment; set by compiler. */
  contentUid?: string;
};
