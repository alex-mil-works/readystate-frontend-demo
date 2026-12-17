import { useEffect } from 'react';

import type { Activity } from '@/shared/lib/content';
import { displayChoices } from '@/shared/lib/engine';

/** Option ids in on-screen order for digit shortcuts (single-answer cards only). */
export function choiceOptionIds(activity: Activity | undefined): string[] {
  return displayChoices(activity).map((option) => option.id);
}

function isTypingTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT' || target.isContentEditable)
  );
}

/** Digits and arrows stay with the field or the order controls, not the session. */
export function shouldIgnoreSessionKey(target: EventTarget | null): boolean {
  return (
    isTypingTarget(target) ||
    (target instanceof Element &&
      target.closest('[data-activity-controls], [role="dialog"]') !== null)
  );
}

/** Arrow keys + optional digit choice selection for session players. */
export function useSessionKeyboard({
  onBack,
  onNext,
  optionIds = [],
  onChooseOption,
  enabled = true,
}: {
  onBack: () => void;
  onNext: () => void;
  optionIds?: string[];
  onChooseOption?: (optionId: string) => void;
  enabled?: boolean;
}) {
  useEffect(() => {
    if (!enabled) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        shouldIgnoreSessionKey(event.target)
      )
        return;

      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        onBack();
        return;
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        onNext();
        return;
      }

      if (!onChooseOption || optionIds.length === 0) return;
      if (event.repeat) return;
      const match = /^[1-9]$/.exec(event.key);
      if (!match) return;
      const optionId = optionIds[Number(match[0]) - 1];
      if (!optionId) return;
      event.preventDefault();
      onChooseOption(optionId);
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enabled, onBack, onChooseOption, onNext, optionIds]);
}
