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
  Check,
} from 'lucide-react';
import { useUI } from '@/components/layout/UIProvider';
import { GoldGlassModal } from '@/components/ui/GoldGlassModal';
import { GoldGlassDropdown } from '@/components/ui/GoldGlassDropdown';
import { cleanShamelaPlainText } from '@/lib/arabic/shamelaMarkup';
import type { AIProviderKey, ConversationRecord } from '@/types/database';

type MainSearchMode = 'ai' | 'text';
type TextSearchScope = 'content' | 'titles' | 'authors';

interface TextSearchHit {
  text_block_id: string;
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
  readerUrl: string;
}

interface CatalogHit {
  kind: 'book' | 'author';
  id: string;
  slug: string;
  name_ar: string;
  name_en: string;
}

function highlightMatch(text: string, term: string): React.ReactNode {
  const clean = term.trim();
  if (clean.length < 2) return text;
  const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = text.split(new RegExp(`(${escaped})`, 'gi'));
  if (parts.length <= 1) return text;
  return parts.map((part, i) =>
    part.toLowerCase() === clean.toLowerCase() ? (
      <mark key={i} className="bg-primary-soft text-foreground rounded px-0.5">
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

  const urlQuery = searchParams.get('q') || '';
  const urlMode = searchParams.get('mode');
  const initialMode: MainSearchMode =
    urlMode === 'text' ? 'text' : urlMode === 'ai' ? 'ai' : urlQuery ? 'text' : defaultMode;

  const [mode, setMode] = useState<MainSearchMode>(initialMode);

  // AI Search state
  const [aiQuery, setAiQuery] = useState(initialMode === 'ai' ? urlQuery : '');
  const [provider, setProvider] = useState<AIProviderKey>('gemini');
  const [aiStatusMsg, setAiStatusMsg] = useState<string | null>(null);
  const [openModal, setOpenModal] = useState<'model' | 'filter' | null>(null);

  // Books & Authors Filter Modal state
  const [filterBooks, setFilterBooks] = useState<FilterBookOption[]>([]);
  const [filterAuthors, setFilterAuthors] = useState<FilterAuthorOption[]>([]);
  const [filterLoaded, setFilterLoaded] = useState(false);
  const [selectedBookIds, setSelectedBookIds] = useState<string[]>([]);
  const [selectedAuthorIds, setSelectedAuthorIds] = useState<string[]>([]);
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

  const modelOptions: Array<{ id: AIProviderKey; label: string; desc: string }> = [
    {
      id: 'gemini',
      label: 'Gemini',
      desc: locale === 'ar' ? 'نموذج Google للبحث العلمي' : 'Google scholarly reasoning model',
    },
    {
      id: 'openai',
      label: 'ChatGPT',
      desc: locale === 'ar' ? 'نموذج OpenAI للتحليل الفقهي' : 'OpenAI structured research model',
    },
    {
      id: 'anthropic',
      label: 'Claude',
      desc: locale === 'ar' ? 'متاح في النسخة المميزة Premium' : 'Available in Funun AI Premium',
    },
    {
      id: 'groq',
      label: 'Groq',
      desc: locale === 'ar' ? 'نموذج Llama فائق السرعة' : 'Ultra-fast Llama 3.3 70B research model',
    },
  ];

  const activeModelLabel =
    modelOptions.find((m) => m.id === provider)?.label || 'Gemini';

  // Text Search state
  const [textQuery, setTextQuery] = useState(initialMode === 'text' ? urlQuery : '');
  const [textScope, setTextScope] = useState<TextSearchScope>('content');
  const [matchMode, setMatchMode] = useState<'keyword' | 'phrase'>('keyword');
  const [madhhab, setMadhhab] = useState('all');
  const [matchHarakat, setMatchHarakat] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [textHits, setTextHits] = useState<TextSearchHit[]>([]);
  const [catalogHits, setCatalogHits] = useState<CatalogHit[]>([]);

  const executeTextSearch = useCallback(
    async (rawQuery: string) => {
      const trimmed = rawQuery.trim();
      if (trimmed.length < 2) {
        setError(dict.searchPage.minCharsError);
        return;
      }

      setLoading(true);
      setError(null);
      setHasSearched(true);

      try {
        if (textScope === 'titles' || textScope === 'authors') {
          const res = await fetch(`/api/v1/catalog?q=${encodeURIComponent(trimmed)}`);
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Catalog search failed.');
          const filtered = (data.results || []).filter((item: CatalogHit) =>
            textScope === 'titles' ? item.kind === 'book' : item.kind === 'author'
          );
          setCatalogHits(filtered);
          setTextHits([]);
        } else {
          const res = await fetch('/api/v1/search', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              query: trimmed,
              mode: matchMode,
              matchDiacritics: matchHarakat,
              madhhabs: madhhab === 'all' ? undefined : [madhhab],
            }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Search failed.');
          setTextHits(data.results || []);
          setCatalogHits([]);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Search request failed.');
      } finally {
        setLoading(false);
      }
    },
    [dict.searchPage.minCharsError, madhhab, matchHarakat, matchMode, textScope]
  );

  useEffect(() => {
    if (urlQuery.trim().length >= 2 && initialMode === 'text') {
      setMode('text');
      setTextQuery(urlQuery);
      void executeTextSearch(urlQuery);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlQuery]);

  const handleAiSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = aiQuery.trim();
    if (!trimmed) return;
    const params = new URLSearchParams({
      q: trimmed,
      provider,
    });
    if (effectiveFilterBookIds.length > 0) {
      params.set('books', effectiveFilterBookIds.join(','));
    }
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
        className={`max-w-3xl w-full mx-auto flex flex-col flex-1 ${
          showingResults
            ? 'justify-start gap-6'
            : 'justify-between lg:justify-center gap-8'
        }`}
      >
        {/* Top / Upper-Middle Scholarly Heading */}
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
                <div className="rounded-xl border border-[#A77D24]/30 bg-surface px-4 py-3 text-xs text-foreground flex flex-wrap items-center justify-between gap-2 shadow-xs">
                  <span>{aiStatusMsg}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('text');
                      setTextQuery(aiQuery);
                      void executeTextSearch(aiQuery);
                    }}
                    className="inline-flex items-center gap-1 font-semibold text-primary-strong hover:underline shrink-0"
                  >
                    <Search className="w-3.5 h-3.5" />
                    <span>{dict.searchBox.textMode}</span>
                  </button>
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

              <div className="flex flex-wrap items-center justify-center gap-2">
                {(
                  [
                    { id: 'content', label: dict.searchPage.scopeContent },
                    { id: 'titles', label: dict.searchPage.scopeTitles },
                    { id: 'authors', label: dict.searchPage.scopeAuthors },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTextScope(item.id)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                      textScope === item.id
                        ? 'border-[#292929] bg-[#292929] text-[#FFFDF7] dark:border-primary dark:bg-primary dark:text-[#171717]'
                        : 'border-[#292929]/20 bg-[#FFFDF7]/80 text-[#292929] hover:bg-[#FFFDF7] dark:border-border dark:bg-surface dark:text-muted-foreground dark:hover:text-foreground'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {showFilters && (
                <div className="rounded-2xl gold-glass-surface animate-gold-glass-in p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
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
                  <div>
                    <label className="block font-semibold mb-1.5 opacity-80">
                      {dict.searchPage.madhhab}
                    </label>
                    <GoldGlassDropdown
                      ariaLabel={dict.searchPage.madhhab}
                      value={madhhab}
                      onChange={setMadhhab}
                      options={[
                        { value: 'all', label: dict.searchPage.allMadhhabs },
                        { value: 'Shafii', label: "Shafi'i (الشافعي)" },
                        { value: 'Hanafi', label: 'Hanafi (الحنفي)' },
                        { value: 'Maliki', label: 'Maliki (المالكي)' },
                        { value: 'Hanbali', label: 'Hanbali (الحنبلي)' },
                      ]}
                    />
                  </div>
                  <label className="sm:col-span-2 flex items-center gap-2 pt-1 cursor-pointer select-none">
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
                  <div className="flex items-center justify-between text-xs text-[#292929] dark:text-muted-foreground font-medium">
                    <span>
                      {dict.searchPage.foundResults.replace(
                        '{count}',
                        String(textHits.length + catalogHits.length)
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setHasSearched(false);
                        setTextHits([]);
                        setCatalogHits([]);
                      }}
                      className="font-semibold underline hover:opacity-80"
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

                  {textHits.map((hit) => (
                    <div
                      key={hit.text_block_id}
                      className="rounded-2xl border border-border bg-surface p-5 space-y-3 hover:border-primary/70 transition-colors shadow-sm"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs border-b border-border pb-2.5">
                        <div
                          dir="rtl"
                          lang="ar"
                          className="font-arabic font-bold text-primary-strong"
                        >
                          {hit.book_title_ar}
                          {hit.author_name_ar ? ` — ${hit.author_name_ar}` : ''}
                        </div>
                        <span className="font-mono text-[11px] px-2.5 py-0.5 rounded-full bg-muted text-foreground">
                          ج {hit.volume_label || hit.volume_number} / ص{' '}
                          {hit.printed_page_number ?? hit.page_number}
                        </span>
                      </div>

                      <blockquote
                        dir="rtl"
                        lang="ar"
                        className="arabic-classical text-lg text-foreground leading-loose"
                      >
                        {highlightMatch(cleanShamelaPlainText(hit.original_text), textQuery)}
                      </blockquote>

                      <div className="flex items-center justify-between pt-1 text-xs">
                        <span className="text-muted-foreground font-arabic">
                          {hit.section_title_ar || hit.edition_name_ar}
                        </span>
                        <Link
                          href={hit.readerUrl}
                          className="inline-flex items-center gap-1 font-semibold text-primary-strong hover:underline"
                        >
                          <span>{dict.searchPage.openExactPage}</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                    </div>
                  ))}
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
              const selected = provider === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-haptic="selection"
                  onClick={() => {
                    setProvider(opt.id);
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
                      {selectedBookIds.length}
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
                              setSelectedBookIds((prev) =>
                                prev.includes(book.id)
                                  ? prev.filter((id) => id !== book.id)
                                  : [...prev, book.id]
                              )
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
