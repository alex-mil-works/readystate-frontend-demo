import { MemoryRouter, Route, Routes } from 'react-router';

import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { APP_NAME, APP_TAGLINE, APP_TAGLINE_EN } from '@/shared/config';
import {
  getCompiledCourseByRoleStack,
  getCourseReviewPoolByRoleStack,
} from '@/shared/content/generated';
import { setDemoMode } from '@/shared/lib/access';
import { REVIEW_DAY_MS } from '@/shared/lib/engine';
import { useProgressStore } from '@/shared/lib/store/progress-store';
import { useUiPrefsStore } from '@/shared/lib/store/ui-prefs-store';
import { useWorkspacePrefsStore } from '@/shared/lib/store/workspace-prefs-store';

import { HomePage } from '@/pages/home';

import { AppChromeLayout } from '@/app/layouts/AppChromeLayout';

function renderHome(path = '/courses/frontend/react') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route element={<AppChromeLayout />}>
          <Route path="/courses/:roleId/:stackId" element={<HomePage />} />
        </Route>
        <Route path="/courses/:roleId/:stackId/review" element={<div>Review route</div>} />
        <Route path="/settings" element={<div>Settings route</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

function firstStageLessonIds(): string[] {
  const course = getCompiledCourseByRoleStack('frontend', 'react');
  const stage = course?.stages.find((item) => item.empty !== true);
  if (!stage) return [];
  return stage.groups.flatMap((group) => group.items.map((item) => item.id));
}

describe('HomePage', () => {
  beforeEach(() => {
    useUiPrefsStore.setState({
      stageExpanded: {},
    });
    useProgressStore.setState({ byCourseId: {}, hydrated: true });
    setDemoMode(true);
  });

  it('defaults to React Frontend workspace and expands the first stage only', async () => {
    renderHome();

    expect(screen.getByText(APP_NAME)).toBeInTheDocument();
    expect(screen.getByText(APP_TAGLINE)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('React Frontend');
    expect(screen.queryByText(APP_TAGLINE_EN)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Frontend' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'React' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('toolbar', { name: 'Представление карты' })).not.toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /ядро языка javascript/i })).toHaveAttribute(
        'aria-expanded',
        'true',
      );
    });
    expect(
      screen.getByRole('button', { name: /асинхронный javascript и среда браузера/i }),
    ).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.getByRole('link', { name: /значения и динамическая типизация/i }),
    ).toHaveAttribute('href', '/courses/frontend/react/lessons/L001-js-values-model');
    expect(screen.getByRole('button', { name: /настройки/i })).toHaveAttribute('href', '/settings');
    expect(screen.getByRole('button', { name: 'Angular' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Vue' })).toBeDisabled();
    expect(screen.queryByText('Скоро')).not.toBeInTheDocument();
    expect(screen.getByRole('complementary', { name: 'Повторение' })).toBeInTheDocument();
  });

  it('lets the learner collapse the focused stage', async () => {
    const user = userEvent.setup();
    renderHome();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /ядро языка javascript/i })).toHaveAttribute(
        'aria-expanded',
        'true',
      );
    });

    await user.click(screen.getByRole('button', { name: /ядро языка javascript/i }));
    expect(screen.getByRole('button', { name: /ядро языка javascript/i })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(
      screen.queryByRole('link', { name: /модель значений и динамическая типизация/i }),
    ).not.toBeInTheDocument();
  });

  it('expands the continue stage on entry', async () => {
    useProgressStore.setState({
      hydrated: true,
      byCourseId: {
        'frontend/react': {
          courseId: 'frontend/react',
          roleId: 'frontend',
          stackId: 'react',
          title: 'React Frontend',
          startedLessonIds: ['L017-js-promise-states'],
          completedLessonIds: [],
          lessonTimes: { 'L017-js-promise-states': { startedAt: 1 } },
          shownRecallKeys: [],
          recallItems: {},
          updatedAt: 1,
        },
      },
    });

    renderHome();

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /асинхронный javascript и среда браузера/i }),
      ).toHaveAttribute('aria-expanded', 'true');
    });
    expect(
      screen.getByRole('link', { name: /состояния промиса и цепочки then/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /ядро языка javascript/i })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });

  it('switches lessons when the role changes without updating primary', async () => {
    const user = userEvent.setup();
    useWorkspacePrefsStore.setState({ lastRoleId: 'frontend', lastStackId: 'react' });

    renderHome('/courses/frontend/react');

    await user.click(screen.getByRole('button', { name: 'QA Automation' }));

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('QA Automation (Java)');
    expect(screen.getByRole('button', { name: 'Java' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('link', { name: /модель значений/i })).not.toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('link', { name: /основы синтаксиса java/i })).toHaveAttribute(
        'href',
        '/courses/qa-automation/java/lessons/L001-java-syntax-primitives',
      );
    });
    expect(useWorkspacePrefsStore.getState().lastRoleId).toBe('frontend');
    expect(useWorkspacePrefsStore.getState().lastStackId).toBe('react');
  });

  it('shows invalid workspace for unknown role/stack', () => {
    renderHome('/courses/nope/missing');

    expect(screen.getByRole('heading', { name: 'Курс не найден' })).toBeInTheDocument();
    expect(screen.getByText(/nope\/missing/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'На главную' })).toHaveAttribute('href', '/');
  });

  it('keeps Повторение disabled until a lesson is fully completed', () => {
    renderHome();

    expect(screen.getByRole('button', { name: 'Повторение' })).toBeDisabled();
    expect(screen.getByText('Завершите первый урок')).toBeInTheDocument();
    expect(screen.getByText('Начать урок')).toBeInTheDocument();
  });

  it('enables Повторение when completed-lesson pool cards are due', async () => {
    const user = userEvent.setup();
    useProgressStore.setState({
      hydrated: true,
      byCourseId: {
        'frontend/react': {
          courseId: 'frontend/react',
          roleId: 'frontend',
          stackId: 'react',
          title: 'React Frontend',
          startedLessonIds: ['L001-js-values-model'],
          completedLessonIds: ['L001-js-values-model'],
          lessonTimes: {},
          shownRecallKeys: [],
          recallItems: {},
          updatedAt: Date.now(),
        },
      },
    });
    renderHome();

    const cta = screen.getByRole('button', { name: /Повторение \(\d+\)/ });
    expect(cta).toBeEnabled();
    await user.click(cta);
    expect(screen.getByText('Review route')).toBeInTheDocument();
  });

  it('disables Повторение when nothing is due', () => {
    const pool = getCourseReviewPoolByRoleStack('frontend', 'react');
    const future = Date.now() + REVIEW_DAY_MS;
    const recallItems = Object.fromEntries(
      pool.map((item) => {
        const key = item.contentUid ?? `${item.scope}:${item.id}`;
        return [key, { lastShownAt: 1, showCount: 1, dueAt: future }];
      }),
    );
    useProgressStore.setState({
      hydrated: true,
      byCourseId: {
        'frontend/react': {
          courseId: 'frontend/react',
          roleId: 'frontend',
          stackId: 'react',
          title: 'React Frontend',
          startedLessonIds: ['L001-js-values-model'],
          completedLessonIds: ['L001-js-values-model'],
          lessonTimes: {},
          shownRecallKeys: [],
          recallItems,
          updatedAt: Date.now(),
        },
      },
    });

    renderHome();

    expect(screen.getByRole('button', { name: 'Повторение' })).toBeDisabled();
    expect(screen.getByText(/Следующее повторение /)).toBeInTheDocument();
  });

  it('labels the in-progress continue tile', () => {
    useProgressStore.setState({
      hydrated: true,
      byCourseId: {
        'frontend/react': {
          courseId: 'frontend/react',
          roleId: 'frontend',
          stackId: 'react',
          title: 'React Frontend',
          startedLessonIds: ['L001-js-values-model'],
          completedLessonIds: [],
          lessonTimes: {
            'L001-js-values-model': { startedAt: 10 },
          },
          shownRecallKeys: [],
          recallItems: {},
          updatedAt: 20,
        },
      },
    });

    renderHome();

    expect(screen.getByText('Продолжить урок')).toBeInTheDocument();
  });

  it('assigns lesson DOM ids for continue scroll', async () => {
    renderHome();

    await waitFor(() => {
      expect(document.getElementById('lesson-L001-js-values-model')).toBeTruthy();
    });
  });

  it('links to Settings unlock after the demo first stage is completed', async () => {
    const user = userEvent.setup();
    const completedLessonIds = firstStageLessonIds();
    expect(completedLessonIds.length).toBeGreaterThan(0);

    useProgressStore.setState({
      hydrated: true,
      byCourseId: {
        'frontend/react': {
          courseId: 'frontend/react',
          roleId: 'frontend',
          stackId: 'react',
          title: 'React Frontend',
          startedLessonIds: completedLessonIds,
          completedLessonIds,
          lessonTimes: {},
          shownRecallKeys: [],
          recallItems: {},
          updatedAt: Date.now(),
        },
      },
    });

    renderHome();

    const unlock = screen.getByRole('link', { name: 'Открыть полный курс в настройках' });
    expect(unlock).toHaveAttribute('href', '/settings');
    await user.click(unlock);
    expect(screen.getByText('Settings route')).toBeInTheDocument();
  });

  it('hides the unlock nudge when not in demo mode', () => {
    setDemoMode(false);
    const completedLessonIds = firstStageLessonIds();
    useProgressStore.setState({
      hydrated: true,
      byCourseId: {
        'frontend/react': {
          courseId: 'frontend/react',
          roleId: 'frontend',
          stackId: 'react',
          title: 'React Frontend',
          startedLessonIds: completedLessonIds,
          completedLessonIds,
          lessonTimes: {},
          shownRecallKeys: [],
          recallItems: {},
          updatedAt: Date.now(),
        },
      },
    });

    renderHome();

    expect(
      screen.queryByRole('link', { name: 'Открыть полный курс в настройках' }),
    ).not.toBeInTheDocument();
  });
});
