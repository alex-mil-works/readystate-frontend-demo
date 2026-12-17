import { type Locator, type Page, expect, test } from '@playwright/test';

/** Synthetic touch pointer sequence against the capture handle (React pointer handlers). */
async function touchPointerDrag(
  page: Page,
  handle: Locator,
  dy: number,
  options?: { holdMs?: number; cancel?: boolean },
) {
  const box = await handle.boundingBox();
  if (!box) throw new Error('handle has no box');
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.evaluate(
    async ({ startX, startY, deltaY, holdMs, cancel }) => {
      const hit = document.elementFromPoint(startX, startY);
      const target = hit instanceof Element ? (hit.closest('button') ?? hit) : null;
      if (!(target instanceof HTMLElement)) throw new Error('no handle under point');
      const fire = (type: string, clientY: number, buttons = 1) => {
        target.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            pointerId: 1,
            pointerType: 'touch',
            clientX: startX,
            clientY,
            buttons,
            button: 0,
          }),
        );
      };
      fire('pointerdown', startY);
      const activated = startY + Math.sign(deltaY || 1) * 10;
      fire('pointermove', activated);
      fire('pointermove', startY + deltaY);
      if (holdMs > 0) await new Promise((resolve) => window.setTimeout(resolve, holdMs));
      if (cancel) {
        fire('pointercancel', startY + deltaY, 0);
        return;
      }
      fire('pointerup', startY + deltaY, 0);
    },
    {
      startX: x,
      startY: y,
      deltaY: dy,
      holdMs: options?.holdMs ?? 0,
      cancel: Boolean(options?.cancel),
    },
  );
}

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

/** Earn review eligibility by completing the real lesson, including the shuffled tasks. */
async function completeFirstLesson(page: Page) {
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const next = button('Далее');
  const check = async () => {
    await button('Проверить').click();
    await expect(page.getByRole('status')).toContainText('Верно');
    await next.click();
  };
  await page.goto('/courses/frontend/react');
  await firstLessonLink(page).click();
  for (let i = 0; i < 3; i++) await next.click();

  await page.getByRole('checkbox', { name: /draft.items.*qty = 2/ }).check();
  await page.getByRole('checkbox', { name: /draft.items.push/ }).check();
  await check();
  await page.getByRole('option', { name: '1 2', exact: true }).click();
  await next.click();
  await page.getByRole('textbox').fill('1');
  await check();

  const rows = page.getByRole('list', { name: 'Порядок' }).getByRole('listitem');
  const order = [
    'ссылаются на один объект',
    'получает новый объект',
    'нового объекта становится 2',
  ];
  for (const [target, text] of order.entries()) {
    let index = (await rows.allTextContents()).findIndex((row) => row.includes(text));
    expect(index).toBeGreaterThanOrEqual(target);
    while (index > target) {
      const handle = rows.nth(index).getByRole('button', { name: /Переместить/ });
      await handle.focus();
      await page.keyboard.press('ArrowUp');
      index -= 1;
    }
  }
  await check();
  await page.getByRole('option', { name: /одна ссылка на объект/ }).click();
  await next.click();
  for (const name of ['qty === 5', 'cart.qty === 3', 'copy === cart']) {
    await page.getByRole('checkbox', { name, exact: true }).check();
  }
  await check();
  await button('Показать образец и рубрику').click();
  await button('Ответил').click();
  await button('Завершить').click();
  await expect(page.getByRole('heading', { name: 'Урок пройден' })).toBeVisible();
  await expect(button('К повторению')).toBeVisible();
  await button('К курсу').click();
  await expect(page).toHaveURL(/\/courses\/frontend\/react\/?$/);
  await page.reload();
}

/** First lesson on the React map — confirms compiled demo JSON loaded. */
function firstLessonLink(page: Page) {
  return page.getByRole('link', { name: /значения и динамическая типизация/i });
}

// The published course can lag the player. Exercise each format through both real routes.
const gradedCards = [
  {
    kind: 'multi_select',
    prompt: 'Какие методы меняют массив?',
    options: [
      { id: 'push', text: 'push', correct: true },
      { id: 'sort', text: 'sort', correct: true },
      { id: 'slice', text: 'slice' },
    ],
  },
  {
    kind: 'ordering',
    prompt: 'Восстановите порядок вызовов.',
    items: [
      { id: 'a', text: 'createDraft()' },
      { id: 'b', text: 'saveDraft()' },
    ],
    answerIds: ['a', 'b'],
  },
  {
    kind: 'select_order',
    prompt: 'Соберите обновление из двух фрагментов.',
    items: [
      { id: 'a', text: 'const nextOrder = { ...currentOrder }' },
      { id: 'b', text: 'nextOrder.quantity = 5' },
      { id: 'c', text: 'currentOrder.quantity = 5' },
    ],
    answerIds: ['a', 'b'],
  },
  {
    kind: 'fix_code',
    prompt: 'Сохраните нулевой лимит.',
    code: 'const limit = settings.limit || 20',
    starter: '||',
    accepted: ['??'],
  },
] as const;

test.describe('ordering touch gestures', () => {
  test.use({ viewport: { width: 320, height: 480 }, hasTouch: true, isMobile: true });

  test('touch drag moves a row, cancel and short tap do not', async ({ page }) => {
    await seedLastWorkspace(page);
    await page.route('**/v1/courses/frontend/react', async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      const unit = json.course.stages[0].units[0];
      const lesson = unit.lessons[0];
      lesson.insights = lesson.insights.slice(0, 1);
      lesson.activities = [
        {
          id: 'task',
          kind: 'ordering',
          phase: 'practice',
          prompt: 'Расставьте шаги',
          explain: 'Порядок важен.',
          items: [
            { id: 'a', text: 'createDraft()' },
            { id: 'b', text: 'saveDraft()' },
            { id: 'c', text: 'publishDraft()' },
          ],
          answerIds: ['a', 'b', 'c'],
        },
      ];
      await route.fulfill({ response, json });
    });
    await page.goto('/courses/frontend/react');
    await firstLessonLink(page).click();
    await page.getByRole('button', { name: 'Далее', exact: true }).click();
    const list = page.getByRole('list', { name: 'Порядок' });
    const order = async () =>
      Promise.all(
        (await list.getByRole('button', { name: /Переместить:/ }).all()).map((node) =>
          node.getAttribute('aria-label'),
        ),
      );
    const handle = list.getByRole('button', { name: /Переместить/ }).first();
    const start = await order();
    await handle.click();
    expect(await order()).toEqual(start);
    await touchPointerDrag(page, handle, 140, { cancel: true });
    expect(await order()).toEqual(start);
    await touchPointerDrag(page, handle, 140);
    expect(await order()).not.toEqual(start);
  });

  test('touch hold at the bottom edge keeps scrolling the session', async ({ page }) => {
    await seedLastWorkspace(page);
    await page.route('**/v1/courses/frontend/react', async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      const unit = json.course.stages[0].units[0];
      const lesson = unit.lessons[0];
      lesson.insights = [
        {
          id: 'pad',
          kind: 'insight',
          title: 'Контекст',
          minutes: 1,
          markdown: Array.from(
            { length: 12 },
            (_, index) => `Абзац ${index + 1}. ${'текст '.repeat(24)}`,
          ).join('\n\n'),
        },
      ];
      lesson.activities = [
        {
          id: 'task',
          kind: 'ordering',
          phase: 'practice',
          prompt: 'Длинный список',
          explain: 'Прокрутка.',
          items: Array.from({ length: 10 }, (_, index) => ({
            id: `i${index}`,
            text: `Шаг ${index + 1}: ${'действие '.repeat(6)}`,
          })),
          answerIds: Array.from({ length: 10 }, (_, index) => `i${index}`),
        },
      ];
      await route.fulfill({ response, json });
    });
    await page.goto('/courses/frontend/react');
    await firstLessonLink(page).click();
    await page.getByRole('button', { name: 'Далее', exact: true }).click();
    const main = page.getByRole('main');
    await main.evaluate((node) => {
      node.scrollTop = 0;
    });
    const list = page.getByRole('list', { name: 'Порядок' });
    const handle = list.getByRole('button', { name: /Переместить/ }).first();
    const box = await handle.boundingBox();
    if (!box) throw new Error('handle has no box');
    const startX = box.x + box.width / 2;
    const startY = box.y + box.height / 2;
    await page.evaluate(
      ({ startX: x, startY: y }) => {
        const hit = document.elementFromPoint(x, y);
        const target = hit instanceof Element ? (hit.closest('button') ?? hit) : null;
        if (!(target instanceof HTMLElement)) throw new Error('no handle');
        const fire = (type: string, clientY: number, buttons = 1) => {
          target.dispatchEvent(
            new PointerEvent(type, {
              bubbles: true,
              cancelable: true,
              pointerId: 1,
              pointerType: 'touch',
              clientX: x,
              clientY,
              buttons,
              button: 0,
            }),
          );
        };
        fire('pointerdown', y);
        fire('pointermove', y + 10);
        fire('pointermove', window.innerHeight - 40);
        target.setAttribute('data-edge-scroll-handle', '');
      },
      { startX, startY },
    );
    await expect
      .poll(async () => main.evaluate((node) => node.scrollTop), { timeout: 3000 })
      .toBeGreaterThan(16);
    const first = await main.evaluate((node) => node.scrollTop);
    await page.waitForTimeout(500);
    const second = await main.evaluate((node) => node.scrollTop);
    expect(second).toBeGreaterThan(first);
    await page.evaluate(() => {
      const target = document.querySelector('[data-edge-scroll-handle]');
      if (!(target instanceof HTMLElement)) throw new Error('no handle');
      target.dispatchEvent(
        new PointerEvent('pointerup', {
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          pointerType: 'touch',
          clientX: window.innerWidth / 2,
          clientY: window.innerHeight - 40,
          buttons: 0,
          button: 0,
        }),
      );
    });
    await page.waitForTimeout(200);
    const afterHold = await main.evaluate((node) => node.scrollTop);
    await page.waitForTimeout(300);
    const afterIdle = await main.evaluate((node) => node.scrollTop);
    expect(afterIdle).toBe(afterHold);
  });
});

test.describe('graded activities', () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true });
  for (const card of gradedCards) {
    test(`${card.kind} in a lesson and review`, async ({ page }) => {
      await seedLastWorkspace(page);
      await page.route('**/v1/courses/frontend/react', async (route) => {
        const response = await route.fetch();
        const json = await response.json();
        const unit = json.course.stages[0].units[0];
        const lesson = unit.lessons[0];
        const activity = { ...card, id: 'task', phase: 'practice', explain: 'Разбор ответа' };
        lesson.insights = lesson.insights.slice(0, 1);
        lesson.activities = [activity];
        unit.pools.unit = [
          {
            ...activity,
            phase: 'revision',
            scope: 'unit',
            courseId: json.course.courseId,
            contentUid: 'test.recall',
            reinforces: [lesson.id],
          },
        ];
        await route.fulfill({ response, json });
      });
      await page.goto('/courses/frontend/react');
      await firstLessonLink(page).click();
      const button = (name: string) => page.getByRole('button', { name, exact: true });
      await button('Далее').click();
      for (const finish of ['Завершить', 'Готово']) {
        const check = button('Проверить');
        await expect(check).toBeVisible();
        await expect(button(finish)).toBeDisabled();
        await page.keyboard.press('1');
        await expect(page.getByRole('status')).toHaveCount(0);
        if (card.kind === 'multi_select') {
          const push = page.getByRole('checkbox', { name: 'push' });
          await push.check();
          if (finish === 'Завершить') {
            await button('Назад').click();
            await button('Далее').click();
            await expect(push).toBeChecked();
          }
          await page.getByRole('checkbox', { name: 'sort' }).check();
        } else if (card.kind === 'ordering') {
          await expect(check).toBeDisabled();
          const list = page.getByRole('list', { name: 'Порядок' });
          const order = async () =>
            Promise.all(
              (await list.getByRole('button', { name: /Переместить:/ }).all()).map((node) =>
                node.getAttribute('aria-label'),
              ),
            );
          const before = await order();
          const handle = list.getByRole('button', { name: /Переместить/ }).last();
          await handle.click();
          expect(await order()).toEqual(before);
          await handle.focus();
          await page.keyboard.press('ArrowLeft');
          expect(await order()).toEqual(before);
          const box = await handle.boundingBox();
          if (!box) throw new Error('ordering handle has no box');
          await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
          await page.mouse.down();
          await page.mouse.move(box.x + box.width / 2, box.y - 140, { steps: 12 });
          await page.mouse.up();
          expect(await order()).not.toEqual(before);
        } else if (card.kind === 'select_order') {
          const bank = page.getByRole('list', { name: 'Фрагменты' });
          const add = (text: string) =>
            bank
              .getByRole('listitem')
              .filter({ hasText: text })
              .getByRole('button', { name: 'Добавить' });
          await add('nextOrder.quantity').click();
          await add('const nextOrder').click();
          await expect(bank.getByRole('button', { name: 'Добавить' })).toBeDisabled();
          const chain = page.getByRole('list', { name: 'Цепочка' });
          const order = async () =>
            Promise.all(
              (await chain.getByRole('button', { name: /Переместить:/ }).all()).map((node) =>
                node.getAttribute('aria-label'),
              ),
            );
          const before = await order();
          const handle = chain.getByRole('button', { name: /Переместить/ }).last();
          await touchPointerDrag(page, handle, -120);
          expect(await order()).not.toEqual(before);
        } else {
          const field = page.getByRole('textbox');
          await field.fill('??');
          await field.press('ArrowLeft');
          await expect(field).toHaveValue('??');
        }
        await expect(button(finish)).toBeDisabled();
        const main = page.getByRole('main');
        expect(await main.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(
          true,
        );
        await check.click();
        await expect(page.getByRole('status')).toContainText('Верно');
        await expect(check).toHaveCount(0);
        await button(finish).click();
        if (finish === 'Завершить') await button('К повторению').click();
      }
      await expect(page.getByText('Повторение завершено')).toBeVisible();
      await button('К курсу').click();
      await expect(button('Повторение')).toBeDisabled();
    });
  }
});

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

  test('completes L001, opens review without answering, and keeps due count unchanged', async ({
    page,
  }) => {
    test.slow();
    await seedLastWorkspace(page);
    await completeFirstLesson(page);

    const review = page.getByRole('button', { name: /Повторение \(\d+\)/ });
    await expect(review).toBeVisible();
    const due = Number((await review.innerText()).match(/\d+/)?.[0]);
    expect(due).toBeGreaterThan(1);
    await review.click();

    await expect(page).toHaveURL(/\/courses\/frontend\/react\/review\/?$/);
    await expect(page.getByText('Повторение').first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Далее', exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Закрыть' }).click();
    await expect(page).toHaveURL(/\/courses\/frontend\/react\/?$/);
    // Opening without answering must not schedule the card.
    await expect(page.getByRole('complementary', { name: 'Повторение' })).toBeVisible();
    await expect(
      page.getByRole('button', { name: `Повторение (${due})`, exact: true }),
    ).toBeEnabled();
  });
});
