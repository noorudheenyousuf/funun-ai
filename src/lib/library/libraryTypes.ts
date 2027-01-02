// What the browser gets of the library. The catalog itself stays on the server.
import type { LibraryBookWithMeta } from '@/components/library/LibraryBrowser';

export const LIBRARY_PAGE_SIZE = 48;
export const AUTHOR_PAGE_SIZE = 60;

/** The fields a book card and the My Shelf cards draw. */
export type LibraryCardBook = Pick<
  LibraryBookWithMeta,
  | 'id'
  | 'slug'
  | 'title_ar'
  | 'title_en'
  | 'authorNameAr'
  | 'authorNameEn'
  | 'authorDeathHijri'
  | 'cover_image_url'
  | 'categorySlug'
  | 'categoryNameAr'
  | 'madhhab'
  | 'total_volumes'
>;

export interface LibraryBooksPage {
  books: LibraryCardBook[];
  /** Every book that matches, not only the ones in `books` */
  total: number;
}

export interface LibraryAuthorName {
  id: string;
  name_ar: string;
  name_en?: string | null;
}

export interface LibraryAuthorsPage {
  authors: LibraryAuthorName[];
  total: number;
}
