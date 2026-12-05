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
    original_arabic_passage: cleanShamelaPlainText(row.original_text).slice(0, 2200),
    readerUrl: `/read/${row.book_slug}/${row.page_number}#tb-${row.text_block_id}`,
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

  // 4. Token frequency + proximity check
  const positions: number[] = [];
  for (const tok of queryTokens) {
    if (tok.length < 2) continue;
    const firstIdx = normText.indexOf(tok);
    if (firstIdx !== -1) {
      positions.push(firstIdx);
      // Count occurrences (capped at 6 per token)
      let count = 0;
      let cursor = firstIdx;
      while (cursor !== -1 && count < 6) {
        count += 1;
        cursor = normText.indexOf(tok, cursor + tok.length);
      }
      score += count * 8;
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

  return score;
}

async function queryLibraryPassages(
  supabase: SupabaseClient,
  searchQuery: string,
  options: {
    originalQuestion: string;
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
  const candidateLimit = Math.max(options.limit * 3, 36);

  // Track candidates + whether they came from TOC chapter match
  const candidateMap = new Map<string, { row: RawHybridRow; fromToc: boolean }>();

  const addCandidates = (rows: RawHybridRow[], fromToc = false) => {
    for (const r of rows) {
      if (!r.text_block_id) continue;
      const existing = candidateMap.get(r.text_block_id);
      if (!existing) {
        candidateMap.set(r.text_block_id, { row: r, fromToc });
      } else if (fromToc && !existing.fromToc) {
        existing.fromToc = true;
        if (r.section_title_ar && !existing.row.section_title_ar) {
          existing.row.section_title_ar = r.section_title_ar;
        }
      }
    }
  };

  // STEP A: TOC Chapter Lookup (book_sections) — finds exact chapters like [باب الوضوء] / [فرائض الوضوء]
  const topicToken =
    queryTokens.length > 0
      ? [...queryTokens].sort((a, b) => b.length - a.length)[0]
      : normalizedQuery;

  if (topicToken && topicToken.length >= 3) {
    try {
      let secQuery = supabase
        .from('book_sections')
        .select('book_id, title_ar, start_page_number, books!inner(id, slug, title_ar, category_id, publication_status)')
        .eq('books.publication_status', 'published')
        .ilike('title_ar', `%${topicToken}%`)
        .limit(8);

      if (options.bookIds?.length) secQuery = secQuery.in('book_id', options.bookIds);
      if (options.categoryIds?.length) secQuery = secQuery.in('books.category_id', options.categoryIds);

      const { data: secRows } = await secQuery;
      if (Array.isArray(secRows) && secRows.length > 0) {
        // Prioritize mentioned book sections first, then fetch the opening 5 pages of top 3 matching chapters
        const sortedSecs = [...secRows].sort((a, b) => {
          const aBook = Array.isArray(a.books) ? a.books[0] : a.books;
          const bBook = Array.isArray(b.books) ? b.books[0] : b.books;
          const aBoost = mentionedBookTitle && (aBook?.title_ar || '').includes(mentionedBookTitle) ? 2 : 0;
          const bBoost = mentionedBookTitle && (bBook?.title_ar || '').includes(mentionedBookTitle) ? 2 : 0;
          const aFull = queryTokens.every((t) => normalizeArabicForSearch(a.title_ar || '').includes(t)) ? 1 : 0;
          const bFull = queryTokens.every((t) => normalizeArabicForSearch(b.title_ar || '').includes(t)) ? 1 : 0;
          return bBoost + bFull - (aBoost + aFull);
        });

        await Promise.all(
          sortedSecs.slice(0, 3).map(async (sec) => {
            const bookObj = Array.isArray(sec.books) ? sec.books[0] : sec.books;
            const startPage = Number(sec.start_page_number) || 1;
            const { data: chapterBlocks } = await supabase
              .from('text_blocks')
              .select('id, book_id, volume_number, page_number, original_text')
              .eq('book_id', sec.book_id)
              .gte('page_number', startPage)
              .lte('page_number', startPage + 6)
              .order('page_number', { ascending: true })
              .limit(7);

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
  }

  // STEP B: Direct GIN FTS (Exact Phrase first, then Websearch)
  const runDirectTableSearch = async (
    q: string,
    ftsType: 'phrase' | 'websearch',
    limitCount: number
  ): Promise<RawHybridRow[]> => {
    const normalized = normalizeArabicForSearch(q).trim();
    if (normalized.length < 2) return [];

    let query = supabase
      .from('text_blocks')
      .select(
        'id, book_id, volume_number, page_number, original_text, books!inner(id, slug, title_ar, category_id, publication_status)'
      )
      .eq('books.publication_status', 'published')
      .textSearch('search_vector', normalized, { type: ftsType, config: 'simple' })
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

  // Attempt hybrid_search RPC first; fall back seamlessly to direct GIN FTS if permission is missing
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
  } else {
    // Run exact phrase search + websearch in parallel for high precision & recall
    const [phraseHits, keywordHits] = await Promise.all([
      runDirectTableSearch(searchQuery, 'phrase', Math.min(20, candidateLimit)),
      runDirectTableSearch(searchQuery, 'websearch', candidateLimit),
    ]);
    addCandidates(phraseHits, false);
    addCandidates(keywordHits, false);
  }

  // Fallback to topic token & prefix-stripped normalized_text substring search if fewer than 4 candidates
  const stripArabicPrefix = (tok: string): string => {
    const cleaned = tok.replace(/^(وال|بال|كال|فال|ال|لل)/, '');
    return cleaned.length >= 3 ? cleaned : tok;
  };

  const runNormalizedIlikeSearch = async (
    stem: string,
    limitCount: number
  ): Promise<RawHybridRow[]> => {
    const cleanStem = stem.trim();
    if (cleanStem.length < 3) return [];

    let query = supabase
      .from('text_blocks')
      .select(
        'id, book_id, volume_number, page_number, original_text, books!inner(id, slug, title_ar, category_id, publication_status)'
      )
      .eq('books.publication_status', 'published')
      .ilike('normalized_text', `%${cleanStem}%`)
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

  if (candidateMap.size < 4 && topicToken) {
    const topicStem = stripArabicPrefix(topicToken);
    const [ftsFallback, ilikeFallback] = await Promise.all([
      topicToken !== normalizedQuery
        ? runDirectTableSearch(topicToken, 'websearch', 20)
        : Promise.resolve([]),
      runNormalizedIlikeSearch(topicStem, 24),
    ]);
    addCandidates(ftsFallback, false);
    addCandidates(ilikeFallback, false);

    // If still empty and original question has another distinctive Arabic noun, try its stem
    if (candidateMap.size === 0) {
      const origTokens = normalizeArabicForSearch(options.originalQuestion)
        .split(/\s+/)
        .map((t) => stripArabicPrefix(t.trim()))
        .filter((t) => t.length >= 3 && !ARABIC_STOPWORDS.has(t) && t !== topicStem)
        .sort((a, b) => b.length - a.length);

      if (origTokens[0]) {
        const secondaryHits = await runNormalizedIlikeSearch(origTokens[0], 20);
        addCandidates(secondaryHits, false);
      }
    }
  }

  // STEP C: Re-rank all candidates by scholarly relevance score
  const ranked = Array.from(candidateMap.values())
    .map((entry) => ({
      row: entry.row,
      score: scorePassageRelevance(
        entry.row,
        normalizedQuery,
        queryTokens,
        mentionedBookTitle,
        entry.fromToc
      ),
    }))
    .sort((a, b) => b.score - a.score);

  return ranked.slice(0, options.limit).map((r) => r.row);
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
    originalQuestion: options.question,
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
