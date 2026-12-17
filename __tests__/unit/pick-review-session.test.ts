import { describe, expect, it } from 'vitest';

import type { PoolActivity } from '@/shared/lib/content';
import {
  REVIEW_DAY_MS,
  REVIEW_SESSION_SIZE,
  countDueReviewCards,
  earliestFutureDueAt,
  filterReviewPoolByCompletedLessons,
  isRecallDue,
  nextDueAt,
  pickReviewSession,
  resolveReviewEmptyKind,
  reviewIntervalMs,
} from '@/shared/lib/engine';

function card(id: string, extras: Partial<PoolActivity> = {}): PoolActivity {
  return {
    id,
    kind: 'single_choice',
    phase: 'revision',
    prompt: `P ${id}`,
    options: [
      { id: 'a', text: 'A', correct: true },
      { id: 'b', text: 'B' },
    ],
    explain: 'x',
    scope: 'unit',
    courseId: 'frontend/react',
    stageId: 'S01',
    unitId: 'U01',
    sourcePath: 'fixture',
    contentUid: `uid-${id}`,
    ...extras,
  } as PoolActivity;
}

describe('reviewIntervalMs / nextDueAt', () => {
  it('uses 1d / 3d / 7d by showCount', () => {
    expect(reviewIntervalMs(1)).toBe(1 * REVIEW_DAY_MS);
    expect(reviewIntervalMs(2)).toBe(3 * REVIEW_DAY_MS);
    expect(reviewIntervalMs(3)).toBe(7 * REVIEW_DAY_MS);
    expect(reviewIntervalMs(9)).toBe(7 * REVIEW_DAY_MS);
  });

  it('nextDueAt offsets from now', () => {
    const now = 1_700_000_000_000;
    expect(nextDueAt(1, now)).toBe(now + REVIEW_DAY_MS);
  });
});

describe('isRecallDue', () => {
  const now = 1_000;

  it('treats missing / null dueAt as eligible', () => {
    expect(isRecallDue(undefined, now)).toBe(true);
    expect(isRecallDue({ lastShownAt: 1, showCount: 1, dueAt: null }, now)).toBe(true);
  });

  it('compares dueAt to now', () => {
    expect(isRecallDue({ lastShownAt: 1, showCount: 1, dueAt: now }, now)).toBe(true);
    expect(isRecallDue({ lastShownAt: 1, showCount: 1, dueAt: now + 1 }, now)).toBe(false);
  });
});

describe('resolveReviewEmptyKind / earliestFutureDueAt', () => {
  const now = 1_000;

  it('reports no_completed when no lessons are done', () => {
    expect(
      resolveReviewEmptyKind({
        completedLessonIds: [],
        scheduleByKey: {},
        now,
      }),
    ).toEqual({ kind: 'no_completed' });
  });

  it('reports scheduled with the soonest future dueAt', () => {
    expect(
      resolveReviewEmptyKind({
        completedLessonIds: ['L001'],
        scheduleByKey: {
          a: { lastShownAt: 1, showCount: 1, dueAt: now + 500 },
          b: { lastShownAt: 1, showCount: 1, dueAt: now + 100 },
          c: { lastShownAt: 1, showCount: 1, dueAt: now - 1 },
        },
        now,
      }),
    ).toEqual({ kind: 'scheduled', nextDueAt: now + 100 });
    expect(
      earliestFutureDueAt(
        {
          a: { dueAt: now + 50 },
          b: { dueAt: now },
        },
        now,
      ),
    ).toBe(now + 50);
  });

  it('falls back to generic when completed but nothing is scheduled ahead', () => {
    expect(
      resolveReviewEmptyKind({
        completedLessonIds: ['L001'],
        scheduleByKey: {},
        now,
      }),
    ).toEqual({ kind: 'generic' });
  });
});

describe('filterReviewPoolByCompletedLessons / pickReviewSession', () => {
  const completedIds = ['L001', 'L002'];
  const pool = [
    card('a', { reinforces: ['L001'] }),
    card('b', { reinforces: ['L001'] }),
    card('c', { reinforces: ['L002'] }),
    card('d', { reinforces: ['L002'] }),
    card('e', { reinforces: ['L001'] }),
    card('f', { reinforces: ['L001'] }),
    card('g', { reinforces: ['L002'] }),
    card('h', { reinforces: ['L002'] }),
    card('i', { reinforces: ['L001'] }),
    card('j', { reinforces: ['L002'] }),
    card('k', { reinforces: ['L001'] }),
    card('locked', { reinforces: ['L099'] }),
    card('bridge', { reinforces: ['L001', 'L099'] }),
    card('orphan'),
  ];

  it('excludes cards until every reinforced lesson is completed', () => {
    expect(filterReviewPoolByCompletedLessons(pool, ['L001']).map((item) => item.id)).toEqual([
      'a',
      'b',
      'e',
      'f',
      'i',
      'k',
    ]);
    expect(filterReviewPoolByCompletedLessons(pool, []).map((item) => item.id)).toEqual([]);
    expect(
      filterReviewPoolByCompletedLessons(
        [card('bridge', { reinforces: ['L001', 'L002'] })],
        ['L001', 'L002'],
      ).map((item) => item.id),
    ).toEqual(['bridge']);
  });

  it('returns at most REVIEW_SESSION_SIZE due cards from completed lessons', () => {
    const picked = pickReviewSession({
      pool,
      completedLessonIds: completedIds,
      random: () => 0,
    });
    expect(picked.length).toBeLessThanOrEqual(REVIEW_SESSION_SIZE);
    expect(picked).toHaveLength(REVIEW_SESSION_SIZE);
    expect(picked.every((item) => item.reinforces?.every((id) => completedIds.includes(id)))).toBe(
      true,
    );
  });

  it('returns empty when no lessons are completed', () => {
    expect(pickReviewSession({ pool, completedLessonIds: [], random: () => 0 })).toEqual([]);
    expect(countDueReviewCards({ pool, completedLessonIds: [] })).toBe(0);
  });

  it('returns empty when nothing is due', () => {
    const future = Date.now() + REVIEW_DAY_MS;
    const covered = filterReviewPoolByCompletedLessons(pool, completedIds);
    const scheduleByKey = Object.fromEntries(
      covered.map((item) => [item.contentUid!, { lastShownAt: 1, showCount: 1, dueAt: future }]),
    );
    expect(
      pickReviewSession({ pool, completedLessonIds: completedIds, scheduleByKey, random: () => 0 }),
    ).toEqual([]);
    expect(countDueReviewCards({ pool, completedLessonIds: completedIds, scheduleByKey })).toBe(0);
  });

  it('only picks due subset among completed-lesson cards', () => {
    const now = 5_000;
    const scheduleByKey = {
      'uid-a': { lastShownAt: 1, showCount: 1, dueAt: now - 1 },
      'uid-b': { lastShownAt: 1, showCount: 1, dueAt: now + 10_000 },
    };
    const picked = pickReviewSession({
      n: 10,
      pool: [
        card('a', { reinforces: ['L001'] }),
        card('b', { reinforces: ['L001'] }),
        card('c', { reinforces: ['L001'] }),
        card('later', { reinforces: ['L099'] }),
      ],
      completedLessonIds: ['L001'],
      scheduleByKey,
      now,
      random: () => 0,
    });
    const ids = picked.map((item) => item.id);
    expect(ids).toContain('a');
    expect(ids).toContain('c');
    expect(ids).not.toContain('b');
    expect(ids).not.toContain('later');
  });
});
