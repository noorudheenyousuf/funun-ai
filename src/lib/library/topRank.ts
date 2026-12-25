/** Admin's Top 10 per discipline. Mirrors the SQL function `set_book_top_rank` (migration 0031). */
export const TOP_LIMIT = 10;

type Ranked = { id: string; categoryId: string | null; title_ar: string; topRank: number | null };

/** The ranked books of one discipline, first place first. */
export function topOfCategory<T extends Ranked>(books: T[], categoryId: string | null): T[] {
  return books
    .filter((b) => b.categoryId === categoryId && b.topRank != null)
    .sort((a, b) => a.topRank! - b.topRank! || a.title_ar.localeCompare(b.title_ar, 'ar'));
}

/** The books list after putting one book at `rank` (null removes it). */
export function withTopRank<T extends Ranked>(books: T[], id: string, rank: number | null): T[] {
  const book = books.find((b) => b.id === id);
  if (!book?.categoryId) return books;
  const ids = topOfCategory(books, book.categoryId)
    .map((b) => b.id)
    .filter((x) => x !== id);
  if (rank != null) ids.splice(Math.min(Math.max(rank, 1), ids.length + 1, TOP_LIMIT) - 1, 0, id);
  const place = new Map(ids.slice(0, TOP_LIMIT).map((x, i) => [x, i + 1]));
  return books.map((b) => (b.categoryId === book.categoryId ? { ...b, topRank: place.get(b.id) ?? null } : b));
}

/** Renumbers each discipline's Top 10 from 1, closing the gap a moved or deleted book leaves. */
export function compactRanks<T extends Ranked>(books: T[]): T[] {
  const place = new Map<string, number>();
  for (const categoryId of new Set(books.map((b) => b.categoryId))) {
    topOfCategory(books, categoryId).forEach((b, i) => place.set(b.id, i + 1));
  }
  return books.map((b) => ({ ...b, topRank: place.get(b.id) ?? null }));
}
