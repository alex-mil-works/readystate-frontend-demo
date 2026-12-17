import { MemoryRouter, Route, Routes } from 'react-router';

import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useProgressStore } from '@/shared/lib/store/progress-store';

import { ReviewPage } from '@/pages/review';

const { demoPool } = vi.hoisted(() => ({
  demoPool: [
    {
      id: 'r1',
      kind: 'single_choice' as const,
      phase: 'revision' as const,
      prompt: 'Review card one?',
      options: [
        { id: 'a', text: 'Yes', correct: true as const },
        { id: 'b', text: 'No' },
      ],
      explain: 'Yes.',
      reinforces: ['L001-js-values-model'],
      scope: 'unit' as const,
      courseId: 'frontend/react',
      stageId: 'S01',
      unitId: 'U01',
      sourcePath: 'fixture',
      contentUid: 'uid-review-1',
    },
    {
      // Different pools can author the same local ID.
      id: 'r1',
      kind: 'single_choice' as const,
      phase: 'revision' as const,
      prompt: 'Review card two?',
      options: [
        { id: 'a', text: 'Alpha', correct: true as const },
        { id: 'b', text: 'Beta' },
      ],
      explain: 'Alpha.',
      reinforces: ['L001-js-values-model'],
      scope: 'unit' as const,
      courseId: 'frontend/react',
      stageId: 'S01',
      unitId: 'U02',
      sourcePath: 'fixture',
      contentUid: 'uid-review-2',
    },
    {
      id: 'r-retry',
      kind: 'single_choice' as const,
      phase: 'revision' as const,
      prompt: 'Review retry card?',
      options: [
        { id: 'a', text: 'Right', correct: true as const },
        { id: 'b', text: 'Wrong' },
        { id: 'c', text: 'Also wrong' },
      ],
      explain: 'Right.',
      reinforces: ['L001-js-values-model'],
      scope: 'unit' as const,
      courseId: 'frontend/react',
      stageId: 'S01',
      unitId: 'U03',
      sourcePath: 'fixture',
      contentUid: 'uid-review-retry',
    },
    {
      id: 'speak-1',
      kind: 'interview_phrasing' as const,
      phase: 'phrasing' as const,
      prompt: 'Speak about closures',
      sampleAnswer: 'A function remembers its outer scope.',
      rubric: 'Mention lexical scope.',
      reinforces: ['L001-js-values-model'],
      scope: 'unit' as const,
      courseId: 'frontend/react',
      stageId: 'S01',
      unitId: 'U01',
      sourcePath: 'fixture',
      contentUid: 'uid-review-speak',
    },
  ],
}));

vi.mock('@/shared/content/generated', () => ({
  getCourseReviewPoolByRoleStack: () => demoPool,
  getCompiledCourseByRoleStack: () => undefined,
  getCompiledCourse: () => undefined,
  listCompiledCourses: () => [],
}));

function renderReview(path = '/courses/frontend/react/review') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/courses/:roleId/:stackId/review" element={<ReviewPage />} />
        <Route path="/courses/:roleId/:stackId" element={<div>Map</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('ReviewPage', () => {
  beforeEach(() => {
    const future = Date.now() + 86_400_000;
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
          // Keep Speak / retry fixtures out of the default two-card session unless a test opts in.
          recallItems: {
            'uid-review-speak': { lastShownAt: 1, showCount: 1, dueAt: future },
            'uid-review-retry': { lastShownAt: 1, showCount: 1, dueAt: future },
          },
          updatedAt: Date.now(),
        },
      },
    });
  });

  it('plays a capped review session and returns to the map', async () => {
    const user = userEvent.setup();
    renderReview();

    expect(await screen.findByText(/Review card (one|two)\?/)).toBeInTheDocument();
    const firstPrompt = screen.getByText(/Review card (one|two)\?/).textContent ?? '';
    const firstIsOne = firstPrompt.includes('one');
    await user.click(screen.getByRole('option', { name: firstIsOne ? 'Yes' : 'Alpha' }));
    await user.click(screen.getByRole('button', { name: 'Далее' }));

    expect(
      await screen.findByText(firstIsOne ? /Review card two\?/ : /Review card one\?/),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Готово' })).toBeDisabled();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Назад' }));
    expect(screen.getByRole('option', { name: firstIsOne ? 'Yes' : 'Alpha' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await user.click(screen.getByRole('button', { name: 'Далее' }));
    await user.click(screen.getByRole('option', { name: firstIsOne ? 'Alpha' : 'Yes' }));
    await user.click(screen.getByRole('button', { name: 'Готово' }));

    expect(await screen.findByText('Повторение завершено')).toBeInTheDocument();
    expect(useProgressStore.getState().byCourseId['frontend/react']?.recallItems).toMatchObject({
      'uid-review-1': { showCount: 1 },
      'uid-review-2': { showCount: 1 },
    });
    await user.click(screen.getByRole('button', { name: 'К курсу' }));
    expect(screen.getByText('Map')).toBeInTheDocument();
  });

  it('selects a choice with digit keys', async () => {
    const user = userEvent.setup();
    renderReview();

    expect(await screen.findByText(/Review card (one|two)\?/)).toBeInTheDocument();
    await user.keyboard('1');
    expect(screen.getByRole('button', { name: 'Далее' })).toBeEnabled();
  });

  it('redirects to the map when the session is empty', async () => {
    const future = Date.now() + 86_400_000;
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
          recallItems: {
            'uid-review-1': { lastShownAt: 1, showCount: 1, dueAt: future },
            'uid-review-2': { lastShownAt: 1, showCount: 1, dueAt: future },
            'uid-review-speak': { lastShownAt: 1, showCount: 1, dueAt: future },
            'uid-review-retry': { lastShownAt: 1, showCount: 1, dueAt: future },
          },
          updatedAt: Date.now(),
        },
      },
    });

    renderReview();

    await waitFor(() => {
      expect(screen.getByText('Map')).toBeInTheDocument();
    });
  });

  it('redirects to the map when no lessons are completed yet', async () => {
    useProgressStore.setState({
      hydrated: true,
      byCourseId: {
        'frontend/react': {
          courseId: 'frontend/react',
          roleId: 'frontend',
          stackId: 'react',
          title: 'React Frontend',
          startedLessonIds: [],
          completedLessonIds: [],
          lessonTimes: {},
          shownRecallKeys: [],
          recallItems: {},
          updatedAt: Date.now(),
        },
      },
    });

    renderReview();

    await waitFor(() => {
      expect(screen.getByText('Map')).toBeInTheDocument();
    });
  });

  it('schedules a card once across soft miss, retry, and correct answer', async () => {
    const user = userEvent.setup();
    const future = Date.now() + 86_400_000;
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
          recallItems: {
            'uid-review-1': { lastShownAt: 1, showCount: 1, dueAt: future },
            'uid-review-2': { lastShownAt: 1, showCount: 1, dueAt: future },
            'uid-review-speak': { lastShownAt: 1, showCount: 1, dueAt: future },
          },
          updatedAt: Date.now(),
        },
      },
    });

    renderReview();
    expect(await screen.findByText('Review retry card?')).toBeInTheDocument();
    await user.click(screen.getByRole('option', { name: 'Wrong' }));
    expect(screen.getByRole('button', { name: 'Попробовать ещё' })).toBeInTheDocument();
    expect(useProgressStore.getState().byCourseId['frontend/react']?.recallItems).toMatchObject({
      'uid-review-retry': { showCount: 1 },
    });
    await user.click(screen.getByRole('button', { name: 'Попробовать ещё' }));
    await user.click(screen.getByRole('option', { name: 'Right' }));
    expect(screen.getByRole('status')).toHaveTextContent('Верно');
    expect(
      useProgressStore.getState().byCourseId['frontend/react']?.recallItems?.['uid-review-retry']
        ?.showCount,
    ).toBe(1);
  });

  it('keeps Speak due until the learner confirms «Ответил»', async () => {
    const user = userEvent.setup();
    const future = Date.now() + 86_400_000;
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
          recallItems: {
            'uid-review-1': { lastShownAt: 1, showCount: 1, dueAt: future },
            'uid-review-2': { lastShownAt: 1, showCount: 1, dueAt: future },
            'uid-review-retry': { lastShownAt: 1, showCount: 1, dueAt: future },
          },
          updatedAt: Date.now(),
        },
      },
    });

    renderReview();
    expect(await screen.findByText('Speak about closures')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Показать образец/ }));
    expect(
      useProgressStore.getState().byCourseId['frontend/react']?.recallItems?.['uid-review-speak'],
    ).toBeUndefined();
    await user.click(screen.getByRole('button', { name: 'Ответил' }));
    expect(
      useProgressStore.getState().byCourseId['frontend/react']?.recallItems?.['uid-review-speak'],
    ).toMatchObject({ showCount: 1 });
  });
});
