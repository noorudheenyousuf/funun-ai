// Reader text settings. Digital and book style each keep their own font, weight, size and spacing.

import type { ReaderStyle } from '@/components/reader/LayerSeparator';

export type ReaderFont = 'scheherazade' | 'naskh' | 'amiri';

export interface StyleType {
  fontFamily: ReaderFont;
  heavy: boolean;
  /** null = the style's default size */
  fontSize: number | null;
  lineHeight: number | null;
}

export type TypeByStyle = Record<ReaderStyle, StyleType>;

/** What follows the reader to other devices: font and weight. Sizes stay on the device. */
export interface ReaderFonts {
  digital: { fontFamily: ReaderFont; heavy: boolean };
  book: { fontFamily: ReaderFont; heavy: boolean };
  /** When the reader chose it; the newer of account and device wins */
  at: number;
}

export const DEFAULT_TYPE: StyleType = {
  fontFamily: 'scheherazade',
  heavy: true,
  fontSize: null,
  lineHeight: null,
};

export const LINE_HEIGHT: Record<ReaderStyle, { def: number; min: number; max: number }> = {
  digital: { def: 2.1, min: 1.8, max: 2.6 },
  book: { def: 1.7, min: 1.5, max: 2.4 },
};

export function isReaderFont(value: unknown): value is ReaderFont {
  return value === 'scheherazade' || value === 'naskh' || value === 'amiri';
}

export function parseReaderFonts(value: unknown): ReaderFonts | null {
  const v = value as Partial<ReaderFonts> | null | undefined;
  if (!v || typeof v.at !== 'number' || !Number.isFinite(v.at)) return null;
  const { digital, book } = v;
  if (!digital || !book || !isReaderFont(digital.fontFamily) || !isReaderFont(book.fontFamily)) return null;
  return {
    digital: { fontFamily: digital.fontFamily, heavy: digital.heavy !== false },
    book: { fontFamily: book.fontFamily, heavy: book.heavy !== false },
    at: v.at,
  };
}

/**
 * Letter size on a printed sheet 600 wide, fixed per book so all its pages match.
 * Compressed bytes per page tell a sparse book from a dense one (Tuhfa with its Hashiyahs).
 */
export function sheetFontSize(
  volumes: Array<{ compressed_bytes?: number | null; total_pages?: number | null }>
): number {
  let bytes = 0;
  let pages = 0;
  for (const v of volumes) {
    if (!v.compressed_bytes || !v.total_pages) continue;
    bytes += v.compressed_bytes;
    pages += v.total_pages;
  }
  if (!pages) return 21;
  const perPage = bytes / pages;
  return perPage < 600 ? 24 : perPage < 1100 ? 21 : 17;
}

/** Books whose bracketed words are the matn (bold in print, as are the Hashiyah's «قوله»). */
export const BRACKET_MATN_BOOKS: ReadonlySet<string> = new Set(['shamela-9059']); // تحفة المحتاج
