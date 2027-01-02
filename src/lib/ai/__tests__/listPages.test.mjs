import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseList, followList, listBlock } from '../listPages.ts';
import { normalizeArabicForSearch as n } from '../../arabic/normalize.ts';

// Numbered over many pages, with the list of wudu inside the first condition of the prayer
const numbered = {
  1: 'شروط الصلاة ثلاثة: أحدها: طهارة. وشروطه أي الوضوء كشروط الغسل اثنان: ١- أحدهما: ماء مطلق',
  2: '٢- وثانيهما: جري ماء على عضو',
  3: 'وفروضه ثلاثة: ١- أحدها: نية وضوء',
  4: '٢- وثانيها: غسل وجه ٣- وثالثها: غسل يديه',
  5: 'كلام آخر',
  6: 'وثانيها: طهارة بدن',
  7: 'وثالثها: ستر',
  8: 'شرط لصحة الجمعة ستة: ١- أحدها: وقوعها جماعة',
  9: '٢- وثانيها: أربعون',
  10: 'أركان الحج أي فروضه اثنان',
  11: '١- أحدهما: إحرام',
  12: '٢- وثانيهما: وقوف',
};
const short = {
  1: 'باب صفة الصلاة فروضها ثلاثة عشر الأول النية',
  2: 'الثاني التكبير الثالث القيام',
  3: 'الثالث عشر الترتيب <span data-type="title">فصل في سنن الصلاة</span> ويسن التلفظ بالنية',
  4: '<span data-type="title">فصل في أركان الصلاة على الميت</span> أركان صلاة الميت سبعة الأول النية',
  5: '<span data-type="title">فصل في زكاة التجارة</span> وفي التجارة ربع العشر وشروطها ستة',
  6: '"فصل" ويصح السلم حالا فيما تكامل فيه خمس شرائط أن يكون مضبوطا',
  7: '[شروط الجمعة]: وشروط صحة الجمعة ستة: ١ - أن تقام جماعة',
};
const follow = (q) => followList(numbered, q, n);
const block = (q) => listBlock(short, q, n).pages;

test('a numbered list is followed to its last item, past the lists inside it', () => {
  assert.deepEqual(follow('شروط الصلاة'), [1, 6, 7]);
  assert.deepEqual(follow('فروض الوضوء'), [3, 4]);
  assert.deepEqual(follow('أركان الحج'), [10, 11, 12]);
});

test('a numbered list that stops short of its own number is not used', () => {
  assert.deepEqual(follow('شروط الجمعة'), []);
});

test('a list in one place is read to the end of its chapter, whatever word the book uses', () => {
  assert.deepEqual(block('فروض الصلاة'), [1, 2, 3]);
  assert.deepEqual(block('كم أركان الصلاة'), [1, 2, 3]);
  assert.deepEqual(block('شروط السلم'), [6]);
});

test('the list of something narrower or else is not taken for it', () => {
  assert.deepEqual(block('شروط الزكاة'), []);
  assert.deepEqual(block('أركان النكاح'), []);
  assert.deepEqual(block('വുളൂഇന്റെ ഫർളുകൾ'), []);
});

test('the answer comes from one book only', () => {
  const pick = (q) => {
    const r = chooseList({ id: 'long', pages: numbered }, [null, { id: 'short', pages: short }], q, n);
    return r && [r.book.id, ...r.pages];
  };
  assert.deepEqual(pick('شروط الصلاة'), ['long', 1, 6, 7]);
  assert.deepEqual(pick('شروط الجمعة'), ['short', 7]);
  assert.equal(pick('أركان النكاح'), null);
});
