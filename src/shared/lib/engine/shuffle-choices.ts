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

function byStableId<T extends { id: string }>(items: readonly T[]): T[] {
  return items.toSorted((left, right) => {
    if (left.id === right.id) return 0;
    return left.id < right.id ? -1 : 1;
  });
}

/** If a shuffle lands on the answer, rotate once so the opening layout is not the key. */
export function avoidSolvedOrder<T extends { id: string }>(
  items: readonly T[],
  answerIds: readonly string[],
): T[] {
  const copy = [...items];
  if (copy.length < 2) return copy;
  const solved = copy.every((item, index) => item.id === answerIds[index]);
  if (!solved) return copy;
  return [...copy.slice(1), copy[0]];
}

/** Shared by the visible list and its digit shortcuts, including legacy cards. */
export function displayChoices(activity: Activity | undefined): ChoiceOption[] {
  if (!activity || (activity.kind !== 'single_choice' && activity.kind !== 'predict_output')) {
    return [];
  }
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
  return shuffleChoices(byStableId(choices), seed);
}

/** Shuffled multi-select options. Does not reveal how many are correct. */
export function displayMultiOptions(activity: Activity | undefined): ChoiceOption[] {
  if (!activity || activity.kind !== 'multi_select') return [];
  const seed = activity.contentUid ?? JSON.stringify([activity.kind, activity.id, activity.prompt]);
  return shuffleChoices(byStableId(activity.options), seed);
}

/** Shuffled bank or ordering rows. Ordering never opens already solved. */
export function displaySequence(
  activity: Activity | undefined,
): Array<{ id: string; text: string }> {
  if (!activity || (activity.kind !== 'ordering' && activity.kind !== 'select_order')) return [];
  const seed = activity.contentUid ?? JSON.stringify([activity.kind, activity.id, activity.prompt]);
  const shuffled = shuffleChoices(byStableId(activity.items), seed);
  if (activity.kind === 'ordering') return avoidSolvedOrder(shuffled, activity.answerIds);
  return shuffled;
}
