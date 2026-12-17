import type { ReactNode } from 'react';
import { useEffect, useRef } from 'react';
import { Link } from 'react-router';

import ArrowDown01Icon from '@hugeicons/core-free-icons/ArrowDown01Icon';
import CheckmarkCircle02Icon from '@hugeicons/core-free-icons/CheckmarkCircle02Icon';
import LockIcon from '@hugeicons/core-free-icons/LockIcon';
import PlayIcon from '@hugeicons/core-free-icons/PlayIcon';
import Progress01Icon from '@hugeicons/core-free-icons/Progress01Icon';
import type { IconSvgElement } from '@hugeicons/react';

import {
  type CoursePreview,
  type LessonGroupPreview,
  type LessonProgress,
  type LessonProgressStatus,
  type StagePreview,
  type UnitItemPreview,
  resolveProgressStatus,
} from '@/shared/config';
import {
  type CourseProgressRecord,
  WARMTH_LEGEND,
  lessonActivityAt,
  overlayCourseProgress,
  resolveLessonWarmth,
  resolveStageWarmth,
  warmthFromAge,
  warmthSpectrumColor,
} from '@/shared/lib/progress';
import { useProgressStore } from '@/shared/lib/store/progress-store';
import { useUiPrefsStore } from '@/shared/lib/store/ui-prefs-store';
import { Icon } from '@/shared/ui/kit';

import { lessonPathForCourse } from '@/features/select-role-stack';

import { type MapActionKind, lessonDomId, mapActionLabel } from '../lib/continue-lesson';
import { resolveFocusStageId } from '../lib/focus-stage';
import { resolveDisplayStages } from './display-stages';

/** Hard cap matching unit.yaml maxLength(6). */
const MAX_GROUP_ITEMS = 6;
const RING_STROKE = 2.5;

const STATUS_ICON: Record<LessonProgressStatus, IconSvgElement> = {
  not_started: PlayIcon,
  in_progress: Progress01Icon,
  completed: CheckmarkCircle02Icon,
};

const STATUS_LABEL: Record<LessonProgressStatus, string> = {
  not_started: 'Не начато',
  in_progress: 'В процессе',
  completed: 'Пройдено',
};

/** Spectrum dot. `null` hides it; `0` stays visible. The number is not shown. */
function WarmthIndicator({
  warmth,
  phrase,
  className,
}: {
  warmth: number | null;
  phrase: string | null;
  className?: string;
}) {
  if (warmth === null || phrase === null) return null;
  return (
    <span
      className={`inline-block size-2 shrink-0 rounded-full ${className ?? ''}`}
      style={{ backgroundColor: warmthSpectrumColor(warmth) }}
      role="img"
      aria-label={`Давность работы с уроком: ${phrase}`}
    />
  );
}

function itemWarmth(
  item: UnitItemPreview,
  record: CourseProgressRecord | undefined,
  now: number,
): { score: number; phrase: string; activityAt: number } | null {
  if (item.locked) return null;
  const status = resolveProgressStatus(item.progress);
  const activityAt = lessonActivityAt(record, item.id, status);
  const score = resolveLessonWarmth(status, activityAt, now);
  if (score === null || activityAt === undefined) return null;
  const band = warmthFromAge(Math.max(0, now - activityAt));
  return {
    score,
    activityAt,
    phrase: WARMTH_LEGEND.find((entry) => entry.id === band)?.phrase ?? band,
  };
}

const ITEM_GRID_CLASS = 'grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-3';

function progressLabel(progress: LessonProgress): string {
  return `${progress.completed}/${progress.total}`;
}

function progressRatio(progress: LessonProgress): number {
  if (progress.total <= 0) return 0;
  return Math.min(1, progress.completed / progress.total);
}

function ringStrokeColor(status: LessonProgressStatus, locked?: boolean): string {
  if (locked) return 'var(--rs-border)';
  switch (status) {
    case 'completed':
      return 'var(--rs-success)';
    case 'in_progress':
      return 'var(--rs-accent)';
    default:
      return 'var(--rs-border)';
  }
}

function statusInnerClass(status: LessonProgressStatus, locked?: boolean): string {
  if (locked) return 'bg-muted/60 text-muted-foreground';
  if (status === 'completed') return 'bg-success/10 text-success';
  if (status === 'in_progress') return 'bg-accent/10 text-accent';
  return 'bg-muted/40 text-muted-foreground';
}

function ProgressRing({
  size,
  progress,
  status,
  locked,
  children,
}: {
  size: number;
  progress: LessonProgress;
  status: LessonProgressStatus;
  locked?: boolean;
  children: ReactNode;
}) {
  const r = (size - RING_STROKE) / 2;
  const cx = size / 2;
  const circumference = 2 * Math.PI * r;
  const ratio = locked ? 0 : progressRatio(progress);
  const dashOffset = circumference * (1 - ratio);
  const strokeColor = ringStrokeColor(status, locked);

  return (
    <div
      className={`relative shrink-0 overflow-visible ${locked ? 'opacity-55' : ''}`}
      style={{ width: size, height: size }}
    >
      <svg
        className="absolute inset-0 -rotate-90 overflow-visible"
        width={size}
        height={size}
        aria-hidden
      >
        <circle
          cx={cx}
          cy={cx}
          r={r}
          fill="none"
          stroke="var(--rs-border)"
          strokeWidth={RING_STROKE}
          opacity={0.4}
        />
        {ratio > 0 ? (
          <circle
            cx={cx}
            cy={cx}
            r={r}
            fill="none"
            stroke={strokeColor}
            strokeWidth={RING_STROKE}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
          />
        ) : null}
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">{children}</div>
    </div>
  );
}

function StatusCircle({
  progress,
  status,
  locked,
}: {
  progress: LessonProgress;
  status: LessonProgressStatus;
  locked?: boolean;
}) {
  const outer = 64;
  const inner = 50;
  const iconSize = 22;
  const icon = locked ? LockIcon : STATUS_ICON[status];

  return (
    <ProgressRing size={outer} progress={progress} status={status} locked={locked}>
      <div
        className={`${statusInnerClass(status, locked)} flex items-center justify-center rounded-full`}
        style={{ width: inner, height: inner }}
      >
        <Icon icon={icon} size={iconSize} />
      </div>
    </ProgressRing>
  );
}

function UnitItemCard({
  item,
  course,
  progressRecord,
  now,
  actionKind,
}: {
  item: UnitItemPreview;
  course: CoursePreview;
  progressRecord: CourseProgressRecord | undefined;
  now: number;
  actionKind?: MapActionKind;
}) {
  const locked = item.locked === true;
  const playable = item.playable === true && !locked;
  const status = locked ? 'not_started' : resolveProgressStatus(item.progress);
  const warmth = itemWarmth(item, progressRecord, now);
  const actionLabel = actionKind ? mapActionLabel(actionKind) : undefined;
  const label = `${item.title} · ${progressLabel(item.progress)} · ${locked ? 'Заблокировано' : STATUS_LABEL[status]}${actionLabel ? ` · ${actionLabel}` : ''}`;
  const lessonPath = lessonPathForCourse(course, item.id);

  const body = (
    <>
      <StatusCircle progress={item.progress} status={status} locked={locked} />
      <div className="text-foreground w-full text-center text-sm leading-snug font-medium text-pretty">
        {item.title}
        <WarmthIndicator
          warmth={warmth?.score ?? null}
          phrase={warmth?.phrase ?? null}
          className="ml-2 inline-block align-middle"
        />
      </div>
      <div className="text-muted-foreground text-xs tabular-nums">
        {progressLabel(item.progress)}
      </div>
      {actionLabel ? <div className="text-primary text-xs font-medium">{actionLabel}</div> : null}
    </>
  );

  const tileClass = 'flex min-w-0 flex-col items-center gap-2 text-center';

  if (playable) {
    return (
      <Link
        id={lessonDomId(item.id)}
        to={lessonPath}
        className={`${tileClass} no-underline`}
        title={label}
      >
        {body}
      </Link>
    );
  }

  return (
    <div className={tileClass} aria-disabled="true" title={label}>
      {body}
    </div>
  );
}

/** Silent visual group — spacing only, no unit title in UI. */
function LessonGroupBlock({
  group,
  course,
  progressRecord,
  now,
  actionLessonId,
  actionKind,
}: {
  group: LessonGroupPreview;
  course: CoursePreview;
  progressRecord: CourseProgressRecord | undefined;
  now: number;
  actionLessonId?: string;
  actionKind?: MapActionKind;
}) {
  const items = group.items.slice(0, MAX_GROUP_ITEMS);
  if (items.length === 0) return null;

  return (
    <div className={ITEM_GRID_CLASS}>
      {items.map((item) => (
        <UnitItemCard
          key={item.id}
          item={item}
          course={course}
          progressRecord={progressRecord}
          now={now}
          actionKind={item.id === actionLessonId ? actionKind : undefined}
        />
      ))}
    </div>
  );
}

function stageProgress(stage: StagePreview): { done: number; total: number } {
  let done = 0;
  let total = 0;
  for (const group of stage.groups) {
    for (const item of group.items) {
      total += 1;
      if (resolveProgressStatus(item.progress) === 'completed') done += 1;
    }
  }
  return { done, total };
}

function stageWarmth(
  stage: StagePreview,
  record: CourseProgressRecord | undefined,
  now: number,
): { score: number; phrase: string } | null {
  const values: Array<number | null> = [];
  let coolest: ReturnType<typeof itemWarmth> = null;
  for (const group of stage.groups) {
    for (const item of group.items) {
      const warmth = itemWarmth(item, record, now);
      values.push(warmth?.score ?? null);
      if (!warmth) continue;
      // Rounded scores can tie on opposite sides of the 3- or 14-day boundary.
      if (!coolest || warmth.activityAt < coolest.activityAt) coolest = warmth;
    }
  }
  const score = resolveStageWarmth(values);
  return score === null || !coolest ? null : { score, phrase: coolest.phrase };
}

function StageBlock({
  stage,
  course,
  progressRecord,
  now,
  actionLessonId,
  actionKind,
}: {
  stage: StagePreview;
  course: CoursePreview;
  progressRecord: CourseProgressRecord | undefined;
  now: number;
  actionLessonId?: string;
  actionKind?: MapActionKind;
}) {
  const empty = stage.empty === true;
  const { done, total } = stageProgress(stage);
  const warmth = empty ? null : stageWarmth(stage, progressRecord, now);
  const stageKey = `${course.id}:${stage.id}`;
  const expanded = useUiPrefsStore((s) => s.stageExpanded[stageKey] === true);
  const setStageExpanded = useUiPrefsStore((s) => s.setStageExpanded);

  return (
    <li className={empty ? 'opacity-50' : undefined}>
      <section
        className={
          empty
            ? 'border-border/60 rounded-2xl border border-dashed px-3 py-3 sm:px-4'
            : 'bg-card ring-foreground/5 rounded-2xl px-3 py-3 ring-1 sm:px-4'
        }
        aria-disabled={empty || undefined}
      >
        <button
          type="button"
          className="hover:bg-muted/40 flex w-full items-start gap-3 rounded-xl px-1 py-1 text-left transition-colors"
          aria-expanded={expanded}
          onClick={() => setStageExpanded(stageKey, !expanded)}
        >
          <Icon
            icon={ArrowDown01Icon}
            size={18}
            className={`text-muted-foreground mt-1 shrink-0 transition-transform ${expanded ? '' : '-rotate-90'}`}
          />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <h2
              className={`m-0 text-lg font-medium tracking-tight ${empty ? 'text-muted-foreground' : 'text-foreground'}`}
            >
              {stage.title}
              <WarmthIndicator
                warmth={warmth?.score ?? null}
                phrase={warmth?.phrase ?? null}
                className="ml-1.5 inline-block align-middle"
              />
            </h2>
            {stage.titleEn !== stage.title ? (
              <p className="text-muted-foreground m-0 text-sm">{stage.titleEn}</p>
            ) : null}
            {empty ? (
              <p className="text-muted-foreground m-0 text-sm">Скоро</p>
            ) : (
              <p className="text-muted-foreground m-0 text-sm tabular-nums">
                {done}/{total}
              </p>
            )}
            <span className="sr-only">{expanded ? 'Свернуть этап' : 'Развернуть этап'}</span>
          </div>
        </button>

        {expanded && !empty ? (
          <div className="mt-6">
            {stage.groups.map((group, index) => (
              <div key={group.groupId}>
                {index > 0 ? (
                  <div className="border-border/60 my-8 border-t" role="separator" aria-hidden />
                ) : null}
                <LessonGroupBlock
                  group={group}
                  course={course}
                  progressRecord={progressRecord}
                  now={now}
                  actionLessonId={actionLessonId}
                  actionKind={actionKind}
                />
              </div>
            ))}
          </div>
        ) : null}
      </section>
    </li>
  );
}

/** Stages and lesson tiles for the selected role/stack. Units are silent visual groups. */
export function CourseMap({
  course,
  continueStageId,
  actionLessonId,
  actionKind,
}: {
  course: CoursePreview;
  /** Prefer this stage when scrolling to an in-progress / start lesson. */
  continueStageId?: string;
  /** Lesson tile that shows «Продолжить урок» / «Начать урок». */
  actionLessonId?: string;
  actionKind?: MapActionKind;
}) {
  const progressRecord = useProgressStore((s) => s.byCourseId[course.id]);
  const patchStageExpanded = useUiPrefsStore((s) => s.patchStageExpanded);
  const mapped = overlayCourseProgress(course, progressRecord);
  const now = Date.now();
  const displayStages = resolveDisplayStages(mapped);
  const focusApplied = useRef<string | null>(null);

  useEffect(() => {
    if (displayStages.length === 0) return;
    // Apply once per course visit (and when Continue targets a stage) — not on every progress tick.
    const visitKey = `${course.id}::${continueStageId ?? ''}`;
    if (focusApplied.current === visitKey) return;
    focusApplied.current = visitKey;

    const focusId =
      continueStageId ?? resolveFocusStageId(course, progressRecord) ?? displayStages[0]?.id;
    const patch: Record<string, boolean> = {};
    for (const stage of displayStages) {
      patch[`${course.id}:${stage.id}`] = stage.id === focusId;
    }
    patchStageExpanded(patch);
  }, [continueStageId, course, displayStages, patchStageExpanded, progressRecord]);

  if (displayStages.length === 0) {
    return (
      <p className="text-destructive m-0 text-sm leading-relaxed" role="alert">
        Курс не загружен. Проверьте backend (`GET /v1/courses/...`) и `VITE_CONTENT_API_URL`, затем
        обновите страницу.
      </p>
    );
  }

  return (
    <ul className="m-0 list-none space-y-10 p-0">
      {displayStages.map((stage) => (
        <StageBlock
          key={stage.id}
          stage={stage}
          course={mapped}
          progressRecord={progressRecord}
          now={now}
          actionLessonId={actionLessonId}
          actionKind={actionKind}
        />
      ))}
    </ul>
  );
}
