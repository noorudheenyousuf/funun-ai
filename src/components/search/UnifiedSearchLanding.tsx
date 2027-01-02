'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { BrandLettering } from '@/components/brand/FununLogo';
import { ALFUNOON } from '@/components/brand/wordmarkPaths';
import { useRouter, useSearchParams } from 'next/navigation';
import { matchesBookSearchQuery } from '@/lib/arabic/transliterate';
import {
  Sparkles,
  Search,
  SlidersHorizontal,
  BookOpen,
  Users,
  Loader2,
  ArrowUpRight,
  ArrowUp,
  History,
  MessageSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Check,
  X,
} from 'lucide-react';
import { AiClosedNotice } from '@/components/research/AiAccessNotice';
import { useUI } from '@/components/layout/UIProvider';
import { useTabState } from '@/components/layout/TabStateProvider';
import { GoldGlassModal } from '@/components/ui/GoldGlassModal';
import {
  SearchScopeSheet,
  SelectedScopeBadges,
  type ScopeCategoryItem,
} from '@/components/search/SearchScopeSheet';
import {
  TextSearchFilterModal,
  type TextSearchFilters,
} from '@/components/search/TextSearchFilterModal';
import {
  RecentChatsModal,
  type RecentChatItem,
} from '@/components/research/RecentChatsModal';
import { DeepSwitch, usePaidPlan } from '@/components/research/DeepSwitch';
import { disciplineColour } from '@/lib/library/disciplineColours';
import { cleanShamelaPlainText } from '@/lib/arabic/shamelaMarkup';
import type { AIProviderKey, ConversationRecord } from '@/types/database';
import { countBooks, pick, type Locale } from '@/lib/i18n/locale';
import { translateMessage } from '@/lib/i18n/messages';

type MainSearchMode = 'ai' | 'text';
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
  locale: Locale;
  openExactPageLabel: string;
  onLoadMoreForBook: (bookId: string, offset: number) => Promise<void>;
}) {
  const { disciplineColours } = useUI();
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

  const colour = disciplineColour(group.book_slug || group.book_title_ar, disciplineColours);
  const volume = hit.volume_label || hit.volume_number;
  const pageNo = hit.printed_page_number ?? hit.page_number;

  return (
    <article className="folio sr-card rounded-[22px] border border-border bg-surface px-3.5 pt-3 pb-2.5">
      <div dir="rtl" className="flex items-center gap-[11px]">
        <span
          aria-hidden="true"
          className="grid h-[42px] w-8 shrink-0 place-items-center rounded-[4px_8px_8px_4px] font-classical text-lg font-bold text-[#F8E7AE] shadow-[inset_-4px_0_rgba(0,0,0,0.2)]"
          style={{ background: colour }}
        >
          {group.book_title_ar.trim().charAt(0)}
        </span>
        <div className="min-w-0 flex-1 text-right">
          <h2 lang="ar" title={group.book_title_ar} className="truncate font-arabic text-[14.5px] font-semibold leading-normal tracking-normal text-foreground">
            {group.book_title_ar}
          </h2>
          <p lang="ar" className="truncate font-arabic text-[12.5px] leading-normal text-muted-foreground">
            ج <bdi>{volume}</bdi>، ص <bdi>{pageNo}</bdi>
            {group.author_name_ar ? ` · ${group.author_name_ar}` : ''}
          </p>
        </div>
      </div>

      <p dir="rtl" lang="ar" className="arabic-classical mt-2 mb-1.5 text-[19.5px] leading-[1.95] text-foreground">
        {highlightMatch(snippet, queryForHighlight, activeMatchMode)}
      </p>

      {(hit.section_title_ar || hit.edition_name_ar) && (
        <p dir="rtl" lang="ar" className="mb-2 truncate text-right font-arabic text-xs text-muted-foreground">
          {hit.section_title_ar || hit.edition_name_ar}
        </p>
      )}

      <div className="flex items-center gap-1 border-t border-border pt-2.5">
        {group.totalMatches > 1 && (
          <div className="flex items-center gap-0.5 text-[13px] font-semibold tabular-nums">
            <button
              type="button"
              onClick={() => void handleStep(-1)}
              disabled={safeIndex === 0 || loadingMoreBook}
              aria-label={pick(locale, 'Previous match in book', 'മുമ്പത്തേത്', 'النتيجة السابقة')}
              className="grid h-9 w-9 place-items-center rounded-[11px] bg-background disabled:opacity-35"
            >
              <ChevronLeft className="h-[17px] w-[17px] rtl:rotate-180" />
            </button>
            <span className="inline-flex items-center gap-1.5 px-2 text-muted-foreground">
              {loadingMoreBook && <Loader2 className="h-3 w-3 animate-spin text-primary" />}
              {pick(locale, `${safeIndex + 1} of ${group.totalMatches}`, `${safeIndex + 1} / ${group.totalMatches}`, `${safeIndex + 1} من ${group.totalMatches}`)}
            </span>
            <button
              type="button"
              onClick={() => void handleStep(1)}
              disabled={safeIndex >= group.totalMatches - 1 || loadingMoreBook}
              aria-label={pick(locale, 'Next match in book', 'അടുത്തത്', 'النتيجة التالية')}
              className="grid h-9 w-9 place-items-center rounded-[11px] bg-background disabled:opacity-35"
            >
              <ChevronRight className="h-[17px] w-[17px] rtl:rotate-180" />
            </button>
          </div>
        )}
        <Link
          href={jumpUrl}
          className="ms-auto inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[11px] bg-primary-soft px-3.5 text-[13px] font-bold text-primary-strong"
        >
          <span>{openExactPageLabel}</span>
          <ArrowUpRight className="h-[15px] w-[15px] rtl:-scale-x-100" />
        </Link>
      </div>
    </article>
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
  /** Signed in, but not in Beta 20 and not paying: the question box is replaced by a notice. */
  aiClosed?: boolean;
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
  aiClosed = false,
}: UnifiedSearchLandingProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { dict, locale } = useUI();
  const {
    searchState: savedSearch,
    setSearchState: setSavedSearch,
    responseLength,
    setResponseLength,
    setTabRoute,
  } = useTabState();

  const urlQuery = searchParams.get('q') || '';
  const urlMode = searchParams.get('mode');
  const urlBooksParam = searchParams.get('books') || '';
  const urlBookTitle = searchParams.get('bookTitle') || '';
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
  const [selectedModel, setSelectedModel] = useState<string>('gemini-3.8-flash');
  const [aiStatusMsg, setAiStatusMsg] = useState<string | null>(null);
  const [openModal, setOpenModal] = useState<'model' | null>(null);

  // Search Scope Bottom-Sheet state (Books, Authors, Categories)
  const [scopeSheetOpen, setScopeSheetOpen] = useState(false);
  // A phone gets the shorter hint in the question box
  const [isPhone, setIsPhone] = useState(false);
  useEffect(() => setIsPhone(window.matchMedia('(max-width: 699px)').matches), []);
  // Text Search filter modal
  const [showFilters, setShowFilters] = useState(false);
  const [recentsModalOpen, setRecentsModalOpen] = useState(false);
  const [recentChats, setRecentChats] = useState<RecentChatItem[]>([]);

  const openRecentChatsModal = async () => {
    setRecentsModalOpen(true);
    try {
      const res = await fetch('/api/v1/research/conversations');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.conversations)) {
          setRecentChats(data.conversations);
        }
      }
    } catch {
      // Keep existing initial list
    }
  };
  const [filterBooks, setFilterBooks] = useState<FilterBookOption[]>([]);
  const [filterAuthors, setFilterAuthors] = useState<FilterAuthorOption[]>([]);
  const [filterCategories, setFilterCategories] = useState<ScopeCategoryItem[]>([]);
  const [filterLoaded, setFilterLoaded] = useState(false);
  const [filterLoading, setFilterLoading] = useState(false);
  const [selectedBookIds, setSelectedBookIds] = useState<string[]>(
    urlMode === 'ai' && urlBookIds.length > 0 ? urlBookIds : savedSearch?.selectedBookIds || []
  );
  const [selectedAuthorIds, setSelectedAuthorIds] = useState<string[]>(
    urlMode === 'ai' && urlBookIds.length > 0 ? [] : savedSearch?.selectedAuthorIds || []
  );
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>([]);
  const [booksOpen, setBooksOpen] = useState(true);
  const [authorsOpen, setAuthorsOpen] = useState(false);
  const [showAllBooks, setShowAllBooks] = useState(false);
  const [showAllAuthors, setShowAllAuthors] = useState(false);
  const [bookSearch, setBookSearch] = useState('');
  const [authorSearch, setAuthorSearch] = useState('');

  useEffect(() => {
    const needsLoad =
      scopeSheetOpen ||
      showFilters ||
      selectedBookIds.length > 0 ||
      selectedAuthorIds.length > 0 ||
      selectedCategoryIds.length > 0;
    if (!needsLoad || filterLoaded) return;
    let mounted = true;
    setFilterLoading(true);
    fetch('/api/v1/research/providers')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!mounted || !data) return;
        if (Array.isArray(data.books)) setFilterBooks(data.books);
        if (Array.isArray(data.authors)) setFilterAuthors(data.authors);
        if (Array.isArray(data.categories)) setFilterCategories(data.categories);
        setFilterLoaded(true);
      })
      .catch(() => {
        // Non-blocking
      })
      .finally(() => {
        if (mounted) setFilterLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [
    scopeSheetOpen,
    showFilters,
    selectedBookIds.length,
    selectedAuthorIds.length,
    selectedCategoryIds.length,
    filterLoaded,
  ]);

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

  const activeFilterCount =
    selectedBookIds.length + selectedAuthorIds.length + selectedCategoryIds.length;

  const filteredBooksList = useMemo(() => {
    const q = bookSearch.trim().toLowerCase();
    if (!q) return filterBooks;
    return filterBooks.filter((b) =>
      matchesBookSearchQuery(q, { titleAr: b.title_ar, titleEn: b.title_en })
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
      id: 'gemini-3.8-flash',
      provider: 'gemini',
      label: 'Gemini Flash',
      desc: pick(locale, 'Fast Everyday Search (Default)', 'വേഗത്തിലുള്ള സാധാരണ തിരയൽ', 'سريع ومناسب للبحث اليومي (الافتراضي)'),
    },
    {
      id: 'gemini-4-hydrogen',
      provider: 'gemini',
      label: 'Gemini 4 Hydrogen',
      desc: pick(locale, 'Deep Fiqh Research', 'ആഴത്തിലുള്ള ഫിഖ്ഹ് പഠനം', 'تحليل فقهي معمق'),
    },
  ];

  const activeModelLabel =
    modelOptions.find((m) => m.id === selectedModel)?.label || 'Gemini Flash';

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
  const [textScopedBookTitle, setTextScopedBookTitle] = useState<string>(urlBookTitle);
  const lastAutoUrlSearchRef = React.useRef<string | null>(null);
  const [disciplines, setDisciplines] = useState<DisciplineOption[]>([]);
  const [selectedDisciplineIds, setSelectedDisciplineIds] = useState<string[]>([]);
  const [textScope, setTextScope] = useState<TextSearchScope>(savedSearch?.textScope || 'content');
  const [matchMode, setMatchMode] = useState<'keyword' | 'phrase'>(
    savedSearch?.matchMode || 'keyword'
  );
  const [madhhab, setMadhhab] = useState(savedSearch?.madhhab || 'all');
  const [matchHarakat, setMatchHarakat] = useState(savedSearch?.matchHarakat || false);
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
      overrideDisciplineIds?: string[],
      overrideMatch?: Pick<TextSearchFilters, 'matchMode' | 'matchHarakat'>
    ) => {
      const trimmed = rawQuery.trim();
      if (trimmed.length < 2) {
        setError(dict.searchPage.minCharsError);
        return;
      }

      const activeBookIds = overrideBookIds !== undefined ? overrideBookIds : textScopedBookIds;
      const activeDisciplineIds = overrideDisciplineIds ?? selectedDisciplineIds;
      const runMatchMode = overrideMatch?.matchMode ?? matchMode;
      const runMatchHarakat = overrideMatch?.matchHarakat ?? matchHarakat;
      const runId = ++searchRunIdRef.current;

      setLoading(true);
      setLoadingMore(false);
      setScanProgress(null);
      setNextPageOffset(null);
      setActiveSearchQuery(trimmed);
      setActiveMatchMode(runMatchMode);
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
              mode: runMatchMode,
              matchDiacritics: runMatchHarakat,
              categoryIds: activeDisciplineIds.length > 0 ? activeDisciplineIds : undefined,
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
    [dict.searchPage.minCharsError, matchHarakat, matchMode, selectedDisciplineIds, textScopedBookIds]
  );

  const applyTextFilters = (next: TextSearchFilters) => {
    setMatchMode(next.matchMode);
    setMatchHarakat(next.matchHarakat);
    setSelectedDisciplineIds(next.disciplineIds);
    setTextScopedBookIds(next.bookIds);
    setTextScopedBookTitle(
      next.bookIds.length === 1
        ? filterBooks.find((b) => b.id === next.bookIds[0])?.title_ar || textScopedBookTitle
        : next.bookIds.length > 1
          ? countBooks(next.bookIds.length, locale)
          : ''
    );
    setShowFilters(false);
    if (textQuery.trim().length >= 2) {
      void executeTextSearch(textQuery, null, next.bookIds, next.disciplineIds, next);
    }
  };
  const closeTextFilters = useCallback(() => setShowFilters(false), []);

  // The desktop side menu picks the side of the switch when this page is already open
  useEffect(() => {
    const pickMode = (e: Event) => setMode((e as CustomEvent<MainSearchMode>).detail);
    window.addEventListener('funun:search-mode', pickMode);
    return () => window.removeEventListener('funun:search-mode', pickMode);
  }, []);

  // Sync book-scoped arrival from Reader (AI Search or Text Search)
  useEffect(() => {
    if (urlMode === 'ai' && urlBookIds.length > 0) {
      setMode('ai');
      setSelectedBookIds(urlBookIds);
      setSelectedAuthorIds([]);
    } else if (urlMode === 'text' && urlBookIds.length > 0) {
      setMode('text');
      setTextScopedBookIds(urlBookIds);
      if (urlBookTitle) setTextScopedBookTitle(urlBookTitle);
    }
  }, [urlMode, urlBookIds, urlBookTitle]);

  // Second tap on Search tab resets in-place (no reload) back to initial AI Search screen
  useEffect(() => {
    const handleReset = () => {
      searchRunIdRef.current += 1;
      setMode('ai');
      setTextQuery('');
      setAiQuery('');
      setHasSearched(false);
      setTextHits([]);
      setCatalogHits([]);
      setNextPageOffset(null);
      setActiveSearchQuery('');
      setScanProgress(null);
      setSelectedDisciplineIds([]);
      setTextScopedBookIds([]);
      setTextScopedBookTitle('');
      setSelectedBookIds([]);
      setSelectedAuthorIds([]);
      setSelectedCategoryIds([]);
      setScopeSheetOpen(false);
      setShowFilters(false);
      setError(null);
      setLoading(false);
      setLoadingMore(false);
      setTabRoute('search', '/');
    };
    window.addEventListener('funun:reset-search', handleReset);
    return () => window.removeEventListener('funun:reset-search', handleReset);
  }, [setTabRoute]);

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

  const [paidPlan] = usePaidPlan();
  const [deepAnswer, setDeepAnswer] = useState(false);

  const handleAiSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = aiQuery.trim();
    if (!trimmed) return;
    const params = new URLSearchParams({
      q: trimmed,
      provider,
      model: selectedModel,
    });
    if (effectiveFilterBookIds.length > 0) {
      params.set('books', effectiveFilterBookIds.join(','));
    }
    if (selectedCategoryIds.length > 0) {
      params.set('categories', selectedCategoryIds.join(','));
    }
    if (paidPlan && deepAnswer) params.set('deep', '1');
    router.push(`/research?${params.toString()}`);
  };

  const showingResults = mode === 'text' && hasSearched;

  return (
    <section
      className={`w-full bg-gold-hero px-4 sm:px-6 lg:px-8 flex flex-col v2:!bg-none v2:!text-foreground ${showingResults ? 'm-results' : 'm-home relative isolate'} ${
        showingResults
          ? 'min-h-[calc(100dvh-7.5rem)] md:min-h-[calc(100dvh-4rem-env(safe-area-inset-top))] lg:min-h-[calc(100dvh-4rem)] justify-start pt-6 pb-10'
          : 'h-[calc(100dvh-3.5rem-3.75rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] sm:h-[calc(100dvh-4rem-3.75rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] md:h-[calc(100dvh-4rem-env(safe-area-inset-top))] lg:h-[calc(100dvh-4rem)] max-md:h-[calc(100dvh-4.5rem-6rem-env(safe-area-inset-top))] max-md:!pt-0 max-md:!pb-0 max-md:[overflow:clip] max-md:[overflow-clip-margin:24px] overflow-hidden overscroll-none justify-between md:justify-center pt-8 pb-5 md:py-12'
      }`}
    >
      <div
        className={`w-full mx-auto flex flex-col flex-1 ${
          showingResults
            ? 'sr-col max-w-3xl justify-start gap-4'
            : // Desktop: free space is split 5:2 above and below, so the box sits a little under the middle
              'max-w-5xl xl:max-w-6xl justify-between md:justify-center gap-8 lg:before:flex-[5] lg:after:flex-[2]'
        }`}
      >
        {/* Top / Upper-Middle Scholarly Heading (AI Search pre-search) or spacer for bottom-anchored Text Search */}
        {!showingResults && (
          <div className="text-center space-y-2.5 my-auto md:my-0 m-hero">
            <div
              aria-hidden="true"
              lang="ar"
              dir="rtl"
              className="m-calli hidden v2:block lg:block text-[var(--head-ink)] [@media(max-height:620px)]:!hidden"
            >
              {locale === 'ar' ? <BrandLettering art={ALFUNOON} scale={96 / ALFUNOON.height} label="الفنون" className="mx-auto" /> : 'الفُنُون'}
            </div>
            {mode === 'ai' ? (
              <>
                <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#292929] dark:text-[#F5F5F5] v2:!text-[var(--head-ink)]">
                  <span className="v2:hidden lg:hidden">{pick(locale, 'Explore Islamic Knowledge', 'ഇസ്‌ലാമിക വിജ്ഞാനം തേടാം', 'استكشف المعرفة الإسلامية')}</span>
                  <span className="hidden v2:inline lg:inline">{pick(locale, 'Explore Islamic knowledge', 'ഇസ്‌ലാമിക വിജ്ഞാനം തേടാം', 'استكشف المعرفة الإسلامية')}</span>
                </h1>
                <p className="text-sm sm:text-base text-[#292929]/85 dark:text-[#A3A3A3] max-w-xl mx-auto v2:!text-[var(--head-ink)]">
                  <span className="v2:hidden lg:hidden">{pick(locale, 'Discover classical Islamic knowledge through intelligent search.', 'ചോദ്യം ചോദിക്കൂ, കിതാബുകളിൽനിന്ന് ഉത്തരം കണ്ടെത്തൂ.', 'اسأل، واحصل على الجواب من أمهات الكتب.')}</span>
                  <span className="hidden v2:inline lg:inline">{pick(locale, 'Search the classical kitabs in Arabic, Malayalam or English.', 'അറബിയിലോ മലയാളത്തിലോ ഇംഗ്ലീഷിലോ കിതാബുകളിൽ തിരയൂ.', 'ابحث في كتب التراث بالعربية أو المليبارية أو الإنجليزية.')}</span>
                </p>
              </>
            ) : (
              <>
                <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#292929] dark:text-[#F5F5F5] v2:!text-[var(--head-ink)]">
                  <span className="v2:hidden lg:hidden">{pick(locale, 'Go Straight to the Source', 'നേരെ മൂലഗ്രന്ഥത്തിലേക്ക്', 'انتقل مباشرةً إلى المصدر')}</span>
                  <span className="hidden v2:inline lg:inline">{pick(locale, 'Explore Islamic knowledge', 'ഇസ്‌ലാമിക വിജ്ഞാനം തേടാം', 'استكشف المعرفة الإسلامية')}</span>
                </h1>
                <p className="text-sm sm:text-base text-[#292929]/85 dark:text-[#A3A3A3] max-w-xl mx-auto v2:!text-[var(--head-ink)]">
                  <span className="v2:hidden lg:hidden">{pick(locale, 'Exact matches across every book, with the page, the volume, and the author.', 'എല്ലാ കിതാബുകളിലും തിരയാം; വാല്യവും പേജും മുസന്നിഫും സഹിതം.', 'مطابقات دقيقة في كل الكتب، مع رقم الصفحة والجزء واسم المؤلف.')}</span>
                  <span className="hidden v2:inline lg:inline">{pick(locale, 'Search the classical kitabs in Arabic, Malayalam or English.', 'അറബിയിലോ മലയാളത്തിലോ ഇംഗ്ലീഷിലോ കിതാബുകളിൽ തിരയൂ.', 'ابحث في كتب التراث بالعربية أو المليبارية أو الإنجليزية.')}</span>
                </p>
              </>
            )}
          </div>
        )}

        {/* Thumb-Friendly Bottom-Anchored (Mobile) / Centered (Desktop) Search Controls */}
        <div className={`w-full space-y-4 ${showingResults ? '' : 'search-controls relative lg:top-[8vh]'}`}>
          <div className={showingResults ? 'space-y-4' : 'folio space-y-4 v2:space-y-0 m-search-card'}>
          {/* Segmented Mode Switch: AI Search vs Text Search (hidden while viewing Text Search results) */}
          {!showingResults && (
            <div className="flex justify-center">
            <div
              role="tablist"
              aria-label={pick(locale, 'Search Modes', 'തിരയുന്ന രീതി', 'نوع البحث')}
              className="m-seg inline-grid grid-cols-2 rounded-2xl border border-[#A77D24]/30 dark:border-border bg-[#FFFDF7]/90 dark:bg-surface p-1.5 shadow-sm w-full max-w-xs v2:max-w-none v2:border-0 v2:shadow-none v2:rounded-xl v2:p-1 v2:bg-primary-soft"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'ai'}
                onClick={() => {
                  setMode('ai');
                  setAiStatusMsg(null);
                }}
                className={`inline-flex items-center justify-center gap-1.5 px-2 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-all ${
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
                className={`inline-flex items-center justify-center gap-1.5 px-2 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-all ${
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
          )}

          {/* MODE A: AI SEARCH */}
          {mode === 'ai' && aiClosed && <AiClosedNotice onTextSearch={() => setMode('text')} />}
          {mode === 'ai' && !aiClosed && (
            <div>
              <form
                onSubmit={handleAiSubmit}
                className="rounded-2xl border border-[#A77D24]/30 dark:border-border bg-surface p-4 sm:p-5 space-y-3 shadow-md focus-within:border-[#A77D24] transition-colors"
              >
                <SelectedScopeBadges
                  locale={locale}
                  books={filterBooks}
                  authors={filterAuthors}
                  categories={filterCategories}
                  selectedBookIds={selectedBookIds}
                  selectedAuthorIds={selectedAuthorIds}
                  selectedCategoryIds={selectedCategoryIds}
                  onRemoveBook={(id) =>
                    setSelectedBookIds((prev) => prev.filter((x) => x !== id))
                  }
                  onRemoveAuthor={(id) =>
                    setSelectedAuthorIds((prev) => prev.filter((x) => x !== id))
                  }
                  onRemoveCategory={(id) =>
                    setSelectedCategoryIds((prev) => prev.filter((x) => x !== id))
                  }
                />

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
                    isPhone
                      ? pick(locale, 'Ask a scholarly question…', 'ചോദ്യം ചോദിക്കൂ...', 'اطرح سؤالك العلمي...')
                      : pick(locale, 'Ask a scholarly question in Arabic, Malayalam, or English...', 'മലയാളത്തിലോ അറബിയിലോ ഇംഗ്ലീഷിലോ ചോദിക്കൂ...', 'اطرح سؤالك العلمي...')
                  }
                  className="w-full resize-none bg-transparent text-sm sm:text-base text-foreground placeholder:text-muted-foreground focus:outline-none leading-relaxed font-arabic"
                />

                <div className="m-tools flex items-center justify-between gap-1.5 flex-nowrap pt-3 border-t border-border">
                  {/* Left: Compact Recent Chats Icon */}
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      data-haptic="selection"
                      onClick={() => void openRecentChatsModal()}
                      aria-label={pick(locale, 'Recent Chats', 'മുൻ ചാറ്റുകൾ', 'المحادثات السابقة')}
                      title={pick(locale, 'Recent Chats', 'മുൻ ചാറ്റുകൾ', 'المحادثات السابقة')}
                      className="w-9 h-9 rounded-xl border border-border bg-background hover:border-primary text-foreground flex items-center justify-center transition-colors shrink-0"
                    >
                      <History className="w-4 h-4 text-primary" />
                    </button>
                    <DeepSwitch plan={paidPlan} deep={deepAnswer} onToggle={() => setDeepAnswer((v) => !v)} />
                  </div>

                  {/* Right: Filter Scope Button + Ask Button */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      data-haptic="selection"
                      onClick={() => setScopeSheetOpen(true)}
                      aria-label={pick(locale, 'Search scope', 'തിരയേണ്ട ഇടം', 'نطاق البحث')}
                      title={pick(locale, 'Search scope', 'തിരയേണ്ട ഇടം', 'نطاق البحث')}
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
                className="m-textform flex items-center gap-2 rounded-2xl border border-[#A77D24]/30 dark:border-border bg-surface ps-4 pe-2 py-2 shadow-md focus-within:border-[#A77D24] transition-colors"
              >
                <input
                  type="text"
                  value={textQuery}
                  onChange={(e) => setTextQuery(e.target.value)}
                  placeholder={isPhone ? pick(locale, 'Search a word or phrase in the kitabs…', 'വാക്കോ വാചകമോ തിരയൂ...', 'ابحث عن كلمة أو عبارة...') : dict.searchPage.placeholder}
                  className="flex-1 min-w-0 bg-transparent text-sm sm:text-base text-foreground placeholder:text-muted-foreground focus:outline-none font-arabic"
                />
                {showingResults && (
                  <button
                    type="button"
                    onClick={() => {
                      searchRunIdRef.current += 1;
                      setScanProgress(null);
                      setHasSearched(false);
                      setTextHits([]);
                      setCatalogHits([]);
                      setNextPageOffset(null);
                      setTextQuery('');
                    }}
                    aria-label={dict.searchPage.clearResults}
                    className="p-2 rounded-xl text-muted-foreground hover:bg-muted"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowFilters(true)}
                  aria-label={dict.searchPage.toggleFilters}
                  className={`p-2 rounded-xl transition-colors ${
                    matchMode === 'phrase' ||
                    matchHarakat ||
                    selectedDisciplineIds.length > 0 ||
                    textScopedBookIds.length > 0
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

              {/* Horizontal Scrollable Discipline Filter Chips (hidden when scoped to a specific book from Reader) */}
              <div className={`sr-chips flex items-center gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden pb-1 ${showingResults || textScopedBookIds.length > 0 ? '' : 'v2:hidden lg:hidden'}`}>
                {textScopedBookIds.length === 0 ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDisciplineIds([]);
                        if (textQuery.trim().length >= 2) {
                          void executeTextSearch(textQuery, null, undefined, []);
                        }
                      }}
                      aria-pressed={selectedDisciplineIds.length === 0}
                      className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                        selectedDisciplineIds.length === 0
                          ? 'border-[#292929] bg-[#292929] text-[#FFFDF7] dark:border-primary dark:bg-primary dark:text-[#171717]'
                          : 'border-[#292929]/20 bg-[#FFFDF7]/85 text-[#292929] hover:bg-[#FFFDF7] dark:border-border dark:bg-surface dark:text-muted-foreground dark:hover:text-foreground'
                      }`}
                    >
                      {pick(locale, 'All Disciplines', 'എല്ലാം', 'الكل')}
                    </button>
                    {disciplines.map((disc) => {
                      const isActive = selectedDisciplineIds.includes(disc.id);
                      return (
                        <button
                          key={disc.id}
                          type="button"
                          onClick={() => {
                            setSelectedDisciplineIds([disc.id]);
                            if (textQuery.trim().length >= 2) {
                              void executeTextSearch(textQuery, null, undefined, [disc.id]);
                            }
                          }}
                          aria-pressed={isActive}
                          className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                            isActive
                              ? 'border-[#292929] bg-[#292929] text-[#FFFDF7] dark:border-primary dark:bg-primary dark:text-[#171717]'
                              : 'border-[#292929]/20 bg-[#FFFDF7]/85 text-[#292929] hover:bg-[#FFFDF7] dark:border-border dark:bg-surface dark:text-muted-foreground dark:hover:text-foreground'
                          }`}
                        >
                          <span lang="ar" className="font-arabic">
                            {disc.name_ar}
                          </span>
                          <small className="ms-1.5 text-[11px] opacity-70">{disc.book_count}</small>
                        </button>
                      );
                    })}
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setTextScopedBookIds([]);
                      setTextScopedBookTitle('');
                      if (textQuery.trim().length >= 2) {
                        void executeTextSearch(textQuery, null, []);
                      }
                    }}
                    aria-pressed
                    className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold border border-[#292929] bg-[#292929] text-[#FFFDF7] dark:border-primary dark:bg-primary dark:text-[#171717] transition-colors"
                  >
                    <BookOpen className="w-3.5 h-3.5 shrink-0" />
                    <span dir="rtl" lang="ar" className="font-arabic truncate max-w-[260px]">
                      {textScopedBookTitle ||
                        (pick(locale, 'In the selected book only', 'തിരഞ്ഞെടുത്ത കിതാബിൽ മാത്രം', 'في الكتاب المحدد فقط'))}
                    </span>
                    <span className="ms-1 opacity-80">×</span>
                  </button>
                )}
              </div>

              {error && (
                <div className="rounded-xl border border-red-500/40 bg-surface p-3.5 text-xs text-red-700 dark:text-red-300 shadow-xs">
                  {translateMessage(error, locale)}
                </div>
              )}

              {hasSearched && !loading && (
                <div className="space-y-2.5 pt-1">
                  <div className="px-1">
                    <div className="flex items-baseline justify-between gap-3 text-[13px] text-muted-foreground">
                      <span>
                        <b className="text-[15.5px] text-foreground">
                          {dict.searchPage.foundResults.replace('{count}', String(totalTextMatchCount + catalogHits.length))}
                        </b>
                        {groupedBookResults.length > 0 && <span className="ms-1.5">({countBooks(groupedBookResults.length, locale)})</span>}
                      </span>
                      {scanProgress && scanProgress.scannedBooks < scanProgress.totalBooks && (
                        <span className="text-[12.5px] tabular-nums text-end">
                          {pick(locale, `Scanning ${scanProgress.scannedBooks} of ${scanProgress.totalBooks}`, `തിരയുന്നു ${scanProgress.scannedBooks}/${scanProgress.totalBooks}`, `جاري البحث ${scanProgress.scannedBooks} من ${scanProgress.totalBooks}`)}
                        </span>
                      )}
                    </div>
                    {scanProgress && scanProgress.scannedBooks < scanProgress.totalBooks && (
                      <div className="mt-2 h-1 overflow-hidden rounded-full bg-muted">
                        <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${(scanProgress.scannedBooks / scanProgress.totalBooks) * 100}%` }} />
                      </div>
                    )}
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
                            ? pick(locale, 'Loading...', 'ലോഡ് ചെയ്യുന്നു...', 'جارٍ التحميل...')
                            : pick(locale, 'Load More', 'കൂടുതൽ കാണുക', 'تحميل المزيد')}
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
      </div>

      <SearchScopeSheet
        open={scopeSheetOpen}
        onClose={() => setScopeSheetOpen(false)}
        locale={locale}
        loading={filterLoading}
        books={filterBooks}
        authors={filterAuthors}
        categories={filterCategories}
        selectedBookIds={selectedBookIds}
        selectedAuthorIds={selectedAuthorIds}
        selectedCategoryIds={selectedCategoryIds}
        onToggleBook={(id) =>
          setSelectedBookIds((prev) =>
            prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
          )
        }
        onToggleAuthor={(id) =>
          setSelectedAuthorIds((prev) =>
            prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
          )
        }
        onToggleCategory={(id) =>
          setSelectedCategoryIds((prev) =>
            prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
          )
        }
        onClearAll={() => {
          setSelectedBookIds([]);
          setSelectedAuthorIds([]);
          setSelectedCategoryIds([]);
        }}
      />

      {showFilters && (
        <TextSearchFilterModal
          onClose={closeTextFilters}
          onApply={applyTextFilters}
          initial={{
            bookIds: textScopedBookIds,
            disciplineIds: selectedDisciplineIds,
            matchMode,
            matchHarakat,
          }}
          loading={filterLoading}
          books={filterBooks}
          authors={filterAuthors}
          categories={filterCategories}
        />
      )}

      <RecentChatsModal
        open={recentsModalOpen}
        onClose={() => setRecentsModalOpen(false)}
        conversations={recentChats}
        activeConversationId={null}
        onSelectConversation={(id) => {
          setRecentsModalOpen(false);
          router.push(`/research?id=${encodeURIComponent(id)}`);
        }}
        onNewChat={() => {
          setRecentsModalOpen(false);
          setAiQuery('');
        }}
        locale={locale}
      />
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
