import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { resolveRoleStack } from '@/entities/discipline';

type WorkspacePrefsState = {
  lastRoleId: string | null;
  lastStackId: string | null;
  /** First-visit intro on /onboarding was dismissed. */
  onboardingIntroSeen: boolean;
  setLastWorkspace: (roleId: string, stackId: string) => void;
  clearLastWorkspace: () => void;
  setOnboardingIntroSeen: (seen?: boolean) => void;
};

const STORAGE_KEY = 'readystate-workspace-prefs';

/** Last chosen role/stack (survives refresh; used by `/` and Logo). */
export const useWorkspacePrefsStore = create<WorkspacePrefsState>()(
  persist(
    (set) => ({
      lastRoleId: null,
      lastStackId: null,
      onboardingIntroSeen: false,
      setLastWorkspace: (roleId, stackId) => {
        const { role, stack } = resolveRoleStack(roleId, stackId);
        if (!stack.available) return;
        set({ lastRoleId: role.id, lastStackId: stack.id });
      },
      clearLastWorkspace: () => set({ lastRoleId: null, lastStackId: null }),
      setOnboardingIntroSeen: (seen = true) => set({ onboardingIntroSeen: seen }),
    }),
    {
      name: STORAGE_KEY,
      partialize: (state) => ({
        lastRoleId: state.lastRoleId,
        lastStackId: state.lastStackId,
        onboardingIntroSeen: state.onboardingIntroSeen,
      }),
      merge: (persisted, current) => {
        const raw =
          persisted && typeof persisted === 'object'
            ? (persisted as {
                lastRoleId?: unknown;
                lastStackId?: unknown;
                onboardingIntroSeen?: unknown;
              })
            : undefined;
        const lastRoleId = typeof raw?.lastRoleId === 'string' ? raw.lastRoleId : null;
        const lastStackId = typeof raw?.lastStackId === 'string' ? raw.lastStackId : null;
        const onboardingIntroSeen = raw?.onboardingIntroSeen === true;
        if (!lastRoleId || !lastStackId) {
          return { ...current, lastRoleId: null, lastStackId: null, onboardingIntroSeen };
        }
        const { role, stack } = resolveRoleStack(lastRoleId, lastStackId);
        if (!stack.available) {
          return { ...current, lastRoleId: null, lastStackId: null, onboardingIntroSeen };
        }
        return {
          ...current,
          lastRoleId: role.id,
          lastStackId: stack.id,
          onboardingIntroSeen,
        };
      },
    },
  ),
);

/** Sync read after hydration — prefer store getters in React via hooks. */
export function getLastWorkspacePath(): { roleId: string; stackId: string } | null {
  const { lastRoleId, lastStackId } = useWorkspacePrefsStore.getState();
  if (!lastRoleId || !lastStackId) return null;
  const { role, stack } = resolveRoleStack(lastRoleId, lastStackId);
  if (!stack.available) return null;
  return { roleId: role.id, stackId: stack.id };
}
