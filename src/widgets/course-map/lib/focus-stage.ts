import { type CoursePreview, type StagePreview, resolveProgressStatus } from '@/shared/config';
import type { CourseProgressRecord } from '@/shared/lib/progress';
import { overlayCourseProgress } from '@/shared/lib/progress';

import { resolveDisplayStages } from '../ui/display-stages';

function stageHasLessons(stage: StagePreview): boolean {
  return stage.groups.some((group) => group.items.length > 0);
}

function isStageFullyComplete(stage: StagePreview): boolean {
  let any = false;
  for (const group of stage.groups) {
    for (const item of group.items) {
      any = true;
      if (resolveProgressStatus(item.progress) !== 'completed') return false;
    }
  }
  return any;
}

function stageHasLearnerProgress(
  stage: StagePreview,
  record: CourseProgressRecord | undefined,
): boolean {
  if (!record) return false;
  for (const group of stage.groups) {
    for (const item of group.items) {
      if (
        record.completedLessonIds.includes(item.id) ||
        record.startedLessonIds.includes(item.id)
      ) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Stage to expand on map entry: last unfinished stage with progress, else first incomplete.
 * All stages stay visible; empty skeleton stages are skipped.
 */
export function resolveFocusStageId(
  course: CoursePreview,
  record: CourseProgressRecord | undefined,
): string | undefined {
  const mapped = overlayCourseProgress(course, record);
  const stages = resolveDisplayStages(mapped).filter(
    (stage) => !stage.empty && stageHasLessons(stage),
  );
  if (stages.length === 0) return undefined;

  const incomplete = stages.filter((stage) => !isStageFullyComplete(stage));
  if (incomplete.length === 0) return stages[stages.length - 1]?.id;

  const withProgress = incomplete.filter((stage) => stageHasLearnerProgress(stage, record));
  if (withProgress.length > 0) return withProgress[withProgress.length - 1]?.id;

  return incomplete[0]?.id;
}
