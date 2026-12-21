import test from 'node:test';
import assert from 'node:assert/strict';
import {
  makePointId,
  normalizeArabicForQdrant,
  splitPageIntoLayeredChunks,
  buildPageChunks,
} from '../chunker.ts';

// Expected values were produced by workers/importer/index_qdrant_vectors.py (the reference).

test('point id equals Python uuid5(NAMESPACE_URL, "funun:slug:vN:pN:cN")', () => {
  assert.equal(makePointId('shamela-9059', 1, 12, 0), '36099dbd-0a62-5dc1-818a-d3e760e26ad1');
});

test('normalization matches the Python indexer', () => {
  assert.equal(normalizeArabicForQdrant('إِنَّ المَدرَسَةَ كَبِيرَةٌ ـــ على'), 'ان المدرسه كبيره علي');
});

test('layer split matches the Python indexer', () => {
  const raw =
    'قَالَ الشَّافِعِيُّ رَحِمَهُ اللَّهُ تَعَالَى: <hr><s1>الْمَاءُ الطَّهُورُ ما يُتَطَهَّرُ بِهِ وَقَالَ أَبُو حَنِيفَةَ';
  assert.deepEqual(splitPageIntoLayeredChunks(raw), [
    ['matn', 'قَالَ الشَّافِعِيُّ رَحِمَهُ اللَّهُ تَعَالَى:'],
    ['hashiyah_1', 'الْمَاءُ الطَّهُورُ ما يُتَطَهَّرُ بِهِ وَقَالَ أَبُو حَنِيفَةَ'],
  ]);
});

test('long pages are cut into overlapping chunks (same count as Python)', () => {
  assert.equal(splitPageIntoLayeredChunks('كلمة '.repeat(500)).length, 2);
});

test('buildPageChunks fills ids, payload text and the embedding input', () => {
  const chunks = buildPageChunks({
    slug: 'shamela-9059',
    titleAr: 'كتاب',
    volumeNumber: 1,
    pageNumber: 12,
    rawPage: 'الْمَاءُ الطَّهُورُ ما يُتَطَهَّرُ بِهِ',
  });
  assert.equal(chunks.length, 1);
  assert.equal(chunks[0].pointId, '36099dbd-0a62-5dc1-818a-d3e760e26ad1');
  assert.equal(chunks[0].textBlockId, 'gz-shamela-9059-v1-p12');
  assert.equal(chunks[0].normText, 'الماء الطهور ما يتطهر به');
  assert.ok(chunks[0].embedInput.startsWith('كتاب — '));
});
