// ============================================================================
// FUNUN AI (فنون AI) — Shared Zero-Hallucination Scholarly RAG Engine
// Used identically across Gemini, ChatGPT, and Claude.
// Strictly grounded in verified passages from public.text_blocks (RLS-enforced).
// ============================================================================

import type { SupabaseClient } from '@supabase/supabase-js';
import { normalizeArabicForSearch } from '@/lib/arabic/normalize';
import { cleanShamelaPlainText } from '@/lib/arabic/shamelaMarkup';
import { embedSearchQuery } from '@/lib/search/embed';
import {
  generateCompletion,
  type ChatTurn,
} from '@/lib/ai/providers';
import type { AIProviderKey, ScholarlyCitation } from '@/types/database';

export interface RagCitation extends ScholarlyCitation {
  book_slug: string;
  printed_page_number: number | null;
  volume_label: string | null;
  section_title_ar: string | null;
  readerUrl: string;
}

export interface RunScholarlyRagOptions {
  supabase: SupabaseClient;
  question: string;
  provider: AIProviderKey;
  model?: string;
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
export function preparePassageForPrompt(rawOriginalText: string, maxChars: number): string {
  const cleaned = cleanShamelaPlainText(rawOriginalText);
  if (cleaned.length <= maxChars) return cleaned;
  return `${cleaned.slice(0, maxChars).trimEnd()}…`;
}

/**
 * Formats retrieved citations into a structured scholarly reference block for the LLM.
 */
export function buildEvidenceContext(citations: RagCitation[], maxCharsPerPassage: number): string {
  if (citations.length === 0) return '';

  return citations
    .map((c, idx) => {
      const refNum = idx + 1;
      const volStr = c.volume_label ? `${c.volume_label} (ج ${c.volume_number})` : `ج ${c.volume_number}`;
      const pageStr = c.printed_page_number
        ? `ص ${c.printed_page_number} (ترقيم النظام: ${c.page_number})`
        : `ص ${c.page_number}`;
      const sectionStr = c.section_title_ar ? ` | الباب: ${c.section_title_ar}` : '';
      const authorStr = c.author_name_ar ? ` — ${c.author_name_ar}` : '';
      const snippet = preparePassageForPrompt(c.original_arabic_passage, maxCharsPerPassage);

      return `[${refNum}] الكتاب: ${c.book_title_ar}${authorStr} | ${volStr} | ${pageStr}${sectionStr}\nالنص:\n${snippet}`;
    })
    .join('\n\n---\n\n');
}

const SCHOLARLY_SYSTEM_PROMPT = `You are Funun AI (فنون AI), a rigorous Islamic scholarly research assistant specializing in classical Arabic Islamic texts (Fiqh, Hadith, Tafsir, Usul, Aqidah).

STRICT SCHOLARLY RULES (NEVER VIOLATE):
1. ZERO HALLUCINATION: Answer ONLY using the verified Arabic source passages provided in the <SOURCES> block. NEVER invent book titles, author names, volume numbers, page numbers, quotations, or rulings that are not explicitly present in <SOURCES>.
2. LANGUAGE MATCHING: Respond in the SAME language as the user's question (Malayalam, Arabic, or English). Keep direct quotations from the classical books in their exact original Arabic text.
3. CLEAR SEPARATION: Structure your response clearly into:
   - **Direct Answer & Scholarly Explanation** (in the user's language) with inline source markers like [1], [2] referencing the exact numbered passages in <SOURCES>.
   - **Differences of Opinion (اختلاف الأقوال / الحواشي)** whenever the provided sources (such as Tuhfat al-Muhtaj vs. Hashiyat al-Shirwani / Ibn Qasim / Mughni / Nihayat / al-Majmu') mention differing views or qualifications.
   - **Source Notes**: Never fabricate any citation not in <SOURCES>.
4. HONEST ABSTENTION: If <SOURCES> is empty or does not contain sufficient evidence to answer the user's question, clearly and honestly state that the currently available books in the Funun AI library do not contain sufficient evidence on this exact point, and suggest specific Arabic search terms the user can try.
5. RESPECTFUL, ACADEMIC TONE: Maintain a neutral, precise, scholarly tone appropriate for Islamic jurisprudence and classical heritage research.`;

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
  return tokens.slice(0, 3).join(' ');
}

/**
 * Extracts 2-3 concise classical Arabic scholarly search terms from ANY question
 * (Malayalam, English, OR full Arabic sentences like "ما فروض الوضوء في تحفة المحتاج؟")
 * so PostgreSQL Full-Text Search (AND-based) finds exact relevant classical passages.
 */
async function extractArabicSearchTerms(
  question: string,
  provider: AIProviderKey,
  model?: string
): Promise<string> {
  const trimmed = question.trim();
  const wordCount = trimmed.split(/\s+/).filter(Boolean).length;

  // Short 1-2 word Arabic query with no question mark can be used directly
  if (hasArabicText(trimmed) && wordCount <= 2 && !/[؟?]/.test(trimmed)) {
    return trimmed;
  }

  try {
    const result = await generateCompletion({
      provider,
      model,
      temperature: 0,
      maxTokens: 50,
      timeoutMs: 15_000,
      systemPrompt:
        'You extract ONLY 2 concise classical Arabic Fiqh/Islamic content keywords for database full-text search from the user question (whether the question is in Arabic, Malayalam, or English). NEVER include book titles (like تحفة المحتاج, مغني المحتاج), NEVER include question words (ما, هل, كيف), NEVER include prepositions (في, على), NEVER include diacritics or punctuation. Output ONLY 2 space-separated Arabic content words as they appear inside classical Fiqh books. Examples: "ما فروض الوضوء في تحفة المحتاج؟" -> "فروض الوضوء". "ശാഫിഈ മദ്ഹബിൽ വുളൂഇന്റെ ഫർളുകൾ എന്തെല്ലാം?" -> "فروض الوضوء". "شروط صحة الصلاة في مغني المحتاج" -> "شروط الصلاة".',
      messages: [{ role: 'user', content: trimmed }],
    });

    const extracted = result.text
      .replace(/["'«».,:;؟?!\n\r]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (hasArabicText(extracted)) {
      const cleaned = stripArabicQuestionNoise(extracted);
      return cleaned || extracted.split(/\s+/).slice(0, 3).join(' ');
    }
  } catch {
    // Fall back to deterministic noise stripping below
  }

  if (hasArabicText(trimmed)) {
    const cleaned = stripArabicQuestionNoise(trimmed);
    if (cleaned) return cleaned;
  }

  return trimmed;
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
    original_arabic_passage: cleanShamelaPlainText(row.original_text).slice(0, 900),
    readerUrl: `/read/${row.book_slug}/${row.page_number}#tb-${row.text_block_id}`,
  };
}

async function queryLibraryPassages(
  supabase: SupabaseClient,
  searchQuery: string,
  options: {
    categoryIds?: string[];
    bookIds?: string[];
    limit: number;
  }
): Promise<RawHybridRow[]> {
  // Attempt embedding for hybrid RRF; gracefully falls back to FTS keyword mode when embeddings are empty or unconfigured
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

  const runDirectTableSearch = async (q: string): Promise<RawHybridRow[]> => {
    const normalized = normalizeArabicForSearch(q).trim();
    if (normalized.length < 2) return [];

    let query = supabase
      .from('text_blocks')
      .select(
        'id, book_id, volume_number, page_number, original_text, books!inner(id, slug, title_ar, category_id, publication_status)'
      )
      .eq('books.publication_status', 'published')
      .textSearch('search_vector', normalized, { type: 'websearch', config: 'simple' })
      .limit(options.limit);

    if (options.bookIds?.length) {
      query = query.in('book_id', options.bookIds);
    }
    if (options.categoryIds?.length) {
      query = query.in('books.category_id', options.categoryIds);
    }

    const { data, error } = await query;
    if (error || !Array.isArray(data)) return [];

    return data.map((row) => {
      const bookObj = Array.isArray(row.books) ? row.books[0] : row.books;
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
      };
    });
  };

  const runRpc = async (q: string): Promise<RawHybridRow[]> => {
    const { data, error } = await supabase.rpc('hybrid_search', {
      p_query: q,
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
      p_limit: options.limit,
      p_offset: 0,
    });
    if (error) {
      // Automatically fall back to direct GIN FTS on text_blocks if RPC permission is missing
      return runDirectTableSearch(q);
    }
    if (!Array.isArray(data)) return [];
    return data as RawHybridRow[];
  };

  let rows = await runRpc(searchQuery);

  // If a multi-word Arabic phrase returns too few hits (e.g., classical Fiqh writes "الوضوء ... وفروضه"),
  // fall back to shorter 2-word and single-keyword queries so relevant passages are still retrieved.
  if (rows.length < 2) {
    const tokens = searchQuery
      .split(/\s+/)
      .map((t) => t.trim())
      .filter((t) => t.length >= 2 && !ARABIC_STOPWORDS.has(t));

    if (tokens.length > 2) {
      const twoWord = await runRpc(tokens.slice(0, 2).join(' '));
      rows = [...rows, ...twoWord];
    }

    if (rows.length < 2 && tokens.length >= 1) {
      // Prefer the last / longest noun (usually the main topic like الوضوء, الصلاة, الزكاة)
      const topicToken = [...tokens].sort((a, b) => b.length - a.length)[0];
      const singleHits = await runRpc(topicToken);
      rows = [...rows, ...singleHits];
    }
  }

  return rows.slice(0, options.limit);
}

/**
 * Executes the shared Funun AI Scholarly RAG Pipeline across Gemini, ChatGPT, or Claude.
 */
export async function runScholarlyRag(
  options: RunScholarlyRagOptions
): Promise<RunScholarlyRagResult> {
  const isAdmin = Boolean(options.isAdmin);

  // Admins enjoy expanded scholarly context & higher token budgets with zero artificial caps;
  // regular users receive optimized context trimming to protect shared API quotas.
  const passageLimit = isAdmin ? 14 : 8;
  const maxCharsPerPassage = isAdmin ? 3200 : 1600;
  const maxOutputTokens = isAdmin ? 4096 : 2048;

  // 1. Convert non-Arabic questions to concise classical Arabic search terms
  const searchTermsUsed = await extractArabicSearchTerms(
    options.question,
    options.provider,
    options.model
  );

  // 2. Retrieve verified passages from published books under caller's RLS
  const categoryIds = options.scope === 'category' ? options.categoryIds : undefined;
  const bookIds =
    options.scope === 'selected_books' || options.scope === 'book'
      ? options.bookIds
      : undefined;

  const rawRows = await queryLibraryPassages(options.supabase, searchTermsUsed, {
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

  // 3. Build grounded prompt with recent history (last 6 turns)
  const evidenceBlock = buildEvidenceContext(citations, maxCharsPerPassage);
  const recentHistory = (options.history || []).slice(-6);

  const userPromptWithSources =
    citations.length > 0
      ? `<SOURCES>\n${evidenceBlock}\n</SOURCES>\n\n<USER_QUESTION>\n${options.question.trim()}\n</USER_QUESTION>\n\nAnswer the user's question strictly from <SOURCES> using inline markers [1], [2], etc. Do not invent any citation.`
      : `<SOURCES>\n(No matching passages were found in the selected Funun AI library books for search terms: "${searchTermsUsed}".)\n</SOURCES>\n\n<USER_QUESTION>\n${options.question.trim()}\n</USER_QUESTION>\n\nHonesty rule: Inform the user clearly in their language that no matching passages were found in the currently available books, and suggest refined Arabic search terms.`;

  const messages: ChatTurn[] = [
    ...recentHistory,
    { role: 'user', content: userPromptWithSources },
  ];

  // 4. Generate grounded scholarly answer from selected provider
  const completion = await generateCompletion({
    provider: options.provider,
    model: options.model,
    systemPrompt: SCHOLARLY_SYSTEM_PROMPT,
    messages,
    temperature: 0.2,
    maxTokens: maxOutputTokens,
  });

  return {
    answer: completion.text,
    citations,
    searchTermsUsed,
    provider: completion.provider,
    model: completion.model,
  };
}
