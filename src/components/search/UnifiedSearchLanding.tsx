'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Sparkles,
  Search,
  SlidersHorizontal,
  BookOpen,
  Loader2,
  ArrowUpRight,
  ArrowUp,
  Layers,
  MessageSquare,
  ChevronDown,
  Check,
  X,
} from 'lucide-react';
import { useUI } from '@/components/layout/UIProvider';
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

function UnifiedSearchInner({
  defaultMode = 'ai',
  conversations = [],
}: UnifiedSearchLandingProps) {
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
  const [aiScope, setAiScope] = useState<'all' | 'category' | 'books'>('all');
  const [aiStatusMsg, setAiStatusMsg] = useState<string | null>(null);
  const [openModal, setOpenModal] = useState<'model' | 'scope' | null>(null);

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
      desc: locale === 'ar' ? 'نموذج Anthropic للنصوص الطويلة' : 'Anthropic deep text analysis model',
    },
  ];

  const scopeOptions: Array<{ id: 'all' | 'category' | 'books'; label: string }> = [
    { id: 'all', label: dict.researchPage.scopeAll },
    { id: 'category', label: dict.researchPage.scopeCategory },
    { id: 'books', label: dict.researchPage.scopeBooks },
  ];

  const activeModelLabel =
    modelOptions.find((m) => m.id === provider)?.label || 'Gemini';
  const activeScopeLabel =
    scopeOptions.find((s) => s.id === aiScope)?.label || dict.researchPage.scopeAll;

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
    if (!aiQuery.trim()) return;
    setAiStatusMsg(
      locale === 'ar'
        ? 'البحث الذكي قيد التفعيل حالياً — يمكنك تجربة البحث النصي المباشر الآن.'
        : 'AI generation is activating soon — you can run a direct Text Search now.'
    );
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
                      onClick={() => setOpenModal('scope')}
                      aria-label={dict.researchPage.scopeLabel}
                      className="inline-flex items-center gap-1 rounded-xl border border-border bg-background hover:border-primary px-2.5 py-2 text-xs font-medium text-foreground transition-colors min-w-0 truncate"
                    >
                      <Layers className="w-3.5 h-3.5 text-primary shrink-0" />
                      <span className="truncate">{activeScopeLabel}</span>
                      <ChevronDown className="w-3 h-3 text-muted-foreground shrink-0" />
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={!aiQuery.trim()}
                    aria-label={dict.searchBox.submitAi}
                    className="w-9 h-9 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground flex items-center justify-center transition-colors disabled:opacity-50 shrink-0"
                  >
                    <ArrowUp className="w-4 h-4" />
                  </button>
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

              {conversations.length > 0 && (
                <div className="space-y-2.5 pt-2">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-[#292929]/80 dark:text-muted-foreground flex items-center gap-2">
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>{dict.researchPage.recentSessions}</span>
                  </h2>
                  <div className="space-y-2">
                    {conversations.map((conv) => (
                      <div
                        key={conv.id}
                        className="rounded-xl border border-border bg-surface p-3.5 flex items-center justify-between gap-3 shadow-xs"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-foreground truncate">
                            {conv.title}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {conv.selected_provider} • {conv.selected_model}
                          </p>
                        </div>
                        <span className="text-[11px] text-muted-foreground shrink-0">
                          {new Date(conv.updated_at).toLocaleDateString()}
                        </span>
                      </div>
                    ))}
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
                <div className="rounded-2xl border border-border bg-surface p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs shadow-sm">
                  <div>
                    <label className="block font-semibold text-muted-foreground mb-1">
                      {dict.searchPage.matchMode}
                    </label>
                    <select
                      value={matchMode}
                      onChange={(e) => setMatchMode(e.target.value as 'keyword' | 'phrase')}
                      className="w-full rounded-xl border border-border bg-background px-3 py-2 text-foreground"
                    >
                      <option value="keyword">{dict.searchPage.modeKeyword}</option>
                      <option value="phrase">{dict.searchPage.modePhrase}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-muted-foreground mb-1">
                      {dict.searchPage.madhhab}
                    </label>
                    <select
                      value={madhhab}
                      onChange={(e) => setMadhhab(e.target.value)}
                      className="w-full rounded-xl border border-border bg-background px-3 py-2 text-foreground"
                    >
                      <option value="all">{dict.searchPage.allMadhhabs}</option>
                      <option value="Shafii">Shafi&apos;i (الشافعي)</option>
                      <option value="Hanafi">Hanafi (الحنفي)</option>
                      <option value="Maliki">Maliki (المالكي)</option>
                      <option value="Hanbali">Hanbali (الحنبلي)</option>
                    </select>
                  </div>
                  <label className="sm:col-span-2 flex items-center gap-2 pt-1 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={matchHarakat}
                      onChange={(e) => setMatchHarakat(e.target.checked)}
                      className="rounded border-border accent-[#C49A3A]"
                    />
                    <span className="text-foreground font-medium">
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
                        {highlightMatch(hit.original_text, textQuery)}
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

      {/* Themed Custom Modal for AI Model & Search Scope Selection */}
      {openModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-3 sm:p-4"
        >
          <div
            className="fixed inset-0 bg-black/45 backdrop-blur-[2px]"
            onClick={() => setOpenModal(null)}
          />
          <div className="relative z-10 w-full max-w-sm rounded-2xl border border-[#C49A3A]/40 dark:border-border bg-surface text-foreground shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3.5 bg-[#C49A3A] text-[#292929] dark:bg-[#292929] dark:text-[#F5F5F5] border-b border-[#A77D24]/25 dark:border-border">
              <div className="flex items-center gap-2 text-sm font-bold">
                {openModal === 'model' ? (
                  <>
                    <Sparkles className="w-4 h-4 dark:text-primary" />
                    <span>{dict.researchPage.modelLabel}</span>
                  </>
                ) : (
                  <>
                    <Layers className="w-4 h-4 dark:text-primary" />
                    <span>{dict.researchPage.scopeLabel}</span>
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={() => setOpenModal(null)}
                aria-label="Close"
                className="p-1 rounded-lg hover:bg-black/10 dark:hover:bg-white/10 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 space-y-1.5">
              {openModal === 'model'
                ? modelOptions.map((opt) => {
                    const selected = provider === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setProvider(opt.id);
                          setOpenModal(null);
                        }}
                        className={`w-full text-start rounded-xl border px-3.5 py-3 flex items-center justify-between gap-3 transition-colors ${
                          selected
                            ? 'border-primary bg-primary-soft/70 text-foreground'
                            : 'border-border bg-background hover:border-primary/60 text-foreground'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-bold">{opt.label}</div>
                          <div className="text-[11px] text-muted-foreground">{opt.desc}</div>
                        </div>
                        {selected && <Check className="w-4 h-4 text-primary shrink-0" />}
                      </button>
                    );
                  })
                : scopeOptions.map((opt) => {
                    const selected = aiScope === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setAiScope(opt.id);
                          setOpenModal(null);
                        }}
                        className={`w-full text-start rounded-xl border px-3.5 py-3 flex items-center justify-between gap-3 transition-colors ${
                          selected
                            ? 'border-primary bg-primary-soft/70 text-foreground'
                            : 'border-border bg-background hover:border-primary/60 text-foreground'
                        }`}
                      >
                        <span className="text-sm font-semibold">{opt.label}</span>
                        {selected && <Check className="w-4 h-4 text-primary shrink-0" />}
                      </button>
                    );
                  })}
            </div>
          </div>
        </div>
      )}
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
