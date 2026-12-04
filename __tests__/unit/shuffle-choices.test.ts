import { describe, expect, it } from 'vitest';

import type { SingleChoiceActivity } from '@/shared/lib/content';
import { displayChoices, shuffleChoices } from '@/shared/lib/engine';

import { choiceOptionIds } from '@/widgets/activity-session/lib/use-session-keyboard';

const card: SingleChoiceActivity & { contentUid?: string } = {
  id: 'p01',
  kind: 'single_choice',
  phase: 'practice',
  prompt: 'First?',
  options: [
    { id: 'a', text: 'Correct', correct: true },
    { id: 'b', text: 'Second' },
    { id: 'c', text: 'Third' },
    { id: 'd', text: 'Fourth' },
  ],
  explain: 'Reason.',
};

describe('choice display order', () => {
  it('produces reproducible permutations for UTF-8 seeds without mutating its input', () => {
    const ids = Object.freeze(['a', 'b', 'c', 'd']);
    expect(shuffleChoices(ids, 'урок:1')).toEqual(['c', 'a', 'd', 'b']);
    expect(shuffleChoices(ids, 'урок:2')).toEqual(['b', 'd', 'c', 'a']);
    expect(shuffleChoices(ids, 'урок:1')).toEqual(['c', 'a', 'd', 'b']);
    for (const short of [[], ['a']]) {
      const copy = shuffleChoices(short, 'урок:1');
      expect(copy).toEqual(short);
      expect(copy).not.toBe(short);
    }
  });

  it('uses the same displayed order and IDs for both kinds, including older authored orders', () => {
    const contentUid = 'урок:1';
    const single = { ...card, contentUid };
    const prediction = {
      id: 'other-id',
      kind: 'predict_output' as const,
      phase: 'practice' as const,
      code: 'print(1)',
      question: 'Output?',
      choices: card.options.toReversed(),
      explain: 'Reason.',
      contentUid,
    };
    for (const activity of [single, prediction]) {
      const displayed = displayChoices(activity);
      expect(displayed.map((option) => option.id)).toEqual(['c', 'a', 'd', 'b']);
      expect(choiceOptionIds(activity)).toEqual(displayed.map((option) => option.id));
      expect(displayed.find((option) => option.correct)).toBe(card.options[0]);
    }
  });

  it('distinguishes legacy cards sharing a lesson-local ID and survives remounts', () => {
    expect(choiceOptionIds(card)).toEqual(['c', 'd', 'a', 'b']);
    expect(choiceOptionIds({ ...card, prompt: 'Second?' })).toEqual(['d', 'b', 'c', 'a']);
    expect(choiceOptionIds(structuredClone(card))).toEqual(choiceOptionIds(card));
  });

  it('offers no digit shortcuts for Speak or an absent card', () => {
    expect(choiceOptionIds(undefined)).toEqual([]);
    expect(
      choiceOptionIds({
        id: 's01',
        kind: 'interview_phrasing',
        phase: 'phrasing',
        prompt: 'Explain.',
        rubric: 'Criteria.',
        sampleAnswer: 'Example.',
      }),
    ).toEqual([]);
  });
});
