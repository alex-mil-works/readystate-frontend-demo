import { type ReactNode, useState } from 'react';

import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import type { Activity } from '@/shared/lib/content';
import {
  type AttemptDraft,
  type CardAttempt,
  type SubmittedAttempt,
  applyCheck,
  applySingleSelection,
  confirmSpeak,
  retryAfterSoftWrong,
  revealAfterSoftWrong,
  withDraft,
} from '@/shared/lib/engine';

import { ActivityStep } from '@/pages/lesson/ui/ActivityStep';

function Harness({ activity, footer }: { activity: Activity; footer?: ReactNode }) {
  const [attempt, setAttempt] = useState<CardAttempt>();
  const [sampleOpen, setSampleOpen] = useState(false);
  const [phrasingDraft, setPhrasingDraft] = useState('');

  const patch = (update: (map: Record<string, CardAttempt>) => Record<string, CardAttempt>) => {
    setAttempt((current) => {
      const next = update(current ? { card: current } : {});
      return next.card;
    });
  };

  return (
    <div>
      <ActivityStep
        activity={activity}
        attempt={attempt}
        phrasingDraft={phrasingDraft}
        sampleOpen={sampleOpen}
        onSelect={(optionId) =>
          patch((map) => applySingleSelection(map, 'card', activity, optionId))
        }
        onDraft={(draft: AttemptDraft) => patch((map) => withDraft(map, 'card', draft))}
        onSubmit={(draft: AttemptDraft, submitted: SubmittedAttempt) =>
          patch((map) => applyCheck(map, 'card', activity, draft, submitted))
        }
        onRetry={() => patch((map) => retryAfterSoftWrong(map, 'card'))}
        onReveal={() => patch((map) => revealAfterSoftWrong(map, 'card'))}
        onPhrasingDraft={setPhrasingDraft}
        onRevealSample={() => setSampleOpen(true)}
        onConfirmSpeak={() => patch((map) => confirmSpeak(map, 'card'))}
      />
      {footer}
    </div>
  );
}

const fixCode: Activity = {
  id: 'f',
  kind: 'fix_code',
  phase: 'practice',
  prompt: 'Сохраните ноль',
  code: 'const limit = zero || 20',
  starter: '||',
  accepted: ['??'],
  hint: 'Подумайте, считается ли `0` отсутствующим значением.',
  explain: 'Ноль ложен для ||.',
};

describe('activity formats', () => {
  it('checks a multi-select set and reports what was missed', async () => {
    const user = userEvent.setup();
    render(
      <Harness
        activity={{
          id: 'm',
          kind: 'multi_select',
          phase: 'practice',
          prompt: 'Какие операции изменят корзину?',
          options: [
            { id: 'push', text: 'cart.push', correct: true },
            { id: 'sort', text: 'cart.sort', correct: true },
            { id: 'copy', text: 'копия через spread' },
          ],
          explain: 'push и sort пишут в тот же объект.',
        }}
      />,
    );

    const push = screen.getByRole('checkbox', { name: /cart.push/i });
    await user.click(push);
    expect(push).toBeChecked();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: /копия/ }));
    await user.click(screen.getByRole('button', { name: 'Проверить' }));

    expect(screen.getByRole('button', { name: 'Попробовать ещё' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Есть и лишние, и пропущенные варианты.');
    expect(screen.queryByText(/Пропущено: cart.sort/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Посмотреть разбор' }));
    expect(screen.getByText(/Пропущено: cart.sort/)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Лишнее: копия через spread');
    expect(screen.getByText(/тот же объект/)).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: /cart.push/i })).toBeDisabled();
    expect(screen.getByText('пропущено')).toBeInTheDocument();
    expect(screen.getByText('лишнее')).toBeInTheDocument();
    expect(screen.getByText('верно')).toBeInTheDocument();
  });

  it('shows a soft hint on the first miss and the typed vs accepted pair after reveal', async () => {
    const user = userEvent.setup();
    render(<Harness activity={fixCode} />);

    const field = screen.getByRole('textbox');
    await user.clear(field);
    expect(screen.getByRole('button', { name: 'Проверить' })).toBeDisabled();
    await user.type(field, '&&');
    expect(screen.queryByText('??')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Проверить' }));
    expect(screen.getByRole('status')).toHaveTextContent(
      'Подумайте, считается ли 0 отсутствующим значением.',
    );
    expect(screen.getByText('0', { selector: 'code' })).toBeInTheDocument();
    expect(screen.queryByText('??')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Посмотреть разбор' }));
    expect(screen.getByRole('status')).toHaveTextContent('&&');
    expect(screen.getByRole('status')).toHaveTextContent('??');
    expect(field).toBeDisabled();
  });

  it('retries after the first miss and accepts a corrected answer', async () => {
    const user = userEvent.setup();
    render(<Harness activity={fixCode} />);

    const field = screen.getByRole('textbox');
    await user.clear(field);
    await user.type(field, '&&');
    await user.click(screen.getByRole('button', { name: 'Проверить' }));
    await user.click(screen.getByRole('button', { name: 'Попробовать ещё' }));
    await user.clear(field);
    await user.type(field, '??');
    await user.click(screen.getByRole('button', { name: 'Проверить' }));
    expect(screen.getByRole('status')).toHaveTextContent('Верно');
    expect(field).toBeDisabled();
  });

  it('locks after a second miss and shows the full answer', async () => {
    const user = userEvent.setup();
    render(<Harness activity={fixCode} />);

    const field = screen.getByRole('textbox');
    await user.clear(field);
    await user.type(field, '&&');
    await user.click(screen.getByRole('button', { name: 'Проверить' }));
    await user.click(screen.getByRole('button', { name: 'Попробовать ещё' }));
    await user.clear(field);
    await user.type(field, '==');
    await user.click(screen.getByRole('button', { name: 'Проверить' }));
    expect(screen.getByRole('status')).toHaveTextContent('Неверно');
    expect(screen.getByRole('status')).toHaveTextContent('??');
    expect(screen.queryByRole('button', { name: 'Попробовать ещё' })).not.toBeInTheDocument();
    expect(field).toBeDisabled();
  });

  it('keeps Check disabled until the buggy starter is edited', async () => {
    const user = userEvent.setup();
    render(<Harness activity={fixCode} />);
    expect(screen.getByRole('button', { name: 'Проверить' })).toBeDisabled();
    const field = screen.getByRole('textbox');
    await user.clear(field);
    await user.type(field, '&&');
    expect(screen.getByRole('button', { name: 'Проверить' })).toBeEnabled();
  });

  it('does not resubmit when Enter is pressed on «Попробовать ещё»', async () => {
    const user = userEvent.setup();
    render(<Harness activity={fixCode} />);

    const field = screen.getByRole('textbox');
    await user.clear(field);
    await user.type(field, '&&');
    await user.click(screen.getByRole('button', { name: 'Проверить' }));
    const retry = screen.getByRole('button', { name: 'Попробовать ещё' });
    retry.focus();
    await user.keyboard('{Enter}');
    expect(screen.queryByRole('button', { name: 'Попробовать ещё' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Проверить' })).toBeEnabled();
    expect(screen.queryByText('??')).not.toBeInTheDocument();
    expect(field).not.toBeDisabled();
  });

  it('does not submit when Enter is pressed on a chrome button', async () => {
    const user = userEvent.setup();
    render(<Harness activity={fixCode} footer={<button type="button">Закрыть</button>} />);

    const field = screen.getByRole('textbox');
    await user.clear(field);
    await user.type(field, '&&');
    screen.getByRole('button', { name: 'Закрыть' }).focus();
    await user.keyboard('{Enter}');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Проверить' })).toBeEnabled();
  });

  it('uses Ctrl/Cmd+Enter to check multiline fix_code and leaves plain Enter alone', async () => {
    const user = userEvent.setup();
    render(
      <Harness
        activity={{
          ...fixCode,
          starter: 'a\nb',
          accepted: ['a\nc'],
          input: 'multiline',
          hint: undefined,
        }}
      />,
    );

    const field = screen.getByRole('textbox');
    await user.clear(field);
    await user.type(field, 'wrong');
    await user.keyboard('{Enter}');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    await user.keyboard('{Control>}{Enter}{/Control}');
    expect(screen.getByRole('status')).toHaveTextContent('Неверно');
  });

  it('allows replacing a fragment at the size limit and explains an incorrect sequence', async () => {
    const user = userEvent.setup();
    render(
      <Harness
        activity={{
          id: 's',
          kind: 'select_order',
          phase: 'practice',
          prompt: 'Соберите обновление',
          items: [
            { id: 'copy', text: 'скопировать заказ' },
            { id: 'qty', text: 'записать количество' },
            { id: 'mutate', text: 'изменить исходный заказ' },
          ],
          answerIds: ['copy', 'qty'],
          explain: 'Предыдущий заказ остаётся.',
        }}
      />,
    );

    expect(screen.getByRole('button', { name: 'Проверить' })).toBeDisabled();
    const bank = within(screen.getByRole('list', { name: 'Фрагменты' }));
    const add = (text: string) => bank.getByRole('button', { name: 'Добавить', description: text });
    await user.click(add('записать количество'));
    expect(screen.getByText(/В цепочке 1 из 2/)).toBeInTheDocument();
    await user.click(add('изменить исходный заказ'));
    expect(add('скопировать заказ')).toBeDisabled();
    await user.click(
      screen.getByRole('button', { name: 'Убрать', description: 'изменить исходный заказ' }),
    );
    await user.click(add('скопировать заказ'));
    await user.click(screen.getByRole('button', { name: 'Проверить' }));
    const result = screen.getByRole('status');
    expect(result).toHaveTextContent(
      'Фрагменты подобраны верно. Проверьте порядок начиная с пункта',
    );
    expect(screen.getByRole('button', { name: 'Попробовать ещё' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Посмотреть разбор' }));
    expect(
      within(screen.getByRole('status'))
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['скопировать заказ', 'записать количество']);
  });

  it('keeps an unsolved ordering editable until the first move and shows the first error', async () => {
    const user = userEvent.setup();
    render(
      <Harness
        activity={{
          id: 'order',
          kind: 'ordering',
          phase: 'revision',
          prompt: 'Расставьте шаги',
          items: [
            { id: 'a', text: 'Открыть' },
            { id: 'b', text: 'Сохранить' },
          ],
          answerIds: ['a', 'b'],
          explain: 'Сначала откройте файл.',
        }}
      />,
    );
    const check = screen.getByRole('button', { name: 'Проверить' });
    expect(check).toBeDisabled();
    const open = screen.getByRole('button', { name: /Переместить: Открыть/ });
    expect(
      screen
        .getAllByRole('button', { name: /Переместить:/ })
        .map((node) => node.getAttribute('aria-label') ?? '')
        .join('|'),
    ).toMatch(/Сохранить.*Открыть/);
    await user.click(open);
    expect(check).toBeDisabled();
    open.focus();
    await user.keyboard('{ArrowUp}');
    expect(check).toBeEnabled();
    expect(screen.getAllByRole('button', { name: /Переместить:/ })[0]).toHaveAccessibleName(
      /Открыть/,
    );
    await user.keyboard('{ArrowDown}');
    await user.click(check);
    expect(screen.getByRole('status')).toHaveTextContent(
      'Проверьте последовательность начиная с пункта 1',
    );
    expect(screen.getByRole('button', { name: 'Попробовать ещё' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Посмотреть разбор' }));
    expect(screen.getByRole('status')).toHaveTextContent('Первое расхождение — пункт 1');
    expect(screen.getByRole('button', { name: /Переместить: Открыть/ })).toBeDisabled();
  });

  it('requires Speak confirmation after opening the sample', async () => {
    const user = userEvent.setup();
    render(
      <Harness
        activity={{
          id: 'speak',
          kind: 'interview_phrasing',
          phase: 'phrasing',
          prompt: 'Объясните замыкание',
          sampleAnswer: 'Функция помнит внешнюю область.',
          rubric: 'Упомяните область видимости.',
        }}
      />,
    );

    expect(screen.queryByRole('button', { name: 'Ответил' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Показать образец/ }));
    expect(screen.getByText(/Функция помнит/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ответил' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ответил' }));
    expect(screen.getByText('Ответ зафиксирован')).toBeInTheDocument();
  });
});
