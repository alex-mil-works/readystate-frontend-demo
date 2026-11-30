import { type CoursePreview, type UnitItemPreview, resolveProgressStatus } from '@/shared/config';
import type { CourseProgressRecord } from '@/shared/lib/progress';
import { overlayCourseProgress } from '@/shared/lib/progress';

import { resolveDisplayStages } from '../ui/display-stages';
import { resolveFocusStageId } from './focus-stage';

export type ContinueLessonTarget = {
  lessonId: string;
  stageId: string;
};

export type MapActionKind = 'continue' | 'start';

export type MapActionTarget = ContinueLessonTarget & {
  kind: MapActionKind;
};

/** Last in-progress lesson on the map (by startedAt, then document order). */
export function findContinueLessonTarget(
  course: CoursePreview,
  progressRecord: CourseProgressRecord | undefined,
): ContinueLessonTarget | null {
  const mapped = overlayCourseProgress(course, progressRecord);
  const stages = resolveDisplayStages(mapped);

  let best: { lessonId: string; stageId: string; startedAt: number; order: number } | null = null;
  let order = 0;

  for (const stage of stages) {
    if (stage.empty) continue;
    for (const group of stage.groups) {
      for (const item of group.items) {
        order += 1;
        if (item.locked || item.playable !== true) continue;
        const status = resolveProgressStatus(item.progress);
        if (status !== 'in_progress') continue;
        const startedAt = progressRecord?.lessonTimes[item.id]?.startedAt ?? 0;
        if (
          !best ||
          startedAt > best.startedAt ||
          (startedAt === best.startedAt && order > best.order)
        ) {
          best = { lessonId: item.id, stageId: stage.id, startedAt, order };
        }
      }
    }
  }

  return best ? { lessonId: best.lessonId, stageId: best.stageId } : null;
}

/**
 * Map CTA tile: in-progress → «Продолжить урок»; else first incomplete playable
 * on the focus stage → «Начать урок». Does not imply mid-lesson resume.
 */
export function findMapActionTarget(
  course: CoursePreview,
  progressRecord: CourseProgressRecord | undefined,
): MapActionTarget | null {
  const cont = findContinueLessonTarget(course, progressRecord);
  if (cont) return { ...cont, kind: 'continue' };

  const mapped = overlayCourseProgress(course, progressRecord);
  const stages = resolveDisplayStages(mapped);
  const focusId = resolveFocusStageId(course, progressRecord);
  const stage =
    stages.find((item) => item.id === focusId && !item.empty) ?? stages.find((item) => !item.empty);
  if (!stage) return null;

  for (const group of stage.groups) {
    for (const item of group.items) {
      if (item.locked || item.playable !== true) continue;
      if (resolveProgressStatus(item.progress) === 'completed') continue;
      return { lessonId: item.id, stageId: stage.id, kind: 'start' };
    }
  }

  return null;
}

export function mapActionLabel(kind: MapActionKind): string {
  return kind === 'continue' ? 'Продолжить урок' : 'Начать урок';
}

export function lessonDomId(lessonId: string): string {
  return `lesson-${lessonId}`;
}

export type { UnitItemPreview };
