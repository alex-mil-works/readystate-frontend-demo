import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';

import ArrowLeft01Icon from '@hugeicons/core-free-icons/ArrowLeft01Icon';
import CheckmarkCircle02Icon from '@hugeicons/core-free-icons/CheckmarkCircle02Icon';

import { getCourseByRoleStack } from '@/shared/config';
import {
  getCompiledLessonByRoleStack,
  getCourseReviewPoolByRoleStack,
} from '@/shared/content/generated';
import {
  type CardAttempt,
  applyCheck,
  applySingleSelection,
  confirmSpeak,
  countDueReviewCards,
  retryAfterSoftWrong,
  revealAfterSoftWrong,
  withDraft,
} from '@/shared/lib/engine';
import { courseCompositeId, isLessonLockedOnMap } from '@/shared/lib/progress';
import { useProgressStore } from '@/shared/lib/store/progress-store';
import { useDocumentTitle } from '@/shared/lib/use-document-title';
import { Button, Icon } from '@/shared/ui/kit';

import {
  homePathForRoleStack,
  legacyLessonIdRedirect,
  reviewPathForRoleStack,
} from '@/features/select-role-stack';

import {
  ActivitySessionShell,
  choiceOptionIds,
  useSessionKeyboard,
} from '@/widgets/activity-session';

import { isStepComplete, lessonToSteps, stepAnswerTone } from '../model/steps';
import { ActivityStep } from './ActivityStep';
import { InsightStep } from './InsightStep';
import { StepProgress } from './StepProgress';
import { TheoryHintsButton } from './TheoryHintsButton';
import { getActivityTheoryHints } from './get-activity-theory-hints';

/** Full-screen lesson player: one step card at a time. */
export function LessonPage() {
  const navigate = useNavigate();
  const { roleId, stackId, lessonId } = useParams();

  const redirectTo = useMemo(() => {
    if (roleId && stackId && lessonId) {
      return legacyLessonIdRedirect(roleId, stackId, lessonId);
    }
    return undefined;
  }, [roleId, stackId, lessonId]);

  const lesson = useMemo(() => {
    if (redirectTo || !lessonId || !roleId || !stackId) return undefined;
    return getCompiledLessonByRoleStack(roleId, stackId, lessonId);
  }, [redirectTo, roleId, stackId, lessonId]);

  const steps = useMemo(() => (lesson ? lessonToSteps(lesson) : []), [lesson]);

  const coursePath =
    roleId && stackId ? homePathForRoleStack(roleId, stackId) : homePathForRoleStack();

  const [index, setIndex] = useState(0);
  const [maxReached, setMaxReached] = useState(0);
  const [attempts, setAttempts] = useState<Record<string, CardAttempt>>({});
  const [phrasingDrafts, setPhrasingDrafts] = useState<Record<string, string>>({});
  const [sampleOpen, setSampleOpen] = useState<Record<string, boolean>>({});
  const [finished, setFinished] = useState(false);
  const completionRecorded = useRef(false);
  const scrollerRef = useRef<HTMLElement>(null);
  const markLessonStarted = useProgressStore((state) => state.markLessonStarted);
  const markLessonCompleted = useProgressStore((state) => state.markLessonCompleted);

  const resolvedCourseId = useMemo(() => {
    if (roleId && stackId) return courseCompositeId(roleId, stackId);
    return '';
  }, [roleId, stackId]);

  const progressRecord = useProgressStore((state) =>
    resolvedCourseId ? state.byCourseId[resolvedCourseId] : undefined,
  );
  const coursePreview = useMemo(
    () => (roleId && stackId ? getCourseByRoleStack(roleId, stackId) : undefined),
    [roleId, stackId],
  );
  const lessonLocked = Boolean(
    lesson &&
    lessonId &&
    coursePreview &&
    isLessonLockedOnMap(coursePreview, progressRecord, lessonId),
  );

  useDocumentTitle(lesson?.title);

  const dueReviewCount = useMemo(() => {
    if (!finished || !roleId || !stackId) return 0;
    return countDueReviewCards({
      pool: getCourseReviewPoolByRoleStack(roleId, stackId),
      completedLessonIds: progressRecord?.completedLessonIds ?? [],
      scheduleByKey: progressRecord?.recallItems ?? {},
    });
  }, [finished, progressRecord, roleId, stackId]);

  // Reset player state when switching lessons
  useEffect(() => {
    completionRecorded.current = false;
    setIndex(0);
    setMaxReached(0);
    setAttempts({});
    setPhrasingDrafts({});
    setSampleOpen({});
    setFinished(false);
  }, [roleId, stackId, lessonId]);

  useEffect(() => {
    if (!lesson || !lessonId || !resolvedCourseId || lessonLocked) return;
    markLessonStarted({
      courseId: resolvedCourseId,
      roleId: coursePreview?.roleId ?? roleId ?? '',
      stackId: coursePreview?.stackId ?? stackId ?? '',
      title: coursePreview?.title ?? lesson.title,
      lessonId,
    });
  }, [
    coursePreview,
    lesson,
    lessonId,
    lessonLocked,
    markLessonStarted,
    resolvedCourseId,
    roleId,
    stackId,
  ]);

  const goTo = useCallback((nextIndex: number) => {
    setIndex(nextIndex);
    setMaxReached((reached) => Math.max(reached, nextIndex));
  }, []);

  const current = steps[index];
  const canGoBack = finished || index > 0;
  const canGoNext = !finished && !!current && isStepComplete(current, attempts);

  const goBack = useCallback(() => {
    if (finished) {
      setFinished(false);
      return;
    }
    if (index <= 0) return;
    setIndex((currentIndex) => currentIndex - 1);
  }, [finished, index]);

  const goNext = useCallback(() => {
    if (!current || !canGoNext) return;
    if (index >= steps.length - 1) {
      setFinished(true);
      if (lessonId && resolvedCourseId && !completionRecorded.current) {
        completionRecorded.current = true;
        markLessonCompleted({
          courseId: resolvedCourseId,
          roleId: coursePreview?.roleId ?? roleId ?? '',
          stackId: coursePreview?.stackId ?? stackId ?? '',
          title: coursePreview?.title ?? lesson?.title ?? resolvedCourseId,
          lessonId,
        });
      }
      return;
    }
    goTo(index + 1);
  }, [
    canGoNext,
    coursePreview,
    current,
    goTo,
    index,
    lesson,
    lessonId,
    markLessonCompleted,
    resolvedCourseId,
    roleId,
    stackId,
    steps.length,
  ]);

  useEffect(() => {
    scrollerRef.current?.scrollTo({ top: 0 });
  }, [index, finished]);

  const exitToCourse = useCallback(() => {
    void navigate(coursePath);
  }, [coursePath, navigate]);

  const selectLessonAnswer = useCallback(
    (optionId: string) => {
      if (!current || current.kind !== 'activity') return;
      setAttempts((currentAttempts) =>
        applySingleSelection(currentAttempts, current.id, current.activity, optionId),
      );
    },
    [current],
  );

  const lessonOptionIds = useMemo(() => {
    if (finished || !current || current.kind !== 'activity') return [];
    if (attempts[current.id]?.revealed) return [];
    return choiceOptionIds(current.activity);
  }, [attempts, current, finished]);

  useSessionKeyboard({
    onBack: goBack,
    onNext: goNext,
    optionIds: lessonOptionIds,
    onChooseOption: selectLessonAnswer,
  });

  if (redirectTo) return <Navigate to={redirectTo} replace />;
  if (lessonLocked) return <Navigate to={coursePath} replace />;

  const hasCourseContext = Boolean(roleId && stackId);

  if (!lesson || !lessonId || !hasCourseContext) {
    return (
      <div className="flex min-h-svh flex-col">
        <header className="border-border w-full border-b">
          <div className="mx-auto flex w-full max-w-xl items-center justify-between gap-3 px-4 py-3">
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-label="К курсу"
              nativeButton={false}
              render={<Link to={coursePath} />}
            >
              <Icon icon={ArrowLeft01Icon} size={18} />
            </Button>
            <div className="text-foreground text-sm font-medium">Урок</div>
            <span className="size-8" />
          </div>
        </header>
        <main className="mx-auto w-full max-w-xl px-4 py-8">
          <h1 className="m-0 text-2xl font-medium tracking-tight">Урок пока недоступен</h1>
          <p className="text-muted-foreground mt-3 mb-0 text-sm leading-relaxed">
            Этот урок ещё не подключён к демо-плееру.
          </p>
          <p className="mt-6 mb-0 text-sm">
            <Link to={coursePath} className="text-foreground underline-offset-4 hover:underline">
              Вернуться к курсу
            </Link>
          </p>
        </main>
      </div>
    );
  }

  const nextLabel = index >= steps.length - 1 ? 'Завершить' : 'Далее';
  const stepTones = steps.map((step) => stepAnswerTone(step, attempts));
  const theoryHints =
    current?.kind === 'activity' ? getActivityTheoryHints(current.activity) : null;
  const theoryCenter = theoryHints ? <TheoryHintsButton hints={theoryHints} /> : null;
  const reviewPath = roleId && stackId ? reviewPathForRoleStack(roleId, stackId) : coursePath;

  if (!finished && !current) {
    return null;
  }

  return (
    <ActivitySessionShell
      title={lesson.title}
      exitAriaLabel="Закрыть урок"
      onExit={exitToCourse}
      canGoBack={canGoBack}
      onBack={goBack}
      scrollerRef={scrollerRef}
      progress={
        <StepProgress
          steps={steps}
          index={finished ? steps.length - 1 : index}
          maxReached={finished ? steps.length - 1 : maxReached}
          tones={stepTones}
          onSelect={(stepIndex) => {
            if (stepIndex <= maxReached) {
              setFinished(false);
              setIndex(stepIndex);
            }
          }}
        />
      }
      footer={
        finished || !current
          ? null
          : {
              canGoBack,
              canGoNext,
              choiceCount: lessonOptionIds.length,
              nextLabel,
              onBack: goBack,
              onNext: goNext,
              center: theoryCenter,
            }
      }
    >
      {finished ? (
        <section className="bg-card ring-foreground/10 rounded-2xl p-6 ring-1">
          <div className="text-success mb-3">
            <Icon icon={CheckmarkCircle02Icon} size={36} />
          </div>
          <h1 className="text-foreground m-0 text-2xl font-medium tracking-tight">Урок пройден</h1>
          <p className="text-foreground/90 mt-3 mb-0 text-sm leading-relaxed">{lesson.essence}</p>
          <p className="text-muted-foreground mt-4 mb-0 text-sm">
            {steps.length} шагов · прогресс сохранён на этом устройстве
          </p>
          <div className="mt-8 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            {dueReviewCount > 0 ? (
              <Button type="button" nativeButton={false} render={<Link to={reviewPath} />}>
                К повторению
              </Button>
            ) : null}
            <Button
              type="button"
              variant={dueReviewCount > 0 ? 'outline' : 'default'}
              onClick={exitToCourse}
            >
              К курсу
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                completionRecorded.current = false;
                setFinished(false);
                setIndex(0);
                setMaxReached(0);
                setAttempts({});
                setPhrasingDrafts({});
                setSampleOpen({});
              }}
            >
              Пройти ещё раз
            </Button>
          </div>
        </section>
      ) : (
        <section className="bg-card ring-foreground/10 rounded-2xl p-5 ring-1 sm:p-6">
          {current.kind === 'insight' ? (
            <InsightStep step={current} />
          ) : (
            <ActivityStep
              activity={current.activity}
              attempt={attempts[current.id]}
              phrasingDraft={phrasingDrafts[current.id] ?? ''}
              sampleOpen={sampleOpen[current.id] === true}
              onSelect={selectLessonAnswer}
              onDraft={(draft) =>
                setAttempts((currentAttempts) => withDraft(currentAttempts, current.id, draft))
              }
              onSubmit={(draft, submitted) =>
                setAttempts((currentAttempts) =>
                  applyCheck(currentAttempts, current.id, current.activity, draft, submitted),
                )
              }
              onRetry={() =>
                setAttempts((currentAttempts) => retryAfterSoftWrong(currentAttempts, current.id))
              }
              onReveal={() =>
                setAttempts((currentAttempts) => revealAfterSoftWrong(currentAttempts, current.id))
              }
              onPhrasingDraft={(value) =>
                setPhrasingDrafts((drafts) => ({ ...drafts, [current.id]: value }))
              }
              onRevealSample={() => setSampleOpen((open) => ({ ...open, [current.id]: true }))}
              onConfirmSpeak={() =>
                setAttempts((currentAttempts) => confirmSpeak(currentAttempts, current.id))
              }
            />
          )}
        </section>
      )}
    </ActivitySessionShell>
  );
}
