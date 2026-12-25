import { DIFFICULTY_ORDER } from './constants';

/** Sorts difficulty ids easy < normal < hard < (custom, alphabetical). */
export function sortDifficulties(list: string[]): string[] {
  const rank = (d: string) => {
    const i = DIFFICULTY_ORDER.indexOf(d);
    return i < 0 ? DIFFICULTY_ORDER.length : i;
  };
  return [...list].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

/** The chart whose camera/events are shared by all difficulties: normal, then hard, then easy, then the first. */
export function pickPrimary<T extends { difficulty: string }>(items: T[]): T {
  for (const wanted of ['normal', 'hard', 'easy']) {
    const hit = items.find((i) => i.difficulty === wanted);
    if (hit) return hit;
  }
  return items[0];
}
