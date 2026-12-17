import { CONTENT_API_URL } from '@/shared/config/content-source';
import { clearAccessToken, getAccessToken, setAccessToken, setDemoMode } from '@/shared/lib/access';

import { type DisciplineRole, replaceDisciplineRoles } from '@/entities/discipline';

import { type CourseContentBundle, replaceCompiledBundles } from './registry';

type DisciplinesResponse = {
  roles: DisciplineRole[];
};

type CourseResponse = {
  course: CourseContentBundle;
  demo?: boolean;
};

type UnlockResponse = {
  token: string;
  demo: false;
};

async function fetchJson<T>(path: string, init?: RequestInit): Promise<T> {
  const url = `${CONTENT_API_URL}${path}`;
  const headers = new Headers(init?.headers);
  headers.set('Accept', 'application/json');
  const token = getAccessToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const response = await fetch(url, { ...init, headers });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Content API ${response.status} ${path}: ${body || response.statusText}`);
  }
  return (await response.json()) as T;
}

/** Fetch disciplines + courses (demo-truncated unless unlocked). */
export async function loadRemoteContent(): Promise<void> {
  const disciplines = await fetchJson<DisciplinesResponse>('/v1/disciplines');
  replaceDisciplineRoles(disciplines.roles);

  const available = disciplines.roles.flatMap((role) =>
    role.stacks
      .filter((stack) => stack.available)
      .map((stack) => ({ roleId: role.id, stackId: stack.id })),
  );

  const payloads = await Promise.all(
    available.map(({ roleId, stackId }) =>
      fetchJson<CourseResponse>(`/v1/courses/${roleId}/${stackId}`),
    ),
  );

  replaceCompiledBundles(payloads.map((payload) => payload.course));
  setDemoMode(payloads.some((payload) => payload.demo !== false));
}

/** Exchange unlock code for a bearer token and reload curriculum. */
export async function unlockWithCode(code: string): Promise<void> {
  const trimmed = code.trim();
  if (!trimmed) throw new Error('Введите код');

  const result = await fetchJson<UnlockResponse>('/v1/access/unlock', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code: trimmed }),
  });

  setAccessToken(result.token);
  await loadRemoteContent();
}

/** Drop unlock token and reload the public demo slice. */
export async function lockAccess(): Promise<void> {
  clearAccessToken();
  await loadRemoteContent();
}
