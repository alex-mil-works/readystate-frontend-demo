import { useEffect, useId, useMemo, useRef, useState } from 'react';

import DragDropVerticalIcon from '@hugeicons/core-free-icons/DragDropVerticalIcon';

import type { Activity, ChoiceOption } from '@/shared/lib/content';
import {
  type AttemptDraft,
  type CardAttempt,
  type GradeResult,
  type SubmittedAttempt,
  canSubmitAttempt,
  displayChoices,
  displayMultiOptions,
  fixCodeInputMode,
  gradeAttempt,
  isAttemptLocked,
  normalizeTextAnswer,
  submissionFromDraft,
  visibleDraft,
} from '@/shared/lib/engine';
import { Badge, Button, Icon, Textarea } from '@/shared/ui/kit';

import { LessonMarkdown } from './LessonMarkdown';

/** Step role pills: Solve / Recall / Speak. */
const PHASE_BADGE: Record<Activity['phase'], string> = {
  practice: 'Solve',
  revision: 'Recall',
  phrasing: 'Speak',
};

function optionClass(answered: boolean, selected: boolean, correct: boolean): string {
  if (!answered && selected) {
    return 'border-primary bg-primary/10 text-foreground';
  }
  if (answered && selected && correct) {
    return 'border-success bg-success/15 text-foreground';
  }
  if (answered && selected && !correct) {
    return 'border-destructive bg-destructive/15 text-foreground';
  }
  if (answered && !selected && correct) {
    return 'border-success/70 bg-success/10 text-foreground';
  }
  return 'border-border bg-input/30 text-foreground hover:bg-input/50';
}

function choiceMark(locked: boolean, selected: boolean, correct: boolean): string | null {
  if (!locked) return null;
  if (selected && correct) return 'верно';
  if (selected && !correct) return 'неверно';
  if (!selected && correct) return 'правильный';
  return null;
}

function multiMark(locked: boolean, selected: boolean, correct: boolean): string | null {
  if (!locked) return null;
  if (selected && correct) return 'верно';
  if (selected && !correct) return 'лишнее';
  if (!selected && correct) return 'пропущено';
  return null;
}

function ChoiceList({
  options,
  selectedId,
  wrongId,
  locked,
  onSelect,
}: {
  options: ChoiceOption[];
  selectedId?: string;
  /** Soft first miss — show as wrong without locking the list. */
  wrongId?: string;
  locked: boolean;
  onSelect: (optionId: string) => void;
}) {
  const markPrefix = useId();
  return (
    <div className="mt-4 flex flex-col gap-2" role="listbox" aria-label="Варианты ответа">
      {options.map((option) => {
        const selected = option.id === selectedId || option.id === wrongId;
        const showResult = locked || option.id === wrongId;
        const correct = locked ? option.correct === true : false;
        const asWrong = option.id === wrongId && !locked;
        const mark = asWrong ? 'неверно' : choiceMark(locked, selected && locked, correct);
        const markId = mark ? `${markPrefix}-${option.id}` : undefined;
        return (
          <div key={option.id} className="contents">
            <button
              type="button"
              role="option"
              aria-selected={selected}
              aria-describedby={markId}
              disabled={locked}
              className={`rounded-xl border px-3 py-2.5 text-left text-sm leading-relaxed transition-colors ${
                asWrong
                  ? optionClass(true, true, false)
                  : optionClass(showResult && locked, selected && locked, correct)
              }`}
              onClick={() => onSelect(option.id)}
            >
              <span className="flex items-start justify-between gap-3">
                <LessonMarkdown compact>{option.text}</LessonMarkdown>
                {mark ? (
                  <span
                    aria-hidden="true"
                    className="text-muted-foreground shrink-0 text-xs font-medium tracking-wide uppercase"
                  >
                    {mark}
                  </span>
                ) : null}
              </span>
            </button>
            {mark ? (
              <span id={markId} className="sr-only">
                {`Статус: ${mark}`}
              </span>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function moveId(ids: readonly string[], id: string, direction: -1 | 1): string[] {
  const index = ids.indexOf(id);
  const next = index + direction;
  if (index < 0 || next < 0 || next >= ids.length) return [...ids];
  const copy = [...ids];
  const swapped = copy[next];
  if (swapped === undefined) return copy;
  copy[next] = id;
  copy[index] = swapped;
  return copy;
}

function reorderIds(ids: readonly string[], from: number, to: number): string[] {
  if (from === to || from < 0 || to < 0 || to >= ids.length) return [...ids];
  const next = [...ids];
  const [item] = next.splice(from, 1);
  if (item === undefined) return [...ids];
  next.splice(to, 0, item);
  return next;
}

const DRAG_SLOP_PX = 8;

/** Row whose midpoint is closest to the pointer. A point inside a row stays on that row. */
function dropIndexFromPoint(list: HTMLOListElement, clientY: number): number {
  const rows = [...list.querySelectorAll<HTMLElement>(':scope > [data-order-row]')];
  if (rows.length === 0) return 0;
  let closest = 0;
  let best = Number.POSITIVE_INFINITY;
  rows.forEach((row, index) => {
    const rect = row.getBoundingClientRect();
    if (clientY >= rect.top && clientY <= rect.bottom) {
      closest = index;
      best = -1;
      return;
    }
    if (best < 0) return;
    const distance = Math.abs(clientY - (rect.top + rect.height / 2));
    if (distance < best) {
      best = distance;
      closest = index;
    }
  });
  return closest;
}

function findScrollParent(anchor: HTMLElement): HTMLElement | null {
  let node: HTMLElement | null = anchor.parentElement;
  while (node) {
    const overflow = getComputedStyle(node).overflowY;
    if (
      (overflow === 'auto' || overflow === 'scroll') &&
      node.scrollHeight > node.clientHeight + 1
    ) {
      return node;
    }
    node = node.parentElement;
  }
  return null;
}

/** Scroll while the pointer stays in the edge band of the scrollport (footer-safe). */
function scrollTowardEdge(anchor: HTMLElement, clientY: number): boolean {
  const scroller = findScrollParent(anchor);
  const edge = 56;
  const step = 18;
  if (scroller) {
    const rect = scroller.getBoundingClientRect();
    const footerReserve = 96;
    const bottomLimit = Math.min(rect.bottom, window.innerHeight - footerReserve);
    const before = scroller.scrollTop;
    if (clientY < rect.top + edge) scroller.scrollTop -= step;
    else if (clientY > bottomLimit - edge) scroller.scrollTop += step;
    else return false;
    return scroller.scrollTop !== before;
  }
  const before = window.scrollY;
  if (clientY < edge) window.scrollBy(0, -step);
  else if (clientY > window.innerHeight - edge) window.scrollBy(0, step);
  else return false;
  return window.scrollY !== before;
}

function GradeNotes({
  activity,
  grade,
  full,
  submitted,
}: {
  activity: Activity;
  grade: GradeResult;
  /** Soft first miss: character of the error only, no answer key. */
  full: boolean;
  submitted?: SubmittedAttempt;
}) {
  if (grade.correct) return null;
  if (activity.kind === 'fix_code') {
    if (!full) {
      return (
        <div className="mb-3 text-sm">
          <LessonMarkdown compact>
            {activity.hint ?? 'Ответ не совпал с образцом. Проверьте ввод и попробуйте ещё раз.'}
          </LessonMarkdown>
        </div>
      );
    }
    const typed = submitted?.kind === 'text' ? normalizeTextAnswer(submitted.value) : '';
    return (
      <div className="mb-3 space-y-2 text-sm">
        {typed ? (
          <div>
            <p className="text-muted-foreground mb-1 text-xs font-medium tracking-wide uppercase">
              Ваш ответ
            </p>
            <pre className="bg-muted overflow-x-auto rounded-lg p-2">
              <code>{typed}</code>
            </pre>
          </div>
        ) : null}
        <div>
          <p className="text-muted-foreground mb-1 text-xs font-medium tracking-wide uppercase">
            {activity.check === 'code_fragment'
              ? 'Пример решения'
              : activity.accepted.length === 1
                ? 'Правильный ответ'
                : 'Один из верных ответов'}
          </p>
          <pre className="bg-muted overflow-x-auto rounded-lg p-2">
            <code>{activity.accepted[0]}</code>
          </pre>
        </div>
      </div>
    );
  }
  if (grade.kind === 'multi') {
    if (!full) {
      const onlyMissed = grade.missed.length > 0 && grade.extra.length === 0;
      const onlyExtra = grade.extra.length > 0 && grade.missed.length === 0;
      const message = onlyMissed
        ? 'Вы выбрали не все подходящие варианты.'
        : onlyExtra
          ? 'Среди выбранных вариантов есть лишние.'
          : 'Есть и лишние, и пропущенные варианты.';
      return <p className="mb-3 text-sm">{message}</p>;
    }
    return (
      <div className="mb-3 space-y-1">
        {grade.extra.map((option) => (
          <LessonMarkdown key={option.id} compact>{`Лишнее: ${option.text}`}</LessonMarkdown>
        ))}
        {grade.missed.map((option) => (
          <LessonMarkdown key={option.id} compact>{`Пропущено: ${option.text}`}</LessonMarkdown>
        ))}
      </div>
    );
  }
  if (activity.kind === 'ordering' || activity.kind === 'select_order') {
    const textById = new Map(activity.items.map((item) => [item.id, item.text]));
    return (
      <div className="mb-3 text-sm">
        {grade.kind === 'order' && (
          <p>
            {full
              ? `Первое расхождение — пункт ${grade.firstMismatchIndex + 1}.`
              : `Проверьте последовательность начиная с пункта ${grade.firstMismatchIndex + 1}.`}
          </p>
        )}
        {grade.kind === 'select' && (
          <p>
            {grade.misplaced
              ? `Фрагменты подобраны верно. Проверьте порядок начиная с пункта ${(grade.firstMismatchIndex ?? 0) + 1}.`
              : grade.extra && grade.missing
                ? 'В цепочке есть лишние фрагменты и пропущены нужные.'
                : grade.extra
                  ? 'В цепочке есть лишние фрагменты.'
                  : 'В цепочке пропущены нужные фрагменты.'}
          </p>
        )}
        {full ? (
          <>
            <p className="mt-2 font-medium">Правильный порядок</p>
            <ol className="list-decimal space-y-1 pl-5">
              {activity.answerIds.map((id) => (
                <li key={id}>
                  <LessonMarkdown compact>{textById.get(id) ?? id}</LessonMarkdown>
                </li>
              ))}
            </ol>
          </>
        ) : null}
      </div>
    );
  }
  if (!full && grade.kind === 'single') {
    return <p className="mb-3 text-sm">Этот вариант неверный. Выберите другой.</p>;
  }
  return null;
}

function shouldIgnoreEnterSubmit(target: EventTarget | null): boolean {
  return (
    target instanceof Element &&
    target.closest(
      'button, a[href], [role="button"], [role="menuitem"], [role="dialog"], [role="link"]',
    ) !== null
  );
}

function CheckButton({
  draft,
  activity,
  onSubmit,
}: {
  draft: AttemptDraft;
  activity: Activity;
  onSubmit: (draft: AttemptDraft, submitted: SubmittedAttempt) => void;
}) {
  const ready = canSubmitAttempt(activity, draft);
  return (
    <Button
      type="button"
      className="mt-4"
      disabled={!ready}
      onClick={() => {
        const submitted = submissionFromDraft(activity, draft);
        if (!submitted) return;
        onSubmit(draft, submitted);
      }}
    >
      Проверить
    </Button>
  );
}

function MultiSelectTask({
  activity,
  draft,
  locked,
  onDraft,
}: {
  activity: Extract<Activity, { kind: 'multi_select' }>;
  draft: AttemptDraft;
  locked: boolean;
  onDraft: (draft: AttemptDraft) => void;
}) {
  const options = useMemo(() => displayMultiOptions(activity), [activity]);
  const chosen = new Set(draft.multiIds);
  const markPrefix = useId();

  return (
    <div
      className="mt-4 flex flex-col gap-2"
      role="group"
      aria-label="Варианты ответа"
      data-activity-controls=""
    >
      {options.map((option) => {
        const selected = chosen.has(option.id);
        const correct = option.correct === true;
        const mark = multiMark(locked, selected, correct);
        const markId = mark ? `${markPrefix}-${option.id}` : undefined;
        return (
          <div key={option.id} className="contents">
            <label
              className={`flex items-start gap-3 rounded-xl border px-3 py-2.5 text-sm leading-relaxed transition-colors has-enabled:cursor-pointer ${optionClass(locked, selected, correct)}`}
            >
              <input
                type="checkbox"
                className="accent-primary mt-1 size-4 shrink-0"
                checked={selected}
                disabled={locked}
                aria-describedby={markId}
                onChange={() => {
                  const multiIds = selected
                    ? draft.multiIds.filter((id) => id !== option.id)
                    : [...draft.multiIds, option.id];
                  onDraft({ ...draft, multiIds });
                }}
              />
              <span className="flex min-w-0 flex-1 items-start justify-between gap-3">
                <LessonMarkdown compact>{option.text}</LessonMarkdown>
                {mark ? (
                  <span
                    aria-hidden="true"
                    className="text-muted-foreground shrink-0 text-xs font-medium tracking-wide uppercase"
                  >
                    {mark}
                  </span>
                ) : null}
              </span>
            </label>
            {mark ? (
              <span id={markId} className="sr-only">
                {`Статус: ${mark}`}
              </span>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function OrderRows({
  ids,
  textById,
  locked,
  onReorder,
  onRemove,
}: {
  ids: readonly string[];
  textById: Map<string, string>;
  locked: boolean;
  onReorder: (ids: string[]) => void;
  onRemove?: (id: string) => void;
}) {
  const rowPrefix = useId();
  const listRef = useRef<HTMLOListElement>(null);
  const pending = useRef<{
    id: string;
    from: number;
    startY: number;
    pointerId: number;
    active: boolean;
  } | null>(null);
  const pointerY = useRef(0);
  const dragRef = useRef<{ id: string; from: number; over: number; y: number } | null>(null);
  const scrollRaf = useRef(0);
  const keyboardFocusId = useRef<string | null>(null);
  const [drag, setDrag] = useState<{ id: string; from: number; over: number; y: number } | null>(
    null,
  );
  const [live, setLive] = useState('');

  const announce = (id: string, nextIds: readonly string[]) => {
    const place = nextIds.indexOf(id);
    const label = textById.get(id) ?? id;
    setLive(`${label}, позиция ${place + 1} из ${nextIds.length}`);
  };

  const applyOrder = (nextIds: string[], id: string) => {
    announce(id, nextIds);
    onReorder(nextIds);
  };

  const stopScrollLoop = () => {
    if (scrollRaf.current) {
      cancelAnimationFrame(scrollRaf.current);
      scrollRaf.current = 0;
    }
  };

  const clearGesture = () => {
    pending.current = null;
    dragRef.current = null;
    setDrag(null);
    stopScrollLoop();
  };

  const startScrollLoop = () => {
    if (scrollRaf.current) return;
    const tick = () => {
      const list = listRef.current;
      const current = dragRef.current;
      if (!list || !current) {
        scrollRaf.current = 0;
        return;
      }
      const scrolled = scrollTowardEdge(list, pointerY.current);
      const over = dropIndexFromPoint(list, pointerY.current);
      const y = pointerY.current;
      if (scrolled || over !== current.over || y !== current.y) {
        const next = { ...current, over, y };
        dragRef.current = next;
        setDrag(next);
      }
      scrollRaf.current = requestAnimationFrame(tick);
    };
    scrollRaf.current = requestAnimationFrame(tick);
  };

  useEffect(() => {
    const id = keyboardFocusId.current;
    const list = listRef.current;
    if (!id || !list) return;
    keyboardFocusId.current = null;
    list.querySelector<HTMLButtonElement>(`[data-order-id="${CSS.escape(id)}"]`)?.focus();
  }, [ids]);

  useEffect(() => {
    if (!drag) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      clearGesture();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drag]);

  useEffect(() => () => stopScrollLoop(), []);

  const draggingLabel = drag !== null ? textById.get(drag.id) : undefined;

  return (
    <div className="relative">
      <p id={`${rowPrefix}-hint`} className="sr-only">
        Потяните за значок справа. С клавиатуры — стрелки вверх и вниз. Escape отменяет
        перетаскивание.
      </p>
      <p className="sr-only" aria-live="polite">
        {live}
      </p>
      <ol
        ref={listRef}
        aria-label={onRemove ? 'Цепочка' : 'Порядок'}
        className="m-0 flex list-none flex-col gap-2 p-0"
      >
        {ids.map((id, index) => {
          const label = textById.get(id) ?? id;
          const source = drag?.id === id;
          const target = drag !== null && drag.over === index && drag.id !== id;
          return (
            <li
              key={id}
              data-order-row=""
              className={`border-border bg-input/30 flex items-center gap-2 rounded-xl border px-2 py-2 ${
                source ? 'opacity-40' : ''
              } ${target ? 'ring-primary ring-2' : ''}`}
            >
              <span className="text-muted-foreground w-5 shrink-0 text-center text-xs tabular-nums">
                {index + 1}
              </span>
              <div id={`${rowPrefix}-${index}`} className="min-w-0 flex-1 text-sm leading-relaxed">
                <LessonMarkdown compact>{label}</LessonMarkdown>
              </div>
              {onRemove ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-describedby={`${rowPrefix}-${index}`}
                  disabled={locked}
                  onClick={() => onRemove(id)}
                >
                  Убрать
                </Button>
              ) : null}
              <button
                type="button"
                data-order-id={id}
                className={`text-muted-foreground hover:text-foreground focus-visible:ring-primary shrink-0 rounded-md p-1 outline-none focus-visible:ring-2 ${
                  locked ? 'cursor-default' : 'cursor-grab touch-none active:cursor-grabbing'
                }`}
                aria-label={`Переместить: ${label}. Позиция ${index + 1} из ${ids.length}`}
                aria-describedby={`${rowPrefix}-hint`}
                aria-grabbed={source || undefined}
                disabled={locked}
                onKeyDown={(event) => {
                  if (locked || dragRef.current || pending.current?.active) return;
                  if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
                  event.preventDefault();
                  event.stopPropagation();
                  const next = moveId(ids, id, event.key === 'ArrowUp' ? -1 : 1);
                  if (next.every((value, itemIndex) => value === ids[itemIndex])) return;
                  keyboardFocusId.current = id;
                  applyOrder(next, id);
                }}
                onPointerDown={(event) => {
                  if (locked || event.button !== 0) return;
                  pointerY.current = event.clientY;
                  pending.current = {
                    id,
                    from: index,
                    startY: event.clientY,
                    pointerId: event.pointerId,
                    active: false,
                  };
                  event.currentTarget.setPointerCapture(event.pointerId);
                }}
                onPointerMove={(event) => {
                  const gesture = pending.current;
                  const list = listRef.current;
                  if (!gesture || gesture.pointerId !== event.pointerId || !list) return;
                  pointerY.current = event.clientY;
                  if (!gesture.active) {
                    if (Math.abs(event.clientY - gesture.startY) < DRAG_SLOP_PX) return;
                    gesture.active = true;
                    event.preventDefault();
                    const from = ids.indexOf(gesture.id);
                    gesture.from = from < 0 ? gesture.from : from;
                    const next = {
                      id: gesture.id,
                      from: gesture.from,
                      over: dropIndexFromPoint(list, event.clientY),
                      y: event.clientY,
                    };
                    dragRef.current = next;
                    setDrag(next);
                    startScrollLoop();
                    return;
                  }
                  event.preventDefault();
                  const next = {
                    id: gesture.id,
                    from: gesture.from,
                    over: dropIndexFromPoint(list, event.clientY),
                    y: event.clientY,
                  };
                  dragRef.current = next;
                  setDrag(next);
                }}
                onPointerUp={(event) => {
                  const gesture = pending.current;
                  const list = listRef.current;
                  const activeDrag = dragRef.current;
                  if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                    event.currentTarget.releasePointerCapture(event.pointerId);
                  }
                  if (!gesture || gesture.pointerId !== event.pointerId) {
                    clearGesture();
                    return;
                  }
                  if (!gesture.active) {
                    clearGesture();
                    return;
                  }
                  clearGesture();
                  if (!list || !activeDrag) return;
                  const from = ids.indexOf(activeDrag.id);
                  if (from < 0) return;
                  const to = dropIndexFromPoint(list, event.clientY);
                  if (to === from) return;
                  keyboardFocusId.current = activeDrag.id;
                  applyOrder(reorderIds(ids, from, to), activeDrag.id);
                }}
                onPointerCancel={() => {
                  clearGesture();
                }}
              >
                <Icon icon={DragDropVerticalIcon} size={16} />
              </button>
            </li>
          );
        })}
      </ol>
      {drag && draggingLabel !== undefined && listRef.current ? (
        <div
          aria-hidden
          className="border-primary bg-background pointer-events-none fixed z-30 rounded-xl border px-3 py-2 text-sm shadow-lg"
          style={{
            top: drag.y - 20,
            left: listRef.current.getBoundingClientRect().left,
            width: listRef.current.getBoundingClientRect().width,
          }}
        >
          {draggingLabel}
        </div>
      ) : null}
    </div>
  );
}

function OrderingTask({
  activity,
  draft,
  locked,
  onDraft,
}: {
  activity: Extract<Activity, { kind: 'ordering' }>;
  draft: AttemptDraft;
  locked: boolean;
  onDraft: (draft: AttemptDraft) => void;
}) {
  const textById = useMemo(
    () => new Map(activity.items.map((item) => [item.id, item.text])),
    [activity.items],
  );
  return (
    <div className="mt-4" data-activity-controls="">
      <OrderRows
        ids={draft.orderIds}
        textById={textById}
        locked={locked}
        onReorder={(orderIds) => onDraft({ ...draft, orderIds, moved: true })}
      />
    </div>
  );
}

function SelectOrderTask({
  activity,
  draft,
  locked,
  onDraft,
}: {
  activity: Extract<Activity, { kind: 'select_order' }>;
  draft: AttemptDraft;
  locked: boolean;
  onDraft: (draft: AttemptDraft) => void;
}) {
  const textById = useMemo(
    () => new Map(activity.items.map((item) => [item.id, item.text])),
    [activity.items],
  );
  const needed = activity.answerIds.length;
  const bankPrefix = useId();

  return (
    <div className="mt-4 space-y-4" data-activity-controls="">
      <p className="text-muted-foreground m-0 text-sm" aria-live="polite">
        В цепочке {draft.orderIds.length} из {needed}.
      </p>
      <div>
        <div className="text-muted-foreground mb-2 text-xs font-medium tracking-wide uppercase">
          Фрагменты
        </div>
        <ul className="m-0 flex list-none flex-col gap-2 p-0" aria-label="Фрагменты">
          {draft.bankIds.map((id, index) => (
            <li
              key={id}
              className="border-border bg-input/30 flex items-center gap-2 rounded-xl border px-3 py-2"
            >
              <div id={`${bankPrefix}-${index}`} className="min-w-0 flex-1 text-sm leading-relaxed">
                <LessonMarkdown compact>{textById.get(id) ?? id}</LessonMarkdown>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                aria-describedby={`${bankPrefix}-${index}`}
                disabled={locked || draft.orderIds.length >= needed}
                onClick={() =>
                  onDraft({
                    ...draft,
                    bankIds: draft.bankIds.filter((itemId) => itemId !== id),
                    orderIds: [...draft.orderIds, id],
                    moved: true,
                  })
                }
              >
                Добавить
              </Button>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <div className="text-muted-foreground mb-2 text-xs font-medium tracking-wide uppercase">
          Цепочка
        </div>
        <OrderRows
          ids={draft.orderIds}
          textById={textById}
          locked={locked}
          onReorder={(orderIds) => onDraft({ ...draft, orderIds, moved: true })}
          onRemove={(id) =>
            onDraft({
              ...draft,
              orderIds: draft.orderIds.filter((itemId) => itemId !== id),
              bankIds: [...draft.bankIds, id],
              moved: true,
            })
          }
        />
      </div>
    </div>
  );
}

function FixCodeTask({
  activity,
  draft,
  locked,
  onDraft,
}: {
  activity: Extract<Activity, { kind: 'fix_code' }>;
  draft: AttemptDraft;
  locked: boolean;
  onDraft: (draft: AttemptDraft) => void;
}) {
  const mode = fixCodeInputMode(activity);
  const multiline = mode === 'multiline';
  return (
    <div className="mt-4" data-activity-controls="">
      {activity.code ? (
        <pre className="bg-muted overflow-x-auto rounded-xl p-3 font-mono text-[13px] leading-relaxed">
          <code>{activity.code}</code>
        </pre>
      ) : null}
      <label className="mt-3 block">
        <span className="text-muted-foreground mb-1.5 block text-xs font-medium">
          {activity.starter ? 'Исправьте фрагмент' : 'Ответ'}
          {multiline ? ' · Ctrl/⌘+Enter — проверить' : null}
        </span>
        <Textarea
          value={draft.text}
          disabled={locked}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          inputMode={mode === 'number' ? 'decimal' : 'text'}
          className="font-mono"
          rows={multiline ? 6 : 2}
          onChange={(event) => onDraft({ ...draft, text: event.target.value })}
        />
      </label>
    </div>
  );
}

export function ActivityStep({
  activity,
  attempt,
  phrasingDraft,
  sampleOpen,
  onSelect,
  onDraft,
  onSubmit,
  onRetry,
  onReveal,
  onPhrasingDraft,
  onRevealSample,
  onConfirmSpeak,
}: {
  activity: Activity;
  attempt?: CardAttempt;
  phrasingDraft: string;
  sampleOpen: boolean;
  onSelect: (optionId: string) => void;
  onDraft: (draft: AttemptDraft) => void;
  onSubmit: (draft: AttemptDraft, submitted: SubmittedAttempt) => void;
  onRetry: () => void;
  onReveal: () => void;
  onPhrasingDraft: (value: string) => void;
  onRevealSample: () => void;
  onConfirmSpeak: () => void;
}) {
  const options = useMemo(() => displayChoices(activity), [activity]);
  const draft = visibleDraft(activity, attempt);
  const submitted = attempt?.submitted;
  const softWrong = attempt?.softWrong;
  const locked = isAttemptLocked(attempt);
  const selectedId = submitted?.kind === 'single' ? submitted.optionId : undefined;
  const wrongId = softWrong?.kind === 'single' ? softWrong.optionId : undefined;
  const softGrade = softWrong ? gradeAttempt(activity, softWrong) : undefined;
  const finalGrade = locked && submitted ? gradeAttempt(activity, submitted) : undefined;

  useEffect(() => {
    if (locked || softWrong) return;
    if (
      activity.kind === 'single_choice' ||
      activity.kind === 'predict_output' ||
      activity.kind === 'interview_phrasing'
    ) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.altKey || event.repeat) return;
      if (event.key !== 'Enter') return;
      if (shouldIgnoreEnterSubmit(event.target)) return;
      if (event.shiftKey) return;

      const multiline = activity.kind === 'fix_code' && fixCodeInputMode(activity) === 'multiline';
      if (multiline) {
        if (!(event.metaKey || event.ctrlKey)) return;
      } else if (event.metaKey || event.ctrlKey) {
        return;
      }

      if (!canSubmitAttempt(activity, draft)) return;
      const next = submissionFromDraft(activity, draft);
      if (!next) return;
      event.preventDefault();
      onSubmit(draft, next);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activity, draft, locked, onSubmit, softWrong]);

  if (activity.kind === 'interview_phrasing') {
    return (
      <div>
        <Badge className="bg-success text-success-foreground">{PHASE_BADGE.phrasing}</Badge>
        <div className="mt-4">
          <LessonMarkdown>{activity.prompt}</LessonMarkdown>
        </div>
        <label className="mt-4 block">
          <span className="text-muted-foreground mb-1.5 block text-xs font-medium">
            Черновик ответа (не сохраняется)
          </span>
          <Textarea
            value={phrasingDraft}
            onChange={(event) => onPhrasingDraft(event.target.value)}
            placeholder="Скажите вслух или набросайте здесь…"
            rows={5}
          />
        </label>
        {sampleOpen ? (
          <div className="mt-4 space-y-3">
            <div className="border-success bg-success/10 rounded-xl border-l-4 py-3 pr-3 pl-3">
              <div className="text-success mb-1 text-xs font-medium tracking-wide uppercase">
                Образец
              </div>
              <LessonMarkdown>{activity.sampleAnswer}</LessonMarkdown>
            </div>
            <div className="bg-muted/60 rounded-xl px-3 py-3">
              <div className="text-muted-foreground mb-1 text-xs font-medium tracking-wide uppercase">
                Рубрика
              </div>
              <LessonMarkdown>{activity.rubric}</LessonMarkdown>
            </div>
            {!attempt?.speakConfirmed ? (
              <Button type="button" className="mt-1" onClick={onConfirmSpeak}>
                Ответил
              </Button>
            ) : (
              <p className="text-success m-0 text-sm font-medium">Ответ зафиксирован</p>
            )}
          </div>
        ) : (
          <button
            type="button"
            className="text-primary mt-3 text-sm underline-offset-4 hover:underline"
            onClick={onRevealSample}
          >
            Показать образец и рубрику
          </button>
        )}
      </div>
    );
  }

  const prompt = activity.kind === 'predict_output' ? activity.question : activity.prompt;

  return (
    <div className="wrap-anywhere">
      <Badge className="bg-success text-success-foreground">{PHASE_BADGE[activity.phase]}</Badge>
      <div className="mt-4">
        <LessonMarkdown>{prompt}</LessonMarkdown>
      </div>
      {activity.kind === 'predict_output' ? (
        <pre className="bg-muted mt-3 overflow-x-auto rounded-xl p-3 font-mono text-[13px] leading-relaxed">
          <code>{activity.code}</code>
        </pre>
      ) : null}
      {activity.kind === 'single_choice' || activity.kind === 'predict_output' ? (
        <ChoiceList
          options={options}
          selectedId={selectedId}
          wrongId={wrongId}
          locked={locked}
          onSelect={onSelect}
        />
      ) : null}
      {activity.kind === 'multi_select' ? (
        <>
          <p className="text-muted-foreground mt-2 text-sm">Выберите все подходящие варианты.</p>
          <MultiSelectTask activity={activity} draft={draft} locked={locked} onDraft={onDraft} />
        </>
      ) : null}
      {activity.kind === 'ordering' ? (
        <OrderingTask activity={activity} draft={draft} locked={locked} onDraft={onDraft} />
      ) : null}
      {activity.kind === 'select_order' ? (
        <SelectOrderTask activity={activity} draft={draft} locked={locked} onDraft={onDraft} />
      ) : null}
      {activity.kind === 'fix_code' ? (
        <FixCodeTask activity={activity} draft={draft} locked={locked} onDraft={onDraft} />
      ) : null}
      {!locked &&
      !softWrong &&
      activity.kind !== 'single_choice' &&
      activity.kind !== 'predict_output' ? (
        <CheckButton activity={activity} draft={draft} onSubmit={onSubmit} />
      ) : null}
      {softGrade && !locked ? (
        <div
          className="border-destructive bg-destructive/10 mt-4 rounded-xl border-l-4 px-3 py-3"
          role="status"
        >
          <p className="mb-2 font-semibold">Неверно</p>
          <GradeNotes activity={activity} grade={softGrade} full={false} submitted={softWrong} />
          <div className="mt-3 flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={onRetry}>
              Попробовать ещё
            </Button>
            <Button type="button" onClick={onReveal}>
              Посмотреть разбор
            </Button>
          </div>
        </div>
      ) : null}
      {finalGrade ? (
        <div
          className={`mt-4 rounded-xl border-l-4 px-3 py-3 ${finalGrade.correct ? 'border-success bg-success/10' : 'border-destructive bg-destructive/10'}`}
          role="status"
        >
          <p className="mb-2 font-semibold">{finalGrade.correct ? 'Верно' : 'Неверно'}</p>
          <GradeNotes activity={activity} grade={finalGrade} full submitted={submitted} />
          <LessonMarkdown>{activity.explain}</LessonMarkdown>
        </div>
      ) : null}
    </div>
  );
}
