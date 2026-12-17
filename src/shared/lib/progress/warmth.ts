import type { LessonProgressStatus } from '@/shared/config/course-model';

import type { CourseProgressRecord, LessonTimeEntry } from './progress-types';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Age under this → hot. */
export const WARMTH_HOT_MS = 3 * DAY_MS;
/** Age under this (and ≥ hot) → warm; older → cold. */
export const WARMTH_WARM_MS = 14 * DAY_MS;

export type LessonWarmth = 'hot' | 'warm' | 'cold';

export const WARMTH_LABEL: Record<LessonWarmth, string> = {
  hot: 'Свежо',
  warm: 'Держится',
  cold: 'Остыло',
};

/** CSS color tokens for map dots + legend: field / coyote / brick. */
export const WARMTH_COLOR: Record<LessonWarmth, string> = {
  hot: 'var(--rs-success)',
  warm: 'var(--rs-accent)',
  cold: 'var(--rs-destructive)',
};

/** Phrase legend (map strip). Age of last work on the lesson, not a knowledge score. */
export const WARMTH_LEGEND: Array<{ id: LessonWarmth; phrase: string }> = [
  { id: 'hot', phrase: 'меньше 3 суток' },
  { id: 'warm', phrase: 'от 3 до 14 суток' },
  { id: 'cold', phrase: '14 суток и дольше' },
];

/** Map age since last activity to a warmth band. Words in the legend use this, not the score. */
export function warmthFromAge(ageMs: number): LessonWarmth {
  if (ageMs < WARMTH_HOT_MS) return 'hot';
  if (ageMs < WARMTH_WARM_MS) return 'warm';
  return 'cold';
}

/**
 * Hidden 0–99 freshness. Half-life is 7 days.
 * 0, 3, 7, 14, 28, 54 days → 99, 74, 50, 25, 6, 0.
 */
export function warmthScoreFromAge(ageMs: number): number {
  const ageDays = Math.max(0, ageMs) / DAY_MS;
  return Math.round(99 * 2 ** (-ageDays / 7));
}

/** Continuous dot color. 99 is success, 50 is accent, 0 is destructive. */
export function warmthSpectrumColor(score: number): string {
  const clamped = Math.min(99, Math.max(0, score));
  if (clamped >= 50) {
    const towardSuccess = Math.round(((clamped - 50) / 49) * 100);
    return `color-mix(in oklch, var(--rs-success) ${towardSuccess}%, var(--rs-accent))`;
  }
  const towardAccent = Math.round((clamped / 50) * 100);
  return `color-mix(in oklch, var(--rs-accent) ${towardAccent}%, var(--rs-destructive))`;
}

/** Last activity timestamp for warmth (complete preferred over start). */
export function lessonActivityAt(
  record: CourseProgressRecord | undefined,
  lessonId: string,
  status: LessonProgressStatus,
): number | undefined {
  if (!record || status === 'not_started') return undefined;
  const times: LessonTimeEntry | undefined = record.lessonTimes?.[lessonId];
  if (status === 'completed') {
    return times?.completedAt ?? times?.startedAt ?? record.updatedAt;
  }
  return times?.startedAt ?? record.updatedAt;
}

/** `null` = not started (no dot). A started lesson can score 0 and still show a dot. */
export function resolveLessonWarmth(
  status: LessonProgressStatus,
  activityAt: number | undefined,
  now = Date.now(),
): number | null {
  if (status === 'not_started' || activityAt === undefined) return null;
  return warmthScoreFromAge(Math.max(0, now - activityAt));
}

/**
 * Stage rollup: lowest score among started lessons.
 * `null` entries are ignored. `0` stays visible.
 */
export function resolveStageWarmth(lessons: Array<number | null>): number | null {
  let coolest: number | null = null;
  for (const item of lessons) {
    if (item === null) continue;
    if (coolest === null || item < coolest) coolest = item;
  }
  return coolest;
}
