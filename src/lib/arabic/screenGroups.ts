// Shamela cuts a book into one record per bab or hadith, which leaves most of a screen empty.
// Neighbouring records are shown together until the screen is full; a record is never cut.

/** Letters (without harakat) that make about one and a half phone screens */
export const SCREEN_LETTERS = 900;

export interface ScreenUnit {
  volume: number;
  letters: number;
  /** False for pages with a Hashiyah: joining them would put one page's matn above another's commentary */
  joinable: boolean;
  startsKitab: boolean;
}

export function countLetters(text: string): number {
  return text.replace(/<[^>]+>|[\u064B-\u0652\u0670\s]/g, '').length;
}

export function startsKitab(title: string): boolean {
  return /^[([]?\s*كتاب(\s|$)/.test(title.replace(/[\u064B-\u0652\u0670]/g, '').trim());
}

/**
 * Groups unit indexes into screens. The opened page (`anchor`) always starts a screen, so a search hit or
 * an index entry lands at the top; screens before it are filled backwards from it.
 */
export function groupScreens(units: ScreenUnit[], anchor: number): number[][] {
  const fits = (group: number[], next: number, before: number) =>
    units[next].joinable &&
    units[before].joinable &&
    units[next].volume === units[before].volume &&
    group.reduce((sum, i) => sum + units[i].letters, units[next].letters) <= SCREEN_LETTERS;

  const after: number[][] = [];
  for (let i = anchor; i < units.length; i++) {
    const group = after[after.length - 1];
    if (group && !units[i].startsKitab && fits(group, i, group[group.length - 1])) group.push(i);
    else after.push([i]);
  }

  const behind: number[][] = [];
  for (let i = anchor - 1; i >= 0; i--) {
    const group = behind[0];
    if (group && !units[group[0]].startsKitab && fits(group, i, group[0])) group.unshift(i);
    else behind.unshift([i]);
  }

  return [...behind, ...after];
}
