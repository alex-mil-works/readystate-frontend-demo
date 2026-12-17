import { describe, expect, it } from 'vitest';

import type { CourseProgressRecord } from '@/shared/lib/progress/progress-types';
import {
  WARMTH_HOT_MS,
  WARMTH_WARM_MS,
  lessonActivityAt,
  resolveLessonWarmth,
  resolveStageWarmth,
  warmthFromAge,
  warmthScoreFromAge,
  warmthSpectrumColor,
} from '@/shared/lib/progress/warmth';

const DAY = 24 * 60 * 60 * 1000;

describe('warmthFromAge', () => {
  it('bands age into hot / warm / cold', () => {
    expect(warmthFromAge(0)).toBe('hot');
    expect(warmthFromAge(WARMTH_HOT_MS - 1)).toBe('hot');
    expect(warmthFromAge(WARMTH_HOT_MS)).toBe('warm');
    expect(warmthFromAge(WARMTH_WARM_MS - 1)).toBe('warm');
    expect(warmthFromAge(WARMTH_WARM_MS)).toBe('cold');
  });
});

describe('warmthScoreFromAge', () => {
  it('follows the 7-day half-life', () => {
    expect(warmthScoreFromAge(0)).toBe(99);
    expect(warmthScoreFromAge(3 * DAY)).toBe(74);
    expect(warmthScoreFromAge(7 * DAY)).toBe(50);
    expect(warmthScoreFromAge(14 * DAY)).toBe(25);
    expect(warmthScoreFromAge(28 * DAY)).toBe(6);
    expect(warmthScoreFromAge(54 * DAY)).toBe(0);
  });

  it('keeps a zero score paintable', () => {
    expect(warmthSpectrumColor(0)).toContain('var(--rs-destructive)');
    expect(warmthSpectrumColor(99)).toContain('var(--rs-success)');
  });
});

describe('resolveLessonWarmth', () => {
  const now = 1_700_000_000_000;

  it('returns null for not started and a score after activity', () => {
    expect(resolveLessonWarmth('not_started', now - DAY, now)).toBeNull();
    expect(resolveLessonWarmth('completed', undefined, now)).toBeNull();
    expect(resolveLessonWarmth('completed', now, now)).toBe(99);
    expect(resolveLessonWarmth('completed', now - 54 * DAY, now)).toBe(0);
  });
});

describe('lessonActivityAt', () => {
  it('prefers completedAt, then startedAt, then updatedAt', () => {
    const record: CourseProgressRecord = {
      courseId: 'frontend/react',
      roleId: 'frontend',
      stackId: 'react',
      title: 'React Frontend',
      startedLessonIds: ['L001', 'L002'],
      completedLessonIds: ['L001'],
      lessonTimes: {
        L001: { startedAt: 10, completedAt: 20 },
        L002: { startedAt: 30 },
      },
      shownRecallKeys: [],
      recallItems: {},
      updatedAt: 99,
    };

    expect(lessonActivityAt(record, 'L001', 'completed')).toBe(20);
    expect(lessonActivityAt(record, 'L002', 'in_progress')).toBe(30);
    expect(lessonActivityAt(record, 'L003', 'not_started')).toBeUndefined();
    expect(lessonActivityAt({ ...record, lessonTimes: {} }, 'L001', 'completed')).toBe(99);
  });
});

describe('resolveStageWarmth', () => {
  it('picks the lowest score and keeps zero', () => {
    expect(resolveStageWarmth([null, null])).toBeNull();
    expect(resolveStageWarmth([null, 99])).toBe(99);
    expect(resolveStageWarmth([99, 25, null])).toBe(25);
    expect(resolveStageWarmth([80, 0, 40])).toBe(0);
  });
});
