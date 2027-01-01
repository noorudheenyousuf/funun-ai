import { dropRepeatedRefs } from '../../arabic/quoteMatch.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyQuestion, detectMadhhabs, fitToBudget, pickByTitle, priorityShelf, isBareDetailRequest, wantsDetail, focusCandidates, choosePages, namesAuthor, topicScorer, firstPagesFirst, nextTitles,
  rawTopicTest,
  rulingLines,
  readingTitles,
  shareAmongMadhhabs,
  withBestPages,
} from '../fiqhPlan.ts';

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
  // «حكم» holds the letters of «كم»
  assert.equal(classifyQuestion('ما حكم اقتناء الكلب'), 'ruling');
  assert.equal(classifyQuestion('كم فروض الوضوء'), 'list');
  assert.equal(classifyQuestion('وكم ركعة في الوتر'), 'list');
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

test('candidate pages per book: search hits first, then the direct reading, plus one other book', () => {
  const row = (book_id, page_number, n) => ({ book_id, page_number, n });
  const ranked = [row('tuhfa', 1, 1), row('tuhfa', 2, 2), row('other', 9, 2), row('mughni', 3, 0)];
  const scanned = [row('tuhfa', 2, 2), row('tuhfa', 7, 3)];
  const got = focusCandidates(ranked, scanned, [['tuhfa'], ['mughni']], (r) => r.n, 1);
  assert.deepEqual(got.map((g) => g.map((r) => r.page_number)), [[2, 1, 7], [9]]);
});

test('the pages opened: what the model chose, two a book at most, first pages before second ones', () => {
  const candidates = [['a1', 'a2', 'a3'], ['b1', 'b2']];
  assert.deepEqual(firstPagesFirst(choosePages(candidates, 'Pages: [3,1,2,5]')), ['a3', 'b2', 'a1']);
  assert.deepEqual(choosePages(candidates, 'no idea'), [['a1'], ['b1']]);
  // Nothing chosen from a book: its pages are turned down, not sent anyway
  assert.deepEqual(choosePages(candidates, '[2]'), [['a2'], []]);
  assert.deepEqual(choosePages(candidates, '[]'), [[], []]);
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

test('below the line of a book printed under its matn stands the book itself, not a Hashiyah', async () => {
  const { layerName } = await import('../fiqhPlan.ts');
  const above = { key: 'matn', labelAr: '', isHashiyah: false };
  const below = { key: 's0', labelAr: 'الشرح / الحاشية', isHashiyah: true };
  const fath = 'فتح المعين بشرح قرة العين بمهمات الدين';
  assert.deepEqual(layerName(fath, above), { label: 'المتن: قرة العين للمليباري', isHashiyah: false });
  assert.deepEqual(layerName(fath, below), { label: 'الشرح', isHashiyah: false });
  assert.equal(layerName('مغني المحتاج إلى معرفة معاني ألفاظ المنهاج', below).isHashiyah, false);
  for (const other of ['ترشيح المستفيدين على فتح المعين', 'نهاية المحتاج إلى شرح المنهاج']) {
    assert.deepEqual(layerName(other, above), { label: 'المتن / الشرح', isHashiyah: false });
    assert.deepEqual(layerName(other, below), { label: 'الشرح / الحاشية', isHashiyah: true });
  }
});

test('the Shafii school is not the author al-Shafii', () => {
  const author = 'الشافعي';
  assert.equal(namesAuthor('ما حكم اكل السلحفاه عند الشافعيه؟', author), false);
  assert.equal(namesAuthor('ما حكمه في المذهب الشافعي', author), false);
  assert.equal(namesAuthor('ما حكمه في مذهب الامام الشافعي', author), false);
  assert.equal(namesAuthor('ماذا قال الامام الشافعي؟', author), true);
  assert.equal(namesAuthor('كتاب الام للشافعي', author), true);
});

test('a page is scored by the subject of the question, not by its longest word', () => {
  const score = topicScorer(['كلب', 'كلاب'], ['اقتناء', 'اتخاذ', 'تربيه']);
  // Dusuqi 1/64: gold and silver vessels
  assert.equal(score('وحرم اناء نقد واقتناوه وفي حرمه استعمال او اقتناء الاناء'), 0);
  // Dusuqi 3/11: the ruling, in another word
  assert.ok(score('لا ككلب صيد وحراسه واولي غيرهما ويجوز اتخاذه لهما') > 4);
  // Radd al-Muhtar 3/115: a dog, but another question
  const khalwa = score('والكلب يمنع ان كان عقورا');
  assert.ok(khalwa >= 1 && khalwa < 2);
});

test('short words are matched whole, longer ones with their endings', () => {
  assert.equal(topicScorer(['ربا'], [])('ضربا شديدا واربا بنفسه'), 0);
  assert.ok(topicScorer(['الربا'], [])('باب الربا') > 0);
  assert.ok(topicScorer(['هره'], [])('وسور هرته طاهر') > 0);
  assert.equal(topicScorer(['اناء الذهب'], [])('كسر الاناء'), 0);
  assert.ok(topicScorer(['اناء الذهب'], [])('يحرم اناء من ذهب') > 0);
  assert.equal(topicScorer([], ['بيع'])('بيع'), 0);
});

test('the next books of a madhhab are those not opened yet', () => {
  const opened = priorityShelf([], 'ruling').find((s) => s.madhhab === 'hanafi').titles;
  assert.deepEqual(nextTitles('hanafi').filter((title) => !opened.includes(title)), ['البحر الرائق', 'بدائع الصنائع']);
});

test('a page that states the ruling beats one that only argues from it', () => {
  const score = topicScorer(['كلب', 'كلاب'], ['اقتناء', 'اتخاذ']);
  const ruling = 'ويجوز اقتناء الكلب لمن يصيد به او يحفظ به نحو ماشيه';
  const purity = 'وخنزير لانه اسوا حالا من الكلب لانه لا يقبل الانتفاع ولا هذا الاقتناء'.repeat(3);
  assert.ok(score(ruling) > score(purity));
  assert.equal(score('ويجوز اقتناء الخنزير'), 0);
});

test('the quick test on the printed page finds the word with its harakat, but not inside another', () => {
  const dog = rawTopicTest(['كلب'], ['اقتناء']);
  assert.ok(dog('وَاقْتِنَاءُ الْكَلْبِ لِمَنْ يَصِيدُ بِهِ'));
  assert.ok(!dog('وَاقْتِنَاءُ الْخِنْزِيرِ'));
  const cat = rawTopicTest(['هره', 'هر'], []);
  assert.ok(cat('(وَيَجُوزُ بَيْعُ هِرٍّ)'));
  assert.ok(cat('سُؤْرُ الْهِرَّةِ طَاهِرٌ'));
  assert.ok(!cat('وَهُوَ ظَاهِرٌ فِي شَهْرِ رَمَضَانَ'));
});

test('several madhhabs share the pages, and Shafii has Mughni and Fath al-Muin', () => {
  assert.ok(readingTitles('shafii').includes('مغني المحتاج') && readingTitles('shafii').includes('فتح المعين'));
  assert.deepEqual(shareAmongMadhhabs([[['t1', 't2'], ['n1']], [['r1']], [], [['k1'], ['w1']]], 2), ['t1', 'r1', 'k1', 'n1', 'w1']);
});

test('after reading the whole books the score alone orders the candidates', () => {
  const row = (page_number, value) => ({ book_id: 'a', volume_number: 1, page_number, value });
  const picked = focusCandidates([row(1, 1), row(2, 2)], [row(3, 9), row(4, 8)], [['a']], (r) => r.value, 0, 0, 2);
  assert.deepEqual(picked[0].map((r) => r.page_number), [3, 4]);
});

test('a verbal noun finds its verb and the other way round', () => {
  const page = 'واذن في كلب الصيد ويجوز اتخاذه لهما';
  for (const action of ['اتخذ', 'اتخاذ']) assert.ok(topicScorer(['كلب'], [action])(page) >= 8, action);
  assert.ok(topicScorer(['كلب'], ['اقتناء'])('ومن اقتني كلبا') >= 4);
  assert.ok(topicScorer(['كلب'], ['اقتناء'])('ولا يقتني كلبا') >= 4);
  assert.ok(rawTopicTest(['كلب'], ['اتخذ'])('وَيَجُوزُ اتِّخَاذُ الْكَلْبِ'));
  assert.ok(!rawTopicTest(['كلب'], ['اتخذ'])('وَأَخَذَ الْكَلْبُ'));
});

test('a page that rules on the thing itself stands before one on a bequest or a liability', () => {
  const score = topicScorer(['كلب'], ['اقتناء', 'اتخاذ']);
  const direct = score('فرع يحرم اقتناء كلب ضار');
  assert.ok(direct > score('تصح الوصيه بكلب يحل اقتناوه'));
  assert.ok(direct > score('فان اتخذ الكلب بوجه جايز فلا ضمان عليه'));
  // Asked about the bequest itself, it is no side matter
  const bequest = topicScorer(['كلب'], ['وصيه']);
  assert.ok(bequest('تصح الوصيه بكلب') >= 8);
});

test('the page ranked first is read even when the small model passed over it', () => {
  const score = (n) => n;
  assert.deepEqual(withBestPages([[5], []], [[30, 5], [10, 2]], score, 24), [[30], [5], []]);
  assert.deepEqual(withBestPages([[30]], [[30, 5]], score, 24), [[30]]);
});

test('the sentences that rule are found in the book\u2019s words, both sides of them', () => {
  const plain = (w) => w.replace(/[\u064B-\u0652\u0670\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي');
  const lines = (text) => rulingLines(text, ['كلب', 'كلاب'], ['اقتناء', 'اتخاذ'], plain);
  const filler = 'وتشرب اللحم بلعابه لا أثر له كما نص عليه الأصحاب في كتبهم. '.repeat(12);
  // Tuhfa: a prohibition with its exception
  const tuhfa = lines(`${filler}(فرع) يَحْرُمُ اقْتِنَاءُ كَلْبٍ ضَارٍ، وَمَا لَا نَفْعَ فِيهِ مُطْلَقًا، إلَّا إنْ أَرَادَ بِهِ الصَّيْدَ. ${filler}`);
  assert.deepEqual(tuhfa, ['يَحْرُمُ اقْتِنَاءُ كَلْبٍ ضَارٍ، وَمَا لَا نَفْعَ فِيهِ مُطْلَقًا، إلَّا إنْ أَرَادَ بِهِ الصَّيْدَ']);
  // Mughni: allowed, then forbidden with a pronoun
  const mughni = lines(`${filler}ويجوز اقتناء الكلب لمن يصيد به، ولا يجوز اقتناؤه لغير مالك ماشية ليحفظها به. ${filler}`);
  assert.deepEqual(mughni, ['ويجوز اقتناء الكلب لمن يصيد به، ولا يجوز اقتناؤه لغير مالك ماشية ليحفظها به']);
  // Dardir: «it» goes with the words that name it
  assert.deepEqual(lines('شرط له عدم نهي (لا ككلب صيد) وحراسة وأولى غيرهما ويجوز اتخاذه لهما. (وجاز هر وسبع)'), ['لا ككلب صيد) وحراسة وأولى غيرهما ويجوز اتخاذه لهما']);
  // Another animal, and a page that does not name what is asked
  assert.deepEqual(lines('ويجوز اقتناء الفهد والفيل'), []);
  assert.deepEqual(lines(filler), []);
});
