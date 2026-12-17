import { describe, expect, it } from 'vitest';

import type { CoursePreview } from '@/shared/config';
import type { CourseProgressRecord } from '@/shared/lib/progress';

import {
  isFirstPlayableStageComplete,
  shouldShowDemoUnlockNudge,
} from '@/widgets/course-map/lib/demo-unlock-nudge';

const course: CoursePreview = {
  id: 'frontend/react',
  roleId: 'frontend',
  stackId: 'react',
  title: 'React Frontend',
  titleEn: 'React Frontend',
  description: 'test',
  status: 'preview',
  statusLabel: 'Preview',
  stages: [
    {
      id: 'S01',
      title: 'Stage 1',
      titleEn: 'Stage 1',
      groups: [
        {
          groupId: 'U01',
          unitId: 'U01',
          items: [
            {
              id: 'L001',
              title: 'Lesson 1',
              titleEn: 'Lesson 1',
              kind: 'lesson',
              playable: true,
              locked: false,
              progress: { completed: 0, total: 4 },
            },
            {
              id: 'L002',
              title: 'Lesson 2',
              titleEn: 'Lesson 2',
              kind: 'lesson',
              playable: true,
              locked: false,
              progress: { completed: 0, total: 4 },
            },
          ],
        },
      ],
    },
  ],
  units: [],
};

function record(completedLessonIds: string[]): CourseProgressRecord {
  return {
    courseId: 'frontend/react',
    roleId: 'frontend',
    stackId: 'react',
    title: 'React Frontend',
    startedLessonIds: completedLessonIds,
    completedLessonIds,
    lessonTimes: {},
    shownRecallKeys: [],
    recallItems: {},
    updatedAt: 1,
  };
}

describe('demo unlock nudge', () => {
  it('requires the first playable stage to be fully completed', () => {
    expect(isFirstPlayableStageComplete(course, undefined)).toBe(false);
    expect(isFirstPlayableStageComplete(course, record(['L001']))).toBe(false);
    expect(isFirstPlayableStageComplete(course, record(['L001', 'L002']))).toBe(true);
  });

  it('shows only in demo mode after the first stage is done', () => {
    const done = record(['L001', 'L002']);
    expect(shouldShowDemoUnlockNudge(false, course, done)).toBe(false);
    expect(shouldShowDemoUnlockNudge(true, course, done)).toBe(true);
    expect(shouldShowDemoUnlockNudge(true, course, record(['L001']))).toBe(false);
  });
});
