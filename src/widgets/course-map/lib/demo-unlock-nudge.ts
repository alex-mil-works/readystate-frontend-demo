import { type CoursePreview, type StagePreview, resolveProgressStatus } from '@/shared/config';
import type { CourseProgressRecord } from '@/shared/lib/progress';
import { overlayCourseProgress } from '@/shared/lib/progress';

import { resolveDisplayStages } from '../ui/display-stages';

function stageHasLessons(stage: StagePreview): boolean {
  return stage.groups.some((group) => group.items.length > 0);
}

/** First playable (non-empty) stage is fully completed. */
export function isFirstPlayableStageComplete(
  course: CoursePreview,
  progressRecord: CourseProgressRecord | undefined,
): boolean {
  const mapped = overlayCourseProgress(course, progressRecord);
  const stage = resolveDisplayStages(mapped).find((item) => !item.empty && stageHasLessons(item));
  if (!stage) return false;

  let any = false;
  for (const group of stage.groups) {
    for (const item of group.items) {
      any = true;
      if (resolveProgressStatus(item.progress) !== 'completed') return false;
    }
  }
  return any;
}

/**
 * Public demo finished the first stage → point to Settings unlock.
 * Hidden when already unlocked (`demo === false`).
 */
export function shouldShowDemoUnlockNudge(
  demo: boolean,
  course: CoursePreview,
  progressRecord: CourseProgressRecord | undefined,
): boolean {
  if (!demo) return false;
  return isFirstPlayableStageComplete(course, progressRecord);
}
