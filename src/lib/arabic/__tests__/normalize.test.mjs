import test from 'node:test';
import assert from 'node:assert/strict';

const HARAKAT_REGEX = /[\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const TATWEEL_REGEX = /\u0640/g;

function stripHarakatForDisplay(text) {
  return text.replace(HARAKAT_REGEX, '');
}

function normalizeArabicForSearch(text) {
  return text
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

test('Preserves original Arabic text while stripping harakat non-destructively for display', () => {
  const original = 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ — قَالَ الشَّافِعِيُّ رَحِمَهُ اللَّهُ تَعَالَى';
  const snapshot = original;
  const withoutHarakat = stripHarakatForDisplay(original);

  assert.equal(original, snapshot, 'Original text must remain completely unaltered');
  assert.equal(withoutHarakat, 'بسم الله الرحمن الرحيم — قال الشافعي رحمه الله تعالى');
});

test('Normalizes Alef variants, Teh Marbuta, and Alef Maqsura for Arabic search indexing', () => {
  const passage = 'كِتَابُ الطَّهَارَةِ مِنْ نِهَايَةِ الْمُحْتَاجِ إِلَى شَرْحِ الْمِنْهَاجِ';
  const normalized = normalizeArabicForSearch(passage);

  assert.equal(normalized, 'كتاب الطهاره من نهايه المحتاج الي شرح المنهاج');
});
