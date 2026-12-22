/** Server-only: Gemini reads scanned pages, photos, recordings and YouTube videos into text. */
import { GoogleGenAI, MediaResolution, type Part } from '@google/genai';
import {
  getGeminiApiKey,
  getPrimaryGeminiModel,
  getSecondaryGeminiModel,
} from '@/lib/ai/providers';

/** Busy, rate limited or slow: the same step can simply be tried again later. */
export class TransientError extends Error {}

const TRANSIENT_RE = /\b(429|500|502|503|504)\b|unavailable|high demand|quota|resource_exhausted|rate limit|timeout|aborted|fetch failed|ECONNRESET/i;

function client(isAdmin: boolean): GoogleGenAI {
  const apiKey = getGeminiApiKey(isAdmin);
  if (!apiKey) throw new Error('The AI key is not configured.');
  return new GoogleGenAI({ apiKey });
}

async function readWithGemini(
  isAdmin: boolean,
  media: Part,
  prompt: string,
  opts: { lowResolution?: boolean; deadline: number; notesPrompt?: string }
): Promise<string> {
  const ai = client(isAdmin);
  let transient = false;
  let last = '';
  let silent = 0;
  for (const model of [...new Set([getPrimaryGeminiModel(), getSecondaryGeminiModel()])]) {
    const left = opts.deadline - Date.now();
    if (left < 6000) throw new TransientError(last || 'Out of time');
    try {
      const res = await ai.models.generateContent({
        model,
        contents: [{ role: 'user', parts: [media, { text: prompt }] }],
        config: {
          temperature: 0,
          maxOutputTokens: 16000,
          // A hanging first model must leave time for the second one
          abortSignal: AbortSignal.timeout(Math.min(left, 32_000)),
          ...(opts.lowResolution ? { mediaResolution: MediaResolution.MEDIA_RESOLUTION_LOW } : {}),
        },
      });
      const text = (res.text || '').trim();
      // One model alone is often wrong about silence, so the other one must agree
      if (text && !NO_SPEECH_RE.test(text)) return text;
      if (text) silent++;
      last = `No text (${res.candidates?.[0]?.finishReason || res.promptFeedback?.blockReason || 'empty'})`;
    } catch (err) {
      last = err instanceof Error ? err.message : String(err);
      if (TRANSIENT_RE.test(last)) transient = true;
    }
  }
  // Gemini refuses to copy out well-known published talks: take notes in its own words instead
  if (opts.notesPrompt && last.includes('RECITATION')) {
    const { notesPrompt, ...rest } = opts;
    const notes = await readWithGemini(isAdmin, media, notesPrompt, rest);
    return notes ? `(Notes, not word for word)\n${notes}` : '';
  }
  if (silent > 0 && !transient) return '[NO SPEECH]';
  console.error('[Notebook sources] Gemini could not read a part:', last.slice(0, 300));
  if (transient) throw new TransientError(last);
  return '';
}

const inline = (bytes: Uint8Array, mimeType: string): Part => ({
  inlineData: { data: Buffer.from(bytes).toString('base64'), mimeType },
});

const OCR_RULES = `Copy the text exactly as printed, in its own language and script. Keep Arabic harakat where they are printed. Do not translate, summarise, correct or explain. Keep footnotes and marginal notes, after the main text of the same page. Read Arabic lines from right to left. If a word cannot be read, write [?] instead of guessing.`;

/** Returns one text per page of a small PDF; an unreadable part gives empty strings. */
export async function ocrPdfPart(
  isAdmin: boolean,
  pdf: Uint8Array,
  pageCount: number,
  deadline: number
): Promise<string[]> {
  const text = await readWithGemini(
    isAdmin,
    inline(pdf, 'application/pdf'),
    `This PDF has ${pageCount} scanned page(s). Transcribe every page. ${OCR_RULES}\nBefore the text of each page write a line with only: ===PAGE n=== where n counts from 1 to ${pageCount} in this file (not the printed page number). For a blank page write only its marker. Output nothing else.`,
    { deadline }
  );
  const pages: string[] = Array.from({ length: pageCount }, () => '');
  const parts = text.split(/={2,}\s*PAGE\s+(\d+)\s*={2,}/i);
  if (parts.length === 1) {
    if (pageCount === 1) pages[0] = text;
    return pages;
  }
  for (let i = 1; i < parts.length; i += 2) {
    const n = Number(parts[i]);
    if (n >= 1 && n <= pageCount) pages[n - 1] = `${pages[n - 1]}\n${parts[i + 1] || ''}`.trim();
  }
  return pages;
}

export async function ocrImage(isAdmin: boolean, bytes: Uint8Array, mime: string, deadline: number): Promise<string> {
  const text = await readWithGemini(
    isAdmin,
    inline(bytes, mime),
    `Transcribe all text in this photo. ${OCR_RULES} If there is no text at all, write one short English paragraph describing the picture, starting with "Picture:". Output nothing else.`,
    { deadline }
  );
  return text;
}

// Do not name any language here: when the prompt mentioned Malayalam, the model answered an English
// talk with invented Malayalam sentences.
const NOTES_PROMPT =
  'Listen to the audio and write detailed notes of everything it explains, in your own words, in the same language the speaker uses. Use only what is said. Do not copy sentences. Output only the notes.';

const SPEECH_RULES = `Listen to the audio and write down everything that is said, word for word, in the same language the speaker uses. Do not translate or summarise, and never write anything that is not said. Start a new paragraph when the speaker or topic changes. Output only the transcript. If the audio has no spoken words at all, write only [NO SPEECH].`;
const NO_SPEECH_RE = /^\W*NO SPEECH\W*$/i;
const withoutSilence = (t: string) => (NO_SPEECH_RE.test(t) ? '' : t.replace(/\[NO SPEECH\]/gi, '').trim());

export async function transcribeAudio(
  isAdmin: boolean,
  media: { bytes: Uint8Array; mime: string } | { uri: string; mime: string; from: string; to: string },
  deadline: number
): Promise<string> {
  const windowed = 'uri' in media;
  const text = await readWithGemini(
    isAdmin,
    windowed ? { fileData: { fileUri: media.uri, mimeType: media.mime } } : inline(media.bytes, media.mime),
    `${windowed ? `Transcribe ONLY the part of this recording from ${media.from} to ${media.to}.` : 'Transcribe this recording.'} ${SPEECH_RULES}`,
    windowed ? { deadline } : { deadline, notesPrompt: NOTES_PROMPT }
  );
  return withoutSilence(text);
}

export async function transcribeYoutube(
  isAdmin: boolean,
  videoId: string,
  start: number,
  end: number,
  deadline: number
): Promise<string> {
  const text = await readWithGemini(
    isAdmin,
    {
      fileData: { fileUri: `https://www.youtube.com/watch?v=${videoId}`, mimeType: 'video/*' },
      videoMetadata: { startOffset: `${start}s`, endOffset: `${end}s`, fps: 0.1 },
    },
    `Transcribe the speech in this part of the video. ${SPEECH_RULES}`,
    { lowResolution: true, deadline, notesPrompt: NOTES_PROMPT }
  );
  return withoutSilence(text);
}

/** Long recordings that cannot be cut here are sent once and read window by window. */
export async function sendAudioFile(
  isAdmin: boolean,
  bytes: Uint8Array,
  mime: string,
  deadline: number
): Promise<{ uri: string; name: string; seconds: number }> {
  const ai = client(isAdmin);
  try {
    let file = await ai.files.upload({
      file: new Blob([bytes as Uint8Array<ArrayBuffer>], { type: mime }),
      config: { mimeType: mime },
    });
    while (file.state === 'PROCESSING' && Date.now() < deadline - 5000) {
      await new Promise((r) => setTimeout(r, 1500));
      file = await ai.files.get({ name: file.name! });
    }
    if (file.state !== 'ACTIVE' || !file.uri || !file.name) throw new TransientError('File not ready');
    const count = await ai.models.countTokens({
      model: getPrimaryGeminiModel(),
      contents: [{ role: 'user', parts: [{ fileData: { fileUri: file.uri, mimeType: mime } }] }],
    });
    // Gemini counts 32 tokens for each second of sound
    return { uri: file.uri, name: file.name, seconds: Math.ceil((count.totalTokens || 0) / 32) };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (err instanceof TransientError || TRANSIENT_RE.test(msg)) throw new TransientError(msg);
    throw new Error('This recording could not be read. Please try MP3, M4A, WAV or OGG.');
  }
}

export async function forgetAudioFile(isAdmin: boolean, name: string): Promise<void> {
  // Google deletes it by itself after 48 hours if this fails
  await client(isAdmin).files.delete({ name }).catch(() => undefined);
}

export async function embedChunks(isAdmin: boolean, title: string, texts: string[]): Promise<number[][]> {
  const key = getGeminiApiKey(isAdmin);
  const res = await fetch(
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:batchEmbedContents',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      signal: AbortSignal.timeout(25_000),
      body: JSON.stringify({
        requests: texts.map((t) => ({
          model: 'models/gemini-embedding-001',
          content: { parts: [{ text: `${title} — ${t}` }] },
          taskType: 'RETRIEVAL_DOCUMENT',
          outputDimensionality: 768,
        })),
      }),
    }
  );
  if (!res.ok) throw new TransientError(`Embedding HTTP ${res.status}`);
  const data = (await res.json()) as { embeddings?: Array<{ values?: number[] }> };
  const vectors = (data.embeddings || []).map((e) => e.values || []);
  if (vectors.length !== texts.length || vectors.some((v) => v.length !== 768)) {
    throw new TransientError('Embedding reply is incomplete');
  }
  return vectors;
}

/** Real web pages about a topic, taken from Google Search grounding (never from the model's memory). */
export async function findWebSources(
  isAdmin: boolean,
  query: string
): Promise<Array<{ title: string; url: string }>> {
  const ai = client(isAdmin);
  let last: unknown;
  for (const model of [...new Set([getPrimaryGeminiModel(), getSecondaryGeminiModel()])]) {
    try {
      const res = await ai.models.generateContent({
        model,
        contents: `Search the web and find the best reliable pages to read about: ${query}\nPrefer pages in the language of the topic. Summarise each page in one line.`,
        config: { tools: [{ googleSearch: {} }], abortSignal: AbortSignal.timeout(25_000) },
      });
      const seen = new Set<string>();
      const found: Array<{ title: string; url: string }> = [];
      for (const c of res.candidates?.[0]?.groundingMetadata?.groundingChunks || []) {
        if (!c.web?.uri || seen.has(c.web.uri)) continue;
        seen.add(c.web.uri);
        found.push({ title: c.web.title || 'Web page', url: c.web.uri });
      }
      return found.slice(0, 10);
    } catch (err) {
      last = err;
    }
  }
  const msg = last instanceof Error ? last.message : String(last);
  console.error('[Notebook sources] web search failed:', msg.slice(0, 300));
  throw new TransientError(msg);
}
