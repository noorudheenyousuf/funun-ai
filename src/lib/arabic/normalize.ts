// ============================================================================
// FUNUN AI (فنون AI) — Non-Destructive Classical Arabic Text Utilities
// CRITICAL RULE: These functions return transformed strings for display or
//                search indexing ONLY. Never overwrite stored original_text.
// ============================================================================

const HARAKAT_REGEX = /[\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const READER_HARAKAT_REGEX = /[\u064B-\u0652\u0670\u06D6-\u06ED]/g;
const TATWEEL_REGEX = /\u0640/g;
const READER_STRAY_CHARS_REGEX = /[\u0640\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g;

/**
 * Prepares classical Arabic text for Shamela-style reader rendering:
 * - Applies Unicode NFC normalization so base letters and combining marks compose cleanly.
 * - Removes tatweel (U+0640) and stray zero-width/bidi control characters.
 * - When showHarakat is false, strips only U+064B-U+0652, U+0670, and U+06D6-U+06ED.
 */
export function prepareArabicReaderText(text: string, showHarakat: boolean): string {
  if (!text) return '';
  let out = text.normalize('NFC').replace(READER_STRAY_CHARS_REGEX, '');
  if (!showHarakat) {
    out = out.replace(READER_HARAKAT_REGEX, '');
  }
  return out;
}

/**
 * Strips Arabic diacritics (harakat / tashkeel) strictly for UI display when
 * the reader toggles "Hide Harakat (إخفاء التشكيل)".
 * Preserves all base letters, hamzas, and punctuation intact.
 */
export function stripHarakatForDisplay(originalArabicText: string): string {
  if (!originalArabicText) return '';
  return originalArabicText.replace(HARAKAT_REGEX, '');
}

/**
 * Normalizes Arabic text for search queries and search indexing while leaving
 * the stored original_text column untouched.
 */
export function normalizeArabicForSearch(input: string): string {
  if (!input) return '';
  return input
    .replace(HARAKAT_REGEX, '')
    .replace(TATWEEL_REGEX, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}
