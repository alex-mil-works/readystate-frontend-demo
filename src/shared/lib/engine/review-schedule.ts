/** Review session scheduling (A1 simple intervals). */

export const REVIEW_SESSION_SIZE = 10;

/** Day length for due intervals (ms). */
export const REVIEW_DAY_MS = 24 * 60 * 60 * 1000;

/**
 * After the Nth **answer** (1-based showCount after increment), delay until next due.
 * Dexie still stores showCount/lastShownAt for compatibility; scheduling is answer-driven.
 * 1 → 1d, 2 → 3d, ≥3 → 7d.
 */
export function reviewIntervalMs(answerCount: number): number {
  if (answerCount <= 1) return 1 * REVIEW_DAY_MS;
  if (answerCount === 2) return 3 * REVIEW_DAY_MS;
  return 7 * REVIEW_DAY_MS;
}

export function nextDueAt(answerCount: number, now = Date.now()): number {
  return now + reviewIntervalMs(answerCount);
}

export type RecallScheduleState = {
  lastShownAt?: number;
  showCount?: number;
  /** null / missing = never scheduled → eligible. */
  dueAt?: number | null;
};

/** Eligible for review: never scheduled, or dueAt <= now. */
export function isRecallDue(state: RecallScheduleState | undefined, now = Date.now()): boolean {
  if (!state) return true;
  if (state.dueAt === null || state.dueAt === undefined) return true;
  return state.dueAt <= now;
}

/** Soonest future dueAt among scheduled items (undefined if none). */
export function earliestFutureDueAt(
  scheduleByKey: Record<string, RecallScheduleState>,
  now = Date.now(),
): number | undefined {
  let soonest: number | undefined;
  for (const state of Object.values(scheduleByKey)) {
    if (typeof state.dueAt !== 'number' || state.dueAt <= now) continue;
    if (soonest === undefined || state.dueAt < soonest) soonest = state.dueAt;
  }
  return soonest;
}

export type ReviewEmptyKind = 'no_completed' | 'scheduled' | 'generic';

/** Why the review CTA is empty (caller already knows dueCount === 0). */
export function resolveReviewEmptyKind(options: {
  completedLessonIds: readonly string[];
  scheduleByKey: Record<string, RecallScheduleState>;
  now?: number;
}): { kind: ReviewEmptyKind; nextDueAt?: number } {
  if (options.completedLessonIds.length === 0) {
    return { kind: 'no_completed' };
  }
  const dueAt = earliestFutureDueAt(options.scheduleByKey, options.now);
  if (dueAt !== undefined) {
    return { kind: 'scheduled', nextDueAt: dueAt };
  }
  return { kind: 'generic' };
}
