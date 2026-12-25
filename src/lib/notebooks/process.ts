/**
 * Server-only: reads one notebook source, a step at a time. A long scan or recording needs more than
 * one 60 s request, so the browser calls the process route again until the source is ready. Each step
 * saves its place in `job`, so work continues where it stopped after a closed tab or a busy AI server.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { PDFDocument } from 'pdf-lib';
import { extractText, getDocumentProxy } from 'unpdf';
import { normalizeArabicForSearch } from '@/lib/arabic/normalize';
import {
  chunkSections,
  cleanText,
  clock,
  decodeBytes,
  extractFile,
  ExtractError,
  htmlTitle,
  pdfTextIsUsable,
  splitIntoParts,
  splitMp3,
  webPageText,
  type TextSection,
} from './extract';
import {
  embedChunks,
  forgetAudioFile,
  ocrImage,
  ocrPdfPart,
  sendAudioFile,
  transcribeAudio,
  transcribeYoutube,
  TransientError,
} from './geminiMedia';
import { refundBetaUpload } from './betaQuota';
import { podcastAudio, youtubeInfo } from './remoteMedia';
import { safeFetch, SourceFetchError } from './safeFetch';
import {
  BETA_LIMITS,
  fileExtension,
  UPLOAD_PUBLIC_COLUMNS,
  youtubeVideoId,
  type NotebookUpload,
  type UploadKind,
} from './sourceTypes';

export const SOURCE_BUCKET = 'notebook-sources';
const MAX_OCR_PAGES = 400;
const MAX_MEDIA_SECONDS = 3 * 3600;
const MAX_CHARS = 1_500_000;
const MAX_REMOTE_BYTES = 120 * 1024 * 1024;
const PAGES_PER_PART = 3;
const SECONDS_PER_PART = 180;
/** Video is read much more slowly than sound: 2 minutes often took over 30 s */
const VIDEO_SECONDS_PER_PART = 60;
const PARALLEL = 3;
const STEP_BUDGET_MS = 50_000;
const MAX_ATTEMPTS = 6;

interface JobPart {
  path?: string;
  /** Pages (1-based, inclusive) or seconds */
  from: number;
  to: number;
}

interface Job {
  mode?: 'ocr' | 'audio' | 'audio_file' | 'youtube' | 'embed';
  parts?: JobPart[];
  next?: number;
  skipped?: string[];
  attempts?: number;
  file?: { uri: string; name: string; mime: string };
  /** YouTube did not tell the length: read on until a window is silent */
  openEnded?: boolean;
}

interface UploadRow extends NotebookUpload {
  user_id: string;
  storage_path: string | null;
  job: Job;
}

const AUDIO_MIME: Record<string, string> = {
  mp3: 'audio/mp3', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', ogg: 'audio/ogg', opus: 'audio/ogg', flac: 'audio/flac',
};
const IMAGE_MIME: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif',
};

const folderOf = (row: UploadRow) => `${row.user_id}/${row.id}`;

export async function removeSourceFiles(db: SupabaseClient, folder: string): Promise<void> {
  const { data } = await db.storage.from(SOURCE_BUCKET).list(folder, { limit: 1000 });
  if (data && data.length > 0) {
    await db.storage.from(SOURCE_BUCKET).remove(data.map((f) => `${folder}/${f.name}`));
  }
}

async function download(db: SupabaseClient, path: string): Promise<Uint8Array> {
  const { data, error } = await db.storage.from(SOURCE_BUCKET).download(path);
  if (error || !data) throw new TransientError(`Storage: ${error?.message || 'file missing'}`);
  return new Uint8Array(await data.arrayBuffer());
}

async function savePart(db: SupabaseClient, path: string, bytes: Uint8Array, contentType: string): Promise<void> {
  const { error } = await db.storage.from(SOURCE_BUCKET).upload(path, bytes, { contentType, upsert: true });
  if (error) throw new TransientError(`Storage: ${error.message}`);
}

async function saveChunks(db: SupabaseClient, row: UploadRow, sections: TextSection[], firstIndex: number): Promise<number> {
  const chunks = chunkSections(sections).slice(0, 5000);
  for (let i = 0; i < chunks.length; i += 200) {
    const { error } = await db.from('notebook_upload_chunks').upsert(
      chunks.slice(i, i + 200).map((c, k) => ({
        upload_id: row.id,
        notebook_id: row.notebook_id,
        user_id: row.user_id,
        chunk_index: firstIndex + i + k,
        locator: c.locator,
        locator_label: c.label,
        content: c.text,
        normalized: normalizeArabicForSearch(c.text).toLowerCase(),
      })),
      { onConflict: 'upload_id,chunk_index' }
    );
    if (error) throw new TransientError(`Database: ${error.message}`);
  }
  return chunks.reduce((n, c) => n + c.text.length, 0);
}

type Patch = Partial<Pick<UploadRow, 'title' | 'status' | 'error' | 'warning' | 'progress' | 'unit_count' | 'char_count' | 'job'>>;

/** Plain text is in hand: store it and go on to the embedding step. */
async function finishText(
  db: SupabaseClient,
  row: UploadRow,
  sections: TextSection[],
  extra: Patch = {}
): Promise<Patch> {
  let total = 0;
  const kept = sections.filter((s) => (total += s.text.length) <= MAX_CHARS);
  const chars = await saveChunks(db, row, kept, 0);
  if (chars === 0) throw new ExtractError('No readable text was found in this source.');
  return {
    unit_count: sections.length,
    warning: kept.length < sections.length ? 'This source is very long, so only its first part was added.' : null,
    ...extra,
    char_count: chars,
    progress: 80,
    job: { mode: 'embed' },
  };
}

/** Readers share one free AI key during the beta, so a file that is too long is refused before any AI is used. */
function checkBetaLength(allSources: boolean, sections: string[], pages = 0): void {
  if (allSources) return;
  if (pages > BETA_LIMITS.pages) {
    throw new ExtractError(`This PDF has ${pages} pages. The beta limit is ${BETA_LIMITS.pages} pages.`);
  }
  if (sections.reduce((n, t) => n + t.length, 0) > BETA_LIMITS.chars) {
    throw new ExtractError(`This file is too long. The beta limit is about ${BETA_LIMITS.pages} pages of text.`);
  }
}

async function startPdf(db: SupabaseClient, row: UploadRow, bytes: Uint8Array, allSources: boolean): Promise<Patch> {
  let pages: string[];
  try {
    // A real copy: pdf.js takes the memory over (Buffer.slice would share it)
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    pages = (await extractText(pdf, { mergePages: false })).text.map(cleanText);
  } catch (err) {
    if (/password/i.test(err instanceof Error ? `${err.name} ${err.message}` : '')) {
      throw new ExtractError('This PDF is locked with a password.');
    }
    throw new ExtractError('This PDF is damaged and cannot be opened.');
  }
  checkBetaLength(allSources, pages, pages.length);
  if (pdfTextIsUsable(pages)) {
    return finishText(db, row, pages.map((text, i) => ({ locator: i + 1, label: `Page ${i + 1}`, text })), {
      unit_count: pages.length,
    });
  }

  if (!allSources) {
    throw new ExtractError('This PDF is scanned, or its text cannot be read. Only PDFs with real text can be added during the beta.');
  }

  // Scanned book: cut it into small files so each step only loads the pages it reads
  const source = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false }).catch(() => {
    throw new ExtractError('This scanned PDF cannot be split for reading. Please save it again as PDF and retry.');
  });
  const pageCount = Math.min(source.getPageCount(), MAX_OCR_PAGES);
  const parts: JobPart[] = [];
  for (let from = 1; from <= pageCount; from += PAGES_PER_PART) {
    const to = Math.min(pageCount, from + PAGES_PER_PART - 1);
    parts.push({ path: `${folderOf(row)}/part-${String(parts.length).padStart(3, '0')}.pdf`, from, to });
  }
  for (let i = 0; i < parts.length; i += 6) {
    await Promise.all(
      parts.slice(i, i + 6).map(async (p) => {
        const out = await PDFDocument.create();
        const indexes = Array.from({ length: p.to - p.from + 1 }, (_, k) => p.from - 1 + k);
        for (const page of await out.copyPages(source, indexes)) out.addPage(page);
        await savePart(db, p.path!, await out.save(), 'application/pdf');
      })
    );
  }
  return {
    unit_count: source.getPageCount(),
    warning:
      source.getPageCount() > MAX_OCR_PAGES
        ? `Only the first ${MAX_OCR_PAGES} pages of this scanned book are read.`
        : null,
    progress: 5,
    job: { mode: 'ocr', parts, next: 0 },
  };
}

function timeParts(seconds: number, size: number): JobPart[] {
  const parts: JobPart[] = [];
  for (let from = 0; from < seconds; from += size) {
    parts.push({ from, to: Math.min(seconds, from + size) });
  }
  return parts;
}

const tooLong = (seconds: number) =>
  seconds > MAX_MEDIA_SECONDS ? 'Only the first 3 hours of this recording are read.' : null;

async function startAudio(
  db: SupabaseClient,
  row: UploadRow,
  bytes: Uint8Array,
  mime: string,
  isAdmin: boolean,
  deadline: number
): Promise<Patch> {
  const cut = mime === 'audio/mp3' ? splitMp3(bytes, SECONDS_PER_PART) : null;
  if (cut) {
    const parts: JobPart[] = [];
    for (const s of cut.slices.filter((x) => x.start < MAX_MEDIA_SECONDS)) {
      const path = `${folderOf(row)}/part-${String(parts.length).padStart(3, '0')}.mp3`;
      await savePart(db, path, bytes.subarray(s.from, s.to), 'audio/mpeg');
      parts.push({ path, from: Math.round(s.start), to: Math.round(s.end) });
    }
    return {
      unit_count: Math.max(1, Math.round(cut.seconds / 60)),
      warning: tooLong(cut.seconds),
      progress: 5,
      job: { mode: 'audio', parts, next: 0 },
    };
  }
  const file = await sendAudioFile(isAdmin, bytes, mime, deadline);
  if (file.seconds < 1) throw new ExtractError('This recording is empty.');
  return {
    unit_count: Math.max(1, Math.round(file.seconds / 60)),
    warning: tooLong(file.seconds),
    progress: 5,
    job: {
      mode: 'audio_file',
      file: { uri: file.uri, name: file.name, mime },
      parts: timeParts(Math.min(file.seconds, MAX_MEDIA_SECONDS), SECONDS_PER_PART),
      next: 0,
    },
  };
}

function audioMime(name: string, contentType: string): string {
  const byName = AUDIO_MIME[fileExtension(name)];
  if (byName) return byName;
  if (/mp4|m4a/.test(contentType)) return 'audio/mp4';
  if (/ogg|opus/.test(contentType)) return 'audio/ogg';
  if (/wav/.test(contentType)) return 'audio/wav';
  return 'audio/mp3';
}

/** First step: get the bytes and either finish at once or plan the parts. */
async function start(db: SupabaseClient, row: UploadRow, isAdmin: boolean, allSources: boolean, deadline: number): Promise<Patch> {
  let bytes: Uint8Array;
  let kind: UploadKind = row.kind;
  let name = row.storage_path || '';
  let contentType = '';
  let title: string | undefined;

  if (row.storage_path) {
    const { data: files, error } = await db.storage.from(SOURCE_BUCKET).list(folderOf(row));
    const missing = !error && !files?.some((f) => f.name.startsWith('source.'));
    // Another tab may still be sending the file
    if (missing && Date.now() - Date.parse(row.created_at) > 10 * 60_000) {
      throw new ExtractError('The upload did not finish. Please add the file again.');
    }
    if (missing) throw new TransientError('The file has not arrived yet');
    bytes = await download(db, row.storage_path);
  } else {
    let url = row.source_url || '';
    if (kind === 'youtube') {
      const info = await youtubeInfo(youtubeVideoId(url) || '');
      const seconds = Math.min(info.seconds, MAX_MEDIA_SECONDS);
      return {
        title: info.title || row.title,
        unit_count: Math.round(info.seconds / 60),
        warning: tooLong(info.seconds),
        progress: 5,
        job: {
          mode: 'youtube',
          parts: seconds > 0 ? timeParts(seconds, VIDEO_SECONDS_PER_PART) : [{ from: 0, to: VIDEO_SECONDS_PER_PART }],
          openEnded: seconds === 0,
          next: 0,
        },
      };
    }
    if (kind === 'podcast') {
      const episode = await podcastAudio(url);
      title = episode.title;
      url = episode.audioUrl;
    }
    const res = await safeFetch(url, { maxBytes: MAX_REMOTE_BYTES, timeoutMs: 40_000 });
    bytes = res.body;
    contentType = res.contentType;
    name = new URL(res.finalUrl).pathname;
    // Trust what arrived, not what the link looked like
    if (strStart(bytes, '%PDF-')) kind = 'pdf';
    else if (kind === 'podcast' || contentType.startsWith('audio/')) kind = 'audio';
    else if (/^text\/plain/.test(contentType)) kind = 'txt';
    else if (!contentType || /html|xml/.test(contentType)) kind = 'web';
    else throw new SourceFetchError('This kind of link is not supported.');
  }

  let patch: Patch;
  if (kind === 'pdf') patch = await startPdf(db, row, bytes, allSources);
  else if (kind === 'audio') patch = await startAudio(db, row, bytes, audioMime(name, contentType), isAdmin, deadline);
  else if (kind === 'image') {
    const text = await ocrImage(isAdmin, bytes, IMAGE_MIME[fileExtension(name)] || 'image/jpeg', deadline);
    patch = await finishText(db, row, [{ locator: 1, label: 'Photo', text }]);
  } else if (kind === 'web') {
    const charset =
      /charset=["']?([\w-]+)/i.exec(contentType)?.[1] ||
      /<meta[^>]{0,200}charset=["']?([\w-]+)/i.exec(Buffer.from(bytes.subarray(0, 4096)).toString('latin1'))?.[1];
    const html = decodeBytes(bytes.subarray(0, 6 * 1024 * 1024), charset);
    const text = webPageText(html);
    if (text.length < 80) {
      throw new ExtractError('Almost no text is visible on this page. It may need a login or load its text later.');
    }
    title = htmlTitle(html) || undefined;
    patch = await finishText(db, row, splitIntoParts(text));
  } else {
    const file = extractFile(kind as 'md' | 'txt' | 'docx' | 'pptx' | 'epub' | 'mobi', bytes);
    title = file.title || undefined;
    checkBetaLength(allSources, file.sections.map((s) => s.text));
    patch = await finishText(db, row, file.sections);
  }
  if (row.storage_path) await db.storage.from(SOURCE_BUCKET).remove([row.storage_path]);
  return title ? { ...patch, title: title.slice(0, 200) } : patch;
}

function strStart(bytes: Uint8Array, text: string): boolean {
  return Buffer.from(bytes.subarray(0, text.length)).toString('latin1') === text;
}

async function readPart(db: SupabaseClient, row: UploadRow, index: number, isAdmin: boolean, deadline: number): Promise<TextSection[]> {
  const job = row.job;
  const p = job.parts![index];
  if (job.mode === 'ocr') {
    const texts = await ocrPdfPart(isAdmin, await download(db, p.path!), p.to - p.from + 1, deadline);
    return texts.map((text, i) => ({ locator: p.from + i, label: `Page ${p.from + i}`, text }));
  }
  let text: string;
  if (job.mode === 'audio') {
    text = await transcribeAudio(isAdmin, { bytes: await download(db, p.path!), mime: 'audio/mp3' }, deadline);
  } else if (job.mode === 'audio_file') {
    text = await transcribeAudio(
      isAdmin,
      { uri: job.file!.uri, mime: job.file!.mime, from: clock(p.from), to: clock(p.to) },
      deadline
    );
  } else {
    text = await transcribeYoutube(isAdmin, youtubeVideoId(row.source_url || '') || '', p.from, p.to, deadline);
  }
  return [{ locator: p.from, label: `${clock(p.from)}–${clock(p.to)}`, text }];
}

async function readParts(db: SupabaseClient, row: UploadRow, isAdmin: boolean, deadline: number): Promise<Patch> {
  const job = row.job;
  const parts = job.parts!;
  const next = job.next || 0;
  const indexes = parts.map((_, i) => i).slice(next, next + (job.openEnded ? 1 : PARALLEL));
  const results = await Promise.allSettled(indexes.map((i) => readPart(db, row, i, isAdmin, deadline)));

  // Keep the parts read before the first one that failed; the rest are read again next time
  const failedAt = results.findIndex((r) => r.status === 'rejected');
  const good = failedAt < 0 ? results.length : failedAt;
  if (good === 0) throw (results[0] as PromiseRejectedResult).reason;
  const skipped = [...(job.skipped || [])];
  let chars = row.char_count;
  let silent = false;
  for (let k = 0; k < good; k++) {
    const sections = (results[k] as PromiseFulfilledResult<TextSection[]>).value;
    const added = await saveChunks(db, row, sections, indexes[k] * 1000);
    chars += added;
    if (added === 0) {
      silent = true;
      const p = parts[indexes[k]];
      skipped.push(job.mode === 'ocr' ? (p.from === p.to ? `${p.from}` : `${p.from}–${p.to}`) : `${clock(p.from)}–${clock(p.to)}`);
    }
  }
  const done = next + good;
  const allParts = [...parts];
  if (job.openEnded && !silent && allParts.length * VIDEO_SECONDS_PER_PART < MAX_MEDIA_SECONDS) {
    allParts.push({
      from: allParts.length * VIDEO_SECONDS_PER_PART,
      to: (allParts.length + 1) * VIDEO_SECONDS_PER_PART,
    });
  }
  if (done < allParts.length) {
    return {
      char_count: chars,
      progress: job.openEnded ? 30 : 5 + Math.round((75 * done) / allParts.length),
      job: { ...job, parts: allParts, next: done, skipped, attempts: 0 },
    };
  }

  if (chars === 0) {
    throw new ExtractError(job.mode === 'ocr' ? 'No text could be read from these pages.' : 'No speech was found in this recording.');
  }
  if (job.file) await forgetAudioFile(isAdmin, job.file.name);
  await removeSourceFiles(db, folderOf(row));
  const list = skipped.slice(0, 12).join(', ') + (skipped.length > 12 ? ' …' : '');
  const missing =
    skipped.length > 0 && !job.openEnded
      ? `No text was found in ${job.mode === 'ocr' ? 'pages' : 'the parts'} ${list}.`
      : null;
  return {
    char_count: chars,
    ...(job.openEnded ? { unit_count: Math.max(1, Math.round((done * VIDEO_SECONDS_PER_PART) / 60)) } : {}),
    warning:
      [
        row.warning,
        missing,
        job.mode === 'ocr' ? null : 'Written down by AI from the sound. Listen to the original before you quote it.',
      ]
        .filter(Boolean)
        .join(' ') || null,
    progress: 80,
    job: { mode: 'embed' },
  };
}

async function embedStep(db: SupabaseClient, row: UploadRow, isAdmin: boolean, deadline: number): Promise<Patch> {
  while (Date.now() < deadline - 28_000) {
    const { data, error } = await db
      .from('notebook_upload_chunks')
      .select('id, content')
      .eq('upload_id', row.id)
      .is('embedding', null)
      .order('chunk_index')
      .limit(50);
    if (error) throw new TransientError(error.message);
    if (!data || data.length === 0) return { status: 'ready', progress: 100, error: null, job: {} };
    const vectors = await embedChunks(isAdmin, row.title, data.map((c) => c.content));
    const { error: saveError } = await db.rpc('set_notebook_chunk_embeddings', {
      p_ids: data.map((c) => c.id),
      p_vectors: vectors.map((v) => `[${v.join(',')}]`),
    });
    if (saveError) throw new TransientError(saveError.message);
  }
  return { progress: Math.min(98, row.progress + 4), job: { ...row.job, attempts: 0 } };
}

/** Runs one step. `retryAfter` (seconds) asks the browser to wait before the next call. */
export async function processUpload(
  db: SupabaseClient,
  uploadId: string,
  userId: string,
  isAdmin: boolean,
  /** False for a reader with the beta limits */
  allSources: boolean
): Promise<{ upload: NotebookUpload | null; retryAfter: number }> {
  const now = new Date();
  const publicRow = async () => {
    const { data } = await db
      .from('notebook_uploads')
      .select(UPLOAD_PUBLIC_COLUMNS)
      .eq('id', uploadId)
      .eq('user_id', userId)
      .maybeSingle();
    return data as unknown as NotebookUpload | null;
  };

  // The lock keeps two tabs from reading the same pages twice
  const { data: locked } = await db
    .from('notebook_uploads')
    .update({ locked_until: new Date(now.getTime() + 75_000).toISOString(), status: 'processing', error: null })
    .eq('id', uploadId)
    .eq('user_id', userId)
    .in('status', ['pending', 'processing', 'paused'])
    .or(`locked_until.is.null,locked_until.lt.${now.toISOString()}`)
    .select('*')
    .maybeSingle();
  if (!locked) return { upload: await publicRow(), retryAfter: 5 };

  const row = locked as unknown as UploadRow;
  const deadline = now.getTime() + STEP_BUDGET_MS;
  let patch: Patch;
  let retryAfter = 0;
  try {
    if (!row.job.mode) patch = await start(db, row, isAdmin, allSources, deadline);
    else if (row.job.mode === 'embed') patch = await embedStep(db, row, isAdmin, deadline);
    else patch = await readParts(db, row, isAdmin, deadline);
  } catch (err) {
    if (err instanceof ExtractError || err instanceof SourceFetchError) {
      patch = { status: 'failed', error: err.message, job: {} };
      await removeSourceFiles(db, folderOf(row));
      await refundBetaUpload(db, row.id);
    } else {
      console.error('[Notebook sources] step failed:', err instanceof Error ? err.message.slice(0, 300) : err);
      const attempts = (row.job.attempts || 0) + 1;
      retryAfter = Math.min(60, 8 * attempts);
      if (attempts < MAX_ATTEMPTS) patch = { job: { ...row.job, attempts } };
      else if (row.job.mode === 'embed') {
        // The text is complete; exact-word search works without the vectors
        patch = {
          status: 'ready',
          progress: 100,
          warning: [row.warning, 'Search by meaning is limited for this source.'].filter(Boolean).join(' '),
          job: {},
        };
      } else {
        patch = {
          status: 'paused',
          error: 'The AI server is busy or its daily limit is used up. Everything read so far is kept.',
          job: { ...row.job, attempts: 0 },
        };
      }
    }
  }
  await db
    .from('notebook_uploads')
    .update({ ...patch, locked_until: null, updated_at: new Date().toISOString() })
    .eq('id', uploadId);
  return { upload: await publicRow(), retryAfter };
}
