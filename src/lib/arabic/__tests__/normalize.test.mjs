import test from 'node:test';
import assert from 'node:assert/strict';
import { stripHarakatForDisplay, normalizeArabicForSearch } from '../normalize.ts';
import { parseShamelaPage, cleanShamelaPlainText } from '../shamelaMarkup.ts';
import {
  transliterateArabicToLatin,
  matchesBookSearchQuery,
} from '../transliterate.ts';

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

test('Separates Tuhfat al-Muhtaj, Hashiyat al-Shirwani (<s0>), and Ibn Qasim (<s1>) without HTML tag leaks', () => {
  const rawPage = [
    '<span data-type="title" id=toc-2>(كِتَابُ أَحْكَامِ الطَّهَارَةِ)</span>',
    'قَالَ اللَّهُ تَعَالَى ﴿وَأَنْزَلْنَا مِنَ السَّمَاءِ مَاءً طَهُورًا﴾',
    '<hr><s0>',
    '(قَوْلُهُ الطَّهَارَةِ) أَيْ النَّظَافَةِ شَرْعًا.',
    '<hr><s1>',
    'قَوْلُهُ مَاءً طَهُورًا أَيْ مُطَهِّرًا لِغَيْرِهِ.',
  ].join('\n');

  const shorts = {
    '0': '[حاشية الشرواني]',
    '1': '[حاشية ابن قاسم العبادي]',
  };

  const layers = parseShamelaPage(rawPage, 'تحفة المحتاج — المتن والشرح', shorts);
  assert.equal(layers.length, 3);
  assert.equal(layers[0].key, 'matn');
  assert.equal(layers[0].isHashiyah, false);
  assert.equal(layers[0].segments[0].type, 'title');
  assert.equal(layers[0].segments[0].text, '(كِتَابُ أَحْكَامِ الطَّهَارَةِ)');
  assert.equal(layers[0].segments[1].type, 'text');
  assert.ok(layers[0].segments[1].text.includes('طَهُورًا'));

  assert.equal(layers[1].key, 's0');
  assert.equal(layers[1].isHashiyah, true);
  assert.equal(layers[1].labelAr, 'حاشية الشرواني');
  assert.ok(!layers[1].plainText.includes('<'));

  assert.equal(layers[2].key, 's1');
  assert.equal(layers[2].isHashiyah, true);
  assert.equal(layers[2].labelAr, 'حاشية ابن قاسم العبادي');
  assert.ok(!layers[2].plainText.includes('<'));

  const clean = cleanShamelaPlainText(rawPage);
  assert.ok(!clean.includes('<span'));
  assert.ok(!clean.includes('<hr'));
  assert.ok(!clean.includes('<s0>'));
  assert.ok(!clean.includes('<s1>'));
  assert.ok(clean.includes('الطَّهَارَةِ'));
});

test('Transliterates classical Arabic book titles without AI and matches phonetic English queries', () => {
  const en = transliterateArabicToLatin('تحفة المحتاج في شرح المنهاج');
  assert.equal(en, 'Tuhfat al-Muhtaj fi Sharh al-Minhaj');

  assert.ok(
    matchesBookSearchQuery('thuhfat al muhthaj', {
      titleAr: 'تحفة المحتاج في شرح المنهاج',
      titleEn: en,
    }),
    'Phonetic variant "thuhfat al muhthaj" should match Tuhfat al-Muhtaj'
  );

  assert.ok(
    matchesBookSearchQuery('ibn hajar', {
      titleAr: 'المنهاج القويم',
      authorAr: 'ابن حجر الهيتمي',
      authorEn: 'Ibn Hajar al-Haytami',
    }),
    'English author query should match authorEn'
  );
});
