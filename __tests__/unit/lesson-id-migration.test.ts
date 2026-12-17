import { describe, expect, it, vi } from 'vitest';

import * as registry from '@/shared/content/registry';
import {
  courseToRecord,
  migrateReactEqualityLesson,
  recordToCourse,
} from '@/shared/lib/progress/convert';
import type { CourseProgressRecord } from '@/shared/lib/progress/progress-types';
import { loadAllRecords, saveCourseRecord } from '@/shared/lib/progress/repository';

import { legacyLessonIdRedirect } from '@/features/select-role-stack/model/search';

function record(patch: Partial<CourseProgressRecord> = {}): CourseProgressRecord {
  return {
    courseId: 'frontend/react',
    roleId: 'frontend',
    stackId: 'react',
    title: 'React Frontend',
    startedLessonIds: [],
    completedLessonIds: [],
    lessonTimes: {},
    shownRecallKeys: ['uid-keep'],
    recallItems: { 'uid-keep': { lastShownAt: 1, showCount: 1, dueAt: 10 } },
    updatedAt: 1,
    ...patch,
  };
}

describe('migrateReactEqualityLesson', () => {
  it('waits for the merged course before folding Dexie records and redirecting links', async () => {
    const oldIds = ['L003-js-equality-coercion', 'L004-js-truthiness-nullish'];
    const hiddenLesson = 'L050-react-state-queue';
    const before = record({ completedLessonIds: [...oldIds, hiddenLesson] });
    await saveCourseRecord(before);
    const lookup = vi.spyOn(registry, 'getCompiledLesson').mockReturnValue(undefined);
    try {
      expect((await loadAllRecords())[before.courseId].completedLessonIds).toEqual(
        before.completedLessonIds,
      );
      expect(legacyLessonIdRedirect('frontend', 'react', 'L004')).toBe(
        '/courses/frontend/react/lessons/L004-js-truthiness-nullish',
      );
      expect(legacyLessonIdRedirect('frontend', 'react', oldIds[0])).toBeUndefined();
    } finally {
      lookup.mockRestore();
    }
    const after = (await loadAllRecords())[before.courseId];
    expect(after.completedLessonIds).toEqual([hiddenLesson, 'L003-js-equality-and-defaults']);
    expect(after.recallItems).toEqual(before.recallItems);
  });

  it('redirects old equality bookmarks without affecting the Java L004', () => {
    for (const id of ['L003', 'L004', 'L003-js-equality-coercion', 'L004-js-truthiness-nullish']) {
      expect(legacyLessonIdRedirect('frontend', 'react', id)).toBe(
        '/courses/frontend/react/lessons/L003-js-equality-and-defaults',
      );
    }
    expect(legacyLessonIdRedirect('qa-automation', 'java', 'L004')).toBe(
      '/courses/qa-automation/java/lessons/L004-java-methods',
    );
    expect(
      legacyLessonIdRedirect('frontend', 'react', 'L003-js-equality-and-defaults'),
    ).toBeUndefined();
  });

  it('preserves a partial v1 completion without dates across review and export', () => {
    const incoming = recordToCourse(record({ updatedAt: 42 }));
    incoming.lessons = [{ lessonId: 'L004-js-truthiness-nullish', status: 'completed' }];
    const next = courseToRecord(incoming);
    expect(next.completedLessonIds).toEqual([]);
    expect(next.startedLessonIds).toEqual(['L003-js-equality-and-defaults']);
    const exported = recordToCourse({ ...next, updatedAt: 99 });
    expect(exported.lessons).toEqual([
      { lessonId: 'L003-js-equality-and-defaults', status: 'started', startedAt: 42 },
    ]);
    expect(courseToRecord(exported).recallItems).toEqual(next.recallItems);
  });

  it('preserves a completion timestamp without a start timestamp', () => {
    const next = migrateReactEqualityLesson(
      record({
        completedLessonIds: ['L003-js-equality-coercion', 'L004-js-truthiness-nullish'],
        lessonTimes: {
          'L003-js-equality-coercion': { completedAt: 20 },
          'L004-js-truthiness-nullish': { completedAt: 30 },
        },
      }),
    );
    expect(next.lessonTimes['L003-js-equality-and-defaults']).toEqual({
      startedAt: 20,
      completedAt: 30,
    });
  });

  it('completes the merged lesson when both old lessons are complete', () => {
    const next = migrateReactEqualityLesson(
      record({
        startedLessonIds: [
          'L003-js-equality-coercion',
          'L004-js-truthiness-nullish',
          'L005-js-objects-ownership',
        ],
        completedLessonIds: [
          'L003-js-equality-coercion',
          'L004-js-truthiness-nullish',
          'L005-js-objects-ownership',
        ],
        lessonTimes: {
          'L003-js-equality-coercion': { startedAt: 10, completedAt: 20 },
          'L004-js-truthiness-nullish': { startedAt: 5, completedAt: 30 },
          'L005-js-objects-ownership': { startedAt: 40, completedAt: 50 },
        },
      }),
    );

    expect(next.completedLessonIds).toEqual([
      'L005-js-objects-ownership',
      'L003-js-equality-and-defaults',
    ]);
    expect(next.lessonTimes['L003-js-equality-and-defaults']).toEqual({
      startedAt: 5,
      completedAt: 30,
    });
    expect(next.lessonTimes['L004-js-truthiness-nullish']).toBeUndefined();
    expect(next.recallItems['uid-keep']).toBeDefined();
    expect(migrateReactEqualityLesson(next)).toEqual(next);
  });

  it('keeps the merged lesson started when only one old lesson is complete', () => {
    const next = migrateReactEqualityLesson(
      record({
        startedLessonIds: ['L003-js-equality-coercion'],
        completedLessonIds: ['L003-js-equality-coercion'],
        lessonTimes: { 'L003-js-equality-coercion': { startedAt: 8, completedAt: 9 } },
      }),
    );
    expect(next.completedLessonIds).toEqual([]);
    expect(next.startedLessonIds).toEqual(['L003-js-equality-and-defaults']);
    expect(next.lessonTimes['L003-js-equality-and-defaults']).toEqual({ startedAt: 8 });
  });

  it('does not downgrade a merged lesson that is already complete', () => {
    const next = migrateReactEqualityLesson(
      record({
        startedLessonIds: ['L003-js-equality-and-defaults', 'L004-js-truthiness-nullish'],
        completedLessonIds: ['L003-js-equality-and-defaults'],
        lessonTimes: {
          'L003-js-equality-and-defaults': { startedAt: 1, completedAt: 2 },
          'L004-js-truthiness-nullish': { startedAt: 3 },
        },
      }),
    );
    expect(next.completedLessonIds).toEqual(['L003-js-equality-and-defaults']);
    expect(next.lessonTimes['L003-js-equality-and-defaults']).toEqual({
      startedAt: 1,
      completedAt: 2,
    });
  });
});
