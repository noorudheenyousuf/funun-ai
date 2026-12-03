'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Globe, Search, SlidersHorizontal, BookOpen, Loader2, ArrowUpRight } from 'lucide-react';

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

const SCOPE_CARDS: Array<{
  id: SearchScope;
  title: string;
  titleAr: string;
  desc: string;
}> = [
  {
    id: 'content',
    title: 'Book Content',
    titleAr: 'نصوص الكتب',
    desc: 'Search inside classical Arabic texts for exact or normalized passages',
  },
  {
    id: 'titles',
    title: 'Book Titles',
    titleAr: 'عناوين الكتب',
    desc: 'Find books by their Arabic or English scholarly titles',
  },
  {
    id: 'authors',
    title: 'Author Names',
    titleAr: 'أسماء المؤلفين',
    desc: 'Discover works by classical and contemporary Islamic scholars',
  },
  {
    id: 'disciplines',
    title: 'Disciplines (الفنون)',
    titleAr: 'العلوم والفنون',
    desc: 'Explore subjects like Fiqh, Tafsir, Hadith, Usul al-Fiqh, and more',
  },
];

export default function UserAdvancedSearchPage() {
  const [query, setQuery] = useState('');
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

  const runSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setError('Please enter at least 2 characters.');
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
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-10">
      {/* Pill Search Input Bar */}
      <form
        onSubmit={runSearch}
        className="flex items-center gap-2 rounded-full border border-border bg-surface pl-5 pr-2 py-1.5 shadow-sm focus-within:ring-2 focus-within:ring-primary/30"
      >
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search Arabic texts, titles, or authors..."
          className="flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none font-arabic"
        />
        <button
          type="button"
          onClick={() => setShowFilters((v) => !v)}
          aria-label="Toggle Search Filters"
          className={`p-2 rounded-full transition-colors ${
            showFilters ? 'bg-primary/15 text-primary' : 'text-muted-foreground hover:bg-muted'
          }`}
        >
          <SlidersHorizontal className="w-4 h-4" />
        </button>
        <button
          type="submit"
          disabled={loading}
          aria-label="Run Search"
          className="w-10 h-10 rounded-full bg-primary hover:bg-primary-hover text-primary-foreground flex items-center justify-center shrink-0 transition-colors disabled:opacity-60"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
        </button>
      </form>

      {/* Collapsible Filter Panel */}
      {showFilters && (
        <div className="rounded-2xl border border-border bg-surface p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block font-semibold text-muted-foreground mb-1">Match Mode</label>
            <select
              value={searchMode}
              onChange={(e) => setSearchMode(e.target.value as 'keyword' | 'phrase')}
              className="w-full rounded-xl border border-border bg-background px-3 py-2"
            >
              <option value="keyword">Arabic Keywords (Normalized)</option>
              <option value="phrase">Exact Arabic Phrase</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold text-muted-foreground mb-1">Madhhab</label>
            <select
              value={madhhab}
              onChange={(e) => setMadhhab(e.target.value)}
              className="w-full rounded-xl border border-border bg-background px-3 py-2"
            >
              <option value="all">All Madhhabs (Shafi&apos;i Priority)</option>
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
              className="rounded border-border text-primary focus:ring-primary"
            />
            <span className="text-foreground font-medium">
              Match exact Arabic Harakat / Diacritics (البحث بالتشكيل الدقيق)
            </span>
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
              Found <strong>{textHits.length + catalogHits.length}</strong> result(s)
            </span>
            <button
              type="button"
              onClick={() => {
                setHasSearched(false);
                setTextHits([]);
                setCatalogHits([]);
              }}
              className="text-primary font-semibold hover:underline"
            >
              Clear Results
            </button>
          </div>

          {textHits.length === 0 && catalogHits.length === 0 && !error && (
            <div className="rounded-2xl border border-border bg-surface p-8 text-center space-y-2">
              <BookOpen className="w-7 h-7 text-primary mx-auto opacity-75" />
              <p className="text-sm font-bold text-foreground">No Matching Passages Found</p>
              <p className="text-xs text-muted-foreground">
                Try disabling exact Harakat matching or check that published books have been imported.
              </p>
            </div>
          )}

          {catalogHits.map((hit) => (
            <div
              key={`${hit.kind}-${hit.id}`}
              className="rounded-2xl border border-border bg-surface p-4 flex items-center justify-between gap-4"
            >
              <div>
                <span className="text-[10px] uppercase font-bold text-primary">{hit.kind}</span>
                <h3 dir="rtl" lang="ar" className="font-classical text-lg font-bold text-foreground">
                  {hit.name_ar}
                </h3>
              </div>
              {hit.kind === 'book' && hit.slug && (
                <Link
                  href={`/read/${hit.slug}/1`}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-primary text-primary-foreground text-xs font-semibold"
                >
                  <span>Read</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
              )}
            </div>
          ))}

          {textHits.map((hit) => (
            <div
              key={hit.text_block_id}
              className="rounded-2xl border border-border bg-surface p-5 space-y-3 hover:border-primary/40 transition-colors"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs border-b border-border pb-2.5">
                <div dir="rtl" lang="ar" className="font-arabic font-bold text-primary">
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
                {hit.original_text}
              </blockquote>

              <div className="flex items-center justify-between pt-1 text-xs">
                <span className="text-muted-foreground font-arabic">
                  {hit.section_title_ar || hit.edition_name_ar}
                </span>
                <Link
                  href={hit.readerUrl}
                  className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                >
                  <span>Open Exact Page</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <>
          {/* Centered Global Text Search Hub */}
          <div className="pt-4 text-center space-y-2">
            <div className="w-12 h-12 rounded-full bg-muted text-muted-foreground flex items-center justify-center mx-auto">
              <Globe className="w-5 h-5" />
            </div>
            <h1 className="text-2xl font-bold text-foreground">Global Text Search</h1>
            <p className="text-xs sm:text-sm text-muted-foreground max-w-md mx-auto">
              Search across classical Arabic texts with exact Harakat or diacritic-free normalization.
            </p>
          </div>

          {/* 4 Clean Tappable Scope Cards */}
          <div className="space-y-3">
            {SCOPE_CARDS.map((card) => {
              const active = scope === card.id;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => setScope(card.id)}
                  className={`w-full text-left rounded-2xl border p-4 sm:p-5 transition-all flex items-center justify-between gap-4 ${
                    active
                      ? 'border-primary bg-primary/5 shadow-xs'
                      : 'border-border bg-surface hover:border-primary/40'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="text-sm font-bold text-foreground">{card.title}</div>
                    <div className="text-xs text-muted-foreground">{card.desc}</div>
                  </div>
                  <span
                    dir="rtl"
                    lang="ar"
                    className="font-arabic text-sm font-semibold text-primary shrink-0"
                  >
                    {card.titleAr}
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
