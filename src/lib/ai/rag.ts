// ============================================================================
// FUNUN AI (فنون AI) — Shared Zero-Hallucination Scholarly RAG Engine
// Powered exclusively by Google Gemini (`gemini-4-hydrogen`) & Qdrant Cloud.
// Strictly grounded in verified passages from public.text_blocks (RLS-enforced).
// ============================================================================

import type { SupabaseClient } from '@supabase/supabase-js';
import { normalizeArabicForSearch } from '@/lib/arabic/normalize';
import { cleanShamelaPlainText, parseShamelaPage } from '@/lib/arabic/shamelaMarkup';
import { embedSearchQuery } from '@/lib/search/embed';
import {
  DEFAULT_QDRANT_LIMIT,
  DEFAULT_QDRANT_SCORE_THRESHOLD,
  isQdrantConfigured,
  searchQdrantVectors,
} from '@/lib/search/qdrant';
import { getCachedLibraryCatalog } from '@/lib/library/catalogCache';
import {
  loadCompressedVolume,
  searchCompressedVolumes,
  type CompressedVolumeDescriptor,
} from '@/lib/library/compressedStorage';
import {
  generateCompletion,
  generateCompletionStream,
  getFlashGeminiModel,
  resolveModel,
  type ChatTurn,
} from '@/lib/ai/providers';
import {
  buildScholarlySystemPrompt,
  type ResponseLengthMode,
} from '@/lib/ai/constitution';
import type { AIProviderKey, ScholarlyCitation } from '@/types/database';

export interface RagCitation extends ScholarlyCitation {
  book_slug: string;
  printed_page_number: number | null;
  volume_label: string | null;
  section_title_ar: string | null;
  readerUrl: string;
  raw_original_text?: string;
  book_shorts?: Record<string, string> | null;
}

export interface RunScholarlyRagOptions {
  supabase: SupabaseClient;
  question: string;
  provider: AIProviderKey;
  model?: string;
  responseLength?: ResponseLengthMode;
  scope: 'all' | 'category' | 'book' | 'selected_books';
  categoryIds?: string[];
  bookIds?: string[];
  history?: ChatTurn[];
  isAdmin?: boolean;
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
    if (text) formattedParts.push(`[المتن / الشرح]: ${text}`);
  }
  hashiyahLayers.forEach((h, i) => {
    const text = extractQueryCenteredLayerText(h.plainText, hashiyahBudgets[i], queryTokens);
    if (text) formattedParts.push(`[${h.labelAr}]: ${text}`);
  });

  return formattedParts.join('\n');
}

/**
 * Formats retrieved citations into a structured scholarly reference block for the LLM.
 */
export function buildEvidenceContext(
  citations: RagCitation[],
  maxCharsPerPassage: number,
  queryTokens: string[] = []
): string {
  if (citations.length === 0) return '';

  return citations
    .map((c, idx) => {
      const refNum = idx + 1;
      const bookName = c.author_name_ar
        ? `${c.book_title_ar} — ${c.author_name_ar}`
        : c.book_title_ar;
      const volume = c.volume_label || String(c.volume_number || 1);
      const page = c.printed_page_number
        ? `${c.printed_page_number}`
        : `${c.page_number}`;
      const rawSource = c.raw_original_text || c.original_arabic_passage;
      const snippet = preparePassageForPrompt(
        rawSource,
        maxCharsPerPassage,
        queryTokens,
        c.book_title_ar,
        c.book_shorts
      );

      return `[ഉദ്ധരണി ${refNum} | കിതാബ്: ${bookName}, വാല്യം: ${volume}, പേജ്: ${page}] \n ${snippet}`;
    })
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
  responseLanguage: 'ar' | 'en' | 'ml';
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

/**
 * Smart multilingual query expander for Malayalam, English, and Arabic questions:
 * - Resolves follow-up pronouns/references using recent conversation history
 * - Fixes minor spelling mistakes (e.g., السلحفات البحري -> أكل السلحفاة البحرية)
 * - Translates Malayalam/English into classical Arabic Fiqh terms
 * - Expands 2-3 classical Arabic synonyms (e.g., فروض الوضوء / فرائض الوضوء / أركان الوضوء)
 */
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

  // Fast path: standalone Arabic questions need zero extra LLM roundtrip before Qdrant search
  if (history.length === 0 && responseLanguage === 'ar') {
    return {
      primaryQuery: fallbackPrimary,
      synonymTerms: [],
      standaloneQuery: trimmed,
      correctedIntent: null,
      wasCorrectedOrAmbiguous: false,
      responseLanguage: 'ar',
    };
  }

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
      model: model || getFlashGeminiModel(),
      temperature: 0,
      maxTokens: 220,
      timeoutMs: 2_500,
      systemPrompt: `You are a classical Arabic Islamic jurisprudence (Fiqh) search query planner.
Given a user question in Malayalam, English, or Arabic (and optionally recent conversation history):
If the new question is a follow-up (e.g., "what did Nawawi say about that?", "അതിൽ...", "മുമ്പത്തെ ഉത്തരം...", "وما دليل ذلك؟"), resolve all pronouns/references using the conversation history so "standaloneQuery" is a complete, self-contained Arabic Fiqh search query.
Return ONLY valid JSON (no markdown fences) with this exact shape:
{
  "standaloneQuery": "complete self-contained topic in Arabic",
  "correctedIntent": "concise corrected scholarly topic in Arabic",
  "wasCorrectedOrAmbiguous": true or false,
  "searchTerms": ["term1", "term2", "term3"]
}
Rules for searchTerms:
- 2 to 3 concise classical Arabic Fiqh terms (1-2 words each, NO book titles, NO question words, NO punctuation, NO diacritics).
- Include the primary definite noun (with ال) AND 1-2 classical Fiqh synonyms used in Shafi'i books.
- Examples:
  - "حكم اكل السلحفاة البحري" -> {"standaloneQuery":"حكم أكل السلحفاة البحرية","correctedIntent":"حكم أكل السلحفاة البحرية","wasCorrectedOrAmbiguous":true,"searchTerms":["السلحفاة","حيوان البحر","الضفدع والسلحفاة"]}
  - "കടലാമ തിന്നുന്നതിന്റെ വിധി" -> {"standaloneQuery":"حكم أكل السلحفاة البحرية","correctedIntent":"حكم أكل السلحفاة البحرية","wasCorrectedOrAmbiguous":false,"searchTerms":["السلحفاة","حيوان البحر"]}
  - "വുളൂഇന്റെ ഫർളുകൾ എന്തെല്ലാം?" -> {"standaloneQuery":"فروض الوضوء","correctedIntent":"فروض الوضوء","wasCorrectedOrAmbiguous":false,"searchTerms":["فروض الوضوء","فرائض الوضوء","أركان الوضوء"]}`,
      messages: [{ role: 'user', content: expanderInput }],
    });

    const jsonMatch = result.text.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]) as {
        standaloneQuery?: string;
        correctedIntent?: string;
        wasCorrectedOrAmbiguous?: boolean;
        searchTerms?: unknown[];
      };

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
          responseLanguage,
        };
      }
    }
  } catch {
    // Instant deterministic fallback
  }

  return {
    primaryQuery: fallbackPrimary,
    synonymTerms: [],
    standaloneQuery: fallbackPrimary,
    correctedIntent: null,
    wasCorrectedOrAmbiguous: false,
    responseLanguage,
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
    original_arabic_passage: cleanShamelaPlainText(row.original_text).slice(0, 2200),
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

/**
 * Scores a retrieved passage for scholarly relevance (phrase match, TOC chapter match,
 * mentioned book boost, term proximity, and keyword density).
 */
function scorePassageRelevance(
  row: RawHybridRow,
  normalizedQuery: string,
  queryTokens: string[],
  mentionedBookTitle: string | null,
  fromTocMatch: boolean
): number {
  const normText = normalizeArabicForSearch(cleanShamelaPlainText(row.original_text));
  let score = 0;

  // 1. Exact phrase match in passage
  if (normalizedQuery.length >= 3 && normText.includes(normalizedQuery)) {
    score += 120;
  }

  // 2. Came directly from a matching TOC chapter (e.g., [باب الوضوء] or [فرائض الوضوء])
  if (fromTocMatch) {
    score += 90;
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

async function queryLibraryPassages(
  supabase: SupabaseClient,
  searchQuery: string,
  options: {
    originalQuestion: string;
    semanticQuery?: string;
    synonymTerms?: string[];
    categoryIds?: string[];
    bookIds?: string[];
    limit: number;
  }
): Promise<RawHybridRow[]> {
  const normalizedQuery = normalizeArabicForSearch(searchQuery).trim();
  const queryTokens = normalizedQuery
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !ARABIC_STOPWORDS.has(t));
  const mentionedBookTitle = detectMentionedBookHint(options.originalQuestion);
  const candidateLimit = Math.max(options.limit * 6, 80);

  // Track candidates + whether they came from TOC chapter match or Qdrant semantic vector match
  const candidateMap = new Map<
    string,
    { row: RawHybridRow; fromToc: boolean; semanticScore: number }
  >();

  const addCandidates = (
    rows: RawHybridRow[],
    fromToc = false,
    semanticScores?: Map<string, number>
  ) => {
    for (const r of rows) {
      if (!r.text_block_id) continue;
      const semScore = semanticScores?.get(r.text_block_id) ?? 0;
      const existing = candidateMap.get(r.text_block_id);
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
  const extraSynonyms = (options.synonymTerms || [])
    .map((s) => normalizeArabicForSearch(s).trim())
    .filter((s) => s.length >= 2 && s !== normalizedQuery)
    .slice(0, 2);

  let qdrantResolvedCount = 0;

  // Optional Qdrant Cloud Semantic Meaning Search (runs in parallel with Wave 1, 0 MB in Supabase!)
  const runQdrantSemanticSearch = async (): Promise<void> => {
    if (!isQdrantConfigured()) return;
    try {
      const emb = await embedSearchQuery(options.semanticQuery || options.originalQuestion);
      if (!emb.vector || emb.vector.length === 0) return;

      const hits = await searchQdrantVectors(emb.vector, {
        bookIds: options.bookIds,
        categoryIds: options.categoryIds,
        limit: options.limit,
        scoreThreshold: DEFAULT_QDRANT_SCORE_THRESHOLD,
      });
      if (hits.length === 0) return;

      const scoreMap = new Map<string, number>();
      const ids = hits.map((h) => {
        scoreMap.set(h.textBlockId, h.score);
        return h.textBlockId;
      });

      const { data: tbRows } = await supabase
        .from('text_blocks')
        .select(
          'id, book_id, volume_number, page_number, original_text, books!inner(id, slug, title_ar, category_id, publication_status, source_metadata)'
        )
        .eq('books.publication_status', 'published')
        .in('id', ids);

      const mapped: RawHybridRow[] = (Array.isArray(tbRows) ? tbRows : []).map((row) => {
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

      // Hydrate any Qdrant hits whose text_blocks were moved to HuggingFace compressed volumes (.json.gz)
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
            const key = `${v.book_id}:${Number(v.volume_number) || 1}`;
            volMap.set(key, {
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

      qdrantResolvedCount = mapped.length;
      if (mapped.length > 0) {
        addCandidates(mapped, false, scoreMap);
      }
    } catch {
      // Non-blocking semantic boost
    }
  };

  // WAVE 1 (Low-concurrency, max 4 Supabase queries + parallel Qdrant vector search):
  // TOC lookup + Qdrant semantic search + primary query + top 3 prefix variants
  const wave1Variants = prefixVariants.slice(0, 3);
  const [, , keywordHits, ...wave1VariantHits] = await Promise.all([
    runTocLookup(),
    runQdrantSemanticSearch(),
    runDirectTableSearch(searchQuery, 'websearch', Math.min(30, candidateLimit)),
    ...wave1Variants.map((variant) =>
      runDirectTableSearch(variant, 'websearch', Math.min(25, candidateLimit), true)
    ),
  ]);

  addCandidates(keywordHits, false);
  for (const hits of wave1VariantHits) {
    addCandidates(hits, false);
  }

  // WAVE 2 (Fallback ONLY if Wave 1 returned fewer than 4 candidates and Qdrant had 0 hits):
  if (candidateMap.size < 4 && qdrantResolvedCount < 4) {
    const wave2Terms = [...prefixVariants.slice(2), ...extraSynonyms].slice(0, 2);
    if (wave2Terms.length > 0) {
      const wave2Hits = await Promise.all(
        wave2Terms.map((term) =>
          runDirectTableSearch(term, 'websearch', Math.min(20, candidateLimit), true)
        )
      );
      for (const hits of wave2Hits) {
        addCandidates(hits, false);
      }
    }
  }

  // WAVE 3 (Zero-DB-Bloat HuggingFace Compressed Volume Search):
  // When Supabase text_blocks is empty (0 rows) or the selected books live purely on HuggingFace (.json.gz),
  // search directly inside the compressed volumes in RAM with a 6.5s safety time budget!
  if (candidateMap.size < 4 && qdrantResolvedCount < 4) {
    try {
      let volQuery = supabase
        .from('volumes')
        .select(
          'book_id, volume_number, volume_label, storage_path, books!inner(id, slug, title_ar, category_id, publication_status, source_metadata)'
        )
        .eq('books.publication_status', 'published')
        .not('storage_path', 'is', null)
        .order('volume_number', { ascending: true });

      if (options.bookIds?.length) {
        volQuery = volQuery.in('book_id', options.bookIds.slice(0, 10)).limit(60);
      } else if (options.categoryIds?.length) {
        volQuery = volQuery.in('books.category_id', options.categoryIds).limit(45);
      } else {
        // Default "All Books" scope: prioritize core Shafi'i classics so search stays ultra-fast
        volQuery = volQuery
          .in('books.slug', [
            'shamela-9059',
            'shamela-11444',
            'shamela-3565',
            'shamela-2186',
            'shamela-21603',
            'shamela-11327',
          ])
          .limit(40);
      }

      const { data: volRows } = await volQuery;
      if (Array.isArray(volRows) && volRows.length > 0) {
        const shortsByBook = new Map<string, Record<string, string> | null>();
        const descriptors: CompressedVolumeDescriptor[] = [];

        for (const v of volRows) {
          const sp = v.storage_path as string | null;
          if (!sp) continue;
          const bookObj = Array.isArray(v.books) ? v.books[0] : v.books;
          const slug = (bookObj?.slug as string) || '';
          const titleAr = (bookObj?.title_ar as string) || '';
          if (!slug) continue;

          const meta = bookObj?.source_metadata as { shorts?: Record<string, string> } | null | undefined;
          shortsByBook.set(v.book_id as string, meta?.shorts ?? null);

          descriptors.push({
            book_id: v.book_id as string,
            book_slug: slug,
            book_title_ar: titleAr,
            volume_number: Number(v.volume_number) || 1,
            volume_label: (v.volume_label as string | null) ?? null,
            storage_path: sp,
          });
        }

        // Prioritize any explicitly mentioned book first
        if (mentionedBookTitle) {
          descriptors.sort((a, b) => {
            const aHit = a.book_title_ar.includes(mentionedBookTitle) ? 1 : 0;
            const bHit = b.book_title_ar.includes(mentionedBookTitle) ? 1 : 0;
            return bHit - aHit;
          });
        }

        // Combine primary query tokens + synonym tokens for high recall (e.g. الحمار + الحمر)
        const synTokens = extraSynonyms.flatMap((s) =>
          s.split(/\s+/).filter((t) => t.length >= 2 && !ARABIC_STOPWORDS.has(t))
        );
        const combinedTokens = Array.from(new Set([...queryTokens, ...synTokens])).slice(0, 6);

        const gzHits = await searchCompressedVolumes(
          descriptors,
          normalizedQuery,
          combinedTokens,
          {
            maxResults: Math.max(options.limit * 2, 24),
            timeBudgetMs: 4500,
            concurrency: 6,
          }
        );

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
            section_title_ar: null,
            original_text: h.original_text,
            book_shorts: shortsByBook.get(h.book_id) ?? null,
          })),
          false
        );
      }
    } catch {
      // Non-blocking fallback
    }
  }

  // Only invoke slower embedding + hybrid_search RPC if fast GIN FTS & compressed search returned fewer than 4 candidates
  if (candidateMap.size < 4 && qdrantResolvedCount < 4) {
    let queryVector: string | null = null;
    let embeddingModel = 'gemini-embedding-001';
    try {
      const emb = await embedSearchQuery(searchQuery);
      embeddingModel = emb.model;
      if (emb.vector) {
        queryVector = `[${emb.vector.join(',')}]`;
      }
    } catch {
      queryVector = null;
    }

    const { data: rpcData, error: rpcError } = await supabase.rpc('hybrid_search', {
      p_query: searchQuery,
      p_query_embedding: queryVector,
      p_mode: queryVector ? 'hybrid' : 'keyword',
      p_match_diacritics: false,
      p_category_ids: options.categoryIds?.length ? options.categoryIds : null,
      p_author_ids: null,
      p_madhhabs: null,
      p_book_ids: options.bookIds?.length ? options.bookIds : null,
      p_volume_number: null,
      p_printed_page_from: null,
      p_printed_page_to: null,
      p_embedding_model: embeddingModel,
      p_limit: candidateLimit,
      p_offset: 0,
    });

    if (!rpcError && Array.isArray(rpcData) && rpcData.length > 0) {
      addCandidates(rpcData as RawHybridRow[], false);
    }
  }

  // STEP C: Re-rank deterministically (Keyword + TOC + Qdrant Semantic Meaning boost)
  const ranked = Array.from(candidateMap.values())
    .map((entry) => ({
      row: entry.row,
      score:
        scorePassageRelevance(
          entry.row,
          normalizedQuery,
          queryTokens,
          mentionedBookTitle,
          entry.fromToc
        ) + (entry.semanticScore > 0 ? Math.round(entry.semanticScore * 140) : 0),
    }))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const bookCmp = a.row.book_id.localeCompare(b.row.book_id);
      if (bookCmp !== 0) return bookCmp;
      if (a.row.page_number !== b.row.page_number) return a.row.page_number - b.row.page_number;
      return a.row.text_block_id.localeCompare(b.row.text_block_id);
    });

  return selectBalancedBookPassages(ranked, options.limit);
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
      if (normAuthor.length >= 5 && normQ.includes(normAuthor)) {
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
    const alias = DISCIPLINE_ALIASES.find((d) => d.slug === cat.slug);
    const matched =
      (normCat.length >= 4 && normQ.includes(normCat)) ||
      (alias ? alias.terms.some((t) => lowerQ.includes(t) || normQ.includes(normalizeArabicForSearch(t))) : false);
    if (matched) {
      categoryIdSet.add(cat.id);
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
  maxOutputTokens: number;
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

  // 1 & 2. Run query expansion and intent detection in parallel
  let categoryIds = options.scope === 'category' ? options.categoryIds : undefined;
  let bookIds =
    options.scope === 'selected_books' || options.scope === 'book'
      ? (options.bookIds || []).filter(Boolean)
      : undefined;

  const needsIntentDetection =
    (!bookIds || bookIds.length === 0) && (!categoryIds || categoryIds.length === 0);

  const [expanded, intent] = await Promise.all([
    expandScholarlyQuery(options.question, recentHistory, 'gemini', getFlashGeminiModel()),
    needsIntentDetection
      ? detectQueryIntentFilters(options.question)
      : Promise.resolve({ detectedBookIds: [] as string[], detectedCategoryIds: [] as string[] }),
  ]);

  const searchTermsUsed = [expanded.primaryQuery, ...expanded.synonymTerms].join(' • ');

  if (needsIntentDetection) {
    if (intent.detectedBookIds.length > 0) {
      bookIds = intent.detectedBookIds;
    }
    if (intent.detectedCategoryIds.length > 0) {
      categoryIds = intent.detectedCategoryIds;
    }
  }

  const passageLimit = DEFAULT_QDRANT_LIMIT; // Top 12 most relevant chunks
  const maxCharsPerPassage = 12000;
  const maxOutputTokens = 4096;

  const rawRows = await queryLibraryPassages(options.supabase, expanded.primaryQuery, {
    originalQuestion: options.question,
    semanticQuery: expanded.standaloneQuery,
    synonymTerms: expanded.synonymTerms,
    categoryIds,
    bookIds,
    limit: passageLimit,
  });

  // Deduplicate by text_block_id while preserving relevance order
  const seen = new Set<string>();
  const citations: RagCitation[] = [];
  for (const row of rawRows) {
    if (!row.text_block_id || seen.has(row.text_block_id)) continue;
    seen.add(row.text_block_id);
    citations.push(mapRowToCitation(row));
  }

  // 3. Build grounded prompt with recent history & explicit language matching
  const promptQueryTokens = normalizeArabicForSearch(expanded.primaryQuery)
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !ARABIC_STOPWORDS.has(t));
  const evidenceBlock = buildEvidenceContext(citations, maxCharsPerPassage, promptQueryTokens);
  const langLabel =
    expanded.responseLanguage === 'ar'
      ? 'Arabic'
      : expanded.responseLanguage === 'ml'
        ? 'Malayalam'
        : 'English';

  const selectedBookCount = bookIds?.length || new Set(citations.map((c) => c.book_id)).size;
  const bookAttributionHint =
    selectedBookCount <= 1
      ? 'Only 1 book is selected: cite the book, volume, and page cleanly (and explicitly name any Hashiyah such as [حاشية الشرواني] or [حاشية ابن قاسم العبادي] when citing from a Hashiyah).'
      : `Multiple books (${selectedBookCount}) are selected: explicitly attribute each ruling/view to its respective author and book.`;

  const followUpContextNote =
    recentHistory.length > 0
      ? `\n<CONVERSATION_CONTEXT>\nThis is a follow-up turn in an ongoing conversation. Connect your answer directly to the earlier messages in the conversation history (even if generated by another Gemini model), while strictly adhering to the excerpts in <SOURCES> and the verified citations already established.\n</CONVERSATION_CONTEXT>\n`
      : '';

  const clarificationInstruction =
    expanded.wasCorrectedOrAmbiguous && expanded.correctedIntent
      ? `\n<QUERY_CLARIFICATION>\nThe user's question had a minor spelling/wording variation and was understood as: "${expanded.correctedIntent}".\nBriefly confirm the topic in ${langLabel} and immediately provide the full grounded response.\n</QUERY_CLARIFICATION>\n`
      : '';

  const userPromptWithSources =
    citations.length > 0
      ? `<SOURCES>\n${evidenceBlock}\n</SOURCES>${followUpContextNote}${clarificationInstruction}\n<USER_QUESTION>\n${options.question.trim()}\n</USER_QUESTION>\n\nRespond strictly in **${langLabel}** (matching the user's question language). ${bookAttributionHint} Thoroughly examine BOTH the main texts ([المتن / الشرح]) AND all labeled Hashiyahs across <SOURCES>, and extract only the minimal verbatim Arabic phrase («العبارة الدقيقة») with exact square-bracket citations.`
      : `<SOURCES>\n(No new matching passages were found in the selected Funun AI library books for search terms: "${searchTermsUsed}".)\n</SOURCES>${followUpContextNote}${clarificationInstruction}\n<USER_QUESTION>\n${options.question.trim()}\n</USER_QUESTION>\n\nRespond strictly in **${langLabel}**. If this is a follow-up request analyzing or summarizing the previous conversation turn, answer directly using the verified facts from the previous assistant message. Otherwise, clearly inform the user in ${langLabel} that no matching passages were found in the selected books, and suggest refined Arabic search terms.`;

  const messages: ChatTurn[] = [
    ...recentHistory,
    { role: 'user', content: userPromptWithSources },
  ];

  // 4. Return prepared prompt or run completion / stream
  const systemPrompt = buildScholarlySystemPrompt(responseLength);
  return {
    targetModel,
    citations,
    searchTermsUsed,
    systemPrompt,
    messages,
    maxOutputTokens,
  };
}

export async function runScholarlyRag(
  options: RunScholarlyRagOptions
): Promise<RunScholarlyRagResult> {
  const prepared = await prepareScholarlyRagPrompt(options);
  const completion = await generateCompletion({
    provider: 'gemini',
    model: prepared.targetModel,
    systemPrompt: prepared.systemPrompt,
    messages: prepared.messages,
    temperature: 0.0,
    maxTokens: prepared.maxOutputTokens,
  });

  return {
    answer: completion.text,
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
  stream: AsyncGenerator<{ delta: string; model: string }>;
}> {
  const prepared = await prepareScholarlyRagPrompt(options);
  const stream = generateCompletionStream({
    provider: 'gemini',
    model: prepared.targetModel,
    systemPrompt: prepared.systemPrompt,
    messages: prepared.messages,
    temperature: 0.0,
    maxTokens: prepared.maxOutputTokens,
  });

  return {
    citations: prepared.citations,
    searchTermsUsed: prepared.searchTermsUsed,
    targetModel: prepared.targetModel,
    stream,
  };
}
