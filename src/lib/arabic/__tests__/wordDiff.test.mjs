import test from 'node:test';
import assert from 'node:assert/strict';
import { wordDiff } from '../wordDiff.ts';

const changed = (a, b) => (wordDiff(a, b) || []).filter((p) => p.type !== 'same').map((p) => `${p.type}:${p.text}`);

test('shows only the words that changed and ignores nearby punctuation', () => {
  assert.deepEqual(changed('وقص شارب، وأنف لمن اعتاده،', 'وقص شارب، ونتف إبط وأنف لمن اعتاده'), ['ins:ونتف إبط']);
  assert.deepEqual(changed('قال الشافعى رحمه الله', 'قال الشافعي رحمه الله'), ['del:الشافعى', 'ins:الشافعي']);
});

test('a punctuation-only or harakat-only correction is still shown', () => {
  assert.deepEqual(changed('شارب ونتف', 'شارب، ونتف'), ['del:شارب', 'ins:شارب،']);
  assert.deepEqual(changed('كتب زيد', 'كُتِبَ زيد'), ['del:كتب', 'ins:كُتِبَ']);
});

test('equal text (whitespace aside) has no diff; an empty suggestion deletes everything', () => {
  assert.equal(wordDiff('نص  واحد', 'نص واحد'), null);
  assert.deepEqual(changed('نص زائد', ''), ['del:نص زائد']);
});
