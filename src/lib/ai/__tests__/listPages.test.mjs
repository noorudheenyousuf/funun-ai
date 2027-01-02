import test from 'node:test';
import assert from 'node:assert/strict';
import { findListPages } from '../listPages.ts';
import { normalizeArabicForSearch as n } from '../../arabic/normalize.ts';

const pages = {
  1: 'باب صفة الصلاة فروضها ثلاثة عشر الأول النية',
  2: 'الثاني التكبير الثالث القيام',
  3: 'الثالث عشر الترتيب <span data-type="title">فصل في سنن الصلاة</span> ويسن التلفظ بالنية',
  4: '<span data-type="title">فصل في أركان الصلاة على الميت</span> أركان صلاة الميت سبعة الأول النية',
  5: '<span data-type="title">فصل في زكاة التجارة</span> وفي التجارة ربع العشر وشروطها ستة',
  6: '"فصل" ويصح السلم حالا فيما تكامل فيه خمس شرائط أن يكون مضبوطا',
};
const find = (q, count) => findListPages(pages, q, n, count);

test('a list is read to its end, whatever word the book uses for it', () => {
  assert.deepEqual(find('فروض الصلاة'), [1, 2, 3]);
  assert.deepEqual(find('كم أركان الصلاة'), [1, 2, 3]);
  assert.deepEqual(find('أركان الصلاة', true), [1]);
  assert.deepEqual(find('شروط السلم'), [6]);
});

test('the list of something narrower or else is not taken for it', () => {
  assert.deepEqual(find('شروط الزكاة'), []);
  assert.deepEqual(find('أركان النكاح'), []);
  assert.deepEqual(find('വുളൂഇന്റെ ഫർളുകൾ'), []);
});
