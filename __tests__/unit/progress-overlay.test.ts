import { describe, expect, it } from 'vitest';

import type { CoursePreview } from '@/shared/config';
import { isLessonLockedOnMap, overlayCourseProgress } from '@/shared/lib/progress';

function courseWithTwoLessons(): CoursePreview {
  return {
    id: 'frontend/react',
    title: 'React Frontend',
    titleEn: 'React Frontend',
    description: 'test',
    roleId: 'frontend',
    stackId: 'react',
    status: 'preview',
    statusLabel: 'Preview',
    stages: [
      {
        id: 'S01',
        title: 'S01',
        titleEn: 'S01',
        groups: [
          {
            groupId: 'U01',
            unitId: 'U01',
            items: [
              {
                id: 'L001',
                kind: 'lesson',
                title: 'One',
                titleEn: 'One',
                progress: { completed: 0, total: 4 },
                playable: true,
              },
              {
                id: 'L002',
                kind: 'lesson',
                title: 'Two',
                titleEn: 'Two',
                progress: { completed: 0, total: 3 },
                playable: true,
              },
            ],
          },
          {
            groupId: 'U02',
            unitId: 'U02',
            items: [
              {
                id: 'L005',
                kind: 'lesson',
                title: 'Unit two first',
                titleEn: 'Unit two first',
                progress: { completed: 0, total: 2 },
                playable: true,
              },
            ],
          },
        ],
      },
    ],
    units: [],
  };
}

describe('overlayCourseProgress', () => {
  it('marks started lessons as in progress and completed as done', () => {
    const overlay = overlayCourseProgress(courseWithTwoLessons(), {
      courseId: 'frontend/react',
      roleId: 'frontend',
      stackId: 'react',
      title: 'React Frontend',
      startedLessonIds: ['L001'],
      completedLessonIds: ['L001'],
      lessonTimes: { L001: { startedAt: 1, completedAt: 2 } },
      shownRecallKeys: [],
      recallItems: {},
      updatedAt: 1,
    });

    expect(overlay.stages[0]?.groups[0]?.items[0]?.progress).toEqual({
      completed: 4,
      total: 4,
    });
  });

  it('keeps the first lesson of each unit unlocked and gates the rest', () => {
    const overlay = overlayCourseProgress(courseWithTwoLessons(), undefined);
    const unit1 = overlay.stages[0]?.groups[0]?.items ?? [];
    const unit2 = overlay.stages[0]?.groups[1]?.items ?? [];

    expect(unit1[0]?.locked).toBe(false);
    expect(unit1[1]?.locked).toBe(true);
    expect(unit2[0]?.locked).toBe(false);
  });

  it('unlocks the next lesson after the previous is completed', () => {
    const overlay = overlayCourseProgress(courseWithTwoLessons(), {
      courseId: 'frontend/react',
      roleId: 'frontend',
      stackId: 'react',
      title: 'React Frontend',
      startedLessonIds: ['L001'],
      completedLessonIds: ['L001'],
      lessonTimes: {},
      shownRecallKeys: [],
      recallItems: {},
      updatedAt: 1,
    });

    expect(overlay.stages[0]?.groups[0]?.items[1]?.locked).toBe(false);
  });

  it('keeps an already-started later lesson open (legacy progress)', () => {
    const overlay = overlayCourseProgress(courseWithTwoLessons(), {
      courseId: 'frontend/react',
      roleId: 'frontend',
      stackId: 'react',
      title: 'React Frontend',
      startedLessonIds: ['L002'],
      completedLessonIds: [],
      lessonTimes: {},
      shownRecallKeys: [],
      recallItems: {},
      updatedAt: 1,
    });

    expect(overlay.stages[0]?.groups[0]?.items[1]?.locked).toBe(false);
  });
});

describe('isLessonLockedOnMap', () => {
  it('reports lock state for deep links', () => {
    const course = courseWithTwoLessons();
    expect(isLessonLockedOnMap(course, undefined, 'L001')).toBe(false);
    expect(isLessonLockedOnMap(course, undefined, 'L002')).toBe(true);
    expect(isLessonLockedOnMap(course, undefined, 'L005')).toBe(false);
  });
});
