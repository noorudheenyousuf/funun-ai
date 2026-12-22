import test from 'node:test';
import assert from 'node:assert/strict';
import { strToU8, zipSync } from 'fflate';
import { chunkSections, cleanText, decodeBytes, extractFile, htmlToText, pdfTextIsUsable, splitMp3, webPageText } from '../extract.ts';
import { isPublicAddress, safeFetch } from '../safeFetch.ts';
import { kindFromUrl, parseUrlList, youtubeVideoId } from '../sourceTypes.ts';

const zip = (files) => zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));

test('docx: runs join, paragraphs split, footnotes kept', () => {
  const { sections } = extractFile('docx', zip({
    'word/document.xml': '<w:p><w:r><w:t>كتاب </w:t></w:r><w:r><w:t xml:space="preserve">الطهارة</w:t></w:r></w:p><w:p><w:r><w:t>A &amp; B</w:t></w:r></w:p>',
    'word/footnotes.xml': '<w:p><w:r><w:t>note one</w:t></w:r></w:p>',
  }));
  assert.equal(sections[0].text, 'كتاب الطهارة\nA & B\n\nnote one');
});

test('pptx: slides in number order', () => {
  const { sections } = extractFile('pptx', zip({
    'ppt/slides/slide10.xml': '<a:p><a:r><a:t>ten</a:t></a:r></a:p>',
    'ppt/slides/slide2.xml': '<a:p><a:r><a:t>two</a:t></a:r></a:p>',
  }));
  assert.deepEqual(sections.map((s) => [s.label, s.text]), [['Slide 1', 'two'], ['Slide 2', 'ten']]);
});

test('epub: follows the spine, not the file order', () => {
  const { title, sections } = extractFile('epub', zip({
    'META-INF/container.xml': '<rootfiles><rootfile full-path="OEBPS/c.opf"/></rootfiles>',
    'OEBPS/c.opf': '<dc:title>My book</dc:title><item id="a" href="t/a.xhtml"/><item href="t/b%20b.xhtml" id="b"/><itemref idref="b"/><itemref idref="a"/>',
    'OEBPS/t/a.xhtml': '<html><head><title>x</title></head><body><p>second</p></body></html>',
    'OEBPS/t/b b.xhtml': '<body><h1>باب <i>أول</i></h1><p>first</p></body>',
  }));
  assert.equal(title, 'My book');
  assert.deepEqual(sections.map((s) => s.label), ['باب أول', 'Part 2']);
  assert.match(sections[0].text, /first/);
});

function mobi(records, { compression = 2, encryption = 0, flags = 0 } = {}) {
  const head = Buffer.alloc(260);
  head.writeUInt16BE(compression, 0);
  head.writeUInt16BE(records.length, 8);
  head.writeUInt16BE(encryption, 12);
  head.write('MOBI', 16);
  head.writeUInt32BE(232, 20);
  head.writeUInt32BE(65001, 28);
  head.writeUInt32BE(250, 84);
  head.writeUInt32BE(5, 88);
  head.writeUInt16BE(flags, 242);
  head.write('Title', 250);
  const all = [head, ...records];
  const pdb = Buffer.alloc(78 + 8 * all.length);
  pdb.write('BOOKMOBI', 60);
  pdb.writeUInt16BE(all.length, 76);
  let at = pdb.length;
  all.forEach((r, i) => { pdb.writeUInt32BE(at, 78 + 8 * i); at += r.length; });
  return new Uint8Array(Buffer.concat([pdb, ...all]));
}

test('mobi: PalmDOC back references, spaces and trailing bytes', () => {
  // "abcabc" = literals abc + (distance 3, length 3); 0xF4 = space + "t"; last byte is a trailing entry
  const pair = 0x8000 | (3 << 3) | 0;
  const rec = Buffer.from([0x61, 0x62, 0x63, pair >> 8, pair & 0xff, 0xf4, 0x6f, 0x81]);
  const { title, sections } = extractFile('mobi', mobi([rec], { flags: 2 }));
  assert.equal(title, 'Title');
  assert.equal(sections[0].text, 'abcabc to');
  assert.throws(() => extractFile('mobi', mobi([rec], { encryption: 2 })), /DRM/);
  assert.throws(() => extractFile('mobi', mobi([rec], { compression: 17480 })), /convert/);
});

test('damaged files give a clear message', () => {
  assert.throws(() => extractFile('docx', strToU8('not a zip')), /damaged/);
  assert.throws(() => extractFile('mobi', strToU8('nope')), /valid MOBI/);
});

test('text files: Windows-1256 Arabic and printed letter shapes', () => {
  assert.equal(decodeBytes(Uint8Array.from([0xc7, 0xe1, 0xdd, 0xde, 0xe5])), 'الفقه');
  assert.equal(cleanText('ﻛﺘﺎﺏ'), 'كتاب');
});

test('html: scripts, menus and comments are left out', () => {
  assert.equal(htmlToText('<style>a{}</style><p>a &lt; b</p><script>if(a<b){}</script><!-- <p>x</p> --><p>1 < 2</p>'), 'a < b\n\n1 < 2');
  assert.equal(webPageText(`<p>${'İ'.repeat(30)}</p><NAV>x</NAV><p>end</p>`), `${'İ'.repeat(30)}\n\nend`);
  assert.equal(htmlToText('<p data-x="a>b">it\'s</p><a title=\'>\'>ok</a>'), "it's\nok");
  assert.equal(webPageText('<nav><nav>x</nav>menu</nav><div>Hello</div><footer>f</footer>'), 'Hello');
});

test('chunks keep their page and lose nothing', () => {
  const words = Array.from({ length: 900 }, (_, i) => `word${i}`);
  const chunks = chunkSections([{ locator: 7, label: 'Page 7', text: words.join(' ') }]);
  assert.ok(chunks.length > 3 && chunks.every((c) => c.locator === 7 && c.text.length <= 1501));
  const all = chunks.map((c) => c.text).join(' ');
  assert.ok(words.every((w) => all.includes(w)));
});

test('scanned or broken PDFs go to OCR', () => {
  const good = 'هذا نص عربي طويل يكفي لاعتبار الصفحة مقروءة بلا شك';
  assert.equal(pdfTextIsUsable([good, good, '']), true);
  assert.equal(pdfTextIsUsable(['', '3', '']), false);
  assert.equal(pdfTextIsUsable([[...`${good} القراءة والكتابة`].reverse().join('')]), false);
  assert.equal(pdfTextIsUsable([`${good}${'\uF0A1'.repeat(30)}`]), false);
});

test('mp3 is cut on frame borders', () => {
  const frame = Buffer.alloc(417);
  frame.set([0xff, 0xfb, 0x90, 0x00]); // 128 kbps, 44.1 kHz
  const bytes = new Uint8Array(Buffer.concat(Array(1000).fill(frame)));
  const cut = splitMp3(bytes, 10);
  assert.ok(Math.abs(cut.seconds - 26.12) < 0.05);
  assert.equal(cut.slices.length, 3);
  assert.ok(cut.slices.every((s) => s.from % 417 === 0));
  assert.equal(cut.slices.at(-1).to, bytes.length);
  assert.equal(splitMp3(new Uint8Array(5000), 10), null);
});

test('links are recognised', () => {
  assert.equal(youtubeVideoId('https://youtu.be/dQw4w9WgXcQ?si=1'), 'dQw4w9WgXcQ');
  assert.equal(kindFromUrl('https://m.youtube.com/watch?v=dQw4w9WgXcQ'), 'youtube');
  assert.equal(kindFromUrl('https://a.com/x.pdf?y=1'), 'pdf');
  assert.equal(kindFromUrl('javascript:alert(1)'), null);
  assert.deepEqual(parseUrlList('https://a.com/x, example.org/p\nhttps://b.com/?q=1,2 hello'), {
    valid: ['https://a.com/x', 'https://example.org/p', 'https://b.com/?q=1,2'],
    invalid: ['hello'],
  });
});

test('links into private networks are refused', async () => {
  for (const a of ['127.0.0.1', '10.1.1.1', '169.254.169.254', '192.168.1.1', '::1', 'fd00::1', '::ffff:10.0.0.1', '2002:7f00:1::']) {
    assert.equal(isPublicAddress(a), false, a);
  }
  assert.equal(isPublicAddress('8.8.8.8'), true);
  assert.equal(isPublicAddress('2606:4700:4700::1111'), true);
  for (const u of ['http://127.0.0.1/', 'http://2130706433/', 'http://[::1]/', 'http://localhost/', 'file:///etc/passwd', 'http://a.com:8080/']) {
    await assert.rejects(safeFetch(u, { maxBytes: 1000 }), undefined, u);
  }
  await assert.rejects(safeFetch('http://localhost/', { maxBytes: 1000 }), /private address/);
});
