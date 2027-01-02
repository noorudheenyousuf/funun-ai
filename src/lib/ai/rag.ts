// ============================================================================
// FUNUN AI (فنون AI) — Shared Zero-Hallucination Scholarly RAG Engine
// Powered by Google Gemini (with Groq fallback) & Qdrant Cloud.
// Strictly grounded in verified passages from public.text_blocks (RLS-enforced).
// ============================================================================

import { categorySlugsForDiscipline } from '@/lib/library/categoryGroups';
import type { SupabaseClient } from '@supabase/supabase-js';
import { normalizeArabicForSearch } from '@/lib/arabic/normalize';
import { cleanShamelaPlainText, parseShamelaPage } from '@/lib/arabic/shamelaMarkup';
import { createQuoteGuard, latinRefs, type QuoteGuard } from '@/lib/arabic/quoteGuard';
import { extractQuotesByRef, findFirstQuoteRange, normalizeWithIndex } from '@/lib/arabic/quoteMatch';
import { embedSearchQuery } from '@/lib/search/embed';
import { readDeeply } from './deepReading';
import { chooseList } from './listPages';
import { aiTier } from './tier';
import {
  DEFAULT_QDRANT_LIMIT,
  DEFAULT_QDRANT_SCORE_THRESHOLD,
  isQdrantConfigured,
  searchQdrantByArabicTerm,
  searchQdrantVectors,
  type QdrantVectorHit,
} from '@/lib/search/qdrant';
import { getCachedLibraryCatalog } from '@/lib/library/catalogCache';
import { fetchAllRows } from '@/lib/supabase/pagination';
import {
  loadCompressedVolume,
  readVolumeOnce,
  searchCompressedVolumes,
  type CompressedVolumeDescriptor,
} from '@/lib/library/compressedStorage';
import {
  generateCompletion,
  generateCompletionStream,
  generateDeepResearchSynthesis,
  getFlashGeminiModel,
  getDeepGeminiModel,
  PAID_ANSWER_FAILED,
  ranOutOfRoom,
  getUtilityGeminiModel,
  resolveModel,
  streamWithGeminiAndGroqFallback,
  type ChatTurn,
} from '@/lib/ai/providers';
import {
  buildScholarlySystemPrompt,
  FIQH_COMPACT_SYSTEM_INSTRUCTION,
  FIQH_SHORT_SYSTEM_INSTRUCTION,
  GISTER_RESEARCH_SYSTEM_INSTRUCTION,
  type ResponseLengthMode,
} from '@/lib/ai/constitution';
import {
  ALL_MADHHABS,
  MADHHAB_CATEGORY,
  classifyQuestion,
  detectMadhhabs,
  SHAFII_READING,
  choosePages,
  firstPagesFirst,
  nextTitles,
  rawTopicTest,
  rulingLines,
  readingTitles,
  shareAmongMadhhabs,
  focusCandidates,
  namesAuthor,
  PAGE_CANDIDATES,
  fitToBudget,
  isBareDetailRequest,
  wantsDetail,
  layerName,
  matnAbove,
  matnOwner,
  pickByTitle,
  priorityShelf,
  topicScorer,
  withBestPages,
  TOPIC_TOGETHER,
  type Madhhab,
  type QuestionType,
} from '@/lib/ai/fiqhPlan';
import type { AIProviderKey, ScholarlyCitation } from '@/types/database';

export interface RagCitation extends ScholarlyCitation {
  book_slug: string;
  printed_page_number: number | null;
  volume_label: string | null;
  section_title_ar: string | null;
  readerUrl: string;
  raw_original_text?: string;
  book_shorts?: Record<string, string> | null;
  /** Set when this source is ONE layer of a page: the Hashiyah name, or 'المتن / الشرح' for the main text. */
  layer_label?: string;
  layer_is_hashiyah?: boolean;
}

export interface RunScholarlyRagOptions {
  supabase: SupabaseClient;
  question: string;
  provider: AIProviderKey;
  model?: string;
  mode?: 'free' | 'gister';
  responseLength?: ResponseLengthMode;
  scope: 'all' | 'category' | 'book' | 'selected_books';
  categoryIds?: string[];
  bookIds?: string[];
  history?: ChatTurn[];
  previouslyCitedKeys?: string[];
  isAdmin?: boolean;
  /** From the reader's profile; used only when the question names no madhhab. */
  preferredMadhhab?: Madhhab | null;
  /** When the request started (ms); optional extra steps are skipped when time is running out. */
  startedAt?: number;
  /** The deep answer: the strong model finds the pages itself in several rounds, then checks its draft. */
  deepReading?: boolean;
  /** Optional progress hook (used by the SSE route to show loading stages). */
  onStatus?: (stage: 'analyzing' | 'retrieving' | 'reading' | 'writing' | 'checking' | 'retrying', info?: { sources?: number; books?: number }) => void;
}

export interface RunScholarlyRagResult {
  answer: string;
  citations: RagCitation[];
  searchTermsUsed: string;
  provider: AIProviderKey;
  model: string;
}

const ARABIC_CHAR_RE = /[\u0600-\u06FF]/;

export function hasArabicText(input: string): boolean {
  return ARABIC_CHAR_RE.test(input);
}

/**
 * Cleans and trims a passage strictly for LLM prompt context (display/inference only).
 * Never mutates original_text in the database.
 */
function extractQueryCenteredLayerText(
  layerText: string,
  budget: number,
  queryTokens: string[]
): string {
  const clean = layerText.replace(/\s+/g, ' ').trim();
  if (clean.length <= budget) return clean;

  // Find the position where the highest number of query tokens cluster together
  let matchPos = -1;
  if (queryTokens.length > 0) {
    const normLayer = normalizeArabicForSearch(clean);
    const normBudget = Math.max(100, Math.floor((budget / Math.max(1, clean.length)) * normLayer.length));
    const halfNorm = Math.floor(normBudget / 2);

    let bestScore = -1;
    let bestNormIdx = -1;

    for (const tok of queryTokens) {
      let searchFrom = 0;
      let occurrences = 0;
      while (occurrences < 4) {
        const idx = normLayer.indexOf(tok, searchFrom);
        if (idx === -1) break;
        occurrences++;
        const winStart = Math.max(0, idx - halfNorm);
        const winEnd = Math.min(normLayer.length, idx + halfNorm);
        const windowSlice = normLayer.slice(winStart, winEnd);
        let clusterScore = tok.length;
        for (const other of queryTokens) {
          if (windowSlice.includes(other)) {
            clusterScore += 100 + other.length;
          }
        }
        if (clusterScore > bestScore) {
          bestScore = clusterScore;
          bestNormIdx = idx;
        }
        searchFrom = idx + tok.length;
      }
    }

    if (bestNormIdx !== -1) {
      matchPos = Math.floor((bestNormIdx / Math.max(1, normLayer.length)) * clean.length);
    }
  }

  if (matchPos === -1) {
    return `${clean.slice(0, budget).trimEnd()}…`;
  }

  const half = Math.floor(budget / 2);
  let start = Math.max(0, matchPos - half);
  let end = Math.min(clean.length, start + budget);
  if (end === clean.length) {
    start = Math.max(0, end - budget);
  }
  const prefix = start > 0 ? '…' : '';
  const suffix = end < clean.length ? '…' : '';
  return `${prefix}${clean.slice(start, end).trim()}${suffix}`;
}

/**
 * Cleans and trims a passage strictly for LLM prompt context (display/inference only).
 * When a page contains Hashiyahs (<hr><s0>, <hr><s1>, ...), parses all layers using
 * `parseShamelaPage`, labels each Hashiyah with its real name from `source_metadata.shorts`,
 * redistributes unused budget from shorter Hashiyahs to longer ones, and extracts
 * multi-token cluster-centered windows so deep Hashiyah rulings are never truncated.
 */
export function preparePassageForPrompt(
  rawOriginalText: string,
  maxChars: number,
  queryTokens: string[] = [],
  bookTitleAr = '',
  shorts?: Record<string, string> | null
): string {
  const layers = parseShamelaPage(rawOriginalText, bookTitleAr || 'المتن / الشرح', shorts);
  if (layers.length <= 1) {
    const cleaned = cleanShamelaPlainText(rawOriginalText);
    if (cleaned.length <= maxChars) return cleaned;
    return `${cleaned.slice(0, maxChars).trimEnd()}…`;
  }

  const matnLayers = layers.filter((l) => !l.isHashiyah);
  const hashiyahLayers = layers.filter((l) => l.isHashiyah);

  const effectiveBudget = hashiyahLayers.length > 0 ? Math.max(maxChars, 3800) : maxChars;
  const matnBudget = hashiyahLayers.length > 0 ? Math.floor(effectiveBudget * 0.35) : effectiveBudget;
  const hashiyahTotalBudget = Math.max(0, effectiveBudget - matnBudget);

  // Allocate Hashiyah budgets and redistribute unused chars from shorter Hashiyahs
  const hashiyahBudgets = new Array<number>(hashiyahLayers.length).fill(0);
  if (hashiyahLayers.length > 0) {
    const basePerHashiyah = Math.max(350, Math.floor(hashiyahTotalBudget / hashiyahLayers.length));
    let unusedPool = 0;
    const overflowIndices: number[] = [];

    hashiyahLayers.forEach((h, i) => {
      const len = h.plainText.replace(/\s+/g, ' ').trim().length;
      if (len <= basePerHashiyah) {
        hashiyahBudgets[i] = len;
        unusedPool += basePerHashiyah - len;
      } else {
        hashiyahBudgets[i] = basePerHashiyah;
        overflowIndices.push(i);
      }
    });

    if (unusedPool > 0 && overflowIndices.length > 0) {
      const extraEach = Math.floor(unusedPool / overflowIndices.length);
      for (const idx of overflowIndices) {
        hashiyahBudgets[idx] += extraEach;
      }
    }
  }

  const formattedParts: string[] = [];
  for (const m of matnLayers) {
    const text = extractQueryCenteredLayerText(m.plainText, matnBudget, queryTokens);
    if (text) formattedParts.push(`[${layerName(bookTitleAr, m).label}]: ${text}`);
  }
  hashiyahLayers.forEach((h, i) => {
    const text = extractQueryCenteredLayerText(h.plainText, hashiyahBudgets[i], queryTokens);
    if (text) formattedParts.push(`[${layerName(bookTitleAr, h).label}]: ${text}`);
  });

  return formattedParts.join('\n');
}

/**
 * Formats retrieved citations into a structured scholarly reference block for the LLM.
 */
/** A Hashiyah label that carries no real author name (the page had no explicit label). */
function isGenericLayerLabel(label: string): boolean {
  return /^(الشرح \/ الحاشية|الحاشية الثانية|حاشية \d+)$/.test(label.trim());
}

export function buildEvidenceContext(
  citations: RagCitation[],
  maxCharsPerPassage: number,
  queryTokens: string[] = [],
  contexts?: Map<RagCitation, { before: string; after: string }>,
  only?: Set<RagCitation>
): string {
  if (citations.length === 0) return '';
  const around = (c: RagCitation, body: string) => {
    const ctx = contexts?.get(c);
    const before = ctx?.before ? `(തൊട്ടുമുമ്പത്തെ പേജിൻ്റെ അവസാനം, അർത്ഥം മനസ്സിലാക്കാൻ മാത്രം): …${ctx.before}\n(ഈ പേജ്):\n` : '';
    const after = ctx?.after ? `\n(അടുത്ത പേജിൻ്റെ തുടക്കം, അർത്ഥം മനസ്സിലാക്കാൻ മാത്രം): ${ctx.after}…` : '';
    return `${before}${body}${after}`;
  };

  return citations
    .map((c, idx) => {
      if (only && !only.has(c)) return '';
      const refNum = idx + 1;
      const bookName = c.author_name_ar
        ? `${c.book_title_ar} — ${c.author_name_ar}`
        : c.book_title_ar;
      const volume = c.volume_label || String(c.volume_number || 1);
      const page = c.printed_page_number
        ? `${c.printed_page_number}`
        : `${c.page_number}`;
      const rawSource = c.raw_original_text || c.original_arabic_passage;
      if (c.layer_label) {
        const layerSnippet = extractQueryCenteredLayerText(rawSource, maxCharsPerPassage, queryTokens);
        const who = c.layer_is_hashiyah
          ? isGenericLayerLabel(c.layer_label)
            ? `ഹാഷിയ: ${c.book_title_ar}-ൻ്റെ ഒരു ഹാഷിയ (വ്യാഖ്യാതാവിൻ്റെ പേര് ഈ ഉറവിടത്തിൽ ഇല്ല; പേര് ഊഹിച്ച് എഴുതരുത്, "ഹാഷിയ" എന്ന് മാത്രം പറയുക; മത്ൻ ഗ്രന്ഥകാരൻ്റെ വാക്കല്ല)`
            : `ഹാഷിയ: ${c.layer_label} — ${c.book_title_ar}-ൻ്റെ ഹാഷിയ (വ്യാഖ്യാതാവിൻ്റെ വാക്ക്; മത്ൻ ഗ്രന്ഥകാരൻ്റെ വാക്കല്ല)`
          : matnOwner(c.book_title_ar)
            ? `ഭാഗം: മത്ൻ — ${matnOwner(c.book_title_ar)} (ഇത് ആ ഗ്രന്ഥത്തിലെ വാക്ക്; ഈ ഹാഷിയ എഴുതിയ ആളുടേതല്ല)`
            : matnAbove(c.book_title_ar)
              ? c.layer_label === 'الشرح'
                ? `ഭാഗം: ശർഹ് — ${c.book_title_ar} എന്ന ഗ്രന്ഥത്തിൻ്റെ സ്വന്തം വാക്ക് (ഹാഷിയ അല്ല)`
                : `ഭാഗം: മത്ൻ — ${matnAbove(c.book_title_ar)} (ഈ ഗ്രന്ഥം വിശദീകരിക്കുന്ന മത്ൻ)`
              : 'ഭാഗം: മത്ൻ/ശർഹ് (ഗ്രന്ഥകാരൻ്റെ വാക്ക്)';
        return `[ഉദ്ധരണി ${refNum} | കിതാബ്: ${bookName}, വാല്യം: ${volume}, പേജ്: ${page} | ${who}] \n ${around(c, layerSnippet)}`;
      }
      const snippet = preparePassageForPrompt(
        rawSource,
        maxCharsPerPassage,
        queryTokens,
        c.book_title_ar,
        c.book_shorts
      );

      return `[ഉദ്ധരണി ${refNum} | കിതാബ്: ${bookName}, വാല്യം: ${volume}, പേജ്: ${page}] \n ${around(c, snippet)}`;
    })
    .filter(Boolean)
    .join('\n\n---\n\n');
}

const SCHOLARLY_SYSTEM_PROMPT = buildScholarlySystemPrompt();

const ARABIC_STOPWORDS = new Set([
  'ما',
  'ماذا',
  'هل',
  'كيف',
  'لماذا',
  'متى',
  'أين',
  'من',
  'في',
  'على',
  'عن',
  'إلى',
  'الى',
  'مع',
  'هو',
  'هي',
  'هم',
  'هذا',
  'هذه',
  'ذلك',
  'تلك',
  'التي',
  'الذي',
  'التى',
  'الذى',
  'وما',
  'وهل',
  'حكم',
  'كتاب',
  'مذهب',
  'الشافعي',
  'الشافعية',
  'تحفة',
  'المحتاج',
  'مغني',
  'نهاية',
  'المجموع',
  'حاشية',
  'البجيرمي',
  'الشرواني',
  'العبادي',
]);

function stripArabicQuestionNoise(input: string): string {
  const tokens = input
    .replace(/["'«».,:;؟?!()\[\]\n\r]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !ARABIC_STOPWORDS.has(t));
  return tokens.slice(0, 4).join(' ');
}

function stripArabicPrefix(token: string): string {
  const cleaned = token.replace(/^(وال|بال|كال|فال|ال|لل)/, '');
  return cleaned.length >= 3 ? cleaned : token;
}

/**
 * Generates the top 3 classical Arabic prefix variants for a normalized noun stem
 * (e.g., السلحفاه, والسلحفاه, سلحفاه) to run as fast parallel single-term GIN queries
 * without triggering PostgreSQL multi-OR statement timeouts.
 */
function buildArabicPrefixVariants(normalizedToken: string): string[] {
  const clean = normalizedToken.trim();
  const stem = stripArabicPrefix(clean);
  if (stem.length < 3) return clean ? [clean] : [];

  // Deterministic typo repair: if an Arabic noun ends in ت (common typo for ة, e.g., السلحفات -> السلحفاه),
  // prioritize the ه-ending canonical form alongside the original so retrieval works even without LLM help.
  const variants: string[] = [];
  if (stem.endsWith('ت') && stem.length >= 4) {
    const repairedStem = `${stem.slice(0, -1)}ه`;
    variants.push(`ال${repairedStem}`, `وال${repairedStem}`);
  }
  variants.push(`ال${stem}`, `وال${stem}`, stem);

  return Array.from(new Set(variants)).slice(0, 3);
}

interface ExpandedScholarlyQuery {
  primaryQuery: string;
  synonymTerms: string[];
  standaloneQuery: string;
  correctedIntent: string | null;
  wasCorrectedOrAmbiguous: boolean;
  isFollowUpSameTopic: boolean;
  responseLanguage: 'ar' | 'en' | 'ml';
  /** Classical chapter names (e.g. كتاب الأطعمة) where Shafi'i books discuss this topic; [] if not a fiqh topic */
  likelyChapters: string[];
  /** Islamic science the question belongs to (category slug family) or null when unsure */
  discipline: string | null;
  /** What the question is about (one thing, all its Arabic names) and what is done with it; [] = not known */
  subjectTerms: string[];
  actionTerms: string[];
}

const FOLLOW_UP_ESCALATION_RE =
  /(مറ്റ്\s*കിതാബ|വേറെ\s*കിതാബ|ബാക്കിയുള്ള|ഇനിയും\s*വേണം|കൂടുതൽ\s*(?:വിവര|തെളിവ|ഉദ്ധരണ|കിതാബ)|മറ്റ്\s*ഗ്രന്ഥ|കൂടുതൽ\s*പറയ|أخرى|بقية\s*الكتب|المزيد|مصادر\s*أخرى|أقوال\s*أخرى|كتب\s*أخرى|توسع|فصّل|more\s*sources|other\s*books|more\s*details|remaining\s*books|deeper|another\s*book)/i;

function detectAutoEscalation(
  question: string,
  history: ChatTurn[],
  isFollowUpSameTopic: boolean
): boolean {
  if (history.length === 0) return false;
  if (FOLLOW_UP_ESCALATION_RE.test(question)) return true;
  if (isFollowUpSameTopic) return true;
  return false;
}

function detectQuestionLanguage(input: string): 'ar' | 'en' | 'ml' {
  if (/[\u0D00-\u0D7F]/.test(input)) return 'ml';
  if (ARABIC_CHAR_RE.test(input)) return 'ar';
  // Detect Malayalam written in Latin script (Manglish) common particles
  if (
    /\b(enthu|enth|entha|aanu|ano|aan|ulla|cheyyan|paranja|vidhi|kitab|mumbathe|athil|athinte|kurich|tharamo|mathi)\b/i.test(
      input
    )
  ) {
    return 'ml';
  }
  return 'en';
}

const IN_MEMORY_ARABIC_FIQH_SYNONYMS: Array<{ match: RegExp; synonyms: string[] }> = [
  { match: /(سلحفاه|سلحفات|ضفدع|سرطان)/, synonyms: ['حيوان البحر', 'السلحفاة'] },
  { match: /(اكل|طعام|لحم|ماكول)/, synonyms: ['الأطعمة', 'ما يحل ويحرم'] },
  { match: /(فروض الوضوء|اركان الوضوء)/, synonyms: ['فرائض الوضوء', 'فروض الوضوء'] },
  { match: /(نواقض الوضوء|مبطلات الوضوء)/, synonyms: ['أسباب الحدث', 'نواقض الوضوء'] },
  { match: /(اركان الصلاه|فروض الصلاه)/, synonyms: ['أركان الصلاة', 'شروط الصلاة'] },
  { match: /(زكاه الفطر|صدقه الفطر)/, synonyms: ['زكاة الفطر', 'زكاة البدن'] },
];

function expandArabicFiqhSynonymsInMemory(arabicQuery: string): string[] {
  const norm = normalizeArabicForSearch(arabicQuery);
  const out = new Set<string>();
  for (const entry of IN_MEMORY_ARABIC_FIQH_SYNONYMS) {
    if (entry.match.test(norm)) {
      for (const s of entry.synonyms) out.add(s);
    }
  }
  return Array.from(out).slice(0, 3);
}

/**
 * Smart multilingual query expander for Malayalam, English, and Arabic questions:
 * - Resolves follow-up pronouns/references using recent conversation history
 * - Fixes minor spelling mistakes (e.g., السلحفات البحري -> أكل السلحفاة البحرية)
 * - Translates Malayalam/English into classical Arabic Fiqh terms
 * - Expands 2-3 classical Arabic synonyms (e.g., فروض الوضوء / فرائض الوضوء / أركان الوضوء)
 */
const KNOWN_DISCIPLINES = [
  'fiqh',
  'usul-al-fiqh',
  'hadith',
  'tafsir',
  'aqeedah',
  'arabic-grammar',
  'arabic-literature',
  'tasawwuf',
  'islamic-history',
];

function normalizeDiscipline(raw: unknown): string | null {
  const v = String(raw || '').trim().toLowerCase();
  return KNOWN_DISCIPLINES.includes(v) ? v : null;
}

async function expandScholarlyQuery(
  question: string,
  history: ChatTurn[],
  provider: AIProviderKey,
  model?: string
): Promise<ExpandedScholarlyQuery> {
  const trimmed = question.trim();
  const responseLanguage = detectQuestionLanguage(trimmed);
  const fallbackPrimary = hasArabicText(trimmed)
    ? stripArabicQuestionNoise(trimmed) || trimmed
    : trimmed;

  // Fast path: standalone Arabic questions with a known fiqh chapter need zero extra LLM roundtrip.
  // Otherwise the (fast, lite-model) planner also names the likely chapters so TOC targeting works
  // for ANY topic, not just the few hard-coded ones.
  // A ruling still asks the planner, for its subject only: the pages to read are chosen by it.
  const known: ExpandedScholarlyQuery | null =
    history.length === 0 && responseLanguage === 'ar' && detectTargetFiqhChapter(trimmed).chapterTerms.length > 0
      ? {
          primaryQuery: fallbackPrimary,
          synonymTerms: expandArabicFiqhSynonymsInMemory(trimmed),
          standaloneQuery: trimmed,
          correctedIntent: null,
          wasCorrectedOrAmbiguous: false,
          isFollowUpSameTopic: false,
          responseLanguage: 'ar',
          likelyChapters: [],
          discipline: 'fiqh',
          subjectTerms: [],
          actionTerms: [],
        }
      : null;
  if (known && ['list', 'definition'].includes(classifyQuestion(trimmed))) return known;

  const recentContextBlock =
    history.length > 0
      ? history
          .slice(-4)
          .map(
            (turn) =>
              `${turn.role === 'user' ? 'User' : 'Assistant'}: ${turn.content.slice(0, 500)}`
          )
          .join('\n')
      : '';

  const expanderInput = recentContextBlock
    ? `Recent Conversation History:\n${recentContextBlock}\n\nNew Follow-Up Question:\n${trimmed}`
    : trimmed;

  try {
    const result = await generateCompletion({
      provider,
      model: model || getUtilityGeminiModel(),
      temperature: 0,
      maxTokens: 450,
      // Lite models answer in ~1s; give one retry on the next model, never Groq.
      timeoutMs: 3_000,
      maxModels: 2,
      allowGroqFallback: false,
      systemPrompt: `You are a classical Arabic Islamic jurisprudence (Fiqh) search query planner.
Given a user question in Malayalam, English, or Arabic (and optionally recent conversation history):
If the new question is a follow-up (e.g., "what did Nawawi say about that?", "അതിൽ...", "മുമ്പത്തെ ഉത്തരം...", "وما دليل ذلك؟"), resolve all pronouns/references using the conversation history so "standaloneQuery" is a complete, self-contained Arabic Fiqh search query.
Return ONLY valid JSON (no markdown fences) with this exact shape:
{
  "standaloneQuery": "complete self-contained topic in Arabic",
  "correctedIntent": "concise corrected scholarly topic in Arabic",
  "wasCorrectedOrAmbiguous": true or false,
  "isFollowUpSameTopic": true or false,
  "searchTerms": ["term1", "term2", "term3"],
  "likelyChapters": ["كتاب ..."],
  "discipline": "fiqh",
  "subject": ["..."],
  "action": ["..."]
}
Rules for subject and action:
- "subject": the ONE thing the question is about, never what is done with it: its Arabic name, its plural and its other classical names (1 to 4 entries, singular first). If the question is about an act of worship or a contract itself, that act is the subject.
- "action": what is done with the subject or asked about it, with the other words classical fiqh books use for the same act (for keeping an animal: اقتناء, اتخاذ, إمساك) and its past-tense verb (up to 6 single words, at least 3 when the books have them). Never general words such as حكم or يجوز.
Rules for discipline: exactly one of fiqh, usul-al-fiqh, hadith, tafsir, aqeedah, arabic-grammar, arabic-literature, tasawwuf, islamic-history, other (use \"other\" when unsure).
Rules for likelyChapters:
- 1 to 2 classical chapter headings (كتاب / باب) under which Shafi'i fiqh manuals such as Tuhfat al-Muhtaj discuss this topic (e.g. eating/hunting/slaughter -> "كتاب الأطعمة"; ablution -> "كتاب الطهارة"). Use [] when the question is not a fiqh topic.
Rules for searchTerms:
- 2 to 3 concise classical Arabic Fiqh terms (1-2 words each, NO book titles, NO question words, NO punctuation, NO diacritics).
- Include the primary definite noun (with ال) AND 1-2 classical Fiqh synonyms used in Shafi'i books.
- Examples:
  - "حكم اكل السلحفاة البحري" -> {"standaloneQuery":"حكم أكل السلحفاة البحرية","correctedIntent":"حكم أكل السلحفاة البحرية","wasCorrectedOrAmbiguous":true,"searchTerms":["السلحفاة","حيوان البحر","الضفدع والسلحفاة"],"likelyChapters":["كتاب الأطعمة"]}
  - "കടലാമ തിന്നുന്നതിന്റെ വിധി" -> {"standaloneQuery":"حكم أكل السلحفاة البحرية","correctedIntent":"حكم أكل السلحفاة البحرية","wasCorrectedOrAmbiguous":false,"searchTerms":["السلحفاة","حيوان البحر"],"likelyChapters":["كتاب الأطعمة"]}
  - "വുളൂഇന്റെ ഫർളുകൾ എന്തെല്ലാം?" -> {"standaloneQuery":"فروض الوضوء","correctedIntent":"فروض الوضوء","wasCorrectedOrAmbiguous":false,"searchTerms":["فروض الوضوء","فرائض الوضوء","أركان الوضوء"],"likelyChapters":["كتاب الطهارة","باب الوضوء"]}`,
      messages: [{ role: 'user', content: expanderInput }],
    });

    const jsonMatch = result.text.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]) as {
        standaloneQuery?: string;
        correctedIntent?: string;
        wasCorrectedOrAmbiguous?: boolean;
        isFollowUpSameTopic?: boolean;
        searchTerms?: unknown[];
        likelyChapters?: unknown[];
        discipline?: unknown;
        subject?: unknown;
        action?: unknown;
      };
      const terms = (value: unknown, max: number) =>
        Array.isArray(value)
          ? [...new Set(value.map((t) => normalizeArabicForSearch(String(t || '').replace(/[^\p{L}\p{M}\s]/gu, ' '))))]
              .filter((t) => t.length >= 2 && t.length <= 40 && hasArabicText(t) && !ARABIC_STOPWORDS.has(t))
              .slice(0, max)
          : [];
      const subjectTerms = terms(parsed.subject, 4);
      const actionTerms = terms(parsed.action, 6).filter((t) => !subjectTerms.includes(t));
      if (known) return { ...known, subjectTerms, actionTerms };

      const rawTerms = Array.isArray(parsed.searchTerms)
        ? parsed.searchTerms
            .map((t) =>
              String(t || '')
                .replace(/["'«».,:;؟?!\n\r]/g, ' ')
                .replace(/\s+/g, ' ')
                .trim()
            )
            .filter((t) => t.length >= 2 && hasArabicText(t))
        : [];

      const uniqueTerms = Array.from(new Set(rawTerms)).slice(0, 3);
      const likelyChapters = Array.isArray(parsed.likelyChapters)
        ? Array.from(
            new Set(
              parsed.likelyChapters
                .map((c) => String(c || '').replace(/["'«».:;؟?!\n\r]/g, ' ').replace(/\s+/g, ' ').trim())
                .filter((c) => c.length >= 3 && c.length <= 40 && hasArabicText(c))
            )
          ).slice(0, 2)
        : [];
      const standaloneQuery =
        typeof parsed.standaloneQuery === 'string' && parsed.standaloneQuery.trim()
          ? parsed.standaloneQuery.trim()
          : uniqueTerms[0] || fallbackPrimary;

      if (uniqueTerms.length > 0) {
        return {
          primaryQuery: uniqueTerms[0],
          synonymTerms: uniqueTerms.slice(1),
          standaloneQuery,
          correctedIntent:
            typeof parsed.correctedIntent === 'string' && parsed.correctedIntent.trim()
              ? parsed.correctedIntent.trim()
              : null,
          wasCorrectedOrAmbiguous: Boolean(parsed.wasCorrectedOrAmbiguous),
          isFollowUpSameTopic:
            history.length > 0 &&
            (typeof parsed.isFollowUpSameTopic === 'boolean' ? parsed.isFollowUpSameTopic : true),
          responseLanguage,
          likelyChapters,
          discipline: normalizeDiscipline(parsed.discipline),
          subjectTerms,
          actionTerms,
        };
      }
    }
  } catch {
    // Instant deterministic fallback
  }

  if (known) return known;
  return {
    primaryQuery: fallbackPrimary,
    synonymTerms: [],
    standaloneQuery: fallbackPrimary,
    correctedIntent: null,
    wasCorrectedOrAmbiguous: false,
    isFollowUpSameTopic: history.length > 0,
    responseLanguage,
    likelyChapters: [],
    discipline: null,
    subjectTerms: [],
    actionTerms: [],
  };
}

interface RawHybridRow {
  text_block_id: string;
  book_id: string;
  book_slug: string;
  book_title_ar: string;
  author_name_ar: string | null;
  edition_name_ar: string | null;
  volume_number: number;
  volume_label: string | null;
  page_number: number;
  printed_page_number: number | null;
  section_title_ar: string | null;
  original_text: string;
  book_shorts?: Record<string, string> | null;
}

function extractBookShorts(bookObj: Record<string, unknown> | null | undefined): Record<string, string> | null {
  const sm = bookObj?.source_metadata as Record<string, unknown> | undefined;
  const shorts = sm?.shorts;
  if (shorts && typeof shorts === 'object' && !Array.isArray(shorts)) {
    return shorts as Record<string, string>;
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// Retrieval cache (same question + scope within a few minutes) and LLM re-ranker
// ---------------------------------------------------------------------------------------------
const RETRIEVAL_CACHE_TTL_MS = 8 * 60 * 1000;
const RETRIEVAL_CACHE_MAX = 60;
const retrievalCache = new Map<string, { rows: RawHybridRow[]; expires: number }>();

function retrievalCacheKey(question: string, parts: unknown[]): string {
  return `${normalizeArabicForSearch(question).trim().toLowerCase()}|${JSON.stringify(parts)}`;
}

function readRetrievalCache(key: string): RawHybridRow[] | null {
  const hit = retrievalCache.get(key);
  if (!hit) return null;
  if (hit.expires < Date.now()) {
    retrievalCache.delete(key);
    return null;
  }
  return hit.rows;
}

function writeRetrievalCache(key: string, rows: RawHybridRow[]): void {
  if (rows.length === 0) return;
  if (retrievalCache.size >= RETRIEVAL_CACHE_MAX) {
    const oldest = retrievalCache.keys().next().value;
    if (oldest !== undefined) retrievalCache.delete(oldest);
  }
  retrievalCache.set(key, { rows, expires: Date.now() + RETRIEVAL_CACHE_TTL_MS });
}

/**
 * Asks the small utility model to order candidate passages by how directly they answer the question,
 * then keeps the best `keep`. Any failure or timeout falls back to the original (deterministic) order.
 */
async function rerankPassages(
  question: string,
  rows: RawHybridRow[],
  keep: number,
  queryTokens: string[],
  isAdmin?: boolean
): Promise<RawHybridRow[]> {
  if (rows.length <= keep) return rows;
  try {
    const items = rows
      .map((r, i) => {
        const text = extractQueryCenteredLayerText(cleanShamelaPlainText(r.original_text), 500, queryTokens);
        return `${i + 1}. [${r.book_title_ar}] ${text}`;
      })
      .join('\n');
    const res = await generateCompletion({
      provider: 'gemini',
      model: getUtilityGeminiModel(),
      systemPrompt:
        'You rank classical Arabic book passages by how directly they answer a question. A passage about a different but related subject (for example a different animal, act or issue than the one asked) must be ranked LAST. Reply with ONLY a JSON array of passage numbers, most relevant first, e.g. [3,1,7]. No other text.',
      messages: [{ role: 'user', content: `Question: ${question}\n\nPassages:\n${items}` }],
      temperature: 0,
      maxTokens: 120,
      timeoutMs: 7000,
      isAdmin,
      allowGroqFallback: false,
      maxModels: 1,
    });
    const match = res.text.match(/\[[\d\s,]+\]/);
    if (!match) return rows;
    const order = (JSON.parse(match[0]) as number[])
      .map((n) => Math.trunc(n) - 1)
      .filter((i, pos, arr) => i >= 0 && i < rows.length && arr.indexOf(i) === pos);
    if (order.length < 3) return rows;
    const picked = order.map((i) => rows[i]);
    const rest = rows.filter((_, i) => !order.includes(i));
    return [...picked, ...rest];
  } catch {
    return rows;
  }
}

function mapRowToCitation(row: RawHybridRow): RagCitation {
  return {
    book_id: row.book_id,
    book_slug: row.book_slug,
    book_title_ar: row.book_title_ar,
    author_name_ar: row.author_name_ar || '',
    edition_name_ar: row.edition_name_ar || undefined,
    volume_number: row.volume_number,
    volume_label: row.volume_label,
    page_number: row.page_number,
    printed_page_number: row.printed_page_number,
    section_title_ar: row.section_title_ar,
    text_block_id: row.text_block_id,
    original_arabic_passage: cleanShamelaPlainText(row.original_text).slice(0, 9000),
    readerUrl: `/read/${row.book_slug}/${row.page_number}#tb-${row.text_block_id}`,
    raw_original_text: row.original_text,
    book_shorts: row.book_shorts ?? null,
  };
}

/**
 * Detects if the user explicitly named one of the classical books in their question
 * so retrieval boosts passages from that specific book.
 */
function detectMentionedBookHint(question: string): string | null {
  const norm = normalizeArabicForSearch(question).toLowerCase();
  const hints: Array<{ patterns: string[]; matchTitle: string }> = [
    { patterns: ['تحفه المحتاج', 'تحفة المحتاج', 'tuhfa', 'തുഹ്ഫ'], matchTitle: 'تحفة المحتاج' },
    { patterns: ['مغني المحتاج', 'mughni', 'മുഗ്നി'], matchTitle: 'مغني المحتاج' },
    { patterns: ['نهايه المحتاج', 'نهاية المحتاج', 'nihaya', 'നിഹായ'], matchTitle: 'نهاية المحتاج' },
    { patterns: ['المجموع', 'majmu', 'മജ്മൂഅ്'], matchTitle: 'المجموع' },
    { patterns: ['البجيرمي', 'bujayrimi', 'ബുജൈരിമി'], matchTitle: 'البجيرمي' },
  ];
  for (const h of hints) {
    if (h.patterns.some((p) => norm.includes(normalizeArabicForSearch(p)) || question.toLowerCase().includes(p))) {
      return h.matchTitle;
    }
  }
  return null;
}

interface FiqhChapterHint {
  chapterTerms: string[];
  tocIlikeTerms: string[];
  isEatingQuery: boolean;
}

function detectTargetFiqhChapter(question: string): FiqhChapterHint {
  const norm = normalizeArabicForSearch(question);
  const lower = question.toLowerCase();

  const isEatingQuery =
    /(اكل|ياكل|يوكل|ماكول|لحم|طعام|اطعمه|ذبح|صيد|حلال|حرام)/.test(norm) ||
    /(eat|eating|food|meat|halal|haram|തിന്ന|ഭക്ഷി|കഴിക്ക)/.test(lower);

  const chapterTerms: string[] = [];
  const tocIlikeTerms: string[] = [];
  if (isEatingQuery) {
    chapterTerms.push('الاطعمه', 'الصيد والذبايح');
    tocIlikeTerms.push('أطعمة', 'الذبائح');
  }
  if (/(صلاه|صلوه|ركوع|سجود|فاتحه|prayer|namaz|നമസ്ക|നിസ്ക)/.test(norm + ' ' + lower)) {
    chapterTerms.push('الصلاه');
    tocIlikeTerms.push('الصلاة');
  }
  if (/(وضوء|غسل|تيمم|مسح|wudu|വുളൂ|വുളു|വുദൂ|വുദു|ഉളു|ഉളൂ)/.test(norm + ' ' + lower)) {
    chapterTerms.push('الوضوء');
    tocIlikeTerms.push('الوضوء');
  }
  if (/(نكاح|زواج|طلاق|مهر|nikah|marriage|divorce|വിവാഹ|ത്വലാഖ്)/.test(norm + ' ' + lower)) {
    chapterTerms.push('النكاح', 'الطلاق');
    tocIlikeTerms.push('النكاح', 'الطلاق');
  }
  if (/(بيع|شراء|ربا|قرض|اجاره|sale|riba|വില്പന|പലിശ)/.test(norm + ' ' + lower)) {
    chapterTerms.push('البيوع');
    tocIlikeTerms.push('البيوع');
  }

  if (/(صيام|صوم|fasting|നോമ്പ)/.test(norm + ' ' + lower)) {
    chapterTerms.push('الصيام');
    tocIlikeTerms.push('الصيام', 'الصوم');
  }
  if (/(زكاه|زكاة|zakat|സകാത്ത)/.test(norm + ' ' + lower)) {
    chapterTerms.push('الزكاه');
    tocIlikeTerms.push('الزكاة');
  }
  if (/(حج|عمره|hajj|umrah|ഹജ്ജ|ഉംറ)(?![\u0621-\u064A])/.test(norm + ' ' + lower)) {
    chapterTerms.push('الحج');
    tocIlikeTerms.push('الحج');
  }

  return { chapterTerms, tocIlikeTerms, isEatingQuery };
}

/**
 * Scores a retrieved passage for scholarly relevance (phrase match, TOC chapter match,
 * Fiqh chapter alignment, mentioned book boost, term proximity, and keyword density).
 */
function scorePassageRelevance(
  row: RawHybridRow,
  normalizedQuery: string,
  queryTokens: string[],
  mentionedBookTitle: string | null,
  fromTocMatch: boolean,
  chapterHint: FiqhChapterHint
): number {
  const normText = normalizeArabicForSearch(cleanShamelaPlainText(row.original_text));
  const normSection = row.section_title_ar ? normalizeArabicForSearch(row.section_title_ar) : '';
  let score = 0;

  // 1. Exact phrase match in passage
  if (normalizedQuery.length >= 3 && normText.includes(normalizedQuery)) {
    score += 120;
  }

  // 1b. Compound term from the question (e.g. السلحفاة البحرية): two query words side by side.
  // A page that only has the generic word (السلحفاة) is a different subject, so adjacency is rewarded.
  for (let i = 0; i + 1 < queryTokens.length; i++) {
    const a = stripArabicPrefix(queryTokens[i]);
    const b = stripArabicPrefix(queryTokens[i + 1]);
    if (a.length < 3 || b.length < 3) continue;
    if (new RegExp(`${a}\\S{0,3}\\s+(?:ال)?${b}`).test(normText)) {
      score += 140;
      break;
    }
  }

  // 2. Came directly from a matching TOC chapter (e.g., [باب الوضوء] or [كتاب الأطعمة])
  if (fromTocMatch) {
    score += 90;
  }

  // 2b. Chapter-aware Fiqh alignment (e.g., boost كتاب الأطعمة for eating rulings; down-rank incidental طهارة mentions)
  if (chapterHint.chapterTerms.length > 0) {
    const matchesTargetChapter = chapterHint.chapterTerms.some(
      (term) => normSection.includes(term) || normText.includes(term)
    );
    if (matchesTargetChapter) {
      score += 130;
    }
  }
  if (
    chapterHint.isEatingQuery &&
    !normText.includes('الاطعمه') &&
    !normSection.includes('الاطعمه') &&
    /(دم سايل|الطهاره|النجاسه|المياه|ميته السمك)/.test(normText)
  ) {
    score -= 70;
  }

  // 3. Explicit book mentioned in the user's question
  if (mentionedBookTitle && row.book_title_ar.includes(mentionedBookTitle)) {
    score += 65;
  }

  // 4. Token & prefix-stripped stem frequency + proximity check
  const positions: number[] = [];
  const sortedByLength = [...queryTokens].sort((a, b) => b.length - a.length);
  const primaryStem = sortedByLength[0] ? stripArabicPrefix(sortedByLength[0]) : '';

  if (primaryStem.length >= 3 && normText.includes(primaryStem)) {
    score += 95;
  }

  for (const tok of queryTokens) {
    if (tok.length < 2) continue;
    const stem = stripArabicPrefix(tok);
    const firstIdx = normText.indexOf(stem);
    if (firstIdx !== -1) {
      positions.push(firstIdx);
      // Count occurrences (capped at 6 per token)
      let count = 0;
      let cursor = firstIdx;
      while (cursor !== -1 && count < 6) {
        count += 1;
        cursor = normText.indexOf(stem, cursor + stem.length);
      }
      score += count * 10;
    }
  }

  // Proximity bonus if multiple query tokens appear close together (< 180 chars)
  if (positions.length >= 2) {
    const spread = Math.max(...positions) - Math.min(...positions);
    if (spread <= 80) score += 60;
    else if (spread <= 200) score += 35;
    else if (spread <= 450) score += 15;
  }

  // Bonus for classic Fiqh enumeration patterns when asking about فروض / شروط / أركان
  if (
    /فروض|فرايض|اركان|شروط/.test(normalizedQuery) &&
    /فروضه|فرايضه|اركانه|شروطه|احدها|سته|خمسه|اربعه/.test(normText)
  ) {
    score += 55;
  }

  // Bonus for juristic ruling terminology (المعتمد / الأصح / يحرم / يحل / خلاف) when topic stem is present
  if (
    primaryStem.length >= 3 &&
    normText.includes(primaryStem) &&
    /المعتمد|الاصح|الصحيح|يحرم|حرام|تحريم|يحل|حلال|يجوز|لا يجوز|اوجه|وجهان|خلاف|الروضه/.test(
      normText
    )
  ) {
    score += 45;
  }

  return score;
}

const AUTHORITATIVE_BOOK_PRIORITY = [
  'تحفة المحتاج',
  'نهاية المحتاج',
  'مغني المحتاج',
  'المجموع',
  'روضة الطالبين',
  'حاشية البجيرمي',
  'حاشية الشرواني',
  'فتح المعين',
  'إعانة الطالبين',
];

function getBookAuthorityRank(titleAr: string): number {
  const idx = AUTHORITATIVE_BOOK_PRIORITY.findIndex((t) => titleAr.includes(t));
  return idx === -1 ? 999 : idx;
}

/**
 * Deterministic multi-book balanced selector:
 * Groups scored passages by book_id and round-robin selects up to `maxPerBook`
 * top distinct passages from EACH matching book so all relevant books AND
 * multiple matching sections within the same book are synthesized together.
 */
function selectBalancedBookPassages(
  scored: Array<{ row: RawHybridRow; score: number }>,
  limit: number
): RawHybridRow[] {
  if (scored.length === 0) return [];

  const byBook = new Map<string, Array<{ row: RawHybridRow; score: number }>>();
  for (const item of scored) {
    const list = byBook.get(item.row.book_id) || [];
    list.push(item);
    byBook.set(item.row.book_id, list);
  }

  // Sort each book's internal passages deterministically
  for (const list of byBook.values()) {
    list.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (a.row.page_number !== b.row.page_number) return a.row.page_number - b.row.page_number;
      return a.row.text_block_id.localeCompare(b.row.text_block_id);
    });
  }

  // Order books deterministically by top passage score (bucketed within 15pts by authority rank)
  const bookGroups = Array.from(byBook.entries()).sort((a, b) => {
    const topA = a[1][0];
    const topB = b[1][0];
    const scoreDiff = topB.score - topA.score;
    if (Math.abs(scoreDiff) > 15) return scoreDiff;
    const authDiff =
      getBookAuthorityRank(topA.row.book_title_ar) -
      getBookAuthorityRank(topB.row.book_title_ar);
    if (authDiff !== 0) return authDiff;
    if (scoreDiff !== 0) return scoreDiff;
    return a[0].localeCompare(b[0]);
  });

  const maxPerBook = bookGroups.length === 1 ? limit : Math.max(3, Math.ceil(limit / bookGroups.length));
  const selected: RawHybridRow[] = [];
  const usedIds = new Set<string>();

  for (let round = 0; round < maxPerBook && selected.length < limit; round++) {
    for (const [, list] of bookGroups) {
      if (selected.length >= limit) break;
      const candidate = list[round];
      if (!candidate || usedIds.has(candidate.row.text_block_id)) continue;
      usedIds.add(candidate.row.text_block_id);
      selected.push(candidate.row);
    }
  }

  // Unused Quota Redistribution: if selected < limit, fill remaining slots by highest score
  if (selected.length < limit) {
    for (const item of scored) {
      if (selected.length >= limit) break;
      if (usedIds.has(item.row.text_block_id)) continue;
      usedIds.add(item.row.text_block_id);
      selected.push(item.row);
    }
  }

  // Group final chunks by book and page for structured AI synthesis
  const bookOrder = new Map<string, number>();
  bookGroups.forEach(([bookId], idx) => bookOrder.set(bookId, idx));
  selected.sort((a, b) => {
    const orderDiff = (bookOrder.get(a.book_id) ?? 999) - (bookOrder.get(b.book_id) ?? 999);
    if (orderDiff !== 0) return orderDiff;
    if (a.volume_number !== b.volume_number) return a.volume_number - b.volume_number;
    if (a.page_number !== b.page_number) return a.page_number - b.page_number;
    return a.text_block_id.localeCompare(b.text_block_id);
  });

  return selected;
}

interface DynamicBookRoutingEntry {
  id: string;
  slug: string;
  title_ar: string;
  category_id: string | null;
  /** books.is_indexed_in_qdrant = ALL volumes have vectors. Routing uses the per-volume flag instead. */
  is_indexed_in_qdrant: boolean;
  shorts: Record<string, string> | null;
}

interface DynamicVolumeRoutingEntry {
  book_id: string;
  volume_number: number;
  volume_label: string | null;
  start_page: number;
  end_page: number;
  storage_path: string;
  /** true only when this exact volume has vectors in Qdrant (volumes.is_indexed_in_qdrant, migration 0018) */
  is_indexed: boolean;
}

interface DynamicBookRoutingState {
  allBooks: DynamicBookRoutingEntry[];
  byId: Map<string, DynamicBookRoutingEntry>;
  indexedBookIds: string[];
  unindexedBookIds: string[];
  volumesByBook: Map<string, DynamicVolumeRoutingEntry[]>;
}

/** Filled by queryLibraryPassages so the answer can state exactly where it looked. */
export interface RetrievalDiagnostics {
  searchedVolumes: Array<{ title: string; volumes: number[] }>;
  qdrantHits: number;
  hfHits: number;
}

let cachedRoutingState: DynamicBookRoutingState | null = null;
let cachedRoutingStateAt = 0;
const ROUTING_CACHE_TTL_MS = 5 * 60 * 1000;

async function loadDynamicBookRoutingState(
  supabase: SupabaseClient
): Promise<DynamicBookRoutingState> {
  if (cachedRoutingState && Date.now() - cachedRoutingStateAt < ROUTING_CACHE_TTL_MS) {
    return cachedRoutingState;
  }

  type Row = Record<string, unknown>;

  // NOTE: PostgREST caps responses at 1,000 rows. The library has 1,200+ books, so ALWAYS paginate
  // with a stable ORDER BY (a plain select silently dropped ~19% of the books from routing).
  let rows: Row[] = [];
  try {
    rows = await fetchAllRows<Row>((from, to) =>
      supabase
        .from('books')
        .select('id, slug, title_ar, category_id, source_metadata, is_indexed_in_qdrant')
        .eq('publication_status', 'published')
        .order('id', { ascending: true })
        .range(from, to)
    );
  } catch {
    // Graceful fallback if migration 0010 has not been applied yet
    rows = await fetchAllRows<Row>((from, to) =>
      supabase
        .from('books')
        .select('id, slug, title_ar, category_id, source_metadata')
        .eq('publication_status', 'published')
        .order('id', { ascending: true })
        .range(from, to)
    );
  }

  let volRows: Row[] = [];
  try {
    volRows = await fetchAllRows<Row>((from, to) =>
      supabase
        .from('volumes')
        .select('book_id, volume_number, volume_label, start_page, end_page, storage_path, is_indexed_in_qdrant')
        .not('storage_path', 'is', null)
        .order('book_id', { ascending: true })
        .order('volume_number', { ascending: true })
        .range(from, to)
    );
  } catch {
    // Migration 0018 not applied yet: treat every volume as "not in Qdrant" (full-text scan covers all)
    volRows = await fetchAllRows<Row>((from, to) =>
      supabase
        .from('volumes')
        .select('book_id, volume_number, volume_label, start_page, end_page, storage_path')
        .not('storage_path', 'is', null)
        .order('book_id', { ascending: true })
        .order('volume_number', { ascending: true })
        .range(from, to)
    );
  }

  const allBooks: DynamicBookRoutingEntry[] = [];
  const byId = new Map<string, DynamicBookRoutingEntry>();
  const indexedBookIds: string[] = [];
  const unindexedBookIds: string[] = [];

  for (const r of rows) {
    const id = String(r.id || '');
    if (!id) continue;
    const isIndexed = Boolean(r.is_indexed_in_qdrant);
    const entry: DynamicBookRoutingEntry = {
      id,
      slug: String(r.slug || ''),
      title_ar: String(r.title_ar || ''),
      category_id: (r.category_id as string | null) ?? null,
      is_indexed_in_qdrant: isIndexed,
      shorts: extractBookShorts(r),
    };
    allBooks.push(entry);
    byId.set(id, entry);
    if (isIndexed) indexedBookIds.push(id);
    else unindexedBookIds.push(id);
  }

  const volumesByBook = new Map<string, DynamicVolumeRoutingEntry[]>();
  for (const v of volRows) {
    const bookId = String(v.book_id || '');
    const storagePath = typeof v.storage_path === 'string' ? v.storage_path : '';
    if (!bookId || !storagePath || !byId.has(bookId)) continue;
    const list = volumesByBook.get(bookId) || [];
    list.push({
      book_id: bookId,
      volume_number: Number(v.volume_number) || 1,
      volume_label: (v.volume_label as string | null) ?? null,
      start_page: Number(v.start_page) || 0,
      end_page: Number(v.end_page) || 0,
      storage_path: storagePath,
      is_indexed: Boolean(v.is_indexed_in_qdrant),
    });
    volumesByBook.set(bookId, list);
  }

  const result = { allBooks, byId, indexedBookIds, unindexedBookIds, volumesByBook };
  cachedRoutingState = result;
  cachedRoutingStateAt = Date.now();
  return result;
}

/** Optional reading must never eat the answer's time: after `ms` the question goes on without it. */
async function within<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(fallback), Math.max(0, ms));
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

async function queryLibraryPassages(
  supabase: SupabaseClient,
  searchQuery: string,
  options: {
    originalQuestion: string;
    semanticQuery?: string;
    synonymTerms?: string[];
    categoryIds?: string[];
    bookIds?: string[];
    includeExtendedLibrary?: boolean;
    previouslyCitedKeys?: Set<string>;
    likelyChapters?: string[];
    isAdmin?: boolean;
    diagnostics?: RetrievalDiagnostics;
    madhhabs: Madhhab[];
    priorityBookIds?: string[];
    /** When the request started (ms); the deeper scans are skipped once retrieval has run long. */
    startedAt?: number;
    questionType: QuestionType;
    discipline: string | null;
    limit: number;
  }
): Promise<RawHybridRow[]> {
  const elapsed = () => Date.now() - (options.startedAt ?? Date.now());
  const normalizedQuery = normalizeArabicForSearch(searchQuery).trim();
  const queryTokens = normalizedQuery
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !ARABIC_STOPWORDS.has(t));
  const mentionedBookTitle = detectMentionedBookHint(options.originalQuestion);
  const chapterHint = detectTargetFiqhChapter(options.originalQuestion);
  const candidateLimit = Math.max(options.limit * 6, 80);
  const previouslyCited = options.previouslyCitedKeys ?? new Set<string>();
  const includeExtendedLibrary = Boolean(options.includeExtendedLibrary);

  const isPreviouslyCited = (row: Pick<RawHybridRow, 'text_block_id' | 'book_id' | 'volume_number' | 'page_number'>) =>
    previouslyCited.has(row.text_block_id) ||
    previouslyCited.has(`${row.book_id}:${row.volume_number || 1}:${row.page_number}`);

  // Load live books.is_indexed_in_qdrant state from Supabase (never hardcoded)
  const routingState = await loadDynamicBookRoutingState(supabase);
  const explicitBookIds = (options.bookIds || []).filter(Boolean);
  const hasExplicitBooks = explicitBookIds.length > 0;


  // Track candidates + whether they came from TOC chapter match or Qdrant semantic vector match
  const candidateMap = new Map<
    string,
    { row: RawHybridRow; fromToc: boolean; semanticScore: number }
  >();

  // The same physical page can arrive from Qdrant (uuid id) AND from the HF scan (gz-… id).
  // Merge them into ONE candidate so it is never cited twice.
  const pageKeyToId = new Map<string, string>();

  const addCandidates = (
    rows: RawHybridRow[],
    fromToc = false,
    semanticScores?: Map<string, number>
  ) => {
    for (const r of rows) {
      if (!r.text_block_id) continue;
      if (includeExtendedLibrary && isPreviouslyCited(r)) continue;
      const semScore = semanticScores?.get(r.text_block_id) ?? 0;
      const pageKey = `${r.book_id}:${r.volume_number || 1}:${r.page_number}`;
      const knownId = pageKeyToId.get(pageKey);
      const canonicalId = knownId && knownId !== r.text_block_id ? knownId : r.text_block_id;
      if (!knownId) pageKeyToId.set(pageKey, r.text_block_id);
      const existing = candidateMap.get(canonicalId);
      if (!existing) {
        candidateMap.set(r.text_block_id, { row: r, fromToc, semanticScore: semScore });
      } else {
        if (fromToc && !existing.fromToc) {
          existing.fromToc = true;
          if (r.section_title_ar && !existing.row.section_title_ar) {
            existing.row.section_title_ar = r.section_title_ar;
          }
        }
        if (semScore > existing.semanticScore) {
          existing.semanticScore = semScore;
        }
        if (r.book_shorts && !existing.row.book_shorts) {
          existing.row.book_shorts = r.book_shorts;
        }
      }
    }
  };

  // STEP A & B: Run ALL fast indexed queries in PARALLEL (TOC + Phrase FTS + Websearch FTS + Prefix-Expanded Topic Stem FTS)
  const topicToken =
    queryTokens.length > 0
      ? [...queryTokens].sort((a, b) => b.length - a.length)[0]
      : normalizedQuery;

  const runDirectTableSearch = async (
    q: string,
    ftsType: 'phrase' | 'websearch',
    limitCount: number,
    alreadyFormatted = false
  ): Promise<RawHybridRow[]> => {
    const queryStr = alreadyFormatted ? q.trim() : normalizeArabicForSearch(q).trim();
    if (queryStr.length < 2) return [];

    let query = supabase
      .from('text_blocks')
      .select(
        'id, book_id, volume_number, page_number, original_text, books!inner(id, slug, title_ar, category_id, publication_status, source_metadata)'
      )
      .eq('books.publication_status', 'published')
      .textSearch('search_vector', queryStr, { type: ftsType, config: 'simple' })
      .limit(limitCount);

    if (options.bookIds?.length) {
      query = query.in('book_id', options.bookIds);
    }
    if (options.categoryIds?.length) {
      query = query.in('books.category_id', options.categoryIds);
    }

    const { data, error } = await query;
    if (error || !Array.isArray(data)) return [];

    return data.map((row) => {
      const bookObj = (Array.isArray(row.books) ? row.books[0] : row.books) as Record<string, unknown> | undefined;
      return {
        text_block_id: row.id as string,
        book_id: row.book_id as string,
        book_slug: (bookObj?.slug as string) || '',
        book_title_ar: (bookObj?.title_ar as string) || '',
        author_name_ar: null,
        edition_name_ar: null,
        volume_number: (row.volume_number as number) || 1,
        volume_label: null,
        page_number: (row.page_number as number) || 1,
        printed_page_number: null,
        section_title_ar: null,
        original_text: (row.original_text as string) || '',
        book_shorts: extractBookShorts(bookObj),
      };
    });
  };

  const runTocLookup = async (): Promise<void> => {
    const tocStem = topicToken ? stripArabicPrefix(topicToken) : '';
    if (!tocStem || tocStem.length < 3) return;
    try {
      let secQuery = supabase
        .from('book_sections')
        .select(
          'book_id, title_ar, start_page_number, books!inner(id, slug, title_ar, category_id, publication_status, source_metadata)'
        )
        .eq('books.publication_status', 'published')
        .ilike('title_ar', `%${tocStem}%`)
        .limit(8);

      if (options.bookIds?.length) secQuery = secQuery.in('book_id', options.bookIds);
      if (options.categoryIds?.length) secQuery = secQuery.in('books.category_id', options.categoryIds);

      const { data: secRows } = await secQuery;
      if (Array.isArray(secRows) && secRows.length > 0) {
        const sortedSecs = [...secRows].sort((a, b) => {
          const aBook = Array.isArray(a.books) ? a.books[0] : a.books;
          const bBook = Array.isArray(b.books) ? b.books[0] : b.books;
          const aBoost =
            mentionedBookTitle && (aBook?.title_ar || '').includes(mentionedBookTitle) ? 2 : 0;
          const bBoost =
            mentionedBookTitle && (bBook?.title_ar || '').includes(mentionedBookTitle) ? 2 : 0;
          const aFull = queryTokens.every((t) =>
            normalizeArabicForSearch(a.title_ar || '').includes(stripArabicPrefix(t))
          )
            ? 1
            : 0;
          const bFull = queryTokens.every((t) =>
            normalizeArabicForSearch(b.title_ar || '').includes(stripArabicPrefix(t))
          )
            ? 1
            : 0;
          return bBoost + bFull - (aBoost + aFull);
        });

        await Promise.all(
          sortedSecs.slice(0, 3).map(async (sec) => {
            const bookObj = (Array.isArray(sec.books) ? sec.books[0] : sec.books) as Record<string, unknown> | undefined;
            const startPage = Number(sec.start_page_number) || 1;
            const { data: chapterBlocks } = await supabase
              .from('text_blocks')
              .select('id, book_id, volume_number, page_number, original_text')
              .eq('book_id', sec.book_id)
              .gte('page_number', startPage)
              .lte('page_number', startPage + 5)
              .order('page_number', { ascending: true })
              .limit(6);

            if (Array.isArray(chapterBlocks)) {
              addCandidates(
                chapterBlocks.map((tb) => ({
                  text_block_id: tb.id as string,
                  book_id: tb.book_id as string,
                  book_slug: (bookObj?.slug as string) || '',
                  book_title_ar: (bookObj?.title_ar as string) || '',
                  author_name_ar: null,
                  edition_name_ar: null,
                  volume_number: (tb.volume_number as number) || 1,
                  volume_label: null,
                  page_number: (tb.page_number as number) || 1,
                  printed_page_number: null,
                  section_title_ar: (sec.title_ar as string) || null,
                  original_text: (tb.original_text as string) || '',
                  book_shorts: extractBookShorts(bookObj),
                })),
                true
              );
            }
          })
        );
      }
    } catch {
      // Non-blocking TOC boost
    }
  };

  const prefixVariants = topicToken ? buildArabicPrefixVariants(topicToken) : [];

  // Shared O(1) Hydration: resolves Qdrant hits from Supabase text_blocks OR exact HuggingFace .json.gz pages
  const hydrateQdrantHits = async (
    hits: QdrantVectorHit[],
    scoreMap?: Map<string, number>
  ): Promise<void> => {
    if (hits.length === 0) return;

    const ids = Array.from(new Set(hits.map((h) => h.textBlockId).filter(Boolean)));
    const { data: tbRows } = await supabase
      .from('text_blocks')
      .select(
        'id, book_id, volume_number, page_number, original_text, books!inner(id, slug, title_ar, category_id, publication_status, source_metadata)'
      )
      .eq('books.publication_status', 'published')
      .in('id', ids);

    const mapped: RawHybridRow[] = (Array.isArray(tbRows) ? tbRows : []).map((row) => {
      const bookObj = (Array.isArray(row.books) ? row.books[0] : row.books) as
        | Record<string, unknown>
        | undefined;
      return {
        text_block_id: row.id as string,
        book_id: row.book_id as string,
        book_slug: (bookObj?.slug as string) || '',
        book_title_ar: (bookObj?.title_ar as string) || '',
        author_name_ar: null,
        edition_name_ar: null,
        volume_number: (row.volume_number as number) || 1,
        volume_label: null,
        page_number: (row.page_number as number) || 1,
        printed_page_number: null,
        section_title_ar: null,
        original_text: (row.original_text as string) || '',
        book_shorts: extractBookShorts(bookObj),
      };
    });

    const resolvedIds = new Set(mapped.map((m) => m.text_block_id));
    const missingHits = hits.filter(
      (h) => !resolvedIds.has(h.textBlockId) && h.bookId && typeof h.pageNumber === 'number'
    );

    if (missingHits.length > 0) {
      const missingBookIds = Array.from(new Set(missingHits.map((h) => h.bookId)));
      const { data: volRows } = await supabase
        .from('volumes')
        .select(
          'book_id, volume_number, volume_label, storage_path, books!inner(id, slug, title_ar, publication_status, source_metadata)'
        )
        .eq('books.publication_status', 'published')
        .in('book_id', missingBookIds)
        .not('storage_path', 'is', null);

      if (Array.isArray(volRows) && volRows.length > 0) {
        const volMap = new Map<
          string,
          {
            storagePath: string;
            volumeLabel: string | null;
            bookSlug: string;
            bookTitleAr: string;
            bookShorts: Record<string, string> | null;
          }
        >();

        for (const v of volRows) {
          const sp = v.storage_path as string | null;
          if (!sp) continue;
          const bookObj = (Array.isArray(v.books) ? v.books[0] : v.books) as
            | Record<string, unknown>
            | undefined;
          volMap.set(`${v.book_id}:${Number(v.volume_number) || 1}`, {
            storagePath: sp,
            volumeLabel: (v.volume_label as string | null) ?? null,
            bookSlug: (bookObj?.slug as string) || '',
            bookTitleAr: (bookObj?.title_ar as string) || '',
            bookShorts: extractBookShorts(bookObj),
          });
        }

        const neededPaths = Array.from(
          new Set(
            missingHits
              .map((h) => volMap.get(`${h.bookId}:${h.volumeNumber || 1}`)?.storagePath)
              .filter((p): p is string => Boolean(p))
          )
        );

        const loadedVolumes = new Map<string, Awaited<ReturnType<typeof loadCompressedVolume>>>();
        await Promise.all(
          neededPaths.map(async (sp) => {
            loadedVolumes.set(sp, await loadCompressedVolume(sp));
          })
        );

        for (const h of missingHits) {
          const volNum = h.volumeNumber || 1;
          const meta = volMap.get(`${h.bookId}:${volNum}`);
          if (!meta) continue;
          const volPayload = loadedVolumes.get(meta.storagePath);
          const pageText = volPayload?.pages?.[String(h.pageNumber)];
          if (!pageText) continue;

          mapped.push({
            text_block_id: h.textBlockId,
            book_id: h.bookId,
            book_slug: meta.bookSlug || h.bookSlug || '',
            book_title_ar: meta.bookTitleAr,
            author_name_ar: null,
            edition_name_ar: null,
            volume_number: volNum,
            volume_label: meta.volumeLabel,
            page_number: h.pageNumber || 1,
            printed_page_number: h.pageNumber || 1,
            section_title_ar: null,
            original_text: pageText,
            book_shorts: meta.bookShorts,
          });
        }
      }
    }

    if (mapped.length > 0) {
      addCandidates(mapped, false, scoreMap);
    }
  };

  // ---------------------------------------------------------------------------------------------
  // Hybrid routing (VOLUME level):
  //  * Qdrant vectors exist only for a few books/volumes. Qdrant is a FAST PATH: it is never limited to
  //    "indexed books" and a few strong Qdrant hits never switch the full-text scan off.
  //  * HuggingFace (.json.gz) holds the text of EVERY book. It is narrowed with the book TOC (hard-coded
  //    chapter hints + LLM-planned chapter names) so only the relevant volumes are downloaded/scanned.
  // ---------------------------------------------------------------------------------------------
  const qdrantTargetBookIds = hasExplicitBooks ? explicitBookIds : undefined;
  let qdrantHitCount = 0;
  let strongQdrantCount = 0;

  const runQdrantSemanticSearch = async (): Promise<void> => {
    if (!isQdrantConfigured()) return;
    try {
      const emb = await embedSearchQuery(options.semanticQuery || options.originalQuestion, options.isAdmin);
      if (!emb.vector || emb.vector.length === 0) return;

      const hits = await searchQdrantVectors(emb.vector, {
        bookIds: qdrantTargetBookIds,
        categoryIds: options.categoryIds,
        limit: 24,
        scoreThreshold: DEFAULT_QDRANT_SCORE_THRESHOLD,
      });
      if (hits.length === 0) return;
      qdrantHitCount += hits.length;
      strongQdrantCount += hits.filter((h) => h.score >= 0.62).length;

      const scoreMap = new Map<string, number>();
      for (const h of hits) scoreMap.set(h.textBlockId, h.score);
      await hydrateQdrantHits(hits, scoreMap);
    } catch (err) {
      console.error('[RAG] Qdrant semantic retrieval failed:', err instanceof Error ? err.message : err);
    }
  };

  const runQdrantKeywordSearch = async (): Promise<void> => {
    if (!isQdrantConfigured()) return;
    const stem = topicToken ? stripArabicPrefix(topicToken) : '';
    const kw = stem.length >= 3 ? stem : normalizedQuery;
    if (kw.length < 2) return;
    try {
      const hits = await searchQdrantByArabicTerm(kw, {
        bookIds: qdrantTargetBookIds,
        categoryIds: options.categoryIds,
        limit: 16,
      });
      qdrantHitCount += hits.length;
      await hydrateQdrantHits(hits);
    } catch (err) {
      console.error('[RAG] Qdrant keyword retrieval failed:', err instanceof Error ? err.message : err);
    }
  };

  // ---- Volume-level HuggingFace scan helpers ----
  const extraSynonyms = (options.synonymTerms || [])
    .map((sy) => normalizeArabicForSearch(sy).trim())
    .filter((sy) => sy.length >= 2 && sy !== normalizedQuery)
    .slice(0, 2);
  const synTokens = extraSynonyms.flatMap((sy) =>
    sy.split(/\s+/).filter((t) => t.length >= 2 && !ARABIC_STOPWORDS.has(t))
  );
  const combinedTokens = Array.from(new Set([...queryTokens, ...synTokens])).slice(0, 6);

  const volumesOf = (bookId: string): DynamicVolumeRoutingEntry[] =>
    routingState.volumesByBook.get(bookId) ?? [];
  type VolumeTarget = { book: DynamicBookRoutingEntry; vol: DynamicVolumeRoutingEntry };
  const pairsFor = (
    book: DynamicBookRoutingEntry,
    filter: (v: DynamicVolumeRoutingEntry) => boolean = () => true
  ): VolumeTarget[] => volumesOf(book.id).filter(filter).map((vol) => ({ book, vol }));

  const scannedVolumeKeys = new Set<string>();
  const searchedVolumes = new Map<string, Set<number>>();
  const sectionByBook = new Map<string, string>();
  let hfHitCount = 0;

  const scanVolumes = async (
    items: VolumeTarget[],
    opts: { fromToc: boolean; timeBudgetMs: number }
  ): Promise<number> => {
    const fresh: VolumeTarget[] = [];
    for (const it of items) {
      const key = `${it.book.id}:${it.vol.volume_number}`;
      if (scannedVolumeKeys.has(key)) continue;
      scannedVolumeKeys.add(key);
      fresh.push(it);
    }
    if (fresh.length === 0) return 0;

    const shortsByBook = new Map<string, Record<string, string> | null>();
    const descriptors: CompressedVolumeDescriptor[] = fresh.map(({ book, vol }) => {
      shortsByBook.set(book.id, book.shorts);
      return {
        book_id: book.id,
        book_slug: book.slug,
        book_title_ar: book.title_ar,
        volume_number: vol.volume_number,
        volume_label: vol.volume_label,
        storage_path: vol.storage_path,
      };
    });

    const gzHits = await searchCompressedVolumes(descriptors, normalizedQuery, combinedTokens, {
      maxResults: Math.max(options.limit * 2, 24),
      timeBudgetMs: opts.timeBudgetMs,
      concurrency: 6,
      onVolumeScanned: (v) => {
        const set = searchedVolumes.get(v.book_id) ?? new Set<number>();
        set.add(v.volume_number);
        searchedVolumes.set(v.book_id, set);
      },
    });
    hfHitCount += gzHits.length;
    addCandidates(
      gzHits.map((h) => ({
        text_block_id: h.text_block_id,
        book_id: h.book_id,
        book_slug: h.book_slug,
        book_title_ar: h.book_title_ar,
        author_name_ar: null,
        edition_name_ar: null,
        volume_number: h.volume_number,
        volume_label: h.volume_label,
        page_number: h.page_number,
        printed_page_number: h.page_number,
        section_title_ar: sectionByBook.get(h.book_id) ?? null,
        original_text: h.original_text,
        book_shorts: shortsByBook.get(h.book_id) ?? null,
      })),
      opts.fromToc
    );
    return gzHits.length;
  };

  // ---- Which books to look at ----
  const explicitSet = new Set(explicitBookIds);
  const scopeBooks = routingState.allBooks.filter((b) => {
    if (hasExplicitBooks) return explicitSet.has(b.id);
    if (options.categoryIds?.length) {
      return Boolean(b.category_id && options.categoryIds.includes(b.category_id));
    }
    return true;
  });

  const explicitBooks = explicitBookIds
    .map((id) => routingState.byId.get(id))
    .filter((b): b is DynamicBookRoutingEntry => Boolean(b));
  const mentionedBooks = mentionedBookTitle
    ? routingState.allBooks
        .filter((b) => b.title_ar.includes(mentionedBookTitle))
        .sort((a, b) => volumesOf(b.id).length - volumesOf(a.id).length)
        .slice(0, 4)
    : [];

  // Fiqh question without an explicit book: the key books of the asked madhhab(s) are ALWAYS searched
  const fiqhyQuestion =
    options.discipline && options.discipline !== 'fiqh'
      ? false
      : chapterHint.chapterTerms.length > 0 ||
        (options.likelyChapters?.length ?? 0) > 0 ||
        options.discipline === 'fiqh' ||
        options.madhhabs.length > 0;
  const priorityBooks: DynamicBookRoutingEntry[] = [];
  let priorityByMadhhab: DynamicBookRoutingEntry[][] = [];
  if (!hasExplicitBooks && fiqhyQuestion) {
    const catalog = await getCachedLibraryCatalog();
    const shelves = priorityShelf(options.madhhabs, options.questionType).map(({ madhhab, titles }) => {
      const inCategory = catalog.books.filter((b) => b.categorySlug === MADHHAB_CATEGORY[madhhab]);
      return titles.flatMap((title) => {
        const found = pickByTitle(inCategory, title);
        const entry = found ? routingState.byId.get(found.id) : undefined;
        return entry ? [entry] : [];
      });
    });
    priorityByMadhhab = shelves;
    // Take one book from each madhhab in turn, so none is left out when time or space runs short
    for (let i = 0; i < 6; i++) {
      for (const shelf of shelves) {
        const book = shelf[i];
        if (book && !priorityBooks.includes(book)) priorityBooks.push(book);
      }
    }
    options.priorityBookIds?.push(...priorityBooks.map((b) => b.id));
  }

  const focusBooks: DynamicBookRoutingEntry[] = [];
  for (const b of [...explicitBooks, ...mentionedBooks, ...priorityBooks]) {
    if (!focusBooks.some((x) => x.id === b.id)) focusBooks.push(b);
  }
  const focusIds = new Set(focusBooks.map((b) => b.id));

  const generalPool = hasExplicitBooks
    ? []
    : scopeBooks
        .filter((b) => !focusIds.has(b.id))
        .sort((a, b) => getBookAuthorityRank(a.title_ar) - getBookAuthorityRank(b.title_ar))
        .slice(0, 14);

  // ---- TOC-guided volume targeting (runs in parallel with Qdrant) ----
  const foldHamza = (t: string) => t.replace(/[أإآ]/g, 'ا');
  const sanitizeToc = (t: string) => t.replace(/[,()%*]/g, ' ').replace(/\s+/g, ' ').trim();
  const tocTermSet = new Set<string>();
  const addTocTerm = (raw: string) => {
    const t = sanitizeToc(raw);
    if (t.length < 3) return;
    tocTermSet.add(t);
    tocTermSet.add(foldHamza(t));
  };
  for (const t of chapterHint.tocIlikeTerms) addTocTerm(t);
  for (const ch of options.likelyChapters || []) {
    addTocTerm(ch);
    addTocTerm(ch.replace(/^(كتاب|باب|فصل)\s+/, ''));
  }
  if (topicToken && stripArabicPrefix(topicToken).length >= 3) addTocTerm(stripArabicPrefix(topicToken));
  const tocTerms = Array.from(tocTermSet).slice(0, 10);

  const runHfTocPass = async (): Promise<void> => {
    try {
      if (tocTerms.length === 0) return;
      const orFilter = tocTerms.map((t) => `title_ar.ilike.%${t}%`).join(',');
      const sectionCols = 'book_id, title_ar, start_page_number';

      // A) Focus books (explicit / mentioned / priority): their own chapters.
      // B) Discovery: any book in scope whose TOC has a matching chapter (not just a hard-coded shortlist).
      const queries: PromiseLike<{ data: unknown[] | null }>[] = [];
      if (focusBooks.length > 0) {
        queries.push(
          supabase
            .from('book_sections')
            .select(sectionCols)
            .in(
              'book_id',
              focusBooks.map((b) => b.id)
            )
            .or(orFilter)
            .limit(150)
        );
      }
      if (!hasExplicitBooks) {
        queries.push(supabase.from('book_sections').select(sectionCols).or(orFilter).limit(400));
      }
      const results = await Promise.all(queries);

      const scopeIdSet = new Set(scopeBooks.map((b) => b.id));
      const seenSections = new Set<string>();
      const pagesByBook = new Map<string, number[]>();
      for (const res of results) {
        for (const sec of (res.data || []) as Array<Record<string, unknown>>) {
          const bid = sec.book_id as string;
          const pg = Number(sec.start_page_number) || 0;
          if (!bid || pg <= 0) continue;
          if (!focusIds.has(bid) && !scopeIdSet.has(bid)) continue;
          const key = `${bid}:${pg}`;
          if (seenSections.has(key)) continue;
          seenSections.add(key);
          const arr = pagesByBook.get(bid) || [];
          arr.push(pg);
          pagesByBook.set(bid, arr);
          if (!sectionByBook.has(bid) && typeof sec.title_ar === 'string') sectionByBook.set(bid, sec.title_ar);
        }
      }
      if (pagesByBook.size === 0) return;

      const discoveryBooks = Array.from(pagesByBook.keys())
        .filter((id) => !focusIds.has(id))
        .map((id) => routingState.byId.get(id))
        .filter((b): b is DynamicBookRoutingEntry => Boolean(b))
        .sort(
          (a, b) =>
            getBookAuthorityRank(a.title_ar) - getBookAuthorityRank(b.title_ar) ||
            (pagesByBook.get(b.id)?.length ?? 0) - (pagesByBook.get(a.id)?.length ?? 0)
        )
        .slice(0, 5);

      const targets: Array<VolumeTarget & { round: number }> = [];
      for (const book of [...focusBooks, ...discoveryBooks]) {
        const targetPages = pagesByBook.get(book.id);
        if (!targetPages || targetPages.length === 0) continue;
        const vols = volumesOf(book.id);
        const picked = vols
          .map((vol) => {
            const known = vol.start_page > 0 && vol.end_page >= vol.start_page;
            if (!known) return { vol, score: vols.length <= 3 ? 1 : 0 };
            const inside = targetPages.filter((tp) => tp >= vol.start_page && tp <= vol.end_page).length;
            const near = targetPages.some((tp) => vol.end_page >= tp - 20 && vol.start_page <= tp + 250);
            return { vol, score: inside * 3 + (near ? 1 : 0) };
          })
          .filter((x) => x.score > 0)
          .sort((a, b) => b.score - a.score || a.vol.volume_number - b.vol.volume_number)
          .slice(0, focusIds.has(book.id) ? (hasExplicitBooks ? 3 : 2) : 2);
        picked.forEach((x, round) => targets.push({ book, vol: x.vol, round }));
      }
      // Every book's best volume first, then second volumes
      targets.sort((a, b) => a.round - b.round);

      if (targets.length > 0) {
        await scanVolumes(targets.slice(0, 10), { fromToc: true, timeBudgetMs: 8000 });
      }
    } catch (err) {
      console.error('[RAG] TOC-guided HF pass failed:', err instanceof Error ? err.message : err);
    }
  };

  const wave1Variants = prefixVariants.slice(0, 2);
  const [, , , , keywordHits, ...wave1VariantHits] = await Promise.all([
    runTocLookup(),
    runQdrantSemanticSearch(),
    runQdrantKeywordSearch(),
    runHfTocPass(),
    runDirectTableSearch(searchQuery, 'websearch', 40),
    ...wave1Variants.map((variant) =>
      runDirectTableSearch(variant, 'websearch', 45, true)
    ),
  ]);

  addCandidates(keywordHits, false);
  for (const hits of wave1VariantHits) {
    addCandidates(hits, false);
  }

  // ---- Pass 2: go deeper when the first pass found too little (or on follow-up "not in this book") ----
  try {
    if (focusBooks.length > 0 && (includeExtendedLibrary || hfHitCount < 3) && elapsed() < 14_000) {
      // Escalation: every remaining volume of the focus books. Normal turn: remaining volumes that
      // Qdrant does not already cover (a book can be partially indexed).
      const remaining = focusBooks.flatMap((b) =>
        pairsFor(b, (v) => includeExtendedLibrary || !v.is_indexed)
      );
      await scanVolumes(remaining.slice(0, includeExtendedLibrary ? 14 : 6), {
        fromToc: false,
        timeBudgetMs: includeExtendedLibrary ? 16_000 : 8_000,
      });
    }

    // A madhhab whose books gave no page with the asked word yet: read its smallest key books in full
    // (the chapter index does not always point at the right page)
    const stem = topicToken ? stripArabicPrefix(topicToken) : '';
    if (stem.length >= 3 && elapsed() < 14_000) {
      const found = new Set(
        Array.from(candidateMap.values())
          .filter((c) => normalizeArabicForSearch(c.row.original_text).includes(stem))
          .map((c) => c.row.book_id)
      );
      const scans = Promise.all(
        priorityByMadhhab
          .filter((shelf) => shelf.length > 0 && !shelf.some((b) => found.has(b.id)))
          .map((shelf) => {
            const smallestFirst = [...shelf].sort((a, b) => volumesOf(a.id).length - volumesOf(b.id).length);
            const pairs = smallestFirst.flatMap((b) => pairsFor(b)).slice(0, 6);
            return scanVolumes(pairs, { fromToc: false, timeBudgetMs: 4_000 });
          })
      );
      await within(scans, 5_000, []);
    }

    // Weak semantic hits (0.35-0.6) must not block the full-text scan: only STRONG evidence does
    if (
      elapsed() < 18_000 &&
      ((hfHitCount < 3 && (!fiqhyQuestion || strongQdrantCount < 3)) || (includeExtendedLibrary && focusBooks.length === 0))
    ) {
      const fallbackPairs = generalPool
        .slice(0, 10)
        .flatMap((b) => pairsFor(b, (v) => !v.is_indexed))
        .slice(0, 45);
      await scanVolumes(fallbackPairs, {
        fromToc: false,
        timeBudgetMs: includeExtendedLibrary ? 12_000 : 8_000,
      });
    }
  } catch (err) {
    console.error('[RAG] HF deep pass failed:', err instanceof Error ? err.message : err);
  }

  if (options.diagnostics) {
    options.diagnostics.qdrantHits = qdrantHitCount;
    options.diagnostics.hfHits = hfHitCount;
    options.diagnostics.searchedVolumes = Array.from(searchedVolumes.entries())
      .map(([bookId, vols]) => ({
        title: (routingState.byId.get(bookId)?.title_ar || '').split(/[-=]/)[0].trim().slice(0, 80),
        volumes: Array.from(vols).sort((x, y) => x - y),
      }))
      .filter((x) => x.title)
      .slice(0, 8);
  }

  // STEP C: Re-rank deterministically (Keyword + TOC + Chapter Alignment + Qdrant Semantic Meaning boost)
  const ranked = Array.from(candidateMap.values())
    .map((entry) => ({
      row: entry.row,
      score:
        scorePassageRelevance(
          entry.row,
          normalizedQuery,
          queryTokens,
          mentionedBookTitle,
          entry.fromToc,
          chapterHint
        ) + (entry.semanticScore > 0 ? Math.round(entry.semanticScore * 140) : 0),
    }))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const bookCmp = a.row.book_id.localeCompare(b.row.book_id);
      if (bookCmp !== 0) return bookCmp;
      if (a.row.page_number !== b.row.page_number) return a.row.page_number - b.row.page_number;
      return a.row.text_block_id.localeCompare(b.row.text_block_id);
    });

  const selected = selectBalancedBookPassages(ranked, options.limit);

  // Priority references (Tuhfa first) must not be crowded out when they DO have a matching passage
  if (priorityBooks.length > 0) {
    const priorityIds = new Set(priorityBooks.map((b) => b.id));
    const scoreOf = new Map(ranked.map((x) => [x.row.text_block_id, x.score]));
    for (const pb of priorityBooks) {
      if (selected.some((r) => r.book_id === pb.id)) continue;
      const top =
        ranked.find(
          (x) =>
            x.row.book_id === pb.id &&
            topicToken.length >= 3 &&
            normalizeArabicForSearch(x.row.original_text).includes(stripArabicPrefix(topicToken))
        ) ?? ranked.find((x) => x.row.book_id === pb.id);
      if (!top) continue;
      let worstIdx = -1;
      let worstScore = Infinity;
      selected.forEach((r, i) => {
        if (priorityIds.has(r.book_id)) return;
        const sc = scoreOf.get(r.text_block_id) ?? 0;
        if (sc < worstScore) {
          worstScore = sc;
          worstIdx = i;
        }
      });
      if (worstIdx >= 0) selected[worstIdx] = top.row;
      else if (selected.length < options.limit) selected.push(top.row);
    }
  }

  return selected;
}

/**
 * A list or a ruling often runs onto the next page, which has none of the searched words. Adds the page
 * after each of the best `top` results, right behind it, as its own source with its own page number.
 */
async function addNextPages(supabase: SupabaseClient, rows: RawHybridRow[], top: number): Promise<RawHybridRow[]> {
  const best = rows.slice(0, top);
  if (best.length === 0) return rows;
  try {
    const routing = await loadDynamicBookRoutingState(supabase);
    const pageKey = (bookId: string, volume: number, page: number) => `${bookId}:${volume}:${page}`;
    const present = new Set(rows.map((r) => pageKey(r.book_id, r.volume_number || 1, r.page_number)));
    const after = new Map<string, RawHybridRow>();

    await Promise.all(
      best.map(async (row) => {
        const number = row.volume_number || 1;
        const volume = routing.volumesByBook.get(row.book_id)?.find((v) => v.volume_number === number);
        if (!volume) return;
        const key = pageKey(row.book_id, number, row.page_number + 1);
        if (present.has(key)) return;
        const payload = await loadCompressedVolume(volume.storage_path);
        const text = payload?.pages?.[String(row.page_number + 1)];
        if (!text || present.has(key)) return;
        present.add(key);
        after.set(row.text_block_id, {
          ...row,
          text_block_id: `gz-${row.book_slug}-v${number}-p${row.page_number + 1}`,
          page_number: row.page_number + 1,
          printed_page_number: row.printed_page_number ? row.printed_page_number + 1 : null,
          original_text: text,
        });
      })
    );

    return rows.flatMap((r) => {
      const next = after.get(r.text_block_id);
      return next ? [r, next] : [r];
    });
  } catch (err) {
    console.error('[RAG] next-page step failed:', err instanceof Error ? err.message : err);
    return rows;
  }
}

/**
 * A Shafi'i list whole and from ONE book, so that two books' counts are never mixed: Fath al-Mu'in when its
 * numbers can be followed to the last item, else 'Umdat al-Salik, else Abu Shuja'. `counted` = the book says how many.
 */
async function shafiiListPages(
  supabase: SupabaseClient,
  query: string
): Promise<{ rows: RawHybridRow[]; counted: boolean }> {
  const none = { rows: [], counted: false };
  try {
    const [catalog, routing] = await Promise.all([getCachedLibraryCatalog(), loadDynamicBookRoutingState(supabase)]);
    const shelf = catalog.books.filter((b) => b.categorySlug === MADHHAB_CATEGORY.shafii);
    const open = async (title: string) => {
      const id = pickByTitle(shelf, title)?.id;
      const book = id ? routing.byId.get(id) : undefined;
      const volume = id ? routing.volumesByBook.get(id)?.[0] : undefined;
      if (!book || !volume) return null;
      return { book, volume, pages: (await loadCompressedVolume(volume.storage_path))?.pages || {} };
    };
    const [fath, ...short] = await Promise.all(['فتح المعين', 'عمدة السالك', 'متن أبي شجاع'].map(open));
    const found = chooseList(fath, short, query, normalizeArabicForSearch);
    if (!found) return none;
    const { book, volume, pages } = found.book;
    const rows = found.pages.map((page) => ({
      text_block_id: `gz-${book.slug}-v${volume.volume_number}-p${page}`,
      book_id: book.id,
      book_slug: book.slug,
      book_title_ar: book.title_ar,
      author_name_ar: null,
      edition_name_ar: null,
      volume_number: volume.volume_number,
      volume_label: volume.volume_label,
      page_number: page,
      printed_page_number: null,
      section_title_ar: null,
      original_text: pages[String(page)],
      book_shorts: book.shorts,
    }));
    return { rows, counted: found.counted };
  } catch (err) {
    console.error('[RAG] list pages failed:', err instanceof Error ? err.message : err);
    return none;
  }
}

/**
 * The pages of one book that name the subject most, read straight from its volumes (a search may never
 * surface them). The main text naming it counts double: a Hashiyah also mentions it in passing.
 * `volumes` limits the reading to those volumes (null = the whole book, for a one or two volume work).
 */
async function scanBookPages(
  supabase: SupabaseClient,
  bookId: string,
  titleAr: string,
  volumes: Set<number> | null,
  score: (row: RawHybridRow) => number,
  top: number
): Promise<RawHybridRow[]> {
  const routing = await loadDynamicBookRoutingState(supabase);
  const book = routing.byId.get(bookId);
  if (!book) return [];
  const found: { row: RawHybridRow; value: number }[] = [];
  for (const volume of routing.volumesByBook.get(bookId) || []) {
    if (volumes && !volumes.has(volume.volume_number)) continue;
    const payload = await loadCompressedVolume(volume.storage_path);
    for (const [page, text] of Object.entries(payload?.pages || {})) {
      const row: RawHybridRow = {
        text_block_id: `gz-${book.slug}-v${volume.volume_number}-p${page}`,
        book_id: bookId,
        book_slug: book.slug,
        book_title_ar: titleAr,
        author_name_ar: null,
        edition_name_ar: null,
        volume_number: volume.volume_number,
        volume_label: volume.volume_label,
        page_number: Number(page),
        printed_page_number: null,
        section_title_ar: null,
        original_text: text,
        book_shorts: book.shorts,
      };
      const value = score({ ...row, original_text: text.split('<hr')[0] }) * 2 + score(row);
      if (value > 0) found.push({ row, value });
    }
  }
  return found
    .sort((a, b) => b.value - a.value)
    .slice(0, top)
    .map((f) => f.row);
}

/** Where a page's Hashiyah begins: Shamela marks it with a line or with a heading such as «[حاشية الصاوي]». */
const HASHIYAH_START = /<hr|\[(?:حاشية|رد المحتار)|(?:^|[\r\n])[ \t]*(?:\u0640{2,}|_{3,}|─{3,})/;
const mainText = (raw: string, title: string) => (matnAbove(title) ? raw : raw.split(HASHIYAH_START)[0]);
/** A page's words without its markup, normalized. */
const pageWords = (raw: string) => normalizeArabicForSearch(raw.replace(/<[^>]+>/g, ' '));

/** Volumes read at the same time, and pages read between two looks at the clock. */
const SCAN_WORKERS = 8;
const SCAN_PAGES = 200;

/**
 * Reads whole books for what the question is about and returns each one's `top` best pages: the ruling often
 * stands in a volume no search pointed at (dogs under sale, not purity). No AI. The volumes the search found
 * come first, then every book's in turn; at `until` (ms) it stops with what it has.
 */
async function scanWholeBooks(
  supabase: SupabaseClient,
  books: { id: string; title: string; found: Set<number> }[],
  subject: string[],
  action: string[],
  score: (row: RawHybridRow) => number,
  top: number,
  until: number
): Promise<RawHybridRow[]> {
  const routing = await loadDynamicBookRoutingState(supabase);
  const queue = books
    .flatMap(({ id, title, found }) =>
      (routing.volumesByBook.get(id) || []).map((volume, i) => ({ id, title, volume, turn: found.has(volume.volume_number) ? -1 : i }))
    )
    .sort((a, b) => a.turn - b.turn);
  const total = queue.length;
  const namesSubject = rawTopicTest(subject, []);
  const namesBoth = rawTopicTest(subject, action);
  const strong = new Map<string, RawHybridRow[]>();
  const weak = new Map<string, RawHybridRow[]>();
  const signal = AbortSignal.timeout(Math.max(1, until - Date.now()));
  const worker = async () => {
    for (let next = queue.shift(); next && Date.now() < until; next = queue.shift()) {
      const { id, title, volume } = next;
      const book = routing.byId.get(id);
      const payload = book ? await readVolumeOnce(volume.storage_path, signal) : null;
      if (!book || !payload) continue;
      let read = 0;
      for (const [page, text] of Object.entries(payload.pages || {})) {
        if (++read % SCAN_PAGES === 0 && Date.now() >= until) break;
        if (!text || !namesSubject(text)) continue;
        const into = namesBoth(text) ? strong : weak;
        const rows = into.get(id) || [];
        into.set(id, rows);
        // Pages with the subject alone are only a reserve
        if (into === weak && rows.length >= 40) continue;
        rows.push({
          text_block_id: `gz-${book.slug}-v${volume.volume_number}-p${page}`,
          book_id: id,
          book_slug: book.slug,
          book_title_ar: title,
          author_name_ar: null,
          edition_name_ar: null,
          volume_number: volume.volume_number,
          volume_label: volume.volume_label,
          page_number: Number(page),
          printed_page_number: null,
          section_title_ar: null,
          original_text: text,
          book_shorts: book.shorts,
        });
      }
      const rows = strong.get(id);
      if (rows && rows.length > top) strong.set(id, rows.sort((a, b) => score(b) - score(a)).slice(0, top));
    }
  };
  await Promise.all(Array.from({ length: SCAN_WORKERS }, worker));
  if (queue.length > 0) console.log(`[RAG] whole-book reading stopped with ${queue.length} of ${total} volumes left`);
  return books.flatMap(({ id }) => {
    const best = (strong.get(id) || []).filter((r) => score(r) > 0);
    if (best.length >= top) return best;
    const reserve = (weak.get(id) || []).filter((r) => score(r) > 0).sort((a, b) => score(b) - score(a));
    return [...best, ...reserve].slice(0, top);
  });
}

/** The part of a page (about `size` characters) where the question's subject is really dealt with. */
function topicExcerpt(raw: string, title: string, size: number, topic: (text: string) => number): string {
  // The book's own words rather than its Hashiyah, when they join the subject to what is asked
  const main = mainText(raw, title);
  const part = topic(pageWords(main)) >= TOPIC_TOGETHER ? main : raw;
  const text = cleanShamelaPlainText(part).replace(/\s+/g, ' ').trim();
  if (text.length <= size) return text;
  let from = 0;
  let best = -1;
  for (let i = 0; i < text.length - size / 2; i += Math.floor(size / 4)) {
    // Scored on its middle, so that the ruling is not cut at the edge
    const value = topic(normalizeArabicForSearch(text.slice(i + size / 6, i + (size * 5) / 6)));
    if (value > best) [from, best] = [i, value];
  }
  return `${from > 0 ? '…' : ''}${text.slice(from, from + size)}${from + size < text.length ? '…' : ''}`;
}

/**
 * A small model reads an excerpt of each candidate page and says which pages really rule on the question:
 * holding its words is not the same as deciding it. On any failure each book's first candidate is read.
 * With `mayRefuse` a book none of whose pages rules on it comes back empty; without it, its first page is read.
 */
async function pickRulingPages(
  question: string,
  candidates: RawHybridRow[][],
  excerpt: (row: RawHybridRow) => string,
  mayRefuse: boolean,
  isAdmin?: boolean
): Promise<RawHybridRow[][]> {
  if (!mayRefuse && candidates.every((rows) => rows.length === 1)) return choosePages(candidates, '');
  let n = 0;
  const books = candidates
    .map((rows) =>
      [
        `### ${rows[0].book_title_ar}`,
        ...rows.map((r) => `[${++n}] ${excerpt(r)}`),
      ].join('\n')
    )
    .join('\n\n');
  try {
    const res = await generateCompletion({
      provider: 'gemini',
      model: getUtilityGeminiModel(),
      systemPrompt:
        `You choose which pages of classical Arabic books to open for a fiqh question. For each book pick the page that itself states the ruling asked about, not one that only mentions the subject in passing or deals with a related issue. Pick a second page of the same book only when it discusses the question again in another place.${mayRefuse ? ' A ruling stated briefly inside another chapter (such as sale or bequest) still counts, but a page that deals with a bequest, theft, admission or liability involving the subject comes after one that rules on what is asked for its own sake. A page that brings the ruling in only as an argument for another question, or gives the ruling of something else compared with it, does not. When no page of a book states the ruling, pick none of its pages.' : ''} Reply with ONLY a JSON array of page numbers, e.g. [2,6,11]${mayRefuse ? ', or [] when no page does' : ''}.`,
      messages: [{ role: 'user', content: `Question: ${question}\n\n${books}` }],
      temperature: 0,
      maxTokens: 200,
      timeoutMs: 7000,
      isAdmin,
      allowGroqFallback: false,
      maxModels: 1,
    });
    const chosen = choosePages(candidates, res.text);
    return mayRefuse ? chosen : chosen.map((rows, i) => (rows.length > 0 ? rows : candidates[i].slice(0, 1)));
  } catch (err) {
    console.error('[RAG] page choice failed:', err instanceof Error ? err.message : err);
    return choosePages(candidates, '');
  }
}

/** The strong model reads one turn within this time (ms); a new turn starts only before `DEEP_READ_UNTIL`. */
const DEEP_TURN_MS = 45_000;
const DEEP_READ_UNTIL = 110_000;
/** No check of the draft starts after this (ms since the request), so that it is finished before the time limit */
const DEEP_CHECK_UNTIL = 200_000;
const noHarakat = (text: string) => text.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '');

/** The pages of a deep answer, found by the strong model itself (`deepReading.ts`). Empty = choose the ordinary way. */
async function deepPages(
  options: RunScholarlyRagOptions,
  question: string,
  shelves: { name: string; ids: string[] }[],
  start: RawHybridRow[],
  excerpt: (row: RawHybridRow) => string,
  elapsed: () => number
): Promise<RawHybridRow[]> {
  const { books } = await getCachedLibraryCatalog();
  const titled = (ids: string[]) =>
    ids.flatMap((id) => {
      const title = books.find((b) => b.id === id)?.title_ar;
      return title ? [{ id, title }] : [];
    });
  const routing = await loadDynamicBookRoutingState(options.supabase);
  const pages = await readDeeply<RawHybridRow>({
    question,
    shelves: shelves.map((s) => ({ name: s.name, books: titled(s.ids) })),
    start,
    until: Date.now() + DEEP_READ_UNTIL - elapsed(),
    excerpt: (r) => noHarakat(excerpt(r)),
    text: (r) => noHarakat(cleanShamelaPlainText(r.original_text)).replace(/[ \t]+/g, ' ').trim().slice(0, 9_000),
    ask: async (messages, systemPrompt) => {
      options.onStatus?.('reading');
      const res = await generateCompletion({
        provider: 'gemini',
        model: getDeepGeminiModel(),
        systemPrompt,
        messages,
        temperature: 0,
        maxTokens: 4096,
        timeoutMs: DEEP_TURN_MS,
        lightThinking: true,
        isAdmin: options.isAdmin,
        allowGroqFallback: false,
        maxModels: 1,
      });
      return res.text;
    },
    search: async (ids, subject, action) => {
      const words = (terms: string[]) => terms.map((t) => normalizeArabicForSearch(t)).filter((t) => t.length >= 2);
      const topic = topicScorer(words(subject), words(action));
      const known = new WeakMap<RawHybridRow, number>();
      const score = (r: RawHybridRow) => {
        const value =
          known.get(r) ?? topic(pageWords(mainText(r.original_text, r.book_title_ar))) * 2 + topic(pageWords(r.original_text));
        known.set(r, value);
        return value;
      };
      const found = await scanWholeBooks(
        options.supabase,
        titled(ids).map((b) => ({ ...b, found: new Set<number>() })),
        words(subject),
        words(action),
        score,
        3,
        Date.now() + 9_000
      );
      return found.sort((a, b) => score(b) - score(a)).slice(0, 12);
    },
    open: async (row, step) => {
      const volume = routing.volumesByBook.get(row.book_id)?.find((v) => v.volume_number === (row.volume_number || 1));
      const payload = volume ? await loadCompressedVolume(volume.storage_path) : null;
      const page = row.page_number + step;
      const text = payload?.pages?.[String(page)];
      if (!text) return step === 0 ? row : null;
      if (step === 0) return { ...row, original_text: text };
      return {
        ...row,
        text_block_id: `gz-${row.book_slug}-v${row.volume_number || 1}-p${page}`,
        page_number: page,
        printed_page_number: null,
        original_text: text,
      };
    },
  });
  if (!pages) return [];
  console.log(`[RAG] deep reading chose ${pages.length} pages after ${elapsed()} ms`);
  return shareAmongMadhhabs(
    shelves.map((s) => pages.filter((p) => s.ids.includes(p.book_id)).map((p) => [p])),
    shelves.length > 1 ? 4 : 10
  );
}

/**
 * A deep answer is written, held against its sources by the same model, and only the checked text is shown.
 * If the check cannot be made, the draft is shown as it is; if there is no draft, the ordinary way takes over.
 */
async function* streamChecked(
  options: RunScholarlyRagOptions,
  prepared: PreparedScholarlyRag,
  ordinary: () => AsyncGenerator<{ delta: string; model: string; provider: string }>
): AsyncGenerator<{ delta: string; model: string; provider: string }> {
  const startedAt = options.startedAt ?? Date.now();
  let draft: string;
  try {
    const res = await generateCompletion({
      provider: 'gemini',
      model: prepared.targetModel,
      systemPrompt: prepared.systemPrompt,
      messages: prepared.messages,
      temperature: 0,
      maxTokens: prepared.maxOutputTokens,
      timeoutMs: 90_000,
      isAdmin: options.isAdmin,
      allowGroqFallback: false,
      maxModels: 1,
    });
    draft = latinRefs(res.text);
  } catch (err) {
    console.error('[RAG] deep draft failed:', err instanceof Error ? err.message : err);
    // The same question would use up the limit again, or not be finished in time, and be charged again
    if (ranOutOfRoom(err) || Date.now() - startedAt > DEEP_CHECK_UNTIL) throw new Error(PAID_ANSWER_FAILED);
    yield* ordinary();
    return;
  }
  const asDraft = { delta: draft, model: prepared.targetModel, provider: 'gemini' };
  if (Date.now() - startedAt > DEEP_CHECK_UNTIL) {
    yield asDraft;
    return;
  }
  options.onStatus?.('checking');
  // Quotes that are not in the source they are credited to, found without AI
  const wrong = [...extractQuotesByRef(draft)].flatMap(([n, quotes]) => {
    const source = prepared.citations[n - 1];
    const text = source ? source.raw_original_text || source.original_arabic_passage : '';
    return quotes.filter((q) => !findFirstQuoteRange(text, [q])).map((q) => `«${q}» [${n}]`);
  });
  let written = false;
  try {
    for await (const part of streamWithGeminiAndGroqFallback({
      systemPrompt: prepared.systemPrompt,
      geminiMessages: [
        ...prepared.messages,
        { role: 'assistant', content: draft },
        {
          role: 'user',
          content: `Check the answer above against <SOURCES>, statement by statement: do the cited words really rule on exactly what was asked, or on another matter (a bequest, sale, theft, liability)? Is each view given to the scholar and the madhhab that hold it, and is a disagreement about the very thing asked? Is a condition or an exception missing? Is «لا ينبغي» or the like kept as it is and not turned into another ruling?${wrong.length > 0 ? ` These quotes were not found in the source they are credited to: ${wrong.slice(0, 12).join(' ; ')}.` : ''}\nThen write the final answer in full: keep what is right as it stands, correct or drop what is not. Same language, same form, same way of citing. Write only the answer itself, with no word about this check or an earlier version.`,
        },
      ],
      groqMessages: prepared.groqMessages,
      groqSystemPrompt: prepared.groqSystemPrompt,
      requestedModel: prepared.targetModel,
      temperature: 0,
      maxTokens: prepared.maxOutputTokens,
      isAdmin: options.isAdmin,
    })) {
      written = true;
      yield part;
    }
  } catch (err) {
    // Half a checked answer cannot be mended with the draft
    if (written) throw err;
    console.error('[RAG] deep check failed:', err instanceof Error ? err.message : err);
    yield asDraft;
  }
}

/**
 * The page before and the page after each chosen one, as sources of their own: sentences run across pages.
 * Those in `alone` come as whole pages without them (`loadPageContexts` gives the edges).
 */
async function addNeighbourPages(
  supabase: SupabaseClient,
  hits: RawHybridRow[],
  alone: Set<RawHybridRow>
): Promise<RawHybridRow[][]> {
  const routing = await loadDynamicBookRoutingState(supabase);
  return Promise.all(
    hits.map(async (row) => {
      const number = row.volume_number || 1;
      const volume = routing.volumesByBook.get(row.book_id)?.find((v) => v.volume_number === number);
      const payload = volume ? await loadCompressedVolume(volume.storage_path) : null;
      return [-1, 0, 1].flatMap((step) => {
        // A semantic hit carries only a chunk of its page: send the whole page
        if (step === 0) return [{ ...row, original_text: payload?.pages?.[String(row.page_number)] || row.original_text }];
        if (alone.has(row)) return [];
        const page = row.page_number + step;
        const text = payload?.pages?.[String(page)];
        if (!text) return [];
        return [
          {
            ...row,
            text_block_id: `gz-${row.book_slug}-v${number}-p${page}`,
            page_number: page,
            printed_page_number: row.printed_page_number ? row.printed_page_number + step : null,
            original_text: text,
          },
        ];
      });
    })
  );
}

interface PageContext {
  before: string;
  after: string;
}

/**
 * A printed page starts and ends mid-sentence, and half a sentence can read as the opposite ruling
 * (e.g. «ويحمل ما ذكره ...» on one page, «... على غير ما في البحر» on the next). For every source this
 * reads the end of the previous page and the start of the next one, in the same layer. The extra text
 * goes only into the prompt: the citation itself stays the single page.
 */
async function loadPageContexts(
  supabase: SupabaseClient,
  citations: RagCitation[]
): Promise<Map<RagCitation, PageContext>> {
  const out = new Map<RagCitation, PageContext>();
  try {
    const routing = await loadDynamicBookRoutingState(supabase);
    await Promise.all(
      citations.map(async (c) => {
        const number = c.volume_number || 1;
        const volume = routing.volumesByBook.get(c.book_id)?.find((v) => v.volume_number === number);
        if (!volume) return;
        const payload = await loadCompressedVolume(volume.storage_path);
        if (!payload?.pages) return;

        const sameLayer = (page: number): string => {
          const raw = payload.pages[String(page)];
          if (!raw) return '';
          const layers = parseShamelaPage(raw, c.book_title_ar, c.book_shorts);
          const match = layers.filter((l) =>
            c.layer_label ? layerName(c.book_title_ar, l).label === c.layer_label : !l.isHashiyah
          );
          return match.map((l) => l.plainText).join(' ').replace(/\s+/g, ' ').trim();
        };

        out.set(c, {
          before: sameLayer(c.page_number - 1).slice(-700),
          after: sameLayer(c.page_number + 1).slice(0, 400),
        });
      })
    );
  } catch (err) {
    console.error('[RAG] page context failed:', err instanceof Error ? err.message : err);
  }
  return out;
}

/** Search hits carry no author, and the model needs it to say who wrote what. */
async function fillAuthorNames(citations: RagCitation[]): Promise<void> {
  try {
    const catalog = await getCachedLibraryCatalog();
    const byBook = new Map(catalog.books.map((b) => [b.id, b.authorNameAr || '']));
    for (const c of citations) c.author_name_ar = c.author_name_ar || byBook.get(c.book_id) || '';
  } catch {
    // Headers simply stay without the author
  }
}

/**
 * Automatically detects explicit Book Name, Author (Musannif), or Discipline/Category
 * mentions in a global query to apply targeted Qdrant/DB filters (`must`).
 */
async function detectQueryIntentFilters(question: string): Promise<{
  detectedBookIds: string[];
  detectedCategoryIds: string[];
}> {
  const catalog = await getCachedLibraryCatalog();
  const normQ = normalizeArabicForSearch(question);
  const lowerQ = question.toLowerCase();

  const bookIdSet = new Set<string>();
  const categoryIdSet = new Set<string>();

  // 1. Match explicit book titles (or short canonical title before '-' / '=')
  for (const b of catalog.books) {
    const shortTitle = b.title_ar.split(/[-=]/)[0].trim();
    const normTitle = normalizeArabicForSearch(shortTitle);
    if (normTitle.length >= 6 && normQ.includes(normTitle)) {
      bookIdSet.add(b.id);
    } else if (b.title_en && b.title_en.length >= 6 && lowerQ.includes(b.title_en.toLowerCase())) {
      bookIdSet.add(b.id);
    }
  }

  // 2. Match explicit author (Musannif) names if no specific book was matched
  if (bookIdSet.size === 0) {
    for (const a of catalog.authors) {
      const normAuthor = normalizeArabicForSearch(a.name_ar);
      if (normAuthor.length >= 5 && namesAuthor(normQ, normAuthor)) {
        for (const b of a.books) bookIdSet.add(b.id);
      } else if (a.name_en && a.name_en.length >= 5 && lowerQ.includes(a.name_en.toLowerCase())) {
        for (const b of a.books) bookIdSet.add(b.id);
      }
    }
  }

  // 3. Match discipline/category keywords (Fiqh, Hadith, Nahw, Tafsir, Aqeedah, Usul)
  const DISCIPLINE_ALIASES: Array<{ slug: string; terms: string[] }> = [
    { slug: 'fiqh', terms: ['fiqh', 'فقه', 'الفقه'] },
    { slug: 'hadith', terms: ['hadith', 'حديث', 'الحديث'] },
    { slug: 'arabic-grammar', terms: ['nahw', 'sarf', 'grammar', 'نحو', 'النحو', 'صرف', 'الصرف'] },
    { slug: 'tafsir', terms: ['tafsir', 'tafseer', 'تفسير', 'التفسير'] },
    { slug: 'aqeedah', terms: ['aqeedah', 'aqidah', 'kalam', 'عقيدة', 'العقيدة'] },
    { slug: 'usul-al-fiqh', terms: ['usul', 'اصول', 'أصول'] },
    { slug: 'tasawwuf', terms: ['tasawwuf', 'sufism', 'تصوف', 'التصوف'] },
  ];
  for (const cat of catalog.categories) {
    const normCat = normalizeArabicForSearch(cat.name_ar);
    if (normCat.length >= 4 && normQ.includes(normCat)) categoryIdSet.add(cat.id);
  }
  // A science keyword ("fiqh", "hadith"...) selects every Shamela category of that science
  // (Shafi'i books live in shafii-fiqh, not in root fiqh; hadith spans sunnah-books, sharh, ilal...).
  for (const alias of DISCIPLINE_ALIASES) {
    const hit = alias.terms.some((t) => lowerQ.includes(t) || normQ.includes(normalizeArabicForSearch(t)));
    if (!hit) continue;
    const groupSlugs = categorySlugsForDiscipline(alias.slug);
    for (const c of catalog.categories) {
      if (groupSlugs.includes(c.slug)) categoryIdSet.add(c.id);
    }
  }

  return {
    detectedBookIds: Array.from(bookIdSet),
    detectedCategoryIds: Array.from(categoryIdSet),
  };
}

export interface PreparedScholarlyRag {
  targetModel: string;
  citations: RagCitation[];
  searchTermsUsed: string;
  systemPrompt: string;
  messages: ChatTurn[];
  groqMessages: ChatTurn[];
  /** Compact system prompt for the Groq backup (free plan: ~8K tokens per request). */
  groqSystemPrompt?: string;
  maxOutputTokens: number;
  evidenceBlock: string;
  langLabel: string;
  /** End of the previous and start of the next page, where the prompt had them */
  contexts?: Map<RagCitation, PageContext>;
}

export async function prepareScholarlyRagPrompt(
  options: RunScholarlyRagOptions
): Promise<PreparedScholarlyRag> {
  const targetModel = resolveModel('gemini', options.model);
  const recentHistory = (options.history || []).slice(-8);
  const responseLength: ResponseLengthMode =
    options.responseLength === 'short' || options.responseLength === 'long'
      ? options.responseLength
      : 'medium';

  options.onStatus?.('analyzing');

  // "Explain in detail" is about the earlier question: search for that one again, so the explanation
  // rests on the same pages as the short answer it explains.
  const detailed = wantsDetail(options.question);
  let question = options.question;
  let questionHistory = recentHistory;
  let explainsEarlier = false;
  if (isBareDetailRequest(options.question)) {
    for (let i = recentHistory.length - 1; i >= 0; i--) {
      const turn = recentHistory[i];
      if (turn.role !== 'user' || isBareDetailRequest(turn.content)) continue;
      question = turn.content;
      questionHistory = recentHistory.slice(0, i);
      explainsEarlier = true;
      break;
    }
  }

  // 1 & 2. Run query expansion and intent detection in parallel
  let categoryIds = options.scope === 'category' ? options.categoryIds : undefined;
  let bookIds =
    options.scope === 'selected_books' || options.scope === 'book'
      ? (options.bookIds || []).filter(Boolean)
      : undefined;

  const needsIntentDetection =
    (!bookIds || bookIds.length === 0) && (!categoryIds || categoryIds.length === 0);

  const [expanded, intent] = await Promise.all([
    expandScholarlyQuery(question, questionHistory, 'gemini', getUtilityGeminiModel()),
    needsIntentDetection
      ? detectQueryIntentFilters(question)
      : Promise.resolve({ detectedBookIds: [] as string[], detectedCategoryIds: [] as string[] }),
  ]);

  const searchTermsUsed = [expanded.primaryQuery, ...expanded.synonymTerms].join(' • ');

  // The planner knows the science (fiqh / nahw / hadith ...): scope non-fiqh questions to that category so
  // the full-text scan reads grammar books for a grammar question instead of random fiqh volumes.
  if (
    expanded.discipline &&
    expanded.discipline !== 'fiqh' &&
    (!bookIds || bookIds.length === 0) &&
    (!categoryIds || categoryIds.length === 0)
  ) {
    try {
      const catalog = await getCachedLibraryCatalog();
      const groupSlugs = categorySlugsForDiscipline(expanded.discipline);
      const ids = catalog.categories.filter((c) => groupSlugs.includes(c.slug)).map((c) => c.id);
      if (ids.length > 0) categoryIds = ids;
    } catch {
      // Category scoping is an optimisation only
    }
  }

  if (needsIntentDetection) {
    if (intent.detectedBookIds.length > 0) {
      bookIds = intent.detectedBookIds;
    }
    if (intent.detectedCategoryIds.length > 0) {
      categoryIds = intent.detectedCategoryIds;
    }
  }

  // Which madhhab(s) and what kind of question (a follow-up keeps the madhhab of the question before it)
  let madhhabs = detectMadhhabs(question);
  if (madhhabs.length === 0 && expanded.isFollowUpSameTopic) {
    const earlier = [...questionHistory].reverse().find((t) => t.role === 'user');
    if (earlier) madhhabs = detectMadhhabs(earlier.content.split('<USER_QUESTION>').pop() || '');
  }
  if (madhhabs.length === 0 && options.preferredMadhhab) madhhabs = [options.preferredMadhhab];
  const questionType = classifyQuestion(question);
  if (
    expanded.discipline === 'fiqh' &&
    madhhabs.length > 0 &&
    madhhabs.length < ALL_MADHHABS.length &&
    !bookIds?.length &&
    !categoryIds?.length
  ) {
    try {
      const catalog = await getCachedLibraryCatalog();
      const slugs = new Set(madhhabs.map((m) => MADHHAB_CATEGORY[m]));
      const ids = catalog.categories.filter((c) => slugs.has(c.slug)).map((c) => c.id);
      if (ids.length > 0) categoryIds = ids;
    } catch {
      // Category scoping is an optimisation only
    }
  }
  const priorityBookIds: string[] = [];

  const isGister = options.mode === 'gister';
  const passageLimit = isGister ? 35 : DEFAULT_QDRANT_LIMIT; // 35 chunks for Gister, Top 12 for Free
  // A focused reading (below) sends whole pages, so nothing in them is cut
  let maxCharsPerPassage = isGister ? 10000 : 5500;
  const maxOutputTokens = isGister ? 6000 : 4096;

  // Automatic conversation-driven escalation (zero UI buttons):
  // Expands to remaining HuggingFace .json.gz books on follow-up / deeper-source queries
  // (the escalation skips pages already cited, which an explanation must not do)
  const includeExtendedLibrary =
    isGister ||
    (!explainsEarlier && detectAutoEscalation(question, questionHistory, expanded.isFollowUpSameTopic));
  const previouslyCitedKeys = new Set(options.previouslyCitedKeys || []);

  options.onStatus?.('retrieving');
  const diagnostics: RetrievalDiagnostics = { searchedVolumes: [], qdrantHits: 0, hfHits: 0 };
  // Free tier retrieves a wider pool (20) and lets the re-ranker keep the best 12.
  const candidateLimit = isGister ? passageLimit : Math.max(passageLimit, 20);
  const cacheKey =
    previouslyCitedKeys.size === 0
      ? retrievalCacheKey(question, [
          expanded.primaryQuery,
          bookIds || null,
          categoryIds || null,
          madhhabs,
          includeExtendedLibrary,
          candidateLimit,
        ])
      : null;
  // An explanation reads the cached pages of the short answer when they are still there
  const reuseKey =
    cacheKey ??
    (explainsEarlier
      ? retrievalCacheKey(question, [expanded.primaryQuery, bookIds || null, categoryIds || null, madhhabs, false, candidateLimit])
      : null);
  let rawRows = reuseKey ? readRetrievalCache(reuseKey) : null;
  if (!rawRows) {
    rawRows = await queryLibraryPassages(options.supabase, expanded.primaryQuery, {
      originalQuestion: question,
      likelyChapters: expanded.likelyChapters,
      isAdmin: options.isAdmin,
      diagnostics,
      madhhabs,
      priorityBookIds,
      startedAt: options.startedAt,
      questionType,
      discipline: expanded.discipline,
      semanticQuery: expanded.standaloneQuery,
      synonymTerms: expanded.synonymTerms,
      categoryIds,
      bookIds,
      includeExtendedLibrary,
      previouslyCitedKeys,
      limit: candidateLimit,
    });
    if (cacheKey) writeRetrievalCache(cacheKey, rawRows);
  }
  // 3. Build grounded prompt with recent history & explicit language matching
  const promptQueryTokens = normalizeArabicForSearch(expanded.primaryQuery)
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !ARABIC_STOPWORDS.has(t));
  const focusHits = new Set<string>();
  const singlePages = new Set<string>();
  const listPages = new Set<string>();
  if (!isGister) {
    const keep = detailed ? passageLimit + 4 : passageLimit;
    const reranked = await rerankPassages(question, rawRows, keep, promptQueryTokens, options.isAdmin);
    const kept = reranked.slice(0, keep);
    // The re-ranker must not drop a priority book altogether, nor its page that names the subject
    const askedStem = stripArabicPrefix([...promptQueryTokens].sort((a, b) => b.length - a.length)[0] || '');
    const topic = expanded.subjectTerms.length > 0 ? topicScorer(expanded.subjectTerms, expanded.actionTerms) : null;
    const names = (r: RawHybridRow) => {
      const text = normalizeArabicForSearch(r.original_text);
      return topic ? topic(text) > 0 : askedStem.length >= 3 && text.includes(askedStem);
    };
    for (const id of priorityBookIds) {
      if (kept.some((r) => r.book_id === id && names(r))) continue;
      const best =
        rawRows.find((r) => r.book_id === id && names(r)) ??
        (kept.some((r) => r.book_id === id) ? undefined : reranked.find((r) => r.book_id === id));
      if (best && !kept.includes(best)) kept.push(best);
    }

    // A fiqh ruling is read from a few books, three whole pages each, not from scraps of many
    let focused: RawHybridRow[] = [];
    const focusStart = Date.now();
    const isRuling =
      (questionType === 'ruling' || questionType === 'khilaf' || questionType === 'other') &&
      (expanded.discipline === 'fiqh' || madhhabs.length > 0);
    if (isRuling) {
      try {
        const catalog = await getCachedLibraryCatalog();
        const shelfIds = (madhhab: Madhhab, titles: string[]) => {
          const inCategory = catalog.books.filter((b) => b.categorySlug === MADHHAB_CATEGORY[madhhab]);
          return titles.flatMap((title) => pickByTitle(inCategory, title)?.id ?? []);
        };
        const named = (options.scope === 'selected_books' || options.scope === 'book' ? options.bookIds : intent.detectedBookIds) || [];
        const several = named.length === 0 && madhhabs.length !== 1;
        const asked = madhhabs.length > 0 ? madhhabs : ALL_MADHHABS;
        // By words only (no subject known): one page from the madhhab's shelf
        const shelfGroups =
          named.length > 0
            ? named.slice(0, 3).map((id) => [id])
            : madhhabs.length === 1 && madhhabs[0] === 'shafii'
              ? shelfIds('shafii', SHAFII_READING).map((id) => [id])
              : priorityShelf(madhhabs, questionType).map((s) => shelfIds(s.madhhab, s.titles));
        // With a subject every book is judged on its own
        const booksOf = asked.map((m) => [...new Set(shelfIds(m, several ? readingTitles(m) : m === 'shafii' ? SHAFII_READING : [...readingTitles(m), ...nextTitles(m).slice(0, 1)]))]);
        const topicGroups = named.length > 0 ? shelfGroups : booksOf.flat().map((id) => [id]);
        // Another book naming the subject (e.g. a Hashiyah that settles it) is read with the three
        const extra = named.length === 0 && madhhabs.length === 1 ? 1 : 0;
        const stems = [...promptQueryTokens]
          .map(stripArabicPrefix)
          .filter((t) => t.length >= 3)
          .sort((a, b) => b.length - a.length)
          .slice(0, 2);
        const byWords = (r: RawHybridRow) => {
          const text = normalizeArabicForSearch(r.original_text);
          // The planner named no subject: the longest word is usually it
          return stems.reduce((sum, stem, i) => sum + (text.includes(stem) ? 2 - i : 0), 0);
        };
        const ranked = Array.from(new Set([...reranked, ...rawRows]));
        // Tarshih al-Mustafidin states which view each of the three relies on: read it when it can
        const tarshih =
          extra > 0 && madhhabs[0] === 'shafii' ? pickByTitle(catalog.books, 'ترشيح المستفيدين') : undefined;
        const withTarshih = (groups: string[][]) => (tarshih ? [...groups, [tarshih.id]] : groups);
        let hits: RawHybridRow[] = [];
        let alone = new Set<RawHybridRow>();
        const elapsed = () => Date.now() - (options.startedAt ?? focusStart);

        if (topic) {
          const known = new WeakMap<RawHybridRow, number>();
          // The main text naming it counts double: a Hashiyah also mentions it in passing
          const pageScore = (r: RawHybridRow) => {
            const value = known.get(r) ?? topic(pageWords(mainText(r.original_text, r.book_title_ar))) * 2 + topic(pageWords(r.original_text));
            known.set(r, value);
            return value;
          };
          const perBook = several ? 4 : PAGE_CANDIDATES;
          const excerpt = (r: RawHybridRow) => topicExcerpt(r.original_text, r.book_title_ar, several ? 700 : 900, topic);
          const read = async (ids: string[], ms: number) => {
            const books = [...new Set(ids)].flatMap((id) => {
              const title = catalog.books.find((b) => b.id === id)?.title_ar;
              const found = new Set(ranked.filter((r) => r.book_id === id).map((r) => r.volume_number || 1));
              return title ? [{ id, title, found }] : [];
            });
            return scanWholeBooks(options.supabase, books, expanded.subjectTerms, expanded.actionTerms, pageScore, perBook, Date.now() + ms);
          };

          const groups = withTarshih(topicGroups);
          const scanned = await read(groups.flat(), Math.min(9_000, Math.max(3_000, 26_000 - elapsed())));
          const candidates = focusCandidates(ranked, scanned, groups, pageScore, extra, 0, perBook);
          if (options.deepReading) {
            const shelves =
              named.length > 0
                ? [{ name: 'Books the reader chose', ids: named.slice(0, 6) }]
                : asked.map((m) => ({ name: m, ids: [...new Set([...shelfIds(m, readingTitles(m)), ...shelfIds(m, nextTitles(m))])] }));
            hits = await deepPages(options, question, shelves, candidates.flat(), excerpt, elapsed).catch((err) => {
              console.error('[RAG] deep reading failed:', err instanceof Error ? err.message : err);
              return [];
            });
            // Only the first ones bring their neighbours along: it has already looked at those of the others
            alone = new Set(hits.slice(4));
          }
          if (hits.length === 0 && candidates.length > 0) {
            const chosen = await pickRulingPages(question, candidates, excerpt, true, options.isAdmin);
            const silent = (books: string[]) => !chosen.flat().some((r) => books.includes(r.book_id));

            // A madhhab whose books all said nothing: open its next ones
            const opened = new Set(groups.flat());
            const nextOf = named.length > 0
              ? []
              : asked.map((m, i) =>
                  silent(booksOf[i])
                    ? [...new Set(shelfIds(m, nextTitles(m)))].filter((id) => !opened.has(id)).slice(0, 2)
                    : []
                );
            if (nextOf.flat().length > 0 && elapsed() < 28_000) {
              const more = focusCandidates([], await read(nextOf.flat(), 4_000), nextOf.flat().map((id) => [id]), pageScore, 0, 0, perBook);
              if (more.length > 0) {
                candidates.push(...more);
                chosen.push(...(await pickRulingPages(question, more, excerpt, true, options.isAdmin)));
              }
            }

            // Full marks for a ruling on the very thing asked, in the book's own words (they count double)
            const best = withBestPages(chosen, candidates, pageScore, 3 * (TOPIC_TOGETHER + 4));
            chosen.splice(0, chosen.length, ...best);

            // Still nothing: its best page that joins the subject to what is asked is better than silence,
            // but one that only mentions the subject is left out (unless no book has anything else)
            const nothing = chosen.flat().length === 0;
            for (const books of named.length > 0 ? topicGroups : booksOf.map((b, i) => [...b, ...(nextOf[i] || [])])) {
              if (!silent(books)) continue;
              const best = candidates
                .flat()
                .filter((r) => books.includes(r.book_id))
                .sort((a, b) => pageScore(b) - pageScore(a))[0];
              if (best && (nothing || topic(pageWords(best.original_text)) >= TOPIC_TOGETHER)) chosen.push([best]);
            }

            if (several) {
              const byMadhhab = asked.map((_, i) =>
                [...booksOf[i], ...(nextOf[i] || [])].map((id) => chosen.flat().filter((r) => r.book_id === id))
              );
              hits = shareAmongMadhhabs(byMadhhab, 5);
              // Room for more books: only each madhhab's first page brings its neighbours along
              alone = new Set(hits.slice(byMadhhab.filter((books) => books.flat().length > 0).length));
            } else {
              hits = firstPagesFirst(chosen);
            }
          }
        }

        // No subject, or a wrong one that no book names: go by the words of the search
        if (hits.length === 0 && stems.length > 0) {
          const groups = withTarshih(shelfGroups);
          // Besides what the search found, read the volumes it pointed at (Tarshih: all of it)
          const scans = groups.flat().map((id) => {
            const whole = id === tarshih?.id;
            const volumes = new Set(ranked.filter((r) => r.book_id === id).map((r) => r.volume_number || 1));
            const title = catalog.books.find((b) => b.id === id)?.title_ar;
            if (!title || (!whole && volumes.size === 0)) return Promise.resolve([] as RawHybridRow[]);
            return within(
              scanBookPages(options.supabase, id, title, whole ? null : volumes, byWords, PAGE_CANDIDATES),
              5_000,
              [] as RawHybridRow[]
            );
          });
          const candidates = focusCandidates(ranked, (await Promise.all(scans)).flat(), groups, byWords, extra);
          if (candidates.length > 0) {
            const excerpt = (r: RawHybridRow) =>
              extractQueryCenteredLayerText(cleanShamelaPlainText(r.original_text), 900, promptQueryTokens);
            hits = firstPagesFirst(await pickRulingPages(question, candidates, excerpt, false, options.isAdmin));
          }
        }
        if (hits.length > 0) {
          const books = await within(addNeighbourPages(options.supabase, hits, alone), 6_000, hits.map((h) => [h]));
          let room = aiTier().paid ? 120_000 : 75_000;
          const size = (rows: RawHybridRow[]) => rows.reduce((sum, r) => sum + r.original_text.length, 0);
          // Every chosen page gets its place first, then the pages around them as far as there is room
          const placed = books.map((pages, i) => {
            const page = pages.filter((p) => p.text_block_id === hits[i].text_block_id);
            if (i > 0 && size(page) > room) return [];
            room -= size(page);
            return page;
          });
          const around = books.map((pages, i) => size(pages) - size(placed[i]));
          for (const i of [...books.keys()].sort((a, b) => around[a] - around[b])) {
            if (placed[i].length === 0 || around[i] > room) continue;
            room -= around[i];
            placed[i] = books[i];
          }
          placed.forEach((pages, i) => {
            focused.push(...pages);
            if (pages.length > 0) focusHits.add(hits[i].text_block_id);
            if (pages.length === 1) singlePages.add(hits[i].text_block_id);
          });
        }
      } catch (err) {
        console.error('[RAG] focused reading failed:', err instanceof Error ? err.message : err);
        focused = [];
      }
    }
    if (focused.length > 0) {
      rawRows = focused;
      maxCharsPerPassage = 9000;
    } else {
      const { rows: list, counted } =
        questionType === 'list' && expanded.discipline === 'fiqh' && (madhhabs.length === 0 || madhhabs.includes('shafii'))
          ? await within(shafiiListPages(options.supabase, expanded.standaloneQuery), 4_000, { rows: [], counted: false })
          : { rows: [] as RawHybridRow[], counted: false };
      // The whole list stands first, and alone when nothing but Shafi'i is asked: another book may count otherwise
      for (const r of list) listPages.add(r.text_block_id);
      const others = kept.filter((r) => !listPages.has(r.text_block_id));
      const rest = list.length > 0 && madhhabs.length === 1 ? others.slice(0, counted ? 0 : 5) : others;
      rawRows = [...list, ...(list.length > 0 ? rest : await within(addNextPages(options.supabase, rest, 5), 3_000, rest))];
    }
  }

  // Deduplicate by text_block_id while preserving relevance order
  const seen = new Set<string>();
  const citations: RagCitation[] = [];
  for (const row of rawRows) {
    if (!row.text_block_id || seen.has(row.text_block_id)) continue;
    seen.add(row.text_block_id);
    citations.push(mapRowToCitation(row));
  }

  await fillAuthorNames(citations);

  // Split every multi-layer page into separate numbered sources (main text vs each Hashiyah) so the
  // model can never attribute a commentator's words to the author, and the UI can name the Hashiyah.
  {
    const expandedCitations: RagCitation[] = [];
    for (const c of citations) {
      const layers = parseShamelaPage(
        c.raw_original_text || c.original_arabic_passage,
        c.book_title_ar || 'المتن / الشرح',
        c.book_shorts
      ).filter((l) => l.plainText.trim().length > 0);
      if (layers.length <= 1) {
        expandedCitations.push(c);
        continue;
      }
      const hitCount = (t: string) => {
        const n = normalizeArabicForSearch(t);
        return promptQueryTokens.filter((tok) => n.includes(tok)).length;
      };
      // The commentary of Fath al-Mu'in repeats the matn with its numbers, so the matn apart would only take room;
      // but the list's first item may stand in the matn alone («أركان الصلاة: ١- نية»)
      const listAt = [...listPages].indexOf(c.text_block_id);
      const keep = listAt > 0 && matnAbove(c.book_title_ar || '')
        ? new Set([layers.length - 1])
        : new Set(
            layers
              .map((l, i) => ({ i, hits: hitCount(l.plainText) }))
              .sort((a, b) => b.hits - a.hits || a.i - b.i)
              .slice(0, 3)
              .map((x) => x.i)
          );
      layers.forEach((l, i) => {
        if (!keep.has(i)) return;
        expandedCitations.push({
          ...c,
          layer_label: layerName(c.book_title_ar, l).label,
          layer_is_hashiyah: layerName(c.book_title_ar, l).isHashiyah,
          raw_original_text: l.plainText,
          original_arabic_passage: l.plainText.replace(/\s+/g, ' ').trim().slice(0, 9000),
        });
      });
    }
    // Whole pages only: fewer sources rather than cut ones (the prompt is capped at 50,000 characters)
    const stemOfQuestion = stripArabicPrefix(
      [...promptQueryTokens].sort((a, b) => b.length - a.length)[0] || ''
    );
    // Focused reading: keep every page, and put each layer's three pages together in order
    const bookOrder = [...new Set(expandedCitations.map((c) => c.book_id))];
    const layerOrder = [...new Set(expandedCitations.map((c) => c.layer_label || ''))];
    const fitted = isGister
      ? expandedCitations.slice(0, 60)
      : focusHits.size > 0
        ? [...expandedCitations].sort(
            (a, b) =>
              bookOrder.indexOf(a.book_id) - bookOrder.indexOf(b.book_id) ||
              layerOrder.indexOf(a.layer_label || '') - layerOrder.indexOf(b.layer_label || '') ||
              a.page_number - b.page_number
          )
        : fitToBudget(
          expandedCitations,
          new Set(priorityBookIds),
          46_000,
          22,
          (c) => Math.min((c.raw_original_text || c.original_arabic_passage).length, maxCharsPerPassage) + 1400,
          (c) =>
            stemOfQuestion.length >= 3 &&
            normalizeArabicForSearch(c.raw_original_text || c.original_arabic_passage).includes(stemOfQuestion)
        );
    citations.splice(0, citations.length, ...fitted);
  }
  if (options.startedAt !== undefined) {
    console.log(`[RAG] ready to write after ${Date.now() - options.startedAt} ms, ${citations.length} sources`);
  }
  options.onStatus?.('writing', {
    sources: citations.length,
    books: new Set(citations.map((c) => c.book_id)).size,
  });
  const questionProfile = `\n<QUESTION_PROFILE>\nMadhhab asked: ${madhhabs.length > 0 ? madhhabs.join(', ') : 'none named (answer all four if this is fiqh)'}. Question type: ${questionType}. Answer mode: ${detailed ? (aiTier().paid ? 'detailed' : 'detailed (section 4b)') : 'short'}.${explainsEarlier ? ` The user asks to explain the answer to this earlier question: "${question.trim()}".` : ''}\n</QUESTION_PROFILE>`;
  // Pages sent whole with their neighbours need no extra excerpts around them
  const backupSources = new Set(citations.filter((c) => focusHits.has(c.text_block_id)));
  const needEdges = focusHits.size > 0 ? citations.filter((c) => singlePages.has(c.text_block_id)) : citations;
  const contexts = isGister || needEdges.length === 0
    ? undefined
    : await within(loadPageContexts(options.supabase, needEdges), 4_000, new Map<RagCitation, PageContext>());
  const rawEvidenceBlock = buildEvidenceContext(citations, maxCharsPerPassage, promptQueryTokens, contexts);
  const evidenceBlock =
    !isGister && focusHits.size === 0 && rawEvidenceBlock.length > 50000
      ? `${rawEvidenceBlock.slice(0, 50000).trimEnd()}\n…`
      : rawEvidenceBlock;
  const responseLanguage = explainsEarlier ? detectQuestionLanguage(options.question) : expanded.responseLanguage;
  const langLabel =
    responseLanguage === 'ar'
      ? 'Arabic'
      : responseLanguage === 'ml'
        ? 'Malayalam'
        : 'English';

  const answerShape = detailed
    ? `explain in detail, in flowing paragraphs${aiTier().paid ? '' : ' as section 4b says'}.`
    : 'short and direct, in the shape the question type calls for.';
  // The free models need to be reminded to quote; the paid ones have it in their few rules
  const quoteReminder =
    ' Before each source number put the deciding Arabic words from that source inside «»: one short unbroken quote with no dots, then the number, such as «نص» [1] or «نص» [2][5].';
  const listReminder =
    questionType === 'list' && !isGister && !detailed
      ? ` Each item of the list: ${responseLanguage === 'ar' ? '' : `its name in ${langLabel}, then `}the book's own short words inside «», then the source number; no «كما في» in an item, and no item said twice.${
          listPages.size > 0
            ? ' The sources are only the pages of the book where the list stands, so say nothing about what its matn or its commentary names or leaves out.'
            : ''
        }`
      : '';
  // The sentences that rule on the very thing, set out before the question: in a long page the small model took one side
  // («ويجوز …») and passed over the other («يحرم …»)
  let lineRoom = 9_000;
  const lines =
    !isGister && focusHits.size > 0
      ? citations.flatMap((c, i) => {
          const text = c.raw_original_text || c.original_arabic_passage;
          const own = rulingLines(text, expanded.subjectTerms, expanded.actionTerms, normalizeArabicForSearch, c.layer_is_hashiyah ? 1 : 3);
          return own.map((line) => ({ i, c, line }));
        })
      : [];
  // The books' own words get their place before the commentators'
  const linesKept = new Set(
    [...lines.filter((l) => !l.c.layer_is_hashiyah), ...lines.filter((l) => l.c.layer_is_hashiyah)].filter(
      (l) => (lineRoom -= l.line.length) >= 0
    )
  );
  // Found in a few of the books only, they would draw the eye away from the others
  const booksOf = (list: RagCitation[]) => new Set(list.map((c) => c.book_id)).size;
  const rulingBlock =
    linesKept.size > 0 && booksOf([...linesKept].map((l) => l.c)) * 2 >= booksOf(citations)
      ? `\n<RULING_LINES>\nSentences of the sources above that rule on what was asked, found by a word search. They point to the place and do not replace the pages: read each in its source, use only those that really answer the question, and look in the sources for what is missing here.\n${lines
          .filter((l) => linesKept.has(l))
          .map((l) => `[${l.i + 1}] ${l.c.book_title_ar}: ${l.line}`)
          .join('\n')}\n</RULING_LINES>`
      : '';
  // A good page is not enough: what it says of a bequest or a biting dog was given as the ruling on keeping one
  const rulingReminder =
    !isGister && focusHits.size > 0
      ? " Take the ruling only from words that rule on exactly what is asked, and quote those very words, the ruling word included. What a source says about another matter (a bequest, sale, theft or liability involving the same thing), and a disagreement about that matter, is not the ruling on what is asked. Give each madhhab only what its own books say. If a madhhab's sources do not state the ruling, say so. Where a madhhab's sources both forbid and allow (a prohibition with its exception, a permission with its condition), give both sides with the words of each: what you call forbidden needs a quote that forbids it, what you call allowed a quote that allows it, and conditions such as «إن لم يكن …» are not left out. Prefer one sentence of a book that holds both sides."
      : '';
  const userPromptWithSources =
    citations.length > 0
      ? `<SOURCES>\n${evidenceBlock}\n</SOURCES>${rulingBlock}${questionProfile}\n<USER_QUESTION>\n${options.question.trim()}\n</USER_QUESTION>\n\nAnswer in **${langLabel}**, ${answerShape}${aiTier().paid ? '' : quoteReminder}${listReminder}${rulingReminder}`
      : `<SOURCES>\n(No new matching passages were found in the selected Funoon AI library books for search terms: "${searchTermsUsed}".)\n</SOURCES>\n<USER_QUESTION>\n${options.question.trim()}\n</USER_QUESTION>\n\nRespond strictly in **${langLabel}**. If this is a follow-up request analyzing or summarizing the previous conversation turn, answer directly using the verified facts from the previous assistant message. Otherwise, clearly inform the user in ${langLabel} that no matching passages were found in the selected books, and suggest refined Arabic search terms.`;

  const messages: ChatTurn[] = [
    ...recentHistory,
    { role: 'user', content: userPromptWithSources },
  ];

  const buildMessagesForTier = (
    maxChunks: number,
    maxEvidenceChars: number,
    maxPassageChars: number,
    maxHistoryTurns = recentHistory.length
  ): ChatTurn[] => {
    // The small backup gets the pages that name the subject, under their own numbers
    const picked = backupSources.size > 0 ? backupSources : new Set(citations.slice(0, maxChunks));
    const tierCitations = citations.filter((c) => picked.has(c)).slice(0, maxChunks);
    const rawTierEvidence = buildEvidenceContext(citations, maxPassageChars, promptQueryTokens, contexts, new Set(tierCitations));
    const tierEvidence =
      rawTierEvidence.length > maxEvidenceChars
        ? `${rawTierEvidence.slice(0, maxEvidenceChars).trimEnd()}\n…`
        : rawTierEvidence;
    const tierUserPrompt =
      tierCitations.length > 0
        ? `<SOURCES>\n${tierEvidence}\n</SOURCES>${questionProfile}\n<USER_QUESTION>\n${options.question.trim()}\n</USER_QUESTION>\n\nAnswer in **${langLabel}**, ${answerShape}${quoteReminder}${listReminder}${rulingReminder}`
        : userPromptWithSources;
    return [...recentHistory.slice(-maxHistoryTurns), { role: 'user', content: tierUserPrompt }];
  };

  // 4. Return prepared prompt or run completion / stream
  const systemPrompt = isGister
    ? GISTER_RESEARCH_SYSTEM_INSTRUCTION
    : aiTier().paid
      ? FIQH_SHORT_SYSTEM_INSTRUCTION
      : buildScholarlySystemPrompt(responseLength);
  return {
    targetModel,
    citations,
    searchTermsUsed,
    systemPrompt,
    messages,
    // Groq FREE plan rejects requests above ~8K tokens (HTTP 413): keep the backup small but useful
    groqMessages: buildMessagesForTier(3, 7500, 2400, 2),
    groqSystemPrompt: isGister ? undefined : FIQH_COMPACT_SYSTEM_INSTRUCTION,
    maxOutputTokens,
    evidenceBlock,
    langLabel,
    contexts,
  };
}

/** Holds each quote of the answer against the pages the prompt had (`quoteGuard.ts`). */
function guardFor(question: string, prepared: PreparedScholarlyRag): QuoteGuard {
  const { citations, contexts } = prepared;
  const textOf = (c: RagCitation) => c.raw_original_text || c.original_arabic_passage;
  return createQuoteGuard(
    citations.map((c) => {
      // A sentence may run on to the next page, which is an excerpt or a source of its own
      const beside = (step: number) =>
        citations.find(
          (o) =>
            o.book_id === c.book_id &&
            (o.volume_number || 1) === (c.volume_number || 1) &&
            o.page_number === c.page_number + step &&
            (o.layer_label || '') === (c.layer_label || '')
        );
      const [prev, next, edges] = [beside(-1), beside(1), contexts?.get(c)];
      return {
        book: c.book_id,
        text: `${edges?.before || (prev ? textOf(prev).slice(-700) : '')} ${textOf(c)} ${edges?.after || (next ? textOf(next).slice(0, 400) : '')}`,
      };
    }),
    [question, ...citations.flatMap((c) => [c.book_title_ar || '', c.author_name_ar || ''])]
  );
}

async function* guardQuotes(
  stream: AsyncGenerator<{ delta: string; model: string; provider: string }>,
  guard: QuoteGuard
): AsyncGenerator<{ delta: string; model: string; provider: string }> {
  let last: { delta: string; model: string; provider: string } | null = null;
  for await (const part of stream) {
    last = part;
    yield { ...part, delta: guard.push(part.delta) };
  }
  const rest = guard.flush();
  if (last && rest) yield { ...last, delta: rest };
}

export async function runScholarlyRag(
  options: RunScholarlyRagOptions
): Promise<RunScholarlyRagResult> {
  const prepared = await prepareScholarlyRagPrompt(options);
  const request = {
    provider: 'gemini' as const,
    model: prepared.targetModel,
    systemPrompt: prepared.systemPrompt,
    messages: prepared.messages,
    temperature: 0.0,
    maxTokens: prepared.maxOutputTokens,
    isAdmin: options.isAdmin,
  };
  let completion: { text: string; provider: AIProviderKey; model: string };
  if (aiTier().strict) {
    // The streaming function is the one that knows the paid rules
    completion = { text: '', provider: 'anthropic', model: prepared.targetModel };
    for await (const part of streamWithGeminiAndGroqFallback({
      ...request,
      geminiMessages: request.messages,
      groqMessages: prepared.groqMessages,
      groqSystemPrompt: prepared.groqSystemPrompt,
      requestedModel: request.model,
    })) {
      completion.text += part.delta;
      completion.model = part.model;
      completion.provider = part.provider as AIProviderKey;
    }
  } else {
    completion = await generateCompletion(request);
  }

  const guard = guardFor(options.question, prepared);
  const answer = guard.push(completion.text) + guard.flush();
  return {
    answer,
    citations: prepared.citations,
    searchTermsUsed: prepared.searchTermsUsed,
    provider: completion.provider,
    model: completion.model,
  };
}

export async function runScholarlyRagStream(options: RunScholarlyRagOptions): Promise<{
  citations: RagCitation[];
  searchTermsUsed: string;
  targetModel: string;
  stream: AsyncGenerator<{ delta: string; model: string; provider: string }>;
}> {
  const prepared = await prepareScholarlyRagPrompt(options);
  const ordinary = () => streamWithGeminiAndGroqFallback({
    systemPrompt: prepared.systemPrompt,
    geminiMessages: prepared.messages,
    groqMessages: prepared.groqMessages,
    groqSystemPrompt: prepared.groqSystemPrompt,
    requestedModel: prepared.targetModel,
    temperature: 0.0,
    maxTokens: prepared.maxOutputTokens,
    isAdmin: options.isAdmin,
    onRetry: () => options.onStatus?.('retrying'),
    startedAt: options.deepReading ? undefined : options.startedAt,
  });
  const stream =
    options.deepReading && prepared.citations.length > 0 ? streamChecked(options, prepared, ordinary) : ordinary();
  const guard = guardFor(options.question, prepared);

  return {
    citations: prepared.citations,
    searchTermsUsed: prepared.searchTermsUsed,
    targetModel: prepared.targetModel,
    stream: guardQuotes(stream, guard),
  };
}

export interface RunGisterDeepResearchResult {
  answer: string;
  citations: RagCitation[];
  searchTermsUsed: string;
  stage1Model: string;
  stage2Model: string;
  usedFallback: boolean;
}

export async function runGisterDeepResearch(
  options: Omit<RunScholarlyRagOptions, 'mode'>
): Promise<RunGisterDeepResearchResult> {
  const prepared = await prepareScholarlyRagPrompt({ ...options, mode: 'gister' });

  if (prepared.citations.length === 0) {
    const fallback = await generateCompletion({
      provider: 'gemini',
      model: getFlashGeminiModel(),
      systemPrompt: prepared.systemPrompt,
      messages: prepared.messages,
      temperature: 0.0,
      maxTokens: 2048,
    });
    return {
      answer: fallback.text,
      citations: [],
      searchTermsUsed: prepared.searchTermsUsed,
      stage1Model: fallback.model,
      stage2Model: fallback.model,
      usedFallback: false,
    };
  }

  const synthesis = await generateDeepResearchSynthesis({
    question: options.question.trim(),
    evidenceContext: prepared.evidenceBlock,
    systemPrompt: prepared.systemPrompt,
    history: options.history,
    responseLanguageLabel: prepared.langLabel,
    isAdmin: options.isAdmin,
  });

  return {
    answer: synthesis.text,
    citations: prepared.citations,
    searchTermsUsed: prepared.searchTermsUsed,
    stage1Model: synthesis.stage1Model,
    stage2Model: synthesis.stage2Model,
    usedFallback: synthesis.usedFallback,
  };
}
