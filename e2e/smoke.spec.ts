import { type Page, expect, test } from '@playwright/test';

async function seedLastWorkspace(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem(
      'readystate-workspace-prefs',
      JSON.stringify({ state: { lastRoleId: 'frontend', lastStackId: 'react' }, version: 0 }),
    );
  });
}

async function clearWorkspace(page: Page) {
  await page.addInitScript(() => {
    localStorage.removeItem('readystate-workspace-prefs');
  });
}

/** Seed a completed first lesson so review has eligible pool cards. */
async function seedCompletedFirstLesson(page: Page) {
  await page.goto('/courses/frontend/react');
  await expect(firstLessonLink(page)).toBeVisible();

  await page.evaluate(() => {
    type IdbOpenRequest = {
      onerror: ((ev: unknown) => void) | null;
      onsuccess: ((ev: unknown) => void) | null;
      error: Error | null;
      result: {
        close: () => void;
        transaction: (
          storeNames: string[],
          mode: 'readonly' | 'readwrite',
        ) => {
          oncomplete: ((ev: unknown) => void) | null;
          onerror: ((ev: unknown) => void) | null;
          error: Error | null;
          objectStore: (name: string) => { put: (value: unknown) => void };
        };
      };
    };
    const idb = (globalThis as unknown as { indexedDB: { open: (name: string) => IdbOpenRequest } })
      .indexedDB;
    return new Promise<void>((resolve, reject) => {
      const request = idb.open('readystate-progress');
      request.onerror = () => reject(request.error ?? new Error('indexedDB open failed'));
      request.onsuccess = () => {
        const db = request.result;
        try {
          const tx = db.transaction(['courses', 'lessons'], 'readwrite');
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error ?? new Error('indexedDB write failed'));
          tx.objectStore('courses').put({
            courseId: 'frontend/react',
            roleId: 'frontend',
            stackId: 'react',
            title: 'React Frontend',
            updatedAt: Date.now(),
          });
          tx.objectStore('lessons').put({
            courseId: 'frontend/react',
            lessonId: 'L001-js-values-model',
            status: 'completed',
            startedAt: Date.now() - 1_000,
            completedAt: Date.now(),
          });
        } catch (error) {
          db.close();
          reject(error);
        }
      };
    });
  });

  await page.reload();
}

/** First lesson on the React map — confirms compiled demo JSON loaded. */
function firstLessonLink(page: Page) {
  return page.getByRole('link', { name: /модель значений и динамическая типизация/i });
}

test.describe('smoke', () => {
  test('home redirects to last workspace and shows course map', async ({ page }) => {
    await seedLastWorkspace(page);
    await page.goto('/');

    await expect(page).toHaveURL(/\/courses\/frontend\/react\/?$/);
    await expect(page.getByText('ReadyState')).toBeVisible();
    await expect(page.getByText('Знания, готовые к интервью')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toContainText('React Frontend');
    await expect(page.getByRole('complementary', { name: 'Повторение' })).toBeVisible();
    await expect(firstLessonLink(page)).toBeVisible();
  });

  test('onboarding opens the course map', async ({ page }) => {
    await clearWorkspace(page);
    await page.goto('/');

    await expect(page).toHaveURL(/\/onboarding\/?$/);
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('button', { name: 'К выбору курса' }).click();
    const start = page.getByRole('button', { name: 'Начать' });
    await expect(start).toBeEnabled();
    await start.click();
    await expect(page).toHaveURL(/\/courses\/frontend\/react\/?$/);
    await expect(firstLessonLink(page)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Далее' })).toHaveCount(0);
  });

  test('map and settings require onboarding', async ({ page }) => {
    await clearWorkspace(page);
    await page.goto('/courses/frontend/react');
    await expect(page).toHaveURL(/\/onboarding\/?$/);

    await page.goto('/settings');
    await expect(page).toHaveURL(/\/onboarding\/?$/);
  });

  test('opens a lesson from the map', async ({ page }) => {
    await seedLastWorkspace(page);
    await page.goto('/courses/frontend/react');

    const lesson = firstLessonLink(page);
    await expect(lesson).toBeVisible();
    await lesson.click();

    await expect(page).toHaveURL(/\/lessons\/L001-js-values-model/);
    await expect(page.getByRole('button', { name: 'Далее' })).toBeVisible();
  });

  test('unknown path shows soft 404 even without last workspace', async ({ page }) => {
    await clearWorkspace(page);
    await page.goto('/courses/react-frontend');

    await expect(page.getByRole('heading', { name: 'Страница не найдена' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'На главную' })).toHaveAttribute('href', '/');
    await expect(page.getByRole('button', { name: /настройки/i })).toHaveCount(0);
    await expect(page).not.toHaveURL(/\/onboarding/);
  });

  test('unknown path shows soft 404 with last workspace', async ({ page }) => {
    await seedLastWorkspace(page);
    await page.goto('/courses/react-frontend');

    await expect(page.getByRole('heading', { name: 'Страница не найдена' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'На главную' })).toHaveAttribute('href', '/');
    await expect(page.getByRole('button', { name: /настройки/i })).toHaveCount(0);
  });

  test('opens review from the map CTA and returns to the map', async ({ page }) => {
    await seedLastWorkspace(page);
    await seedCompletedFirstLesson(page);

    const review = page.getByRole('button', { name: /Повторение \(\d+\)/ });
    await expect(review).toBeVisible();
    await review.click();

    await expect(page).toHaveURL(/\/courses\/frontend\/react\/review\/?$/);
    await expect(page.getByText('Повторение').first()).toBeVisible();
    // One eligible card after L001 → «Готово»; multi-card sessions use «Далее».
    await expect(page.getByRole('button', { name: /^(Далее|Готово)$/ })).toBeVisible();

    await page.getByRole('button', { name: 'Закрыть' }).click();
    await expect(page).toHaveURL(/\/courses\/frontend\/react\/?$/);
    // Showing the only due card schedules it (1d) → CTA disabled, no count in the name.
    await expect(page.getByRole('complementary', { name: 'Повторение' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Повторение' })).toBeDisabled();
  });
});
