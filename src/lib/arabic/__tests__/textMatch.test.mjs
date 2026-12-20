import test from 'node:test';
import assert from 'node:assert/strict';
import { foldForCompare, locateSelection, extractContext } from '../textMatch.ts';

const PAGE =
  'قَالَ الشَّافِعِيُّ رَحِمَهُ اللَّهُ تَعَالَى: <hr><s1>الْمَاءُ   الطَّهُورُ\nمَا يُتَطَهَّرُ بِهِ وَقَالَ أَبُو حَنِيفَةَ';

test('fold ignores harakat, tatweel, bidi marks and whitespace differences', () => {
  assert.equal(foldForCompare('الشَّافِعِيُّ'), foldForCompare('الشافعي'));
  assert.equal(foldForCompare('الـمـاء\u200F   الطهور'), 'الماء الطهور');
  assert.equal(foldForCompare('أَحْمَد'), foldForCompare('احمد'));
});

test('locates a harakat-free selection inside a vowelled page with markup', () => {
  const hit = locateSelection(PAGE, 'الماء الطهور ما يتطهر به');
  assert.ok(hit);
  const slice = PAGE.slice(hit.start, hit.end);
  assert.ok(slice.startsWith('الْمَاءُ'), slice);
  assert.ok(slice.endsWith('بِهِ'), slice);
});

test('locates a vowelled selection inside plain page text', () => {
  const hit = locateSelection('قال الشافعي رحمه الله', 'الشَّافِعِيُّ رَحِمَهُ');
  assert.ok(hit);
  assert.equal('قال الشافعي رحمه الله'.slice(hit.start, hit.end), 'الشافعي رحمه');
});

test('returns null when text is not on the page', () => {
  assert.equal(locateSelection(PAGE, 'كتاب الصلاة'), null);
});

test('uses context to choose between repeated occurrences', () => {
  const page = 'باب أ الله اكبر ثم باب ب الله اكبر ثم النهاية';
  const hit = locateSelection(page, 'الله اكبر', { before: 'باب ب', after: 'ثم النهاية' });
  assert.ok(hit);
  assert.equal(hit.occurrences, 2);
  assert.equal(hit.start, page.lastIndexOf('الله اكبر'));
});

test('extracts a few words of plain context on both sides', () => {
  const hit = locateSelection(PAGE, 'الماء الطهور');
  assert.ok(hit);
  const ctx = extractContext(PAGE, hit.start, hit.end, 3);
  assert.equal(ctx.before.split(' ').length, 3);
  assert.ok(!ctx.before.includes('<'));
  assert.ok(ctx.after.startsWith('مَا يُتَطَهَّرُ'));
});
