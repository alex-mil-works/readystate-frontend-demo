/** Access token from BE unlock — unlocks full curriculum (not a site password). */

export const ACCESS_TOKEN_STORAGE_KEY = 'readystate-access-token';

type AccessListener = () => void;

const listeners = new Set<AccessListener>();

let demoMode = true;

function notify() {
  for (const listener of listeners) listener();
}

export function subscribeAccess(listener: AccessListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getAccessToken(): string | null {
  if (typeof localStorage === 'undefined') return null;
  return localStorage.getItem(ACCESS_TOKEN_STORAGE_KEY);
}

export function setAccessToken(token: string): void {
  localStorage.setItem(ACCESS_TOKEN_STORAGE_KEY, token);
  notify();
}

export function clearAccessToken(): void {
  localStorage.removeItem(ACCESS_TOKEN_STORAGE_KEY);
  notify();
}

/** Last known demo flag from content API (`demo: true` = first stage only). */
export function isDemoMode(): boolean {
  return demoMode;
}

export function setDemoMode(demo: boolean): void {
  if (demoMode === demo) return;
  demoMode = demo;
  notify();
}
