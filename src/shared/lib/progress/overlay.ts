import {
  type CoursePreview,
  type LessonProgress,
  type UnitItemPreview,
  flattenStagesToUnits,
} from '@/shared/config/course-model';
import type { CourseProgressRecord } from '@/shared/lib/progress/progress-types';

function overlayItemProgress(
  item: UnitItemPreview,
  record: CourseProgressRecord | undefined,
): LessonProgress {
  const total = item.progress.total;
  if (!record) return { completed: 0, total };
  if (record.completedLessonIds.includes(item.id)) return { completed: total, total };
  if (record.startedLessonIds.includes(item.id)) {
    return { completed: Math.min(1, total), total };
  }
  return { completed: 0, total };
}

/**
 * Within a unit: first lesson is always open; each next lesson unlocks after the previous is completed.
 * Stages stay fully visible. Lessons already started/completed stay open (legacy progress).
 */
function applyUnitLessonLocks(
  items: UnitItemPreview[],
  record: CourseProgressRecord | undefined,
): UnitItemPreview[] {
  const completed = new Set(record?.completedLessonIds ?? []);
  const started = new Set(record?.startedLessonIds ?? []);

  return items.map((item, index) => {
    const progress = overlayItemProgress(item, record);
    const playable = item.playable !== false;

    if (index === 0) {
      return { ...item, progress, locked: false, playable };
    }

    const previous = items[index - 1];
    const previousDone = previous ? completed.has(previous.id) : false;
    const selfOpen = completed.has(item.id) || started.has(item.id);
    const locked = !(previousDone || selfOpen);

    return { ...item, progress, locked, playable };
  });
}

/** Merge local lesson progress + sequential locks onto a compiled course preview. */
export function overlayCourseProgress(
  course: CoursePreview,
  record: CourseProgressRecord | undefined,
): CoursePreview {
  const stages = course.stages.map((stage) => ({
    ...stage,
    groups: stage.groups.map((group) => ({
      ...group,
      items: applyUnitLessonLocks(group.items, record),
    })),
  }));

  return {
    ...course,
    stages,
    units: flattenStagesToUnits(stages),
  };
}

/** Whether a lesson is locked on the map for this progress record. */
export function isLessonLockedOnMap(
  course: CoursePreview,
  record: CourseProgressRecord | undefined,
  lessonId: string,
): boolean {
  const mapped = overlayCourseProgress(course, record);
  for (const stage of mapped.stages) {
    for (const group of stage.groups) {
      for (const item of group.items) {
        if (item.id === lessonId) return item.locked === true;
      }
    }
  }
  return false;
}
