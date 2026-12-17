import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import {
  getCompiledCourse,
  getCompiledLesson,
  getCourseReviewPool,
} from '@/shared/content/registry';
import type { Activity } from '@/shared/lib/content';
import {
  applyCheck,
  applySingleSelection,
  avoidSolvedOrder,
  canSubmitAttempt,
  confirmSpeak,
  emptyDraft,
  fixCodeInputMode,
  gradeAttempt,
  normalizeCodeFragment,
  normalizeTextAnswer,
  retryAfterSoftWrong,
  revealAfterSoftWrong,
  visibleDraft,
} from '@/shared/lib/engine';

import { shouldIgnoreSessionKey, useSessionKeyboard } from '@/widgets/activity-session';

describe('React lesson and review answer keys', () => {
  it('lets learners submit every authored answer and blocks unchanged starters', () => {
    const course = getCompiledCourse('frontend/react')!;
    const lessons = course.stages.flatMap((stage) => stage.groups.flatMap((group) => group.items));
    const activities = lessons.flatMap((item) => getCompiledLesson(course.id, item.id)!.activities);
    const pool = getCourseReviewPool(course.id);
    for (const cards of [activities, pool]) {
      expect(cards.some((card) => card.kind === 'fix_code' && card.starter.trim())).toBe(true);
      for (const card of cards) {
        if (card.kind !== 'fix_code') continue;
        const draft = visibleDraft(card, undefined);
        expect(canSubmitAttempt(card, draft), card.contentUid).toBe(false);
        expect(
          gradeAttempt(card, { kind: 'text', value: draft.text }).correct,
          card.contentUid,
        ).toBe(false);
        for (const value of card.accepted) {
          expect(canSubmitAttempt(card, { ...draft, text: value }), card.contentUid).toBe(true);
          expect(gradeAttempt(card, { kind: 'text', value }).correct, card.contentUid).toBe(true);
        }
      }
    }
  });

  it('keeps an unterminated string distinct from an empty string in a URL filter', () => {
    const card = getCourseReviewPool('frontend/react').find((c) => c.id === 'r-u20-url-filter')!;
    const value = "const q = searchParams.get('q') ?? '";
    expect(gradeAttempt(card, { kind: 'text', value }).correct).toBe(false);
    expect(gradeAttempt(card, { kind: 'text', value: value + "'" }).correct).toBe(true);
  });
});

const multi: Activity = {
  id: 'm',
  kind: 'multi_select',
  phase: 'practice',
  prompt: 'Which mutate the cart?',
  options: [
    { id: 'push', text: 'cart.push', correct: true },
    { id: 'sort', text: 'cart.sort', correct: true },
    { id: 'copy', text: 'copy cart' },
  ],
  explain: 'push and sort write the same object.',
};

const binary: Activity = {
  id: 'b',
  kind: 'single_choice',
  phase: 'practice',
  prompt: 'Binary?',
  options: [
    { id: 'yes', text: 'Yes', correct: true },
    { id: 'no', text: 'No' },
  ],
  explain: 'Yes.',
};

const ternary: Activity = {
  id: 't',
  kind: 'single_choice',
  phase: 'practice',
  prompt: 'Pick one',
  options: [
    { id: 'a', text: 'A', correct: true },
    { id: 'b', text: 'B' },
    { id: 'c', text: 'C' },
  ],
  explain: 'A.',
};

const typed: Activity = {
  id: 'f',
  kind: 'fix_code',
  phase: 'practice',
  prompt: 'Keep 0',
  starter: '||',
  accepted: ['??'],
  explain: '0 is falsy for ||.',
};

describe('activity attempts', () => {
  it('grades an exact multi-select set and names misses and extras', () => {
    expect(gradeAttempt(multi, { kind: 'multi', optionIds: ['sort', 'push'] }).correct).toBe(true);
    const missed = gradeAttempt(multi, { kind: 'multi', optionIds: ['push', 'copy'] });
    expect(missed).toMatchObject({
      correct: false,
      kind: 'multi',
      missed: [{ id: 'sort' }],
      extra: [{ id: 'copy' }],
    });
  });

  it('grades order, selection, and normalized text', () => {
    const ordering: Activity = {
      id: 'o',
      kind: 'ordering',
      phase: 'practice',
      prompt: 'Order the drafts',
      items: [
        { id: 'a', text: 'create A' },
        { id: 'b', text: 'create B' },
      ],
      answerIds: ['b', 'a'],
      explain: 'Each handler reads its own draft.',
    };
    expect(gradeAttempt(ordering, { kind: 'order', ids: ['b', 'a'] }).correct).toBe(true);
    expect(gradeAttempt(ordering, { kind: 'order', ids: ['a', 'b'] })).toMatchObject({
      correct: false,
      firstMismatchIndex: 0,
    });

    const bank: Activity = {
      id: 's',
      kind: 'select_order',
      phase: 'practice',
      prompt: 'Build the update',
      items: [
        { id: 'copy', text: 'copy' },
        { id: 'write', text: 'write qty' },
        { id: 'mutate', text: 'mutate' },
      ],
      answerIds: ['copy', 'write'],
      explain: 'Keep the previous order.',
    };
    expect(gradeAttempt(bank, { kind: 'order', ids: ['write', 'copy'] })).toMatchObject({
      correct: false,
      kind: 'select',
      misplaced: true,
      firstMismatchIndex: 0,
    });
    expect(gradeAttempt(bank, { kind: 'order', ids: ['copy', 'mutate'] })).toMatchObject({
      extra: true,
      missing: true,
    });

    expect(normalizeTextAnswer('  ?? \n')).toBe('??');
    expect(gradeAttempt(typed, { kind: 'text', value: ' ?? ' }).correct).toBe(true);
    expect(gradeAttempt(typed, { kind: 'text', value: '||' }).correct).toBe(false);
    expect(canSubmitAttempt(typed, { ...emptyDraft(), text: '   ' })).toBe(false);
    expect(canSubmitAttempt(ordering, { ...emptyDraft(), moved: true })).toBe(true);
  });

  it('infers fix_code input modes from metadata and content', () => {
    expect(fixCodeInputMode(typed)).toBe('short');
    expect(
      fixCodeInputMode({
        ...typed,
        input: 'multiline',
      }),
    ).toBe('multiline');
    expect(
      fixCodeInputMode({
        ...typed,
        starter: 'a\nb',
        accepted: ['a\nc'],
      }),
    ).toBe('multiline');
    expect(
      fixCodeInputMode({
        ...typed,
        starter: '',
        accepted: ['42', '0'],
      }),
    ).toBe('number');
  });

  it('accepts code_fragment answers without a trailing semicolon', () => {
    const fragment: Activity = {
      id: 'push',
      kind: 'fix_code',
      phase: 'revision',
      prompt: 'Fix setState',
      starter: 'items.push(2);\nsetItems(items);',
      accepted: ['setItems((prev) => [...prev, 2]);', 'setItems([...items, 2]);'],
      input: 'multiline',
      check: 'code_fragment',
      explain: 'Need a new array reference.',
    };
    expect(
      gradeAttempt(fragment, { kind: 'text', value: 'setItems((prev) => [...prev, 2])' }).correct,
    ).toBe(true);
    expect(
      gradeAttempt(fragment, { kind: 'text', value: 'setItems( ( prev ) => [ ...prev , 2 ] );' })
        .correct,
    ).toBe(true);
    expect(
      gradeAttempt(fragment, {
        kind: 'text',
        value: 'setItems(prev => [ ... prev , 2 ] )',
      }).correct,
    ).toBe(true);
    expect(canSubmitAttempt(fragment, { ...emptyDraft(), text: fragment.starter })).toBe(false);
    expect(
      canSubmitAttempt(fragment, { ...emptyDraft(), text: 'setItems((prev) => [...prev, 2]);' }),
    ).toBe(true);
  });

  it('rejects illegal line breaks before => and keeps string interiors intact', () => {
    const bindFix: Activity = {
      id: 'bind',
      kind: 'fix_code',
      phase: 'revision',
      prompt: 'Keep this',
      starter: "button.addEventListener('click', this.onClick);",
      accepted: [
        "button.addEventListener('click', this.onClick.bind(this));",
        "button.addEventListener('click', () => this.onClick());",
      ],
      input: 'multiline',
      check: 'code_fragment',
      explain: 'Bind or arrow.',
    };
    expect(
      gradeAttempt(bindFix, {
        kind: 'text',
        value: "button.addEventListener('click', ()\n  => this.onClick())",
      }).correct,
    ).toBe(false);
    expect(
      gradeAttempt(bindFix, {
        kind: 'text',
        value: 'button.addEventListener("click", this.onClick.bind(this))',
      }).correct,
    ).toBe(true);
    expect(
      normalizeCodeFragment('setItems(prev\n=> [...prev, 2])') ===
        normalizeCodeFragment('setItems(prev => [...prev, 2])'),
    ).toBe(false);
    expect(normalizeCodeFragment("'a  b'") === normalizeCodeFragment("'a b'")).toBe(false);
    expect(normalizeCodeFragment('`a "x"`') === normalizeCodeFragment("`a 'x'`")).toBe(false);
    expect(
      normalizeCodeFragment("next.items = [...order.items, {sku:'bun'}]") ===
        normalizeCodeFragment("next.items = [...order.items, { sku: 'bun' }]"),
    ).toBe(true);
    expect(canSubmitAttempt(bindFix, { ...emptyDraft(), text: bindFix.starter })).toBe(false);
    expect(
      canSubmitAttempt(bindFix, {
        ...emptyDraft(),
        text: "button.addEventListener('click', this.onClick)",
      }),
    ).toBe(false);
  });

  it('accepts compact operators and missing line-ending semicolons in multiline fragments', () => {
    const defaults: Activity = {
      id: 'defaults',
      kind: 'fix_code',
      phase: 'revision',
      prompt: 'Use ??',
      starter: "const label = title || 'Untitled';\nconst pageSize = limit || 20;",
      accepted: ["const label = title ?? 'Untitled';\nconst pageSize = limit ?? 20;"],
      input: 'multiline',
      check: 'code_fragment',
      explain: 'Nullish defaults.',
    };
    expect(
      gradeAttempt(defaults, {
        kind: 'text',
        value: "const label=title??'Untitled';\nconst pageSize=limit??20;",
      }).correct,
    ).toBe(true);
    expect(
      gradeAttempt(defaults, {
        kind: 'text',
        value: "const label = title ?? 'Untitled'\nconst pageSize = limit ?? 20",
      }).correct,
    ).toBe(true);
    expect(
      gradeAttempt(defaults, {
        kind: 'text',
        value: "const label = title ?? 'Untitled' ;\nconst pageSize = limit ?? 20 ;",
      }).correct,
    ).toBe(true);
  });

  it('does not glue a spaced = > into an arrow', () => {
    const fragment: Activity = {
      id: 'arrow',
      kind: 'fix_code',
      phase: 'practice',
      prompt: 'Updater',
      starter: 'setItems(items);',
      accepted: ['setItems(prev => [...prev, 2]);', 'setItems((prev) => [...prev, 2]);'],
      input: 'multiline',
      check: 'code_fragment',
      explain: 'Need an arrow updater.',
    };
    expect(
      gradeAttempt(fragment, { kind: 'text', value: 'setItems(prev => [...prev, 2])' }).correct,
    ).toBe(true);
    expect(
      gradeAttempt(fragment, { kind: 'text', value: 'setItems(prev = >[...prev, 2])' }).correct,
    ).toBe(false);
    expect(
      gradeAttempt(fragment, { kind: 'text', value: 'setItems((prev) = >[...prev, 2])' }).correct,
    ).toBe(false);
    expect(normalizeCodeFragment('row.id === id')).toContain('===');
    expect(normalizeCodeFragment('row.id === id')).not.toBe('row.id=id');
  });

  it('does not glue spaced ? ? into ?? or + + into ++', () => {
    const defaults: Activity = {
      id: 'defaults',
      kind: 'fix_code',
      phase: 'revision',
      prompt: 'Use ??',
      starter: "const label = title || 'Untitled';\nconst pageSize = limit || 20;",
      accepted: ["const label = title ?? 'Untitled';\nconst pageSize = limit ?? 20;"],
      input: 'multiline',
      check: 'code_fragment',
      explain: 'Nullish.',
    };
    expect(
      gradeAttempt(defaults, {
        kind: 'text',
        value: "const label = title ? ? 'Untitled';\nconst pageSize = limit ? ? 20;",
      }).correct,
    ).toBe(false);
    expect(normalizeCodeFragment('a + + b') === normalizeCodeFragment('a++b')).toBe(false);
    expect(normalizeCodeFragment('a + b')).toBe('a+b');
  });

  it('collapses safe JSX layout without dropping text nodes', () => {
    const profile: Activity = {
      id: 'profile',
      kind: 'fix_code',
      phase: 'practice',
      prompt: 'Wrap',
      starter: '<Rows items={items} />',
      accepted: ['<Profiler id="Rows" onRender={log}><Rows items={items} /></Profiler>'],
      input: 'multiline',
      check: 'code_fragment',
      explain: 'Profiler.',
    };
    expect(
      gradeAttempt(profile, {
        kind: 'text',
        value: '<Profiler id="Rows" onRender={log}>\n  <Rows items={items} />\n</Profiler>',
      }).correct,
    ).toBe(true);
    expect(
      gradeAttempt(profile, {
        kind: 'text',
        value: '<Rows items={items}/>',
      }).correct,
    ).toBe(false);
    expect(normalizeCodeFragment('<Editor key={doc.id} />')).toBe('<Editor key={doc.id}/>');
    expect(normalizeCodeFragment('> hello <')).toBe('> hello <');
  });

  it('rejects spaced = > that is not a real arrow', () => {
    const arrow: Activity = {
      id: 'arrow-space',
      kind: 'fix_code',
      phase: 'practice',
      prompt: 'Arrow',
      starter: 'setItems(items);',
      accepted: ['setItems(prev => [...prev, 2]);'],
      input: 'multiline',
      check: 'code_fragment',
      explain: 'Need =>',
    };
    expect(
      gradeAttempt(arrow, { kind: 'text', value: 'setItems(prev= >[...prev, 2])' }).correct,
    ).toBe(false);
  });

  it('accepts compact React updater and effect-dependency alternatives', () => {
    const bump: Activity = {
      id: 'bump',
      kind: 'fix_code',
      phase: 'practice',
      prompt: 'Bump twice',
      starter: 'setQty(qty + 1);\nsetQty(qty + 1);',
      accepted: ['setQty((prev) => prev + 1);\nsetQty((prev) => prev + 1);'],
      input: 'multiline',
      check: 'code_fragment',
      explain: 'Use prev.',
    };
    expect(
      gradeAttempt(bump, {
        kind: 'text',
        value: 'setQty(prev=>prev+1);\nsetQty(prev=>prev+1);',
      }).correct,
    ).toBe(true);

    const deps: Activity = {
      id: 'deps',
      kind: 'fix_code',
      phase: 'revision',
      prompt: 'Effect deps',
      starter: 'useEffect(() => {\n  const id = setInterval(onTick, delay);\n});',
      accepted: [
        'useEffect(() => {\n  const id = setInterval(onTick, delay);\n  return () => clearInterval(id);\n}, [onTick, delay]);',
        'useEffect(() => {\n  const id = setInterval(onTick, delay);\n  return () => clearInterval(id);\n}, [delay, onTick]);',
      ],
      input: 'multiline',
      check: 'code_fragment',
      explain: 'List both props.',
    };
    expect(
      gradeAttempt(deps, {
        kind: 'text',
        value:
          'useEffect(() => {\n  const id = setInterval(onTick, delay);\n  return () => clearInterval(id);\n}, [delay, onTick]);',
      }).correct,
    ).toBe(true);
    expect(
      gradeAttempt(deps, {
        kind: 'text',
        value:
          'useEffect(() => {\n  const id = setInterval(onTick, delay);\n  return () => clearInterval(id);\n}, [delay]);',
      }).correct,
    ).toBe(false);

    const room: Activity = {
      id: 'room',
      kind: 'fix_code',
      phase: 'practice',
      prompt: 'Deps only',
      starter: '[]',
      accepted: ['[roomId]'],
      input: 'short',
      check: 'code_fragment',
      explain: 'roomId',
    };
    expect(gradeAttempt(room, { kind: 'text', value: '[roomId]' }).correct).toBe(true);
    expect(canSubmitAttempt(room, { ...emptyDraft(), text: '[]' })).toBe(false);
  });

  it('records SessionOutcome values for binary, retry, reveal, and Speak', () => {
    expect(applySingleSelection({}, 'k', binary, 'no').k).toMatchObject({
      incorrectChecks: 1,
      revealed: true,
      outcome: 'failed',
    });

    expect(applySingleSelection({}, 'k', ternary, 'a').k).toMatchObject({
      incorrectChecks: 0,
      revealed: true,
      outcome: 'first_correct',
    });

    const soft = applySingleSelection({}, 'k', ternary, 'b');
    expect(soft.k).toMatchObject({ incorrectChecks: 1, softWrong: { optionId: 'b' } });
    expect(soft.k?.revealed).toBe(false);

    const retried = retryAfterSoftWrong(soft, 'k');
    expect(retried.k?.softWrong).toBeUndefined();
    expect(retried.k?.incorrectChecks).toBe(1);

    const second = applySingleSelection(retried, 'k', ternary, 'a');
    expect(second.k).toMatchObject({
      revealed: true,
      outcome: 'second_correct',
      incorrectChecks: 1,
    });

    const revealed = revealAfterSoftWrong(soft, 'k');
    expect(revealed.k).toMatchObject({
      revealed: true,
      outcome: 'revealed',
      submitted: { optionId: 'b' },
    });

    const draft = { ...emptyDraft(), text: '??' };
    const firstOk = applyCheck({}, 'k', typed, draft, { kind: 'text', value: '??' });
    expect(firstOk.k?.outcome).toBe('first_correct');

    const miss = applyCheck(
      {},
      'k',
      typed,
      { ...emptyDraft(), text: '&&' },
      {
        kind: 'text',
        value: '&&',
      },
    );
    const miss2 = applyCheck(
      retryAfterSoftWrong(miss, 'k'),
      'k',
      typed,
      { ...emptyDraft(), text: '||' },
      { kind: 'text', value: '||' },
    );
    expect(miss2.k).toMatchObject({ revealed: true, outcome: 'failed', incorrectChecks: 2 });

    expect(confirmSpeak({}, 'speak').speak).toMatchObject({
      speakConfirmed: true,
      revealed: true,
      outcome: 'self_reported',
    });
  });

  it('rotates an ordering that shuffled into the answer', () => {
    expect(avoidSolvedOrder([{ id: 'b' }, { id: 'a' }], ['b', 'a']).map((item) => item.id)).toEqual(
      ['a', 'b'],
    );
    expect(avoidSolvedOrder([{ id: 'a' }, { id: 'b' }], ['b', 'a']).map((item) => item.id)).toEqual(
      ['a', 'b'],
    );
  });

  it('leaves session keys alone while typing or moving a sequence', () => {
    const input = document.createElement('input');
    const control = document.createElement('button');
    control.setAttribute('data-activity-controls', '');
    document.body.append(control);
    expect(shouldIgnoreSessionKey(input)).toBe(true);
    expect(shouldIgnoreSessionKey(control)).toBe(true);
    expect(shouldIgnoreSessionKey(document.body)).toBe(false);
    control.remove();
  });

  it('ignores autorepeated digit keys so a held key cannot burn both attempts', () => {
    const onChooseOption = vi.fn();
    renderHook(() =>
      useSessionKeyboard({
        onBack: vi.fn(),
        onNext: vi.fn(),
        optionIds: ['a', 'b', 'c'],
        onChooseOption,
      }),
    );
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '2', bubbles: true }));
    expect(onChooseOption).toHaveBeenCalledTimes(1);
    expect(onChooseOption).toHaveBeenCalledWith('b');
    onChooseOption.mockClear();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '2', bubbles: true, repeat: true }));
    expect(onChooseOption).not.toHaveBeenCalled();
  });
});
