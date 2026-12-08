'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Sparkles,
  Search,
  SlidersHorizontal,
  BookOpen,
  Users,
  Loader2,
  ArrowUpRight,
  ArrowUp,
  MessageSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Check,
  History as HistoryIcon,
} from 'lucide-react';
import { useUI } from '@/components/layout/UIProvider';
import { useTabState } from '@/components/layout/TabStateProvider';
import { GoldGlassModal } from '@/components/ui/GoldGlassModal';
import { GoldGlassDropdown } from '@/components/ui/GoldGlassDropdown';
import { cleanShamelaPlainText } from '@/lib/arabic/shamelaMarkup';
import type { AIProviderKey, ConversationRecord } from '@/types/database';

type MainSearchMode = 'ai' | 'text';
const RECENT_TEXT_SEARCHES_KEY = 'funun_recent_text_searches_v1';
type TextSearchScope = 'content' | 'titles' | 'authors';

interface TextSearchHit {
  text_block_id: string;
  book_id?: string;
  book_slug: string;
  book_title_ar: string;
  author_name_ar: string | null;
  edition_name_ar: string;
  volume_number: number;
  volume_label: string | null;
  page_number: number;
  printed_page_number: number | null;
  section_title_ar: string | null;
  original_text: string;
  book_total_matches?: number;
  book_hit_rank?: number;
  readerUrl: string;
}

interface BookSearchGroup {
  key: string;
  book_id: string;
  book_slug: string;
  book_title_ar: string;
  author_name_ar: string | null;
  totalMatches: number;
  hits: TextSearchHit[];
}

function GroupedBookSearchCard({
  group,
  queryForHighlight,
  activeMatchMode,
  locale,
  openExactPageLabel,
  onLoadMoreForBook,
}: {
  group: BookSearchGroup;
  queryForHighlight: string;
  activeMatchMode: 'keyword' | 'phrase';
  locale: string;
  openExactPageLabel: string;
  onLoadMoreForBook: (bookId: string, offset: number) => Promise<void>;
}) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [loadingMoreBook, setLoadingMoreBook] = useState(false);

  const safeIndex = Math.min(activeIndex, Math.max(0, group.hits.length - 1));
  const hit = group.hits[safeIndex];
  if (!hit) return null;

  const cleaned = cleanShamelaPlainText(hit.original_text);
  const snippet = extractSnippet(cleaned, queryForHighlight, activeMatchMode, 180);
  const [baseUrl, hashPart] = hit.readerUrl.split('#');
  const jumpUrl = `${baseUrl}${baseUrl.includes('?') ? '&' : '?'}q=${encodeURIComponent(
    queryForHighlight
  )}&m=${activeMatchMode}${hashPart ? `#${hashPart}` : ''}`;

  const handleStep = async (delta: number) => {
    const nextIdx = safeIndex + delta;
    if (nextIdx < 0 || nextIdx >= group.totalMatches) return;

    if (nextIdx >= group.hits.length && group.book_id && !loadingMoreBook) {
      setLoadingMoreBook(true);
      try {
        await onLoadMoreForBook(group.book_id, group.hits.length);
      } finally {
        setLoadingMoreBook(false);
      }
    }
    setActiveIndex(nextIdx);
  };

  return (
    <div className="rounded-xl border border-border bg-surface p-3.5 sm:p-4 space-y-2.5 hover:border-primary/70 transition-colors shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs border-b border-border/70 pb-2">
        <div
          dir="rtl"
          lang="ar"
          className="font-arabic font-bold text-primary-strong truncate"
        >
          {group.book_title_ar}
          {group.author_name_ar ? ` — ${group.author_name_ar}` : ''}
        </div>
        <span className="font-mono text-[11px] px-2 py-0.5 rounded-full bg-muted text-foreground shrink-0">
          {locale === 'ar'
            ? `ج ${hit.volume_label || hit.volume_number} / ص ${hit.printed_page_number ?? hit.page_number}`
            : `Vol. ${hit.volume_label || hit.volume_number} · p. ${hit.printed_page_number ?? hit.page_number}`}
        </span>
      </div>

      <p
        dir="rtl"
        lang="ar"
        className="arabic-classical text-base text-foreground leading-relaxed"
      >
        {highlightMatch(snippet, queryForHighlight, activeMatchMode)}
      </p>

      <div className="flex items-center justify-between pt-0.5 text-xs">
        <span className="text-muted-foreground font-arabic truncate">
          {hit.section_title_ar || hit.edition_name_ar}
        </span>
        <Link
          href={jumpUrl}
          className="inline-flex items-center gap-1 font-semibold text-primary-strong hover:underline shrink-0"
        >
          <span>{openExactPageLabel}</span>
          <ArrowUpRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      {group.totalMatches > 1 && (
        <div className="flex items-center justify-between pt-2.5 mt-1 border-t border-border/60">
          <button
            type="button"
            onClick={() => void handleStep(-1)}
            disabled={safeIndex === 0 || loadingMoreBook}
            aria-label="Previous match in book"
            className="w-8 h-8 rounded-lg border border-border bg-muted/40 hover:bg-primary/10 hover:border-primary/50 disabled:opacity-35 flex items-center justify-center transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-muted-foreground">
            {loadingMoreBook && <Loader2 className="w-3 h-3 animate-spin text-primary" />}
            <span>
              {safeIndex + 1} / {group.totalMatches}
            </span>
          </span>

          <button
            type="button"
            onClick={() => void handleStep(1)}
            disabled={safeIndex >= group.totalMatches - 1 || loadingMoreBook}
            aria-label="Next match in book"
            className="w-8 h-8 rounded-lg border border-border bg-muted/40 hover:bg-primary/10 hover:border-primary/50 disabled:opacity-35 flex items-center justify-center transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}

interface CatalogHit {
  kind: 'book' | 'author';
  id: string;
  slug: string;
  name_ar: string;
  name_en: string;
}

const DIACRITIC_CLASS = '[\\u064B-\\u065F\\u0670\\u06D6-\\u06ED\\u0640]*';

function arabicCharToPattern(ch: string): string {
  if ('اأإآٱ'.includes(ch)) return `[اأإآٱ]${DIACRITIC_CLASS}`;
  if ('ةه'.includes(ch)) return `[ةه]${DIACRITIC_CLASS}`;
  if ('ىي'.includes(ch)) return `[ىي]${DIACRITIC_CLASS}`;
  if ('ؤو'.includes(ch)) return `[ؤو]${DIACRITIC_CLASS}`;
  if ('ئ'.includes(ch)) return `[ئىي]${DIACRITIC_CLASS}`;
  const escaped = ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return `${escaped}${DIACRITIC_CLASS}`;
}

function buildArabicHighlightRegex(term: string, matchMode: 'keyword' | 'phrase'): RegExp | null {
  const normalized = term
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .trim();
  if (normalized.length < 2) return null;

  const words = normalized.split(/\s+/).filter((w) => w.length >= 1);
  if (words.length === 0) return null;

  const wordPatterns = words.map((w) => {
    const cleanW = w.replace(/^[اأإآٱ]ل/, '');
    if (matchMode === 'keyword' && w.startsWith('ال') && cleanW.length >= 2) {
      const alPattern = Array.from('ال').map(arabicCharToPattern).join('');
      const stemPattern = Array.from(cleanW).map(arabicCharToPattern).join('');
      return `(?:${alPattern})?${stemPattern}`;
    }
    return Array.from(w).map(arabicCharToPattern).join('');
  });
  const pattern =
    matchMode === 'phrase' || wordPatterns.length === 1
      ? wordPatterns.join(`(?:\\s|${DIACRITIC_CLASS})+`)
      : wordPatterns.join('|');

  try {
    return new RegExp(`(${pattern})`, 'gi');
  } catch {
    return null;
  }
}

function extractSnippet(
  text: string,
  term: string,
  matchMode: 'keyword' | 'phrase',
  maxLen = 180
): string {
  const compact = text.replace(/─+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!compact || compact.length <= maxLen) return compact;
  const regex = buildArabicHighlightRegex(term, matchMode);
  let matchIdx = -1;
  if (regex) {
    const m = regex.exec(compact);
    if (m) matchIdx = m.index;
  }
  if (matchIdx === -1) {
    return `${compact.slice(0, maxLen).trimEnd()}…`;
  }
  const half = Math.floor(maxLen / 2);
  let start = Math.max(0, matchIdx - half);
  let end = Math.min(compact.length, start + maxLen);
  if (end === compact.length) {
    start = Math.max(0, end - maxLen);
  }
  if (start > 0) {
    const nextSpace = compact.indexOf(' ', start);
    if (nextSpace !== -1 && nextSpace - start < 25) start = nextSpace + 1;
  }
  if (end < compact.length) {
    const prevSpace = compact.lastIndexOf(' ', end);
    if (prevSpace !== -1 && end - prevSpace < 25) end = prevSpace;
  }
  const prefix = start > 0 ? '…' : '';
  const suffix = end < compact.length ? '…' : '';
  return `${prefix}${compact.slice(start, end).trim()}${suffix}`;
}

function highlightMatch(
  text: string,
  term: string,
  matchMode: 'keyword' | 'phrase' = 'keyword'
): React.ReactNode {
  const regex = buildArabicHighlightRegex(term, matchMode);
  if (!regex) return text;
  const parts = text.split(regex);
  if (parts.length <= 1) return text;
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <mark
        key={i}
        style={{ backgroundColor: '#FDE047', color: '#171717' }}
        className="rounded px-0.5 font-semibold"
      >
        {part}
      </mark>
    ) : (
      <React.Fragment key={i}>{part}</React.Fragment>
    )
  );
}

interface UnifiedSearchLandingProps {
  defaultMode?: MainSearchMode;
  conversations?: ConversationRecord[];
}

interface FilterBookOption {
  id: string;
  title_ar: string;
  title_en: string;
}

interface FilterAuthorOption {
  id: string;
  name_ar: string;
  name_en: string;
  bookIds: string[];
}

const FILTER_INITIAL_LIMIT = 6;

function UnifiedSearchInner({
  defaultMode = 'ai',
}: UnifiedSearchLandingProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { dict, locale } = useUI();
  const {
    searchState: savedSearch,
    setSearchState: setSavedSearch,
    responseLength,
    setResponseLength,
  } = useTabState();

  const urlQuery = searchParams.get('q') || '';
  const urlMode = searchParams.get('mode');
  const urlBooksParam = searchParams.get('books') || '';
  const urlBookIds = useMemo(
    () =>
      urlBooksParam
        ? urlBooksParam
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : [],
    [urlBooksParam]
  );
  const initialMode: MainSearchMode =
    urlMode === 'text'
      ? 'text'
      : urlMode === 'ai'
        ? 'ai'
        : urlQuery
          ? 'text'
          : savedSearch?.mode || defaultMode;

  const [mode, setMode] = useState<MainSearchMode>(initialMode);

  // AI Search state
  const [aiQuery, setAiQuery] = useState(
    initialMode === 'ai' ? urlQuery || savedSearch?.aiQuery || '' : savedSearch?.aiQuery || ''
  );
  const [provider, setProvider] = useState<AIProviderKey>('gemini');
  const [selectedModel, setSelectedModel] = useState<string>('gemini-4-hydrogen');
  const [aiStatusMsg, setAiStatusMsg] = useState<string | null>(null);
  const [openModal, setOpenModal] = useState<'model' | 'filter' | null>(null);

  // Books & Authors Filter Modal state
  const [filterBooks, setFilterBooks] = useState<FilterBookOption[]>([]);
  const [filterAuthors, setFilterAuthors] = useState<FilterAuthorOption[]>([]);
  const [filterLoaded, setFilterLoaded] = useState(false);
  const [selectedBookIds, setSelectedBookIds] = useState<string[]>(savedSearch?.selectedBookIds || []);
  const [selectedAuthorIds, setSelectedAuthorIds] = useState<string[]>(
    savedSearch?.selectedAuthorIds || []
  );
  const [booksOpen, setBooksOpen] = useState(true);
  const [authorsOpen, setAuthorsOpen] = useState(false);
  const [showAllBooks, setShowAllBooks] = useState(false);
  const [showAllAuthors, setShowAllAuthors] = useState(false);
  const [bookSearch, setBookSearch] = useState('');
  const [authorSearch, setAuthorSearch] = useState('');

  useEffect(() => {
    if (openModal !== 'filter' || filterLoaded) return;
    let mounted = true;
    fetch('/api/v1/research/providers')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!mounted || !data) return;
        if (Array.isArray(data.books)) setFilterBooks(data.books);
        if (Array.isArray(data.authors)) setFilterAuthors(data.authors);
        setFilterLoaded(true);
      })
      .catch(() => {
        // Non-blocking
      });
    return () => {
      mounted = false;
    };
  }, [openModal, filterLoaded]);

  const effectiveFilterBookIds = useMemo(() => {
    const idSet = new Set<string>(selectedBookIds);
    for (const authorId of selectedAuthorIds) {
      const author = filterAuthors.find((a) => a.id === authorId);
      if (author) {
        for (const bid of author.bookIds) idSet.add(bid);
      }
    }
    return Array.from(idSet);
  }, [selectedBookIds, selectedAuthorIds, filterAuthors]);

  const activeFilterCount = selectedBookIds.length + selectedAuthorIds.length;

  const filteredBooksList = useMemo(() => {
    const q = bookSearch.trim().toLowerCase();
    if (!q) return filterBooks;
    return filterBooks.filter(
      (b) => b.title_ar.toLowerCase().includes(q) || (b.title_en || '').toLowerCase().includes(q)
    );
  }, [filterBooks, bookSearch]);

  const filteredAuthorsList = useMemo(() => {
    const q = authorSearch.trim().toLowerCase();
    if (!q) return filterAuthors;
    return filterAuthors.filter(
      (a) => a.name_ar.toLowerCase().includes(q) || (a.name_en || '').toLowerCase().includes(q)
    );
  }, [filterAuthors, authorSearch]);

  const visibleBooksList =
    showAllBooks || bookSearch.trim().length > 0
      ? filteredBooksList
      : filteredBooksList.slice(0, FILTER_INITIAL_LIMIT);

  const visibleAuthorsList =
    showAllAuthors || authorSearch.trim().length > 0
      ? filteredAuthorsList
      : filteredAuthorsList.slice(0, FILTER_INITIAL_LIMIT);

  const MAX_SELECTED_BOOKS = 10;

  const modelOptions: Array<{ id: string; provider: AIProviderKey; label: string; desc: string }> = [
    {
      id: 'gemini-4-hydrogen',
      provider: 'gemini',
      label: 'Gemini 4 Hydrogen',
      desc: locale === 'ar' ? 'تحليل فقهي معمق (الافتراضي)' : 'Deep Fiqh Research (Default)',
    },
    {
      id: 'gemini-3.8-flash',
      provider: 'gemini',
      label: 'Gemini Flash',
      desc: locale === 'ar' ? 'سريع ومناسب لمتابعة المحادثة' : 'Fast & Follow-Up Chat Analysis',
    },
  ];

  const activeModelLabel =
    modelOptions.find((m) => m.id === selectedModel)?.label || 'Gemini 4 Hydrogen';

interface DisciplineOption {
  id: string;
  slug: string;
  name_ar: string;
  name_en: string;
  book_count: number;
}

  // Text Search state
  const [textQuery, setTextQuery] = useState(
    initialMode === 'text' ? urlQuery || savedSearch?.textQuery || '' : savedSearch?.textQuery || ''
  );
  const [textScopedBookIds, setTextScopedBookIds] = useState<string[]>(urlBookIds);
  const lastAutoUrlSearchRef = React.useRef<string | null>(null);
  const [disciplines, setDisciplines] = useState<DisciplineOption[]>([]);
  const [selectedDisciplineId, setSelectedDisciplineId] = useState<string | null>(null);
  const [textScope, setTextScope] = useState<TextSearchScope>(savedSearch?.textScope || 'content');
  const [matchMode, setMatchMode] = useState<'keyword' | 'phrase'>(
    savedSearch?.matchMode || 'keyword'
  );
  const [madhhab, setMadhhab] = useState(savedSearch?.madhhab || 'all');
  const [matchHarakat, setMatchHarakat] = useState(savedSearch?.matchHarakat || false);
  const [showFilters, setShowFilters] = useState(false);
  const [showRecent, setShowRecent] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(RECENT_TEXT_SEARCHES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setRecentSearches(parsed.slice(0, 8));
      }
    } catch {
      // ignore
    }
  }, []);

  const recordRecentSearch = useCallback((q: string) => {
    setRecentSearches((prev) => {
      const next = [q, ...prev.filter((x) => x !== q)].slice(0, 8);
      try {
        localStorage.setItem(RECENT_TEXT_SEARCHES_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [scanProgress, setScanProgress] = useState<{
    scannedBooks: number;
    totalBooks: number;
  } | null>(null);
  const searchRunIdRef = React.useRef(0);
  const [error, setError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(savedSearch?.hasSearched || false);
  const [textHits, setTextHits] = useState<TextSearchHit[]>(savedSearch?.textHits || []);
  const [catalogHits, setCatalogHits] = useState<CatalogHit[]>(savedSearch?.catalogHits || []);
  const [nextPageOffset, setNextPageOffset] = useState<string | number | null>(
    savedSearch?.nextPageOffset ?? null
  );
  const [activeSearchQuery, setActiveSearchQuery] = useState(savedSearch?.activeSearchQuery || '');
  const [activeMatchMode, setActiveMatchMode] = useState<'keyword' | 'phrase'>(
    savedSearch?.activeMatchMode || 'keyword'
  );

  // Persist tab state so switching tabs or pressing phone Back never loses work
  useEffect(() => {
    setSavedSearch({
      mode,
      aiQuery,
      textQuery,
      activeSearchQuery,
      activeMatchMode,
      textScope,
      matchMode,
      madhhab,
      matchHarakat,
      selectedBookIds,
      selectedAuthorIds,
      hasSearched,
      textHits,
      catalogHits,
      nextPageOffset,
    });
  }, [
    mode,
    aiQuery,
    textQuery,
    activeSearchQuery,
    activeMatchMode,
    textScope,
    matchMode,
    madhhab,
    matchHarakat,
    selectedBookIds,
    selectedAuthorIds,
    hasSearched,
    textHits,
    catalogHits,
    nextPageOffset,
    setSavedSearch,
  ]);

  // Load dynamic disciplines (categories with published books)
  useEffect(() => {
    let active = true;
    fetch('/api/v1/catalog?disciplines=1')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data && Array.isArray(data.disciplines)) {
          setDisciplines(data.disciplines);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const executeTextSearch = useCallback(
    async (
      rawQuery: string,
      _appendOffset?: string | number | null,
      overrideBookIds?: string[],
      overrideDisciplineId?: string | null
    ) => {
      const trimmed = rawQuery.trim();
      if (trimmed.length < 2) {
        setError(dict.searchPage.minCharsError);
        return;
      }

      const activeBookIds = overrideBookIds !== undefined ? overrideBookIds : textScopedBookIds;
      const activeDisciplineId =
        overrideDisciplineId !== undefined ? overrideDisciplineId : selectedDisciplineId;
      const runId = ++searchRunIdRef.current;
      recordRecentSearch(trimmed);
      setShowRecent(false);

      setLoading(true);
      setLoadingMore(false);
      setScanProgress(null);
      setNextPageOffset(null);
      setActiveSearchQuery(trimmed);
      setActiveMatchMode(matchMode);
      setTextScope('content');
      setError(null);
      setHasSearched(true);
      setTextHits([]);
      setCatalogHits([]);

      try {
        let bookOffset = 0;
        let hasMoreBatches = true;

        while (hasMoreBatches && searchRunIdRef.current === runId) {
          const res = await fetch('/api/v1/search', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              query: trimmed,
              mode: matchMode,
              matchDiacritics: matchHarakat,
              categoryIds: activeDisciplineId ? [activeDisciplineId] : undefined,
              bookIds: activeBookIds.length > 0 ? activeBookIds : undefined,
              bookOffset,
            }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Search failed.');
          if (searchRunIdRef.current !== runId) return;

          const incoming: TextSearchHit[] = data.results || [];
          setTextHits((prev) => {
            if (bookOffset === 0) return incoming;
            const seen = new Set(prev.map((h) => h.text_block_id));
            const merged = [...prev];
            for (const item of incoming) {
              if (!seen.has(item.text_block_id)) {
                seen.add(item.text_block_id);
                merged.push(item);
              }
            }
            return merged;
          });

          if (data.scanProgress) {
            setScanProgress(data.scanProgress);
          }

          // Show first batch results immediately while remaining book batches stream
          if (bookOffset === 0) {
            setLoading(false);
          }

          if (typeof data.nextBookOffset === 'number') {
            bookOffset = data.nextBookOffset;
          } else {
            hasMoreBatches = false;
          }
        }
      } catch (err) {
        if (searchRunIdRef.current === runId) {
          setError(err instanceof Error ? err.message : 'Search request failed.');
        }
      } finally {
        if (searchRunIdRef.current === runId) {
          setLoading(false);
          setLoadingMore(false);
          setScanProgress(null);
        }
      }
    },
    [
      dict.searchPage.minCharsError,
      matchHarakat,
      matchMode,
      recordRecentSearch,
      selectedDisciplineId,
      textScopedBookIds,
    ]
  );

  // Second tap on the Search tab (while already on Search) returns to the first-stage state
  useEffect(() => {
    const handleReset = () => {
      searchRunIdRef.current += 1;
      setMode(defaultMode);
      setTextQuery('');
      setAiQuery('');
      setHasSearched(false);
      setTextHits([]);
      setCatalogHits([]);
      setNextPageOffset(null);
      setActiveSearchQuery('');
      setScanProgress(null);
      setSelectedDisciplineId(null);
      setTextScopedBookIds([]);
      setShowFilters(false);
      setShowRecent(false);
      setError(null);
      setLoading(false);
      setLoadingMore(false);
    };
    window.addEventListener('funun:reset-search', handleReset);
    return () => window.removeEventListener('funun:reset-search', handleReset);
  }, [defaultMode]);

  const loadMoreMatchesForBook = useCallback(
    async (bookId: string, perBookOffset: number) => {
      const q = (activeSearchQuery || textQuery).trim();
      if (q.length < 2 || !bookId) return;
      try {
        const res = await fetch('/api/v1/search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: q,
            mode: activeMatchMode,
            matchDiacritics: matchHarakat,
            madhhabs: madhhab === 'all' ? undefined : [madhhab],
            bookIds: [bookId],
            perBookLimit: 20,
            perBookOffset,
          }),
        });
        if (!res.ok) return;
        const data = await res.json();
        const incoming: TextSearchHit[] = data.results || [];
        if (incoming.length === 0) return;
        setTextHits((prev) => {
          const seen = new Set(prev.map((h) => h.text_block_id));
          const merged = [...prev];
          for (const item of incoming) {
            if (!seen.has(item.text_block_id)) {
              seen.add(item.text_block_id);
              merged.push(item);
            }
          }
          return merged;
        });
      } catch {
        // Silent per-book pagination fallback
      }
    },
    [activeMatchMode, activeSearchQuery, madhhab, matchHarakat, textQuery]
  );

  const groupedBookResults = useMemo<BookSearchGroup[]>(() => {
    const map = new Map<string, BookSearchGroup>();
    for (const hit of textHits) {
      const key = hit.book_slug || hit.book_id || hit.book_title_ar;
      const totalFromHit = Number(hit.book_total_matches ?? 0);
      const existing = map.get(key);
      if (existing) {
        existing.hits.push(hit);
        existing.totalMatches = Math.max(
          existing.totalMatches,
          existing.hits.length,
          totalFromHit
        );
      } else {
        map.set(key, {
          key,
          book_id: hit.book_id || '',
          book_slug: hit.book_slug,
          book_title_ar: hit.book_title_ar,
          author_name_ar: hit.author_name_ar,
          totalMatches: Math.max(1, totalFromHit),
          hits: [hit],
        });
      }
    }
    return Array.from(map.values());
  }, [textHits]);

  const totalTextMatchCount = useMemo(
    () => groupedBookResults.reduce((sum, g) => sum + g.totalMatches, 0),
    [groupedBookResults]
  );

  useEffect(() => {
    const trimmedUrl = urlQuery.trim();
    const isTextTarget = urlMode === 'text' || (!urlMode && initialMode === 'text');
    if (trimmedUrl.length >= 2 && isTextTarget) {
      const autoKey = `${trimmedUrl}::${urlBooksParam}`;
      setMode('text');
      setTextScope('content');
      setTextQuery(urlQuery);
      setTextScopedBookIds(urlBookIds);

      if (lastAutoUrlSearchRef.current !== autoKey) {
        lastAutoUrlSearchRef.current = autoKey;
        const alreadyCachedSameUnscoped =
          !urlBooksParam &&
          savedSearch?.hasSearched &&
          savedSearch.activeSearchQuery === trimmedUrl;
        if (!alreadyCachedSameUnscoped) {
          void executeTextSearch(urlQuery, null, urlBookIds);
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlQuery, urlMode, urlBooksParam]);

  const handleAiSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = aiQuery.trim();
    if (!trimmed) return;
    if (effectiveFilterBookIds.length === 0) {
      setAiStatusMsg(
        locale === 'ar'
          ? 'يرجى اختيار كتاب واحد على الأقل للبحث الذكي'
          : 'Please select at least 1 book for AI Search'
      );
      return;
    }
    const params = new URLSearchParams({
      q: trimmed,
      provider,
      model: selectedModel,
      books: effectiveFilterBookIds.join(','),
    });
    router.push(`/research?${params.toString()}`);
  };

  const showingResults = mode === 'text' && hasSearched;

  return (
    <section
      className={`w-full min-h-[calc(100dvh-7.5rem)] lg:min-h-[calc(100dvh-4rem)] bg-gold-hero px-4 sm:px-6 lg:px-8 flex flex-col ${
        showingResults
          ? 'justify-start pt-6 pb-10'
          : 'justify-between lg:justify-center pt-10 pb-6 lg:py-12'
      }`}
    >
      <div
        className={`w-full mx-auto flex flex-col flex-1 ${
          showingResults || mode === 'text'
            ? 'max-w-5xl justify-start gap-4'
            : 'max-w-4xl justify-between lg:justify-center gap-8'
        }`}
      >
        {/* Top / Upper-Middle Scholarly Heading (AI Search mode only) */}
        {mode === 'ai' && (
          <div
            className={`text-center space-y-2.5 ${
              showingResults ? '' : 'my-auto lg:my-0'
            }`}
          >
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#292929] dark:text-[#F5F5F5]">
              {locale === 'ar' ? 'استكشف المعرفة الإسلامية' : 'Explore Islamic Knowledge'}
            </h1>
            <p className="text-sm sm:text-base text-[#292929]/85 dark:text-[#A3A3A3] max-w-xl mx-auto">
              {locale === 'ar'
                ? 'اكتشف التراث الإسلامي الكلاسيكي عبر البحث الذكي والبحث النصي.'
                : 'Discover classical Islamic knowledge through intelligent search.'}
            </p>
          </div>
        )}

        {/* Thumb-Friendly Bottom-Anchored (Mobile) / Centered (Desktop) Search Controls */}
        <div className="w-full space-y-4">
          {/* Segmented Mode Switch: AI Search vs Text Search */}
          <div className="flex justify-center">
            <div
              role="tablist"
              aria-label="Search Modes"
              className="inline-grid grid-cols-2 rounded-2xl border border-[#A77D24]/30 dark:border-border bg-[#FFFDF7]/90 dark:bg-surface p-1.5 shadow-sm w-full max-w-xs"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'ai'}
                onClick={() => {
                  setMode('ai');
                  setAiStatusMsg(null);
                }}
                className={`inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all ${
                  mode === 'ai'
                    ? 'bg-[#C49A3A] text-white dark:text-[#171717] shadow-xs'
                    : 'text-[#292929]/75 dark:text-muted-foreground hover:text-[#292929] dark:hover:text-foreground'
                }`}
              >
                <Sparkles className="w-4 h-4" />
                <span>{dict.searchBox.aiMode}</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={mode === 'text'}
                onClick={() => setMode('text')}
                className={`inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all ${
                  mode === 'text'
                    ? 'bg-[#C49A3A] text-white dark:text-[#171717] shadow-xs'
                    : 'text-[#292929]/75 dark:text-muted-foreground hover:text-[#292929] dark:hover:text-foreground'
                }`}
              >
                <Search className="w-4 h-4" />
                <span>{dict.searchBox.textMode}</span>
              </button>
            </div>
          </div>

          {/* MODE A: AI SEARCH */}
          {mode === 'ai' && (
            <div className="space-y-4">
              <form
                onSubmit={handleAiSubmit}
                className="rounded-2xl border border-[#A77D24]/30 dark:border-border bg-surface p-4 sm:p-5 space-y-4 shadow-md focus-within:border-[#A77D24] transition-colors"
              >
                <textarea
                  rows={3}
                  value={aiQuery}
                  onChange={(e) => {
                    setAiQuery(e.target.value);
                    setAiStatusMsg(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleAiSubmit(e);
                    }
                  }}
                  placeholder={
                    locale === 'ar'
                      ? 'اطرح سؤالك العلمي بالعربية أو المالايالامية أو الإنجليزية...'
                      : 'Ask a scholarly question in Arabic, Malayalam, or English...'
                  }
                  className="w-full resize-none bg-transparent text-sm sm:text-base text-foreground placeholder:text-muted-foreground focus:outline-none leading-relaxed font-arabic"
                />

                <div className="flex items-center justify-between gap-1.5 flex-nowrap pt-3 border-t border-border">
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    <button
                      type="button"
                      data-haptic="selection"
                      onClick={() => setOpenModal('model')}
                      aria-label={dict.researchPage.modelLabel}
                      className="inline-flex items-center gap-1 rounded-xl border border-border bg-background hover:border-primary px-2.5 py-2 text-xs font-semibold text-foreground transition-colors shrink-0"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-primary shrink-0" />
                      <span>{activeModelLabel}</span>
                      <ChevronDown className="w-3 h-3 text-muted-foreground shrink-0" />
                    </button>

                    <button
                      type="button"
                      data-haptic="selection"
                      onClick={() => router.push('/research?drawer=recents')}
                      aria-label={locale === 'ar' ? 'الأبحاث السابقة' : 'Recent Chats'}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background hover:border-primary px-2.5 py-2 text-xs font-medium text-foreground transition-colors min-w-0 truncate"
                    >
                      <MessageSquare className="w-3.5 h-3.5 text-primary shrink-0" />
                      <span className="truncate">
                        {locale === 'ar' ? 'الأبحاث السابقة' : 'Recent Chats'}
                      </span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      data-haptic="selection"
                      onClick={() => setOpenModal('filter')}
                      aria-label="Filter by Books and Authors"
                      title={locale === 'ar' ? 'تصفية الكتب والمؤلفين' : 'Filter Books & Authors'}
                      className={`relative w-9 h-9 rounded-xl border flex items-center justify-center transition-colors shrink-0 ${
                        activeFilterCount > 0
                          ? 'border-primary bg-primary/15 text-primary-strong'
                          : 'border-border bg-background hover:border-primary text-foreground'
                      }`}
                    >
                      <SlidersHorizontal className="w-4 h-4" />
                      {activeFilterCount > 0 && (
                        <span className="absolute -top-1 -end-1 w-4 h-4 rounded-full bg-primary text-primary-foreground text-[10px] font-bold flex items-center justify-center">
                          {activeFilterCount}
                        </span>
                      )}
                    </button>

                    <button
                      type="submit"
                      data-haptic="medium"
                      disabled={!aiQuery.trim()}
                      aria-label={dict.searchBox.submitAi}
                      className="w-9 h-9 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground flex items-center justify-center transition-colors disabled:opacity-50 shrink-0"
                    >
                      <ArrowUp className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </form>

              {aiStatusMsg && (
                <div className="rounded-xl border border-[#A77D24]/40 bg-surface px-4 py-3 text-xs text-foreground flex flex-wrap items-center justify-between gap-2 shadow-sm animate-gold-glass-in">
                  <span className="font-medium">{aiStatusMsg}</span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setOpenModal('filter')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-primary hover:bg-primary-hover text-primary-foreground px-3 py-1.5 font-semibold transition-colors"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      <span>{locale === 'ar' ? 'اختر الكتب' : 'Select Books'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* MODE B: TEXT SEARCH */}
          {mode === 'text' && (
            <div className="space-y-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void executeTextSearch(textQuery);
                }}
                className="flex items-center gap-2 rounded-2xl border border-[#A77D24]/30 dark:border-border bg-surface ps-4 pe-2 py-2 shadow-md focus-within:border-[#A77D24] transition-colors"
              >
                <input
                  type="text"
                  value={textQuery}
                  onChange={(e) => setTextQuery(e.target.value)}
                  placeholder={dict.searchPage.placeholder}
                  className="flex-1 bg-transparent text-sm sm:text-base text-foreground placeholder:text-muted-foreground focus:outline-none font-arabic"
                />
                <button
                  type="button"
                  onClick={() => setShowRecent((v) => !v)}
                  aria-label={locale === 'ar' ? 'عمليات البحث الأخيرة' : 'Recent searches'}
                  className={`p-2 rounded-xl transition-colors ${
                    showRecent
                      ? 'bg-primary-soft text-primary-strong'
                      : 'text-muted-foreground hover:bg-muted'
                  }`}
                >
                  <HistoryIcon className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowFilters((v) => !v)}
                  aria-label={dict.searchPage.toggleFilters}
                  className={`p-2 rounded-xl transition-colors ${
                    showFilters
                      ? 'bg-primary-soft text-primary-strong'
                      : 'text-muted-foreground hover:bg-muted'
                  }`}
                >
                  <SlidersHorizontal className="w-4 h-4" />
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  aria-label={dict.searchBox.submitText}
                  className="w-10 h-10 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground flex items-center justify-center shrink-0 transition-colors disabled:opacity-60"
                >
                  {loading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Search className="w-4 h-4" />
                  )}
                </button>
              </form>

              {showRecent && (
                <div className="rounded-2xl gold-glass-surface animate-gold-glass-in p-3 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between px-1">
                    <span className="font-semibold opacity-80">
                      {locale === 'ar' ? 'الأخيرة' : 'Recent'}
                    </span>
                    {recentSearches.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setRecentSearches([]);
                          try {
                            localStorage.removeItem(RECENT_TEXT_SEARCHES_KEY);
                          } catch {
                            // ignore
                          }
                        }}
                        className="font-semibold underline hover:opacity-80"
                      >
                        {locale === 'ar' ? 'مسح' : 'Clear'}
                      </button>
                    )}
                  </div>
                  {recentSearches.length === 0 ? (
                    <p className="px-1 py-2 text-muted-foreground">
                      {locale === 'ar' ? 'لا توجد عمليات بحث سابقة.' : 'No recent searches yet.'}
                    </p>
                  ) : (
                    recentSearches.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => {
                          setTextQuery(q);
                          setShowRecent(false);
                          void executeTextSearch(q);
                        }}
                        className="w-full flex items-center gap-2 rounded-xl px-2.5 py-2 text-start hover:bg-[#C49A3A]/15 transition-colors"
                      >
                        <HistoryIcon className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                        <span dir="auto" className="font-arabic text-sm truncate">
                          {q}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}

              {/* Horizontal Scrollable Discipline Filter Chips */}
              <div className="flex items-center gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden pb-1">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedDisciplineId(null);
                    if (textQuery.trim().length >= 2) {
                      void executeTextSearch(textQuery, null, undefined, null);
                    }
                  }}
                  className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                    selectedDisciplineId === null
                      ? 'border-[#292929] bg-[#292929] text-[#FFFDF7] dark:border-primary dark:bg-primary dark:text-[#171717]'
                      : 'border-[#292929]/20 bg-[#FFFDF7]/85 text-[#292929] hover:bg-[#FFFDF7] dark:border-border dark:bg-surface dark:text-muted-foreground dark:hover:text-foreground'
                  }`}
                >
                  {locale === 'ar' ? 'الكل' : 'All Disciplines'}
                </button>
                {disciplines.map((disc) => {
                  const isActive = selectedDisciplineId === disc.id;
                  const shortEn = disc.name_en.replace(/\s*\(.*?\)\s*/g, '').trim();
                  return (
                    <button
                      key={disc.id}
                      type="button"
                      onClick={() => {
                        setSelectedDisciplineId(disc.id);
                        if (textQuery.trim().length >= 2) {
                          void executeTextSearch(textQuery, null, undefined, disc.id);
                        }
                      }}
                      className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                        isActive
                          ? 'border-[#292929] bg-[#292929] text-[#FFFDF7] dark:border-primary dark:bg-primary dark:text-[#171717]'
                          : 'border-[#292929]/20 bg-[#FFFDF7]/85 text-[#292929] hover:bg-[#FFFDF7] dark:border-border dark:bg-surface dark:text-muted-foreground dark:hover:text-foreground'
                      }`}
                    >
                      <span className={locale === 'ar' ? 'font-arabic' : ''}>
                        {locale === 'ar' ? disc.name_ar : shortEn}
                      </span>
                      <span className="ms-1 opacity-70">({disc.book_count})</span>
                    </button>
                  );
                })}
                {textScopedBookIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setTextScopedBookIds([]);
                      if (textQuery.trim().length >= 2) {
                        void executeTextSearch(textQuery, null, []);
                      }
                    }}
                    className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border border-primary/50 bg-primary/15 text-primary-strong hover:bg-primary/25 transition-colors"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>
                      {locale === 'ar'
                        ? `ضمن كتاب محدد (${textScopedBookIds.length}) ×`
                        : `Scoped to ${textScopedBookIds.length} book ×`}
                    </span>
                  </button>
                )}
              </div>

              {showFilters && (
                <div className="rounded-2xl gold-glass-surface animate-gold-glass-in p-4 space-y-3 text-xs">
                  <div>
                    <label className="block font-semibold mb-1.5 opacity-80">
                      {dict.searchPage.matchMode}
                    </label>
                    <GoldGlassDropdown
                      ariaLabel={dict.searchPage.matchMode}
                      value={matchMode}
                      onChange={(val) => setMatchMode(val as 'keyword' | 'phrase')}
                      options={[
                        { value: 'keyword', label: dict.searchPage.modeKeyword },
                        { value: 'phrase', label: dict.searchPage.modePhrase },
                      ]}
                    />
                  </div>
                  <label className="flex items-center gap-2 pt-1 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={matchHarakat}
                      onChange={(e) => setMatchHarakat(e.target.checked)}
                      className="rounded border-border accent-[#C49A3A]"
                    />
                    <span className="font-medium">
                      {dict.searchPage.matchHarakat}
                    </span>
                  </label>
                </div>
              )}

              {error && (
                <div className="rounded-xl border border-red-500/40 bg-surface p-3.5 text-xs text-red-700 dark:text-red-300 shadow-xs">
                  {error}
                </div>
              )}

              {hasSearched && !loading && (
                <div className="space-y-4 pt-2">
                  <div className="flex items-center justify-between gap-2 text-xs text-[#292929] dark:text-muted-foreground font-medium">
                    <span className="inline-flex items-center gap-2 flex-wrap">
                      <span>
                        {dict.searchPage.foundResults.replace(
                          '{count}',
                          String(totalTextMatchCount + catalogHits.length)
                        )}
                        {groupedBookResults.length > 0 && (
                          <span className="ms-1.5 opacity-80">
                            ({groupedBookResults.length}{' '}
                            {locale === 'ar' ? 'كتاب' : groupedBookResults.length === 1 ? 'book' : 'books'})
                          </span>
                        )}
                      </span>
                      {scanProgress && scanProgress.scannedBooks < scanProgress.totalBooks && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FFFDF7]/80 dark:bg-surface border border-border text-[11px]">
                          <Loader2 className="w-3 h-3 animate-spin text-primary" />
                          <span>
                            {locale === 'ar'
                              ? `جاري البحث (${scanProgress.scannedBooks}/${scanProgress.totalBooks})`
                              : `Scanning (${scanProgress.scannedBooks}/${scanProgress.totalBooks})`}
                          </span>
                        </span>
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        searchRunIdRef.current += 1;
                        setScanProgress(null);
                        setHasSearched(false);
                        setTextHits([]);
                        setCatalogHits([]);
                        setNextPageOffset(null);
                      }}
                      className="font-semibold underline hover:opacity-80 shrink-0"
                    >
                      {dict.searchPage.clearResults}
                    </button>
                  </div>

                  {textHits.length === 0 && catalogHits.length === 0 && !error && (
                    <div className="rounded-2xl border border-border bg-surface p-8 text-center space-y-2 shadow-sm">
                      <BookOpen className="w-7 h-7 text-primary mx-auto" />
                      <p className="text-sm font-bold text-foreground">
                        {dict.searchPage.noResultsTitle}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {dict.searchPage.noResultsDesc}
                      </p>
                    </div>
                  )}

                  {catalogHits.map((hit) => (
                    <div
                      key={`${hit.kind}-${hit.id}`}
                      className="rounded-2xl border border-border bg-surface p-4 flex items-center justify-between gap-4 shadow-sm"
                    >
                      <div>
                        <span className="text-[10px] uppercase font-bold text-primary-strong">
                          {hit.kind}
                        </span>
                        <h3
                          dir="rtl"
                          lang="ar"
                          className="font-classical text-lg font-bold text-foreground"
                        >
                          {hit.name_ar}
                        </h3>
                      </div>
                      {hit.kind === 'book' && hit.slug && (
                        <Link
                          href={`/read/${hit.slug}/1`}
                          className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold"
                        >
                          <span>{dict.searchPage.read}</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </Link>
                      )}
                    </div>
                  ))}

                  {groupedBookResults.map((group) => (
                    <GroupedBookSearchCard
                      key={`${activeSearchQuery || textQuery}:${group.key}`}
                      group={group}
                      queryForHighlight={activeSearchQuery || textQuery}
                      activeMatchMode={activeMatchMode}
                      locale={locale}
                      openExactPageLabel={dict.searchPage.openExactPage}
                      onLoadMoreForBook={loadMoreMatchesForBook}
                    />
                  ))}

                  {nextPageOffset !== null && (
                    <div className="flex justify-center pt-2">
                      <button
                        type="button"
                        disabled={loadingMore}
                        onClick={() => void executeTextSearch(textQuery, nextPageOffset)}
                        className="inline-flex items-center gap-2 rounded-xl border border-[#A77D24]/40 bg-surface hover:bg-primary-soft px-5 py-2.5 text-xs font-bold text-foreground shadow-sm transition-colors disabled:opacity-60"
                      >
                        {loadingMore ? (
                          <Loader2 className="w-4 h-4 animate-spin text-primary" />
                        ) : null}
                        <span>
                          {loadingMore
                            ? locale === 'ar'
                              ? 'جارٍ التحميل...'
                              : 'Loading...'
                            : locale === 'ar'
                              ? 'تحميل المزيد'
                              : 'Load More'}
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Reusable Gold Glassmorphism Modal for AI Model & Books/Authors Filter */}
      <GoldGlassModal
        open={Boolean(openModal)}
        onClose={() => setOpenModal(null)}
        title={
          openModal === 'model'
            ? dict.researchPage.modelLabel
            : locale === 'ar'
              ? 'تصفية الكتب والمؤلفين'
              : 'Filter Books & Authors'
        }
        icon={
          openModal === 'model' ? (
            <Sparkles className="w-4 h-4 text-primary" />
          ) : (
            <SlidersHorizontal className="w-4 h-4 text-primary" />
          )
        }
      >
        {openModal === 'model' ? (
          <div className="space-y-1.5">
            {modelOptions.map((opt) => {
              const selected = selectedModel === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-haptic="selection"
                  onClick={() => {
                    setProvider(opt.provider);
                    setSelectedModel(opt.id);
                    setOpenModal(null);
                  }}
                  className={`w-full text-start rounded-xl px-3.5 py-3 flex items-center justify-between gap-3 ${
                    selected ? 'gold-glass-item-active' : 'gold-glass-item'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-bold">{opt.label}</div>
                    <div className="text-[11px] opacity-75">{opt.desc}</div>
                  </div>
                  {selected && <Check className="w-4 h-4 text-primary-strong shrink-0" />}
                </button>
              );
            })}

            <div className="pt-3 mt-2 border-t border-border/70 space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wide opacity-75 px-0.5">
                {locale === 'ar' ? 'طول الإجابة' : 'Response Length'}
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    {
                      id: 'short' as const,
                      label: locale === 'ar' ? 'مختصر' : 'Short',
                    },
                    {
                      id: 'medium' as const,
                      label: locale === 'ar' ? 'متوسط' : 'Medium',
                    },
                    {
                      id: 'long' as const,
                      label: locale === 'ar' ? 'مفصّل' : 'Long',
                    },
                  ] as const
                ).map((lenOpt) => {
                  const isLenActive = responseLength === lenOpt.id;
                  return (
                    <button
                      key={lenOpt.id}
                      type="button"
                      data-haptic="selection"
                      onClick={() => setResponseLength(lenOpt.id)}
                      className={`px-2.5 py-2 rounded-xl text-xs font-bold transition-colors ${
                        isLenActive ? 'gold-glass-item-active' : 'gold-glass-item'
                      }`}
                    >
                      {lenOpt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {/* Books Filter Dropdown */}
            <div className="space-y-2">
              <button
                type="button"
                data-haptic="selection"
                onClick={() => setBooksOpen((v) => !v)}
                className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl gold-glass-item text-xs font-bold"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <BookOpen className="w-4 h-4 text-primary shrink-0" />
                  <span>{locale === 'ar' ? 'تصفية الكتب' : 'Filter Books'}</span>
                  {selectedBookIds.length > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-primary text-primary-foreground text-[10px] font-bold">
                      {selectedBookIds.length}/{MAX_SELECTED_BOOKS}
                    </span>
                  )}
                </span>
                <ChevronDown
                  className={`w-4 h-4 transition-transform shrink-0 ${
                    booksOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {booksOpen && (
                <div className="rounded-xl border border-border bg-background/80 p-2.5 space-y-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-muted-foreground absolute start-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={bookSearch}
                      onChange={(e) => setBookSearch(e.target.value)}
                      placeholder={locale === 'ar' ? 'ابحث عن كتاب...' : 'Search books...'}
                      className="w-full rounded-lg border border-border bg-surface ps-8 pe-2.5 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary"
                    />
                  </div>
                  <div className="max-h-44 overflow-y-auto space-y-1">
                    {!filterLoaded ? (
                      <div className="py-3 flex justify-center">
                        <Loader2 className="w-4 h-4 animate-spin text-primary" />
                      </div>
                    ) : visibleBooksList.length > 0 ? (
                      visibleBooksList.map((book) => {
                        const checked = selectedBookIds.includes(book.id);
                        return (
                          <button
                            key={book.id}
                            type="button"
                            data-haptic="selection"
                            onClick={() =>
                              setSelectedBookIds((prev) => {
                                if (prev.includes(book.id)) {
                                  return prev.filter((id) => id !== book.id);
                                }
                                if (prev.length >= MAX_SELECTED_BOOKS) {
                                  return prev;
                                }
                                return [...prev, book.id];
                              })
                            }
                            className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs transition-colors ${
                              checked
                                ? 'bg-primary/15 text-foreground font-semibold'
                                : 'hover:bg-muted text-foreground'
                            }`}
                          >
                            <span dir="rtl" className="font-arabic truncate flex-1 text-right">
                              {book.title_ar}
                            </span>
                            <span
                              className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                                checked
                                  ? 'bg-primary border-primary text-primary-foreground'
                                  : 'border-border bg-background'
                              }`}
                            >
                              {checked && <Check className="w-3 h-3" />}
                            </span>
                          </button>
                        );
                      })
                    ) : (
                      <p className="text-[11px] text-muted-foreground text-center py-2">
                        {locale === 'ar' ? 'لا توجد كتب مطابقة' : 'No matching books'}
                      </p>
                    )}
                  </div>
                  {!bookSearch.trim() && filteredBooksList.length > FILTER_INITIAL_LIMIT && (
                    <button
                      type="button"
                      data-haptic="light"
                      onClick={() => setShowAllBooks((v) => !v)}
                      className="w-full pt-1.5 border-t border-border text-[11px] font-semibold text-primary-strong hover:underline text-center"
                    >
                      {showAllBooks
                        ? locale === 'ar'
                          ? 'عرض أقل'
                          : 'Show fewer'
                        : locale === 'ar'
                          ? `عرض المزيد (${filteredBooksList.length - FILTER_INITIAL_LIMIT})`
                          : `Show more (${filteredBooksList.length - FILTER_INITIAL_LIMIT})`}
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Authors Filter Dropdown */}
            <div className="space-y-2">
              <button
                type="button"
                data-haptic="selection"
                onClick={() => setAuthorsOpen((v) => !v)}
                className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl gold-glass-item text-xs font-bold"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Users className="w-4 h-4 text-primary shrink-0" />
                  <span>{locale === 'ar' ? 'تصفية المؤلفين' : 'Filter Authors'}</span>
                  {selectedAuthorIds.length > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-primary text-primary-foreground text-[10px] font-bold">
                      {selectedAuthorIds.length}
                    </span>
                  )}
                </span>
                <ChevronDown
                  className={`w-4 h-4 transition-transform shrink-0 ${
                    authorsOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {authorsOpen && (
                <div className="rounded-xl border border-border bg-background/80 p-2.5 space-y-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-muted-foreground absolute start-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={authorSearch}
                      onChange={(e) => setAuthorSearch(e.target.value)}
                      placeholder={locale === 'ar' ? 'ابحث عن مؤلف...' : 'Search authors...'}
                      className="w-full rounded-lg border border-border bg-surface ps-8 pe-2.5 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary"
                    />
                  </div>
                  <div className="max-h-44 overflow-y-auto space-y-1">
                    {!filterLoaded ? (
                      <div className="py-3 flex justify-center">
                        <Loader2 className="w-4 h-4 animate-spin text-primary" />
                      </div>
                    ) : visibleAuthorsList.length > 0 ? (
                      visibleAuthorsList.map((author) => {
                        const checked = selectedAuthorIds.includes(author.id);
                        return (
                          <button
                            key={author.id}
                            type="button"
                            data-haptic="selection"
                            onClick={() =>
                              setSelectedAuthorIds((prev) =>
                                prev.includes(author.id)
                                  ? prev.filter((id) => id !== author.id)
                                  : [...prev, author.id]
                              )
                            }
                            className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs transition-colors ${
                              checked
                                ? 'bg-primary/15 text-foreground font-semibold'
                                : 'hover:bg-muted text-foreground'
                            }`}
                          >
                            <span dir="rtl" className="font-arabic truncate flex-1 text-right">
                              {author.name_ar}
                            </span>
                            <span
                              className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                                checked
                                  ? 'bg-primary border-primary text-primary-foreground'
                                  : 'border-border bg-background'
                              }`}
                            >
                              {checked && <Check className="w-3 h-3" />}
                            </span>
                          </button>
                        );
                      })
                    ) : (
                      <p className="text-[11px] text-muted-foreground text-center py-2">
                        {locale === 'ar' ? 'لا يوجد مؤلفون مطابقون' : 'No matching authors'}
                      </p>
                    )}
                  </div>
                  {!authorSearch.trim() && filteredAuthorsList.length > FILTER_INITIAL_LIMIT && (
                    <button
                      type="button"
                      data-haptic="light"
                      onClick={() => setShowAllAuthors((v) => !v)}
                      className="w-full pt-1.5 border-t border-border text-[11px] font-semibold text-primary-strong hover:underline text-center"
                    >
                      {showAllAuthors
                        ? locale === 'ar'
                          ? 'عرض أقل'
                          : 'Show fewer'
                        : locale === 'ar'
                          ? `عرض المزيد (${filteredAuthorsList.length - FILTER_INITIAL_LIMIT})`
                          : `Show more (${filteredAuthorsList.length - FILTER_INITIAL_LIMIT})`}
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Footer actions */}
            <div className="flex items-center justify-between gap-2 pt-1">
              {activeFilterCount > 0 ? (
                <button
                  type="button"
                  data-haptic="light"
                  onClick={() => {
                    setSelectedBookIds([]);
                    setSelectedAuthorIds([]);
                  }}
                  className="px-3 py-2 rounded-xl border border-border bg-surface text-xs font-semibold text-muted-foreground hover:text-foreground"
                >
                  {locale === 'ar' ? 'مسح الكل' : 'Clear All'}
                </button>
              ) : (
                <span />
              )}

              <button
                type="button"
                data-haptic="medium"
                onClick={() => setOpenModal(null)}
                className="px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-bold transition-colors"
              >
                {locale === 'ar' ? 'تطبيق' : 'Apply'}
              </button>
            </div>
          </div>
        )}
      </GoldGlassModal>
    </section>
  );
}

export function UnifiedSearchLanding(props: UnifiedSearchLandingProps) {
  return (
    <Suspense
      fallback={
        <div className="min-h-[calc(100dvh-7.5rem)] bg-gold-hero flex items-center justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-[#292929] dark:text-primary" />
        </div>
      }
    >
      <UnifiedSearchInner {...props} />
    </Suspense>
  );
}
