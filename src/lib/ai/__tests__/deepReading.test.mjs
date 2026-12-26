import test from 'node:test';
import assert from 'node:assert/strict';
import { DEEP_ROUNDS, parseMove, readDeeply } from '../deepReading.ts';

const page = (book, n, text = '') => ({ book_id: book, book_title_ar: book, volume_number: 1, page_number: n, text });

function setup(replies, more = {}) {
  const seen = [];
  const searches = [];
  const options = {
    question: 'ما حكم اقتناء الكلب',
    shelves: [
      { name: 'shafii', books: [{ id: 'tuhfa', title: 'تحفة' }] },
      { name: 'maliki', books: [{ id: 'dusuqi', title: 'الدسوقي' }] },
    ],
    start: [page('tuhfa', 10, 'وصية')],
    ask: async (messages) => {
      seen.push(messages.map((m) => m.content).join('\n'));
      return replies.length > 1 ? replies.shift() : replies[0];
    },
    search: async (ids, subject, action) => {
      searches.push([ids, subject, action]);
      return [page('dusuqi', 1094, 'ويجوز اتخاذه')];
    },
    open: async (row, step) => (row.page_number + step > 0 ? page(row.book_id, row.page_number + step, 'whole') : null),
    excerpt: (r) => r.text,
    text: (r) => r.text,
    until: Date.now() + 60_000,
    ...more,
  };
  return { options, seen, searches };
}

test('searches again, opens the next page and returns what it settled on', async () => {
  const { options, seen, searches } = setup([
    '```json\n{"search":[{"books":["B2"],"subject":["كلب"],"action":["اتخاذ"]}],"open":["P1+1"],"done":null}\n```',
    '{"done":["P2","P3","P2","P99"]}',
  ]);
  const got = await readDeeply(options);
  assert.deepEqual(got.map((p) => `${p.book_id}/${p.page_number}`), ['dusuqi/1094', 'tuhfa/11']);
  assert.deepEqual(searches, [[['dusuqi'], ['كلب'], ['اتخاذ']]]);
  assert.match(seen[1], /P2 \| dusuqi \| 1\/1094/);
  assert.match(seen[1], /Whole page P3/);
});

test('is told to finish after its last round, and gives up if it does not', async () => {
  const { options, seen } = setup(['{"open":["P1"]}']);
  assert.equal(await readDeeply(options), null);
  assert.equal(seen.length, DEEP_ROUNDS);
  assert.match(seen.at(-1), /No more searching/);
  const late = setup(['{"open":["P1"]}', '{"done":["P1"]}'], { until: Date.now() - 1 });
  assert.equal((await readDeeply(late.options)).length, 1);
  assert.match(late.seen[1], /No more searching/);
});

test('a reply that is no move ends it', async () => {
  assert.equal(parseMove('sorry'), null);
  assert.equal(parseMove('{"search":[{"subject":[]}],"done":[]}').done, null);
  assert.equal(await readDeeply(setup(['لا أدري']).options), null);
});
