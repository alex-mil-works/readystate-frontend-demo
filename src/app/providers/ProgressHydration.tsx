import { type ReactNode, useEffect, useState } from 'react';

import { useProgressStore } from '@/shared/lib/store/progress-store';
import { AppBootSkeleton } from '@/shared/ui/kit';

/** Resolve legacy IDs against loaded content before route guards or lesson writes run. */
export function ProgressHydration({ children }: { children: ReactNode }) {
  const hydrate = useProgressStore((state) => state.hydrate);
  const hydrated = useProgressStore((state) => state.hydrated);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (hydrated) return;
    let active = true;
    void hydrate().catch(() => {
      if (active) setFailed(true);
    });
    return () => {
      active = false;
    };
  }, [hydrate, hydrated]);

  if (hydrated) return children;
  if (failed)
    return (
      <p role="alert">
        Не удалось прочитать локальный прогресс. Проверьте доступ к хранилищу браузера и обновите
        страницу.
      </p>
    );
  return <AppBootSkeleton />;
}
