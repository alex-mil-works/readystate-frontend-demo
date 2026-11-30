import { describe, expect, it } from 'vitest';

import type { CoursePreview } from '@/shared/config';

import { resolveFocusStageId } from '@/widgets/course-map/lib/focus-stage';

function sampleCourse(): CoursePreview {
  return {
    id: 'frontend/react',
    title: 'React',
    titleEn: 'React',
    description: '',
    roleId: 'frontend',
    stackId: 'react',
    status: 'preview',
    statusLabel: 'Preview',
    stages: [
      {
        id: 'S01',
        title: 'One',
        titleEn: 'One',
        groups: [
          {
            groupId: 'U01',
            unitId: 'U01',
            items: [
              {
                id: 'L001',
                kind: 'lesson',
                title: 'A',
                titleEn: 'A',
                progress: { completed: 0, total: 2 },
                playable: true,
              },
              {
                id: 'L002',
                kind: 'lesson',
                title: 'B',
                titleEn: 'B',
                progress: { completed: 0, total: 2 },
                playable: true,
              },
            ],
          },
        ],
      },
      {
        id: 'S02',
        title: 'Two',
        titleEn: 'Two',
        groups: [
          {
            groupId: 'U02',
            unitId: 'U02',
            items: [
              {
                id: 'L010',
                kind: 'lesson',
                title: 'C',
                titleEn: 'C',
                progress: { completed: 0, total: 2 },
                playable: true,
              },
            ],
          },
        ],
      },
      {
        id: 'S03',
        title: 'Soon',
        titleEn: 'Soon',
        empty: true,
        groups: [],
      },
    ],
    units: [],
  };
}

describe('resolveFocusStageId', () => {
  it('opens the first stage when the course is fresh', () => {
    expect(resolveFocusStageId(sampleCourse(), undefined)).toBe('S01');
  });

  it('opens the next stage after the previous is fully completed', () => {
    expect(
      resolveFocusStageId(sampleCourse(), {
        courseId: 'frontend/react',
        roleId: 'frontend',
        stackId: 'react',
        title: 'React',
        startedLessonIds: ['L001', 'L002'],
        completedLessonIds: ['L001', 'L002'],
        lessonTimes: {},
        shownRecallKeys: [],
        recallItems: {},
        updatedAt: 1,
      }),
    ).toBe('S02');
  });

  it('opens the last unfinished stage that already has progress', () => {
    expect(
      resolveFocusStageId(sampleCourse(), {
        courseId: 'frontend/react',
        roleId: 'frontend',
        stackId: 'react',
        title: 'React',
        startedLessonIds: ['L001', 'L010'],
        completedLessonIds: ['L001'],
        lessonTimes: {},
        shownRecallKeys: [],
        recallItems: {},
        updatedAt: 1,
      }),
    ).toBe('S02');
  });
});
