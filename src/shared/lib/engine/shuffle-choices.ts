import type { Activity, ChoiceOption } from '@/shared/lib/content';

const utf8 = new TextEncoder();

/** FNV-1a over UTF-8 produces the initial 32-bit state for Mulberry32. */
function seededRandom(key: string): () => number {
  let state = 0x811c9dc5;
  for (const byte of utf8.encode(key)) {
    state = Math.imul(state ^ byte, 0x01000193);
  }
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), state | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 0x100000000;
  };
}

/** Fisher–Yates on a copy. Identical inputs produce identical permutations. */
export function shuffleChoices<T>(items: readonly T[], seedKey: string): T[] {
  const shuffled = [...items];
  const random = seededRandom(seedKey);
  for (let index = shuffled.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
  }
  return shuffled;
}

/** Shared by the visible list and its digit shortcuts, including legacy cards. */
export function displayChoices(activity: Activity | undefined): ChoiceOption[] {
  if (!activity || activity.kind === 'interview_phrasing') return [];
  const singleChoice = activity.kind === 'single_choice';
  const choices = singleChoice ? activity.options : activity.choices;
  // Lesson-local IDs such as "p01" repeat in older bundles without contentUid.
  const seed =
    activity.contentUid ??
    JSON.stringify([
      activity.kind,
      activity.id,
      singleChoice ? activity.prompt : activity.question,
      singleChoice ? '' : activity.code,
    ]);
  // Start from stable IDs so moving the correct entry in YAML keeps the same UI.
  const byId = choices.toSorted((left, right) => {
    if (left.id === right.id) return 0;
    return left.id < right.id ? -1 : 1;
  });
  return shuffleChoices(byId, seed);
}
