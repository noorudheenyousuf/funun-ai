/** Turns uploaded files into plain text sections. Server-only, no network, no AI. */
import { strFromU8, unzipSync } from 'fflate';

export interface TextSection {
  /** Page, slide, chapter number, or start second for audio and video */
  locator: number;
  label: string;
  text: string;
}

export class ExtractError extends Error {}

const MAX_UNZIPPED_BYTES = 80 * 1024 * 1024;

// ---------------------------------------------------------------------------
// Text helpers
// ---------------------------------------------------------------------------

/** Arabic letters stored as printed shapes (ﻛﺘﺎﺏ) become normal letters, so search and AI can read them. */
export function cleanText(input: string): string {
  return input
    .replace(/[\uFB50-\uFDFF\uFE70-\uFEFC]+/g, (m) => m.normalize('NFKC'))
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFEFF\u00AD]/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t\u00A0]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', laquo: '«', raquo: '»', hellip: '…',
  zwnj: '\u200C', zwj: '\u200D', rlm: '', lrm: '', copy: '©', middot: '·', bull: '•',
};

export function decodeEntities(input: string): string {
  return input.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, body: string) => {
    if (body[0] === '#') {
      const code = body[1].toLowerCase() === 'x' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : '';
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? whole;
  });
}

const SKIP_ALWAYS = new Set(['script', 'style', 'noscript', 'svg', 'template', 'iframe', 'head']);
const SKIP_ON_WEB = new Set([...SKIP_ALWAYS, 'nav', 'header', 'footer', 'aside', 'form', 'button', 'select']);
const BLOCK_TAGS = new Set([
  'p', 'div', 'br', 'li', 'ul', 'ol', 'tr', 'table', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote',
  'section', 'article', 'main', 'header', 'footer', 'pre', 'hr', 'dt', 'dd', 'figcaption', 'mbp:pagebreak',
]);

/** Unlike toLowerCase(), never changes the length (İ would), so positions stay equal to the original. */
const asciiLower = (s: string) => s.replace(/[A-Z]+/g, (m) => m.toLowerCase());

/** Position of the `>` that ends a tag, skipping any `>` inside a quoted attribute. */
function tagEnd(html: string, from: number): number {
  let quote = '';
  const limit = Math.min(html.length, from + 20_000);
  for (let i = from; i < limit; i++) {
    const c = html[i];
    if (quote) {
      if (c === quote) quote = '';
    } else if ((c === '"' || c === "'") && /[=\s]/.test(html[i - 1])) quote = c;
    else if (c === '>') return i;
  }
  return html.indexOf('>', from);
}

/** One linear pass over the tags (no backtracking regex over a whole hostile page). */
export function htmlToText(html: string, webPage = false): string {
  const skip = webPage ? SKIP_ON_WEB : SKIP_ALWAYS;
  const lower = asciiLower(html);
  const out: string[] = [];
  let i = 0;
  let skipping = '';
  let depth = 0;
  while (i < html.length) {
    const lt = html.indexOf('<', i);
    if (lt < 0) {
      if (!skipping) out.push(html.slice(i));
      break;
    }
    if (!skipping && lt > i) out.push(html.slice(i, lt));
    if (html.startsWith('<!--', lt)) {
      const end = html.indexOf('-->', lt + 4);
      i = end < 0 ? html.length : end + 3;
      continue;
    }
    const m = /^<(\/?)([a-z][a-z0-9:]*)/.exec(lower.slice(lt, lt + 40));
    if (!m) {
      if (!skipping && !/^<[!?/]/.test(lower.slice(lt, lt + 2))) {
        out.push('<');
        i = lt + 1;
        continue;
      }
      const end = html.indexOf('>', lt);
      i = end < 0 ? html.length : end + 1;
      continue;
    }
    const closing = m[1] === '/';
    const tag = m[2];
    if (!closing && (tag === 'script' || tag === 'style')) {
      const end = lower.indexOf(`</${tag}`, lt);
      if (end < 0) break;
      const gt = html.indexOf('>', end);
      i = gt < 0 ? html.length : gt + 1;
      continue;
    }
    const gt = tagEnd(html, lt);
    if (gt < 0) break;
    const selfClosing = html[gt - 1] === '/';
    i = gt + 1;
    if (skipping) {
      if (tag === skipping) {
        if (closing) depth--;
        else if (!selfClosing) depth++;
        if (depth === 0) skipping = '';
      }
      continue;
    }
    if (!closing && !selfClosing && skip.has(tag)) {
      skipping = tag;
      depth = 1;
      continue;
    }
    if (BLOCK_TAGS.has(tag)) out.push('\n');
    else if (tag === 'td' || tag === 'th') out.push(' ');
  }
  return cleanText(decodeEntities(out.join('')));
}

export function htmlTitle(html: string): string {
  const og = /<meta[^>]{0,300}property=["']og:title["'][^>]{0,300}>/i.exec(html.slice(0, 200_000));
  const ogValue = og && /content=(?:"([^"]*)"|'([^']*)')/i.exec(og[0]);
  const plain = /<title[^>]{0,200}>([^<]{1,500})/i.exec(html.slice(0, 200_000));
  return cleanText(decodeEntities((ogValue && (ogValue[1] || ogValue[2])) || plain?.[1] || '')).slice(0, 200);
}

/** The article itself when the page marks it, otherwise the page without its menus. */
export function webPageText(html: string): string {
  const lower = asciiLower(html);
  for (const tag of ['article', 'main']) {
    const start = lower.indexOf(`<${tag}`);
    const end = lower.lastIndexOf(`</${tag}>`);
    if (start >= 0 && end > start) {
      const text = htmlToText(html.slice(start, end), true);
      if (text.length > 400) return text;
    }
  }
  return htmlToText(html, true);
}

/** Old Arabic text files are often Windows-1256, not UTF-8. */
export function decodeBytes(bytes: Uint8Array, charset?: string): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  if (charset) {
    try {
      return new TextDecoder(charset).decode(bytes);
    } catch {
      // Unknown charset name: detect below
    }
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1256').decode(bytes);
  }
}

// ---------------------------------------------------------------------------
// Zip based formats
// ---------------------------------------------------------------------------

function openZip(bytes: Uint8Array, wanted: (name: string) => boolean): Record<string, Uint8Array> {
  let total = 0;
  try {
    return unzipSync(bytes, {
      filter: (f) => {
        if (!wanted(f.name)) return false;
        total += f.originalSize;
        if (total > MAX_UNZIPPED_BYTES) throw new ExtractError('This file is too large when opened.');
        return true;
      },
    });
  } catch (err) {
    if (err instanceof ExtractError) throw err;
    throw new ExtractError('This file is damaged or is not the type its name says.');
  }
}

/** Text of Word / PowerPoint XML: `tag` holds the letters, paragraphs end with </x:p>. */
function officeText(xml: string, prefix: 'w' | 'a'): string {
  const out: string[] = [];
  const re = new RegExp(`<${prefix}:t(?: [^>]*)?>([^<]*)</${prefix}:t>|</${prefix}:p>|<${prefix}:(?:br|tab)(?: [^>]*)?/>`, 'g');
  for (const m of xml.matchAll(re)) {
    if (m[1] !== undefined) out.push(decodeEntities(m[1]));
    else out.push(m[0].startsWith('</') || m[0].includes(':br') ? '\n' : ' ');
  }
  return cleanText(out.join(''));
}

function extractDocx(bytes: Uint8Array): TextSection[] {
  const files = openZip(bytes, (n) => /^word\/(document|footnotes|endnotes)\.xml$/.test(n));
  if (!files['word/document.xml']) throw new ExtractError('This is not a valid Word (.docx) file.');
  const body = officeText(strFromU8(files['word/document.xml']), 'w');
  const notes = ['word/footnotes.xml', 'word/endnotes.xml']
    .filter((n) => files[n])
    .map((n) => officeText(strFromU8(files[n]), 'w'))
    .filter(Boolean)
    .join('\n');
  return splitIntoParts(notes ? `${body}\n\n${notes}` : body);
}

function extractPptx(bytes: Uint8Array): TextSection[] {
  const files = openZip(bytes, (n) => /^ppt\/slides\/slide\d+\.xml$/.test(n));
  const slides = Object.keys(files)
    .map((name) => ({ name, n: Number(/(\d+)\.xml$/.exec(name)![1]) }))
    .sort((a, b) => a.n - b.n);
  if (slides.length === 0) throw new ExtractError('This is not a valid PowerPoint (.pptx) file.');
  return slides.map((s, i) => ({
    locator: i + 1,
    label: `Slide ${i + 1}`,
    text: officeText(strFromU8(files[s.name]), 'a'),
  }));
}

function attr(tag: string, name: string): string {
  const m = new RegExp(`\\s${name}=(?:"([^"]*)"|'([^']*)')`, 'i').exec(tag);
  return m ? decodeEntities(m[1] ?? m[2] ?? '') : '';
}

function resolveZipPath(baseFile: string, href: string): string {
  const parts = baseFile.split('/').slice(0, -1);
  let clean = href.split('#')[0];
  try {
    clean = decodeURIComponent(clean);
  } catch {
    // Keep the raw name
  }
  for (const p of clean.split('/')) {
    if (p === '..') parts.pop();
    else if (p && p !== '.') parts.push(p);
  }
  return parts.join('/');
}

function extractEpub(bytes: Uint8Array): { title: string; sections: TextSection[] } {
  const files = openZip(bytes, (n) => /\.(xml|opf|x?html?)$/i.test(n));
  const container = files['META-INF/container.xml'];
  const rootTag = container && /<rootfile\b[^>]*>/i.exec(strFromU8(container));
  const opfPath = rootTag ? attr(rootTag[0], 'full-path') : '';
  if (!opfPath || !files[opfPath]) throw new ExtractError('This is not a valid EPUB file.');
  if (files['META-INF/encryption.xml'] && files['META-INF/rights.xml']) {
    throw new ExtractError('This EPUB is copy-protected (DRM) and cannot be read.');
  }
  const opf = strFromU8(files[opfPath]);
  const hrefById = new Map<string, string>();
  for (const m of opf.matchAll(/<(?:opf:)?item\b[^>]*>/gi)) hrefById.set(attr(m[0], 'id'), attr(m[0], 'href'));
  const sections: TextSection[] = [];
  for (const m of opf.matchAll(/<(?:opf:)?itemref\b[^>]*>/gi)) {
    const href = hrefById.get(attr(m[0], 'idref'));
    const file = href ? files[resolveZipPath(opfPath, href)] : undefined;
    if (!file) continue;
    const html = strFromU8(file);
    const text = htmlToText(html);
    if (!text) continue;
    const heading = /<h[1-3][^>]*>([\s\S]{1,400}?)<\/h[1-3]>/i.exec(html);
    const name = heading ? htmlToText(heading[1]).replace(/\s+/g, ' ').slice(0, 80) : '';
    sections.push({ locator: sections.length + 1, label: name || `Part ${sections.length + 1}`, text });
  }
  const title = /<dc:title[^>]*>([^<]+)/i.exec(opf);
  return { title: title ? cleanText(decodeEntities(title[1])) : '', sections };
}

// ---------------------------------------------------------------------------
// MOBI (PalmDOC compression, which is what most tools write)
// ---------------------------------------------------------------------------

function palmDocDecompress(src: Uint8Array): Uint8Array {
  const out: number[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i++];
    if (c >= 1 && c <= 8) {
      for (let k = 0; k < c && i < src.length; k++) out.push(src[i++]);
    } else if (c < 0x80) out.push(c);
    else if (c >= 0xc0) out.push(0x20, c ^ 0x80);
    else {
      if (i >= src.length) break;
      const pair = ((c << 8) | src[i++]) & 0x3fff;
      const distance = pair >> 3;
      const length = (pair & 7) + 3;
      if (distance === 0 || distance > out.length) continue;
      for (let k = 0; k < length; k++) out.push(out[out.length - distance]);
    }
  }
  return Uint8Array.from(out);
}

/** Bytes of extra data some writers add after each text record. */
function trailingSize(rec: Uint8Array, flags: number): number {
  let trimmed = 0;
  for (let f = flags >> 1; f; f >>= 1) {
    if (!(f & 1)) continue;
    let size = 0;
    let shift = 0;
    for (let p = rec.length - trimmed - 1; p >= 0 && shift < 28; p--) {
      size |= (rec[p] & 0x7f) << shift;
      shift += 7;
      if (rec[p] & 0x80) break;
    }
    trimmed += size;
  }
  if (flags & 1 && rec.length - trimmed > 0) trimmed += (rec[rec.length - trimmed - 1] & 3) + 1;
  return trimmed;
}

function extractMobi(bytes: Uint8Array): { title: string; sections: TextSection[] } {
  const bad = () => new ExtractError('This is not a valid MOBI file.');
  if (bytes.length < 100 || strFromU8(bytes.subarray(60, 68), true) !== 'BOOKMOBI') throw bad();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  try {
    const count = view.getUint16(76);
    const record = (n: number) =>
      bytes.subarray(view.getUint32(78 + 8 * n), n + 1 < count ? view.getUint32(78 + 8 * (n + 1)) : bytes.length);
    const head = record(0);
    const h = new DataView(head.buffer, head.byteOffset, head.byteLength);
    const compression = h.getUint16(0);
    const textRecords = h.getUint16(8);
    if (h.getUint16(12) !== 0) throw new ExtractError('This MOBI is copy-protected (DRM) and cannot be read.');
    if (compression !== 1 && compression !== 2) {
      throw new ExtractError('This MOBI uses a compression that is not supported. Please convert it to EPUB or PDF.');
    }
    const headerLength = h.getUint32(20);
    const encoding = h.getUint32(28) === 65001 ? 'utf-8' : 'windows-1252';
    const flags = headerLength >= 228 && head.length >= 244 ? h.getUint16(242) : 0;
    const parts: Uint8Array[] = [];
    for (let n = 1; n <= textRecords && n < count; n++) {
      const rec = record(n);
      const data = rec.subarray(0, Math.max(0, rec.length - trailingSize(rec, flags)));
      parts.push(compression === 2 ? palmDocDecompress(data) : data);
    }
    const nameAt = h.getUint32(84);
    const title = new TextDecoder(encoding).decode(head.subarray(nameAt, nameAt + h.getUint32(88)));
    const html = new TextDecoder(encoding).decode(Buffer.concat(parts));
    return { title: cleanText(title), sections: splitIntoParts(htmlToText(html)) };
  } catch (err) {
    if (err instanceof ExtractError) throw err;
    throw bad();
  }
}

// ---------------------------------------------------------------------------
// Sections and chunks
// ---------------------------------------------------------------------------

/** Files without real pages are cut into numbered parts, so an answer can still say where it read. */
export function splitIntoParts(text: string, size = 3000): TextSection[] {
  return cutText(cleanText(text), size, 0).map((t, i) => ({ locator: i + 1, label: `Part ${i + 1}`, text: t }));
}

function cutText(text: string, size: number, overlap: number): string[] {
  const out: string[] = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(text.length, start + size);
    if (end < text.length) {
      const min = start + Math.floor(size * 0.6);
      const paragraph = text.lastIndexOf('\n', end);
      const sentence = Math.max(...['. ', '؟', '? ', '۔', '؛', '। '].map((s) => text.lastIndexOf(s, end)));
      const space = text.lastIndexOf(' ', end);
      const cut = [paragraph, sentence, space].find((p) => p > min);
      if (cut !== undefined) end = cut + 1;
    }
    const piece = text.slice(start, end).trim();
    if (piece) out.push(piece);
    if (end >= text.length) break;
    start = Math.max(end - overlap, start + 1);
  }
  return out;
}

export function chunkSections(sections: TextSection[]): TextSection[] {
  return sections.flatMap((s) =>
    cutText(cleanText(s.text), 1500, 150)
      .filter((t) => t.replace(/[^\p{L}\p{N}]/gu, '').length >= 10)
      .map((text) => ({ locator: s.locator, label: s.label, text }))
  );
}

export function extractFile(
  kind: 'md' | 'txt' | 'docx' | 'pptx' | 'epub' | 'mobi',
  bytes: Uint8Array
): { title: string; sections: TextSection[] } {
  if (kind === 'docx') return { title: '', sections: extractDocx(bytes) };
  if (kind === 'pptx') return { title: '', sections: extractPptx(bytes) };
  if (kind === 'epub') return extractEpub(bytes);
  if (kind === 'mobi') return extractMobi(bytes);
  return { title: '', sections: splitIntoParts(decodeBytes(bytes)) };
}

/**
 * Does the text inside a PDF look usable? Scanned books have none, and some Arabic PDFs hold
 * garbage because their font has no letter table, or every word backwards; all of these must be
 * read by OCR instead.
 */
export function pdfTextIsUsable(pages: string[]): boolean {
  if (pages.length === 0) return false;
  let readable = 0;
  let letters = 0;
  let broken = 0;
  for (const p of pages) {
    const n = (p.match(/\p{L}/gu) || []).length;
    letters += n;
    broken += (p.match(/[\uFFFD\uE000-\uF8FF\u0000-\u0008]/g) || []).length;
    if (n >= 10) readable++;
  }
  if (readable < pages.length * 0.5 || broken >= letters * 0.05) return false;
  // ة and ى end an Arabic word and never start one, so finding them in front means reversed text
  const text = pages.join(' ').replace(/[\u064B-\u065F\u0670]/g, '');
  const atEnd = (text.match(/[\u0621-\u064A][ةى](?![\u0621-\u064A])/g) || []).length;
  const atStart = (text.match(/(?<![\u0621-\u064A])[ةى][\u0621-\u064A]/g) || []).length;
  return atStart <= atEnd;
}

// ---------------------------------------------------------------------------
// MP3: cut exactly on frame borders, so each slice is a valid file with a known start time
// ---------------------------------------------------------------------------

const BITRATES_V1_L3 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const BITRATES_V2_L3 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const SAMPLE_RATES: Record<number, number[]> = {
  3: [44100, 48000, 32000],
  2: [22050, 24000, 16000],
  0: [11025, 12000, 8000],
};

function mp3Frame(b: Uint8Array, i: number): { size: number; seconds: number } | null {
  if (i + 4 > b.length || b[i] !== 0xff || (b[i + 1] & 0xe0) !== 0xe0) return null;
  const version = (b[i + 1] >> 3) & 3;
  const layer = (b[i + 1] >> 1) & 3;
  const rateIndex = b[i + 2] >> 4;
  const sampleRate = SAMPLE_RATES[version]?.[(b[i + 2] >> 2) & 3];
  if (layer !== 1 || !sampleRate || rateIndex === 0 || rateIndex === 15) return null;
  const v1 = version === 3;
  const kbps = (v1 ? BITRATES_V1_L3 : BITRATES_V2_L3)[rateIndex];
  const size = Math.floor(((v1 ? 144 : 72) * kbps * 1000) / sampleRate) + ((b[i + 2] >> 1) & 1);
  return { size, seconds: (v1 ? 1152 : 576) / sampleRate };
}

export function splitMp3(
  bytes: Uint8Array,
  sliceSeconds: number
): { slices: Array<{ start: number; end: number; from: number; to: number }>; seconds: number } | null {
  let i = 0;
  if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
    i = 10 + ((bytes[6] & 0x7f) << 21) + ((bytes[7] & 0x7f) << 14) + ((bytes[8] & 0x7f) << 7) + (bytes[9] & 0x7f);
  }
  const slices: Array<{ start: number; end: number; from: number; to: number }> = [];
  let time = 0;
  let sliceStart = 0;
  let sliceFrom = -1;
  let frames = 0;
  while (i < bytes.length - 4) {
    const frame = mp3Frame(bytes, i);
    // A lone look-alike sync word is not a frame: the next one must follow it
    if (!frame || (i + frame.size < bytes.length - 4 && !mp3Frame(bytes, i + frame.size))) {
      i++;
      continue;
    }
    if (sliceFrom < 0) sliceFrom = i;
    if (time - sliceStart >= sliceSeconds) {
      slices.push({ start: sliceStart, end: time, from: sliceFrom, to: i });
      sliceStart = time;
      sliceFrom = i;
    }
    time += frame.seconds;
    i += frame.size;
    frames++;
  }
  if (frames < 10) return null;
  slices.push({ start: sliceStart, end: time, from: sliceFrom, to: bytes.length });
  return { slices, seconds: time };
}

export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return s >= 3600 ? `${Math.floor(s / 3600)}:${mm}:${ss}` : `${mm}:${ss}`;
}
