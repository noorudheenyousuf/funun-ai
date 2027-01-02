import test from 'node:test';
import assert from 'node:assert/strict';
import { createQuoteGuard, latinRefs } from '../quoteGuard.ts';

const TUHFA =
  'لا أثر له؛ لأنه لا نجاسة على الأجواف كما نص عليه (فرع) يَحْرُمُ اقْتِنَاءُ كَلْبٍ ضَارٍ، وَمَا لَا نَفْعَ فِيهِ مُطْلَقًا، وَكَذَا مَا فِيهِ نَفْعٌ إلَّا إنْ أَرَادَ بِهِ الصَّيْدَ حَالًا لِيَصْطَادَ بِهِ إنْ تَأَهَّلَ لَهُ، أَوْ حِفْظَ نَحْوِ زَرْعٍ، أَوْ دَارٍ بَعْدَ مِلْكِهِمَا لَا قَبْلَهُ، وَيَجُوزُ تَرْبِيَةُ جَرْوٍ لِذَلِكَ، وكذا اقتناء كبير لتعليمه';
const RADD = 'فلا بأس به ومثله سائر السباع عيني وَجَازَ اقْتِنَاؤُهُ لِصَيْدٍ وَحِرَاسَةِ مَاشِيَةٍ وَزَرْعٍ إجْمَاعًا (كما صح بيع خرء حمام كثير)';
const MUGHNI = 'ويجوز اقتناء الكلب لمن يصيد به، ولا يجوز اقتناؤه لغير مالك ماشية ليحفظها به إذا ملكها، ولا يجوز اقتناء الخنزير مطلقا';
const KASHSHAF = '(ويَحرم اقتناؤه) أي: الكلب (كـ) ــما يَحرم اقتناء (خنزير، ولو لحفظ البيوت، ونحوها إلا كلب ماشية، أو صَيدٍ، وحَرْث) متفق عليه (¬١)، وإنما يجوز';
const sources = [
  { book: 't', text: TUHFA },
  { book: 'r', text: RADD },
  { book: 'm', text: MUGHNI },
  { book: 'k', text: KASHSHAF },
];

/** The result must not depend on how the answer is cut into pieces. */
function run(answer, names = ['تحفة المحتاج في شرح المنهاج']) {
  const results = [1, 7, answer.length].map((size) => {
    const guard = createQuoteGuard(sources, names);
    let out = '';
    for (let i = 0; i < answer.length; i += size) out += guard.push(answer.slice(i, i + size));
    out += guard.flush();
    return { out };
  });
  assert.deepEqual(results[1], results[0]);
  assert.deepEqual(results[2], results[0]);
  return results[0];
}

test('one kind of number', () => {
  assert.equal(latinRefs('حرام [١١] و[٢][٥] و[١، ٢]'), 'حرام [11] و[2][5] و[1، 2]');
  assert.equal(latinRefs('١. **الحنفي**: سنة ١٤٤٠'), '1. **الحنفي**: سنة ١٤٤٠');
  assert.equal(run('١. مباح «وجاز اقتناؤه لصيد» [٢].\n٢. قول').out, '1. مباح «وجاز اقتناؤه لصيد» [2].\n2. قول');
});

test('the book’s own words stay as they are', () => {
  for (const a of [
    'يجوز «وَجَازَ اقتناؤه لصيد وحراسة ماشية وزرع إجماعاً» [2]، ثم كلام.',
    'يحرم «ويَحرم اقتناؤه أي: الكلب كـ ما يَحرم اقتناء خنزير، ولو لحفظ البيوت» [4].',
    'جاء في «تحفة المحتاج في شرح المنهاج» أنه «يحرم» [1].',
    'plain text [1] and [2][3], no quote',
    '**الشافعي**: «جَازَ اقْتِنَاؤُهُ» [2]\n\nسطر',
  ]) {
    assert.deepEqual(run(a), { out: a });
  }
});

test('a ruling turned round is replaced by the book’s sentence', () => {
  const { out } = run('يجوز لحاجة: «ويجوز اقْتِنَاءِ كَلْبٍ إلَّا إنْ أَرَادَ بِهِ الصَّيْدَ حَالًا لِيَصْطَادَ بِهِ إنْ تَأَهَّلَ لَهُ، أَوْ حِفْظَ نَحْوِ زَرْعٍ» [1]، وفي');
  assert.match(out, /«يَحْرُمُ اقْتِنَاءُ كَلْبٍ ضَارٍ، .*نَحْوِ زَرْعٍ» \[1\]، وفي$/);
});

test('a «لا» cut off before the quote comes back', () => {
  assert.match(run('«يجوز اقتناء الخنزير مطلقا» [3].').out, /^«ولا يجوز اقتناء الخنزير مطلقا» \[3\]\.$/);
  // The AI wrote the «لا» itself, or the words also stand without it
  assert.equal(run('لا «يجوز اقتناء الخنزير مطلقا» [3].').out, 'لا «يجوز اقتناء الخنزير مطلقا» [3].');
  assert.equal(run('«يجوز اقتناء» [3].').out, '«يجوز اقتناء» [3].');
});

test('a small slip is mended', () => {
  assert.deepEqual(run('«جاز اقتنائه لصيد وحراسة ماشية» [2].'), { out: '«وَجَازَ اقْتِنَاؤُهُ لِصَيْدٍ وَحِرَاسَةِ مَاشِيَةٍ» [2].' });
});

test('a wrong number is put right', () => {
  assert.equal(run('«وجاز اقتناؤه لصيد وحراسة ماشية» [1].').out, '«وجاز اقتناؤه لصيد وحراسة ماشية» [2].');
  assert.equal(run('«يحرم اقتناء كلب ضار» و«وجاز اقتناؤه لصيد» [1].').out, '«يحرم اقتناء كلب ضار» و«وجاز اقتناؤه لصيد» [2] [1].');
});

test('words that stand in no source are not shown as a quote', () => {
  const { out } = run('قال «هذا كلام طويل لا يوجد في شيء من الكتب أبدا» [1].');
  assert.equal(out, 'قال [1].');
  assert.equal(run('وهو «مندوب» [1] عندهم').out, 'وهو مندوب [1] عندهم');
  assert.equal(run('«لم أقف على المسألة في النصوص المسترجعة»').out, 'لم أقف على المسألة في النصوص المسترجعة');
  assert.equal(run('حكمه: «هذا كلام طويل لا يوجد في شيء من الكتب» [1] ثم').out, 'حكمه: [1] ثم');
});

test('an answer that stops inside a quote shows no half mark', () => {
  assert.equal(run('يحرم «يحرم اقتناء كل').out, 'يحرم يحرم اقتناء كل');
});

test('«اهـ» is not joined to the next word', () => {
  const guard = createQuoteGuard([{ book: 'a', text: 'علمت تحريم ذلك اهـ قوله الرجل والمرأة' }]);
  const a = '«تحريم ذلك اهـ قوله الرجل» [1]';
  assert.equal(guard.push(a) + guard.flush(), a);
});

test('a mended quote does not reach back into the item of a list before it', () => {
  const text = 'ويستحب تخليل اللحية الكثة بأصابعه من أسفل الثالث غسل اليدين مع المرفقين وما عليهما الرابع مسح شيء من بشرة الرأس أو شعره في حده';
  const guard = createQuoteGuard([{ book: 'a', text }]);
  assert.equal(
    guard.push('«ثم مسح شيء من بشرة الرأس أو شعره في حده» [1]') + guard.flush(),
    '«مسح شيء من بشرة الرأس أو شعره في حده» [1]'
  );
  // «التشهد الأول» is no item of a list: the ruling before it stays
  const other = createQuoteGuard([{ book: 'a', text: 'ويكره بعد التشهد الأول تطويل الجلوس للإمام والمنفرد' }]);
  assert.match(other.push('«ثم تطويل الجلوس للإمام والمنفرد» [1]') + other.flush(), /«ويكره بعد التشهد الأول/);
});

test('an item of a list is shown once, without the book’s own count', () => {
  const pages = [
    { book: 'f', text: 'أركان الصلاة: ١- نية,' },
    { book: 'f', text: 'أركان الصلاة أي فروضها: أربعة عشر' },
    { book: 'f', text: 'وثانيها: تكبير تحرم للخبر' },
    { book: 'f', text: '٥- وخامِسُها: ركوع بانحناء ١٢- وثاني عشرها: قعود لهما أي للتشهد' },
  ];
  const check = (answer, expected) => {
    for (const size of [1, 2, 7, answer.length]) {
      const guard = createQuoteGuard(pages);
      let out = '';
      for (let i = 0; i < answer.length; i += size) out += guard.push(answer.slice(i, i + size));
      assert.equal(out + guard.flush(), expected, `pieces of ${size}`);
    }
  };
  check(
    'أركان الصلاة أربعة عشر ركنا:\n1. النية «١- نية» [2]\n2. تكبير تحرم «٢- تكبير تحرم» [3]\n٥. ركوع «٥- وخامِسُها: ركوع» [4]\n12. **قعود لهما** «١٢- وثاني عشرها: قعود لهما» [4]',
    'أركان الصلاة أربعة عشر ركنا:\n1. «نية» [1]\n2. «تكبير تحرم» [3]\n5. «ركوع» [4]\n12. «قعود لهما» [4]'
  );
  // A name in another language, or other words, stays beside its quote
  check('5. റുകൂഅ് «٥- وخامسها: ركوع» [4]', '5. റുകൂഅ് «ركوع» [4]');
  check('5. الانحناء «ركوع بانحناء» [4]\n\nانتهى', '5. الانحناء «ركوع بانحناء» [4]\n\nانتهى');
  // «كما في» without a book, and a quote that begins with the name
  check(
    '1. النية، كما في «أركان الصلاة: ١- نية» [1].\n5. ركوع، كما في «ركوع بانحناء» [4].',
    '1. «نية» [1].\n5. «ركوع بانحناء» [4].'
  );
  check('1. ركوع كما في فتح المعين «ركوع بانحناء» [4]', '1. ركوع كما في فتح المعين «ركوع بانحناء» [4]');
  // Outside a list nothing is taken away
  check('ركوع «٥- وخامسها: ركوع» [4]', 'ركوع «٥- وخامسها: ركوع» [4]');
});
