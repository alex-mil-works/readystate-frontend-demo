import {
  type CoursePreview,
  type LessonGroupPreview,
  type LessonProgress,
  type StagePreview,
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
 * Sequential unlock inside one stage (document order across units → lessons).
 * Stages stay fully visible; the first lesson of each stage is open.
 * Later units/lessons unlock only after the previous lesson is completed.
 * Already started/completed lessons stay open (legacy progress).
 */
function applyStageSequentialLocks(
  stage: StagePreview,
  record: CourseProgressRecord | undefined,
): LessonGroupPreview[] {
  const completed = new Set(record?.completedLessonIds ?? []);
  const started = new Set(record?.startedLessonIds ?? []);

  const flat: Array<{ groupIndex: number; itemIndex: number; item: UnitItemPreview }> = [];
  stage.groups.forEach((group, groupIndex) => {
    group.items.forEach((item, itemIndex) => {
      flat.push({ groupIndex, itemIndex, item });
    });
  });

  const lockedById = new Map<string, boolean>();
  flat.forEach((entry, index) => {
    const playable = entry.item.playable !== false;
    if (!playable) {
      lockedById.set(entry.item.id, true);
      return;
    }
    if (index === 0) {
      lockedById.set(entry.item.id, false);
      return;
    }
    const previous = flat[index - 1]?.item;
    const previousDone = previous ? completed.has(previous.id) : false;
    const selfOpen = completed.has(entry.item.id) || started.has(entry.item.id);
    lockedById.set(entry.item.id, !(previousDone || selfOpen));
  });

  return stage.groups.map((group) => ({
    ...group,
    items: group.items.map((item) => ({
      ...item,
      progress: overlayItemProgress(item, record),
      locked: lockedById.get(item.id) === true,
      playable: item.playable !== false,
    })),
  }));
}

/** Merge local lesson progress + sequential locks onto a compiled course preview. */
export function overlayCourseProgress(
  course: CoursePreview,
  record: CourseProgressRecord | undefined,
): CoursePreview {
  const stages = course.stages.map((stage) => ({
    ...stage,
    groups: applyStageSequentialLocks(stage, record),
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
