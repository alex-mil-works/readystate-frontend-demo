import type { Activity, Insight, LessonContent } from '@/shared/lib/content';
import { type CardAttempt, gradeAttempt } from '@/shared/lib/engine';

/** One card in a lesson: Read (insight) or Solve/Recall/Speak (activity). */
export type LessonStep =
  | { kind: 'insight'; id: string; insight: Insight }
  | { kind: 'activity'; id: string; activity: Activity };

export function lessonToSteps(lesson: LessonContent): LessonStep[] {
  return [
    ...lesson.insights.map((insight) => ({
      kind: 'insight' as const,
      id: `insight:${insight.id}`,
      insight,
    })),
    ...lesson.activities.map((activity) => ({
      kind: 'activity' as const,
      id: `activity:${activity.id}`,
      activity,
    })),
  ];
}

export function isStepComplete(step: LessonStep, attempts: Record<string, CardAttempt>): boolean {
  if (step.kind === 'insight') return true;
  const attempt = attempts[step.id];
  if (step.activity.kind === 'interview_phrasing') return Boolean(attempt?.speakConfirmed);
  return Boolean(attempt?.revealed);
}

/** How the top step bar should look after an answer. Insights stay ok once reached. */
export type StepTone = 'neutral' | 'ok' | 'error';

export function activityAnswerTone(activity: Activity, attempt: CardAttempt | undefined): StepTone {
  if (activity.kind === 'interview_phrasing') {
    return attempt?.speakConfirmed ? 'ok' : 'neutral';
  }
  if (attempt?.softWrong) return 'error';
  if (!attempt?.revealed || !attempt.submitted) return 'neutral';
  return gradeAttempt(activity, attempt.submitted).correct ? 'ok' : 'error';
}

export function stepAnswerTone(step: LessonStep, attempts: Record<string, CardAttempt>): StepTone {
  if (step.kind === 'insight') return 'ok';
  return activityAnswerTone(step.activity, attempts[step.id]);
}

export function insightBodyMarkdown(insight: Insight): string {
  const heading = `# ${insight.title}`;
  const markdown = insight.markdown.trim();
  if (markdown.startsWith(heading)) {
    return markdown.slice(heading.length).trim();
  }
  return markdown.replace(/^# .+\n+/, '');
}
