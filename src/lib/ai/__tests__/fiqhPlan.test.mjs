import { dropRepeatedRefs } from '../../arabic/quoteMatch.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyQuestion, detectMadhhabs, fitToBudget, pickByTitle, priorityShelf, isBareDetailRequest, wantsDetail, chooseFocusRows } from '../fiqhPlan.ts';

test('madhhab is taken only from what the user named', () => {
  assert.deepEqual(detectMadhhabs('വുളൂവിന്റെ ഫർളുകൾ എത്ര?'), []);
  assert.deepEqual(detectMadhhabs('ഹനഫി മദ്ഹബിൽ എത്ര?'), ['hanafi']);
  assert.deepEqual(detectMadhhabs('ما حكمه عند الشافعية والحنابلة'), ['shafii', 'hanbali']);
  assert.equal(detectMadhhabs('നാലു മദ്ഹബും പറയൂ').length, 4);
});

test('question types', () => {
  assert.equal(classifyQuestion('ഉളുവിന്റെ ഫർള് എത്ര'), 'list');
  assert.equal(classifyQuestion('കടലാമ തിന്നുന്നതിന്റെ വിധി എന്ത്'), 'ruling');
  assert.equal(classifyQuestion('ما هو الخلاف في المسألة'), 'khilaf');
  assert.equal(classifyQuestion('ഇഅ്തികാഫ് എന്താണ്'), 'definition');
});

test('short books first for a list, the references first for a ruling', () => {
  assert.equal(priorityShelf(['shafii'], 'list')[0].titles[0], 'متن أبي شجاع');
  assert.equal(priorityShelf(['shafii'], 'ruling')[0].titles[0], 'تحفة المحتاج');
  assert.equal(priorityShelf([], 'list').length, 4);
});

test('a title that starts with the pattern wins', () => {
  const books = [{ title_ar: 'ترشيح المستفيدين على فتح المعين' }, { title_ar: 'فَتْحُ المعين بشرح قرة العين' }];
  assert.equal(pickByTitle(books, 'فتح المعين'), books[1]);
});

test('sources are dropped whole, and each preferred book keeps one', () => {
  const items = ['a', 'a', 'a', 'b'].map((book_id, i) => ({ book_id, i }));
  const kept = fitToBudget(items, new Set(['b']), 20, 10, () => 10);
  assert.deepEqual(kept.map((x) => x.i), [0, 3]);
});

test('a bare "explain" is about the earlier question; one with a topic is not', () => {
  for (const q of ['വിശദമാക്കൂ', 'فصّل الجواب', 'Explain in detail', 'വിശദീകരണം വേണം']) assert.ok(isBareDetailRequest(q), q);
  assert.equal(isBareDetailRequest('വുളൂവിനെ കുറിച്ച് വിശദമാക്കൂ'), false);
  assert.equal(wantsDetail('വുളൂവിനെ കുറിച്ച് വിശദമാക്കൂ'), true);
  assert.equal(wantsDetail('വുളൂവിന്റെ ഫർളുകൾ എത്ര'), false);
});

test('focused reading takes the best page of each book, and one more book that names the subject', () => {
  const rows = [
    { book_id: 'tuhfa', n: 0 },
    { book_id: 'other', n: 2 },
    { book_id: 'tuhfa', n: 2 },
    { book_id: 'nihaya', n: 3 },
    { book_id: 'mughni', n: 0 },
  ];
  const got = chooseFocusRows(rows, [['tuhfa'], ['nihaya'], ['mughni']], (r) => r.n, 1);
  assert.deepEqual(got, [rows[2], rows[3], rows[1]]);
});

test('a number repeated straight away is kept only after the last quote', () => {
  assert.equal(dropRepeatedRefs('«a» [3]، «b» [3].'), '«a»، «b» [3].');
  assert.equal(dropRepeatedRefs('«a» [3]، «b» [2]، «c» [3].'), '«a» [3]، «b» [2]، «c» [3].');
  assert.equal(dropRepeatedRefs('«a» [3]\n«b» [3]'), '«a» [3]\n«b» [3]');
});

test('matnOwner names the book a Hashiyah annotates, and leaves commentaries alone', async () => {
  const { matnOwner } = await import('../fiqhPlan.ts');
  assert.equal(matnOwner('ترشيح المستفيدين على فتح المعين'), 'فتح المعين للمليباري (وفي ضمنه متنه قرة العين)');
  assert.equal(matnOwner('حاشية البجيرمي على الخطيب = تحفة الحبيب على شرح الخطيب'), 'الإقناع للخطيب الشربيني (وفي ضمنه متن أبي شجاع)');
  assert.equal(matnOwner('تحفة المحتاج في شرح المنهاج وحواشي الشرواني والعبادي'), null);
  assert.equal(matnOwner('نهاية المحتاج إلى شرح المنهاج'), null);
});
