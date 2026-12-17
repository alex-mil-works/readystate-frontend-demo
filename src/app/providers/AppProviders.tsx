import { RouterProvider } from 'react-router';

import { router } from '../router';
import { ContentBootstrap } from './ContentBootstrap';
import { ProgressHydration } from './ProgressHydration';
import { ThemeSync } from './ThemeSync';

/** Composition root: content load + theme + progress + React Router. */
export function AppProviders() {
  return (
    <>
      <ThemeSync />
      <ContentBootstrap>
        <ProgressHydration>
          <RouterProvider router={router} />
        </ProgressHydration>
      </ContentBootstrap>
    </>
  );
}
