import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { Link, useNavigate, useParams } from 'react-router';

import { getCourseReviewPoolByRoleStack } from '@/shared/content/generated';
import { isDemoMode, subscribeAccess } from '@/shared/lib/access';
import { countDueReviewCards, resolveReviewEmptyKind } from '@/shared/lib/engine';
import { courseCompositeId } from '@/shared/lib/progress';
import { useProgressStore } from '@/shared/lib/store/progress-store';
import { useDocumentTitle } from '@/shared/lib/use-document-title';

import { DISCIPLINE_ROLES, getRoleById } from '@/entities/discipline';

import {
  RoleStackSelector,
  coursePathForRoleStack,
  resolveCourseWorkspace,
  reviewPathForRoleStack,
  stackAfterRoleChange,
} from '@/features/select-role-stack';

import { CourseMap, MapReviewBar } from '@/widgets/course-map';
import { findMapActionTarget, lessonDomId } from '@/widgets/course-map/lib/continue-lesson';
import { shouldShowDemoUnlockNudge } from '@/widgets/course-map/lib/demo-unlock-nudge';

import { InvalidWorkspacePage } from '@/pages/not-found';

/** Course workspace: role/stack in the path, stage lesson map below.
 * Primary course is NOT updated here — only onboarding «Начать» / settings «Сделать основным». */
export function HomePage() {
  const { roleId, stackId } = useParams();
  const navigate = useNavigate();

  const pathRole = roleId ? decodeURIComponent(roleId) : undefined;
  const pathStack = stackId ? decodeURIComponent(stackId) : undefined;
  const role = pathRole ? getRoleById(pathRole) : undefined;
  const stack = role && pathStack ? role.stacks.find((item) => item.id === pathStack) : undefined;

  if (!pathRole || !pathStack || !role || !stack) {
    return <InvalidWorkspacePage roleId={pathRole} stackId={pathStack} />;
  }

  const workspace = resolveCourseWorkspace(role.id, stack.id, stack);
  const heading = workspace.kind === 'ready' ? workspace.course.title : stack.label;

  return (
    <HomeWorkspace
      heading={heading}
      role={role}
      stack={stack}
      workspace={workspace}
      onRoleSelect={(nextRoleId) => {
        const nextStack = stackAfterRoleChange(nextRoleId);
        void navigate(coursePathForRoleStack(nextRoleId, nextStack.id));
      }}
      onStackSelect={(nextStackId) => {
        void navigate(coursePathForRoleStack(role.id, nextStackId));
      }}
    />
  );
}

function HomeWorkspace({
  heading,
  role,
  stack,
  workspace,
  onRoleSelect,
  onStackSelect,
}: {
  heading: string;
  role: NonNullable<ReturnType<typeof getRoleById>>;
  stack: (typeof role.stacks)[number];
  workspace: ReturnType<typeof resolveCourseWorkspace>;
  onRoleSelect: (roleId: string) => void;
  onStackSelect: (stackId: string) => void;
}) {
  useDocumentTitle(heading);
  const navigate = useNavigate();
  const demo = useSyncExternalStore(subscribeAccess, isDemoMode, () => true);

  const courseId = courseCompositeId(role.id, stack.id);
  const progressRecord = useProgressStore((s) => s.byCourseId[courseId]);

  const dueCount = useMemo(() => {
    if (workspace.kind !== 'ready') return 0;
    const pool = getCourseReviewPoolByRoleStack(role.id, stack.id);
    return countDueReviewCards({
      pool,
      completedLessonIds: progressRecord?.completedLessonIds ?? [],
      scheduleByKey: progressRecord?.recallItems ?? {},
    });
  }, [
    workspace.kind,
    role.id,
    stack.id,
    progressRecord?.completedLessonIds,
    progressRecord?.recallItems,
  ]);

  const actionTarget = useMemo(() => {
    if (workspace.kind !== 'ready') return null;
    return findMapActionTarget(workspace.course, progressRecord);
  }, [workspace, progressRecord]);

  const reviewEmptyHint = useMemo(() => {
    if (dueCount > 0) return undefined;
    const empty = resolveReviewEmptyKind({
      completedLessonIds: progressRecord?.completedLessonIds ?? [],
      scheduleByKey: progressRecord?.recallItems ?? {},
    });
    if (empty.kind === 'no_completed') return 'Завершите первый урок';
    if (empty.kind === 'scheduled' && empty.nextDueAt !== undefined) {
      const date = new Date(empty.nextDueAt).toLocaleDateString('ru-RU', {
        day: 'numeric',
        month: 'long',
      });
      return `Следующее повторение ${date}`;
    }
    return 'Пока нечего повторять. Пройдите уроки или загляните позже.';
  }, [dueCount, progressRecord?.completedLessonIds, progressRecord?.recallItems]);

  useEffect(() => {
    if (!actionTarget) return;
    const id = lessonDomId(actionTarget.lessonId);
    let frames = 0;
    let frame = 0;
    const tick = () => {
      const node = document.getElementById(id);
      if (node) {
        node.scrollIntoView({ block: 'center', behavior: 'smooth' });
        return;
      }
      frames += 1;
      if (frames < 6) frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [actionTarget]);

  const reviewPath = reviewPathForRoleStack(role.id, stack.id);
  const canReview = dueCount > 0;
  const showUnlockNudge =
    workspace.kind === 'ready' && shouldShowDemoUnlockNudge(demo, workspace.course, progressRecord);

  return (
    <div>
      <h1 className="sr-only">{heading}</h1>

      <div className="min-w-0">
        <RoleStackSelector
          roles={DISCIPLINE_ROLES}
          selectedRole={role}
          selectedStack={stack}
          onRoleSelect={onRoleSelect}
          onStackSelect={onStackSelect}
        />
      </div>

      {workspace.kind === 'ready' ? (
        <div className="mt-4">
          <MapReviewBar
            dueCount={dueCount}
            canReview={canReview}
            emptyHint={reviewEmptyHint}
            onReview={() => void navigate(reviewPath)}
          />
          {!canReview && reviewEmptyHint ? (
            <p className="text-muted-foreground mt-2 mb-0 text-sm" role="status">
              {reviewEmptyHint}
            </p>
          ) : null}
          {showUnlockNudge ? (
            <p className="mt-2 mb-0 text-sm" role="status">
              <Link
                to="/settings"
                className="text-primary font-medium underline-offset-4 hover:underline"
              >
                Открыть полный курс в настройках
              </Link>
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="mt-6">
        {workspace.kind === 'ready' ? (
          <CourseMap
            course={workspace.course}
            continueStageId={actionTarget?.stageId}
            actionLessonId={actionTarget?.lessonId}
            actionKind={actionTarget?.kind}
          />
        ) : workspace.kind === 'coming_soon' ? (
          <p className="text-muted-foreground m-0 text-sm leading-relaxed">
            Этот стек скоро появится.
          </p>
        ) : (
          <p className="text-destructive m-0 text-sm leading-relaxed" role="alert">
            Курс не загружен. Проверьте backend (`GET /v1/courses/...`) и `VITE_CONTENT_API_URL`,
            затем обновите страницу.
          </p>
        )}
      </div>
    </div>
  );
}
