import { create } from 'zustand';
import { persist } from 'zustand/middleware';

type UiPrefsState = {
  /** `${courseId}:${stageId}` → expanded. Missing key = collapsed. */
  stageExpanded: Record<string, boolean>;
  setStageExpanded: (key: string, expanded: boolean) => void;
  patchStageExpanded: (patch: Record<string, boolean>) => void;
};

const UI_PREFS_STORAGE_KEY = 'readystate-ui-prefs';

/** Ephemeral UI prefs (stage expand state). */
export const useUiPrefsStore = create<UiPrefsState>()(
  persist(
    (set) => ({
      stageExpanded: {},
      setStageExpanded: (key, expanded) =>
        set((state) => ({
          stageExpanded: { ...state.stageExpanded, [key]: expanded },
        })),
      patchStageExpanded: (patch) =>
        set((state) => ({
          stageExpanded: { ...state.stageExpanded, ...patch },
        })),
    }),
    {
      name: UI_PREFS_STORAGE_KEY,
      partialize: (state) => ({
        stageExpanded: state.stageExpanded,
      }),
      merge: (persisted, current) => {
        const raw =
          persisted && typeof persisted === 'object'
            ? (persisted as { stageExpanded?: unknown })
            : undefined;
        const stageExpanded =
          raw?.stageExpanded && typeof raw.stageExpanded === 'object'
            ? (raw.stageExpanded as Record<string, boolean>)
            : current.stageExpanded;
        return {
          ...current,
          stageExpanded,
        };
      },
    },
  ),
);
