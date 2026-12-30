import test from 'node:test';
import assert from 'node:assert/strict';
import { splitMatnSharh } from '../matnSharh.ts';

const shown = (runs) => splitMatnSharh(runs)?.map((parts) => parts.map((p) => `${p.isMatn ? 'M' : 'S'}:${p.text}`));

test('matn and sharh on one line', () => {
  assert.deepEqual(shown(['ص الكلمة قول مفرد ش تطلق الكلمة']), [['M:الكلمة قول مفرد', 'S:تطلق الكلمة']]);
});

test('markers with a colon or a dash', () => {
  assert.deepEqual(shown(['قال:\nص: الكلمة.\nش- قدم']), [['S:قال:', 'M:الكلمة.', 'S:قدم']]);
});

test('a matn that began on the page before', () => {
  assert.deepEqual(shown(['فإما ترين ش لما فرغت']), [['M:فإما ترين', 'S:لما فرغت']]);
});

test('a matn that runs on past the page, over a heading', () => {
  assert.deepEqual(shown(['كلام ص', 'باب', 'وأما الفعل']), [['S:كلام'], ['M:باب'], ['M:وأما الفعل']]);
});

test('letters inside words and page references are not markers', () => {
  assert.equal(splitMatnSharh(['صلى الله [ص: ٥] ثم شرع']), null);
});
