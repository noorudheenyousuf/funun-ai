'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Globe,
  Search,
  SlidersHorizontal,
  BookOpen,
  Loader2,
  ArrowUpRight,
} from 'lucide-react';
import { useUI } from '@/components/layout/UIProvider';

type SearchScope = 'content' | 'titles' | 'authors' | 'disciplines';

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
      <mark key={i} className="bg-primary/25 text-foreground rounded px-0.5">
        {part}
      </mark>
    ) : (
      <React.Fragment key={i}>{part}</React.Fragment>
    )
  );
}

function SearchContent() {
  const searchParams = useSearchParams();
  const { dict } = useUI();

  const initialQ = searchParams.get('q') || '';
  const [query, setQuery] = useState(initialQ);
  const [scope, setScope] = useState<SearchScope>('content');
  const [searchMode, setSearchMode] = useState<'keyword' | 'phrase'>('keyword');
  const [madhhab, setMadhhab] = useState('all');
  const [matchHarakat, setMatchHarakat] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [textHits, setTextHits] = useState<TextSearchHit[]>([]);
  const [catalogHits, setCatalogHits] = useState<CatalogHit[]>([]);

  const executeSearch = useCallback(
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
        if (scope === 'titles' || scope === 'authors') {
          const res = await fetch(`/api/v1/catalog?q=${encodeURIComponent(trimmed)}`);
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || 'Catalog search failed.');
          const filtered = (data.results || []).filter((item: CatalogHit) =>
            scope === 'titles' ? item.kind === 'book' : item.kind === 'author'
          );
          setCatalogHits(filtered);
          setTextHits([]);
        } else {
          const res = await fetch('/api/v1/search', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              query: trimmed,
              mode: searchMode,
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
    [dict.searchPage.minCharsError, madhhab, matchHarakat, scope, searchMode]
  );

  // Hydrate & auto-run when arriving from Homepage Hero or Search History (?q=...)
  useEffect(() => {
    if (initialQ.trim().length >= 2) {
      setQuery(initialQ);
      void executeSearch(initialQ);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQ]);

  const scopeCards: Array<{ id: SearchScope; title: string; desc: string }> = [
    { id: 'content', title: dict.searchPage.scopeContent, desc: dict.searchPage.scopeContentDesc },
    { id: 'titles', title: dict.searchPage.scopeTitles, desc: dict.searchPage.scopeTitlesDesc },
    { id: 'authors', title: dict.searchPage.scopeAuthors, desc: dict.searchPage.scopeAuthorsDesc },
    {
      id: 'disciplines',
      title: dict.searchPage.scopeDisciplines,
      desc: dict.searchPage.scopeDisciplinesDesc,
    },
  ];

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-8">
      {/* Page Header */}
      <div className="space-y-1">
        <span className="text-xs font-semibold uppercase tracking-wider text-primary-strong">
          {dict.searchPage.eyebrow}
        </span>
        <h1 className="text-2xl font-bold text-foreground">{dict.searchPage.title}</h1>
        <p className="text-xs text-muted-foreground">{dict.searchPage.subtitle}</p>
      </div>

      {/* Search Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void executeSearch(query);
        }}
        className="flex items-center gap-2 rounded-2xl border border-border bg-surface ps-4 pe-2 py-2 shadow-xs focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20"
      >
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={dict.searchPage.placeholder}
          className="flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none font-arabic"
        />
        <button
          type="button"
          onClick={() => setShowFilters((v) => !v)}
          aria-label={dict.searchPage.toggleFilters}
          className={`p-2 rounded-xl transition-colors ${
            showFilters ? 'bg-primary/15 text-primary-strong' : 'text-muted-foreground hover:bg-muted'
          }`}
        >
          <SlidersHorizontal className="w-4 h-4" />
        </button>
        <button
          type="submit"
          disabled={loading}
          aria-label={dict.searchBox.submitText}
          className="w-10 h-10 rounded-xl bg-[#123C32] hover:bg-[#17483D] text-[#F7F5EF] flex items-center justify-center shrink-0 transition-colors disabled:opacity-60"
        >
          {loading ? (
            <Loader2 className="w-4 h-4 animate-spin text-primary" />
          ) : (
            <Search className="w-4 h-4 text-primary" />
          )}
        </button>
      </form>

      {/* Collapsible Filters */}
      {showFilters && (
        <div className="rounded-2xl border border-border bg-surface p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block font-semibold text-muted-foreground mb-1">
              {dict.searchPage.matchMode}
            </label>
            <select
              value={searchMode}
              onChange={(e) => setSearchMode(e.target.value as 'keyword' | 'phrase')}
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
              className="rounded border-border accent-[#C49A52]"
            />
            <span className="text-foreground font-medium">{dict.searchPage.matchHarakat}</span>
          </label>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3.5 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Results View */}
      {hasSearched && !loading ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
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
              className="text-primary-strong font-semibold hover:underline"
            >
              {dict.searchPage.clearResults}
            </button>
          </div>

          {textHits.length === 0 && catalogHits.length === 0 && !error && (
            <div className="rounded-2xl border border-border bg-surface p-8 text-center space-y-2">
              <BookOpen className="w-7 h-7 text-primary mx-auto" />
              <p className="text-sm font-bold text-foreground">{dict.searchPage.noResultsTitle}</p>
              <p className="text-xs text-muted-foreground">{dict.searchPage.noResultsDesc}</p>
            </div>
          )}

          {catalogHits.map((hit) => (
            <div
              key={`${hit.kind}-${hit.id}`}
              className="rounded-2xl border border-border bg-surface p-4 flex items-center justify-between gap-4"
            >
              <div>
                <span className="text-[10px] uppercase font-bold text-primary-strong">
                  {hit.kind}
                </span>
                <h3 dir="rtl" lang="ar" className="font-classical text-lg font-bold text-foreground">
                  {hit.name_ar}
                </h3>
              </div>
              {hit.kind === 'book' && hit.slug && (
                <Link
                  href={`/read/${hit.slug}/1`}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#123C32] text-[#F7F5EF] text-xs font-semibold"
                >
                  <span>{dict.searchPage.read}</span>
                  <ArrowUpRight className="w-3.5 h-3.5 text-primary" />
                </Link>
              )}
            </div>
          ))}

          {textHits.map((hit) => (
            <div
              key={hit.text_block_id}
              className="rounded-2xl border border-border bg-surface p-5 space-y-3 hover:border-primary/50 transition-colors"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs border-b border-border pb-2.5">
                <div dir="rtl" lang="ar" className="font-arabic font-bold text-primary-strong">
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
                {highlightMatch(hit.original_text, query)}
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
      ) : (
        <div className="space-y-4 pt-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
            <Globe className="w-4 h-4 text-primary" />
            <span>{dict.searchPage.eyebrow}</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {scopeCards.map((card) => {
              const active = scope === card.id;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => setScope(card.id)}
                  className={`text-start rounded-2xl border p-4 transition-all space-y-1 ${
                    active
                      ? 'border-primary bg-primary/10 shadow-xs'
                      : 'border-border bg-surface hover:border-primary/50'
                  }`}
                >
                  <div className="text-sm font-bold text-foreground">{card.title}</div>
                  <div className="text-xs text-muted-foreground leading-relaxed">{card.desc}</div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export default function UserAdvancedSearchPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-3xl mx-auto py-12 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-primary" />
        </div>
      }
    >
      <SearchContent />
    </Suspense>
  );
}
