/**
 * Search with "match harakat" on: letters and harakat must be exactly as typed.
 * Pure function, no dependencies.
 */

// NFC puts shadda and its vowel in one fixed order; books and keyboards differ in it.
const prepare = (text: string) =>
  text.normalize('NFC').replace(/\u0640/g, '').replace(/\s+/g, ' ').trim();

/** keyword = every word somewhere on the page; phrase = the words together, in order. */
export function createHarakatMatcher(
  query: string,
  mode: 'keyword' | 'phrase'
): (pageText: string) => boolean {
  const q = prepare(query);
  const needles = mode === 'phrase' ? [q] : q.split(' ').slice(0, 12);
  return (pageText) => {
    if (!q) return false;
    const page = prepare(pageText);
    return needles.every((needle) => page.includes(needle));
  };
}
