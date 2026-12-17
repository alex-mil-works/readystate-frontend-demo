import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';

import { APP_NAME, APP_TAGLINE } from '@/shared/config';
import { useWorkspacePrefsStore } from '@/shared/lib/store/workspace-prefs-store';
import { useDocumentTitle } from '@/shared/lib/use-document-title';
import { useWorkspacePrefsHydrated } from '@/shared/lib/use-workspace-prefs-hydrated';
import {
  AppBootSkeleton,
  AppBrandHeading,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/ui/kit';

import {
  DISCIPLINE_ROLES,
  firstAvailableStack,
  getRoleById,
  resolveRoleStack,
} from '@/entities/discipline';

import {
  RoleStackSelector,
  coursePathForRoleStack,
  resolveCourseWorkspace,
} from '@/features/select-role-stack';

function initialRoleStack(): { roleId: string; stackId: string } {
  const lastRoleId = useWorkspacePrefsStore.getState().lastRoleId;
  const lastStackId = useWorkspacePrefsStore.getState().lastStackId;
  if (lastRoleId && lastStackId) {
    const { role, stack } = resolveRoleStack(lastRoleId, lastStackId);
    if (stack.available) return { roleId: role.id, stackId: stack.id };
  }
  const role = DISCIPLINE_ROLES[0];
  return { roleId: role.id, stackId: firstAvailableStack(role).id };
}

/** Mini onboarding: intro → role → stack → course map (or back to the primary map). */
export function OnboardingPage() {
  useDocumentTitle('Старт');
  const navigate = useNavigate();
  const hydrated = useWorkspacePrefsHydrated();
  const setLastWorkspace = useWorkspacePrefsStore((s) => s.setLastWorkspace);
  const lastRoleId = useWorkspacePrefsStore((s) => s.lastRoleId);
  const lastStackId = useWorkspacePrefsStore((s) => s.lastStackId);
  const onboardingIntroSeen = useWorkspacePrefsStore((s) => s.onboardingIntroSeen);
  const setOnboardingIntroSeen = useWorkspacePrefsStore((s) => s.setOnboardingIntroSeen);
  const hasPrimary = Boolean(lastRoleId && lastStackId);
  const showIntro = hydrated && !hasPrimary && !onboardingIntroSeen;

  const initial = useMemo(() => initialRoleStack(), []);
  const [roleId, setRoleId] = useState(initial.roleId);
  const role = getRoleById(roleId) ?? DISCIPLINE_ROLES[0];
  const [stackId, setStackId] = useState(initial.stackId);

  const stack = useMemo(() => {
    const match = role.stacks.find((item) => item.id === stackId);
    return match?.available ? match : firstAvailableStack(role);
  }, [role, stackId]);

  const workspace = resolveCourseWorkspace(role.id, stack.id, stack);
  const canStart = workspace.kind === 'ready';

  const handleRoleSelect = (nextRoleId: string) => {
    setRoleId(nextRoleId);
    const nextRole = getRoleById(nextRoleId) ?? DISCIPLINE_ROLES[0];
    setStackId(firstAvailableStack(nextRole).id);
  };

  const handleStart = () => {
    if (workspace.kind !== 'ready') return;
    setLastWorkspace(role.id, stack.id);
    void navigate(coursePathForRoleStack(role.id, stack.id), { replace: true });
  };

  const handleGoToPrimaryMap = () => {
    if (!lastRoleId || !lastStackId) return;
    void navigate(coursePathForRoleStack(lastRoleId, lastStackId), { replace: true });
  };

  const dismissIntro = () => {
    setOnboardingIntroSeen(true);
  };

  if (!hydrated) {
    return <AppBootSkeleton />;
  }

  return (
    <div className="flex min-h-svh flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-lg">
        <AppBrandHeading size="lg" />

        {!showIntro ? (
          <>
            {hasPrimary ? (
              <p className="text-muted-foreground mt-3 mb-0 text-sm leading-relaxed">
                Основной курс уже выбран. Можно открыть его карту или начать другой — он станет
                основным.
              </p>
            ) : null}
            <div className={hasPrimary ? 'mt-6' : 'mt-8'}>
              <RoleStackSelector
                roles={DISCIPLINE_ROLES}
                selectedRole={role}
                selectedStack={stack}
                onRoleSelect={handleRoleSelect}
                onStackSelect={setStackId}
              />
            </div>
            <div className="mt-8 flex flex-wrap gap-2">
              <Button
                type="button"
                className="w-full sm:w-auto"
                disabled={!canStart}
                onClick={handleStart}
              >
                Начать
              </Button>
              {hasPrimary ? (
                <Button
                  type="button"
                  variant="outline"
                  className="w-full sm:w-auto"
                  onClick={handleGoToPrimaryMap}
                >
                  К основному курсу
                </Button>
              ) : null}
              {!canStart ? (
                <p className="text-muted-foreground mt-3 mb-0 w-full text-sm" role="status">
                  Этот стек пока недоступен.
                </p>
              ) : null}
            </div>
          </>
        ) : null}
      </div>

      <Dialog
        open={showIntro}
        onOpenChange={(open) => {
          if (!open) dismissIntro();
        }}
      >
        <DialogContent showCloseButton={false} className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-lg tracking-tight">
              {APP_NAME}
              <span className="text-muted-foreground font-normal"> · {APP_TAGLINE}</span>
            </DialogTitle>
            <DialogDescription className="text-muted-foreground pt-1 text-sm leading-relaxed">
              Тренажёр к техническому интервью: карта курса, уроки с теорией и задачами, повторение
              только уже пройденного материала.
            </DialogDescription>
          </DialogHeader>

          <div className="text-foreground space-y-3 text-sm leading-relaxed">
            <p className="m-0 font-medium">После выбора роли и стека</p>
            <ul className="text-muted-foreground m-0 list-disc space-y-1.5 pl-4">
              <li>карта этапов и уроков по выбранному стеку;</li>
              <li>прохождение с отметками прогресса на устройстве;</li>
              <li>сессии повторения по завершённым урокам и «теплоте» тем.</li>
            </ul>
          </div>

          <DialogFooter>
            <Button type="button" className="w-full sm:w-auto" onClick={dismissIntro}>
              К выбору курса
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
