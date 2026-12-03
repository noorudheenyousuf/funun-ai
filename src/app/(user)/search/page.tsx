'use client';

import React, { useState } from 'react';
import { Globe, Search, SlidersHorizontal } from 'lucide-react';

type SearchScope = 'content' | 'titles' | 'authors' | 'disciplines';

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
  const [matchHarakat, setMatchHarakat] = useState(false);
  const [showFilters, setShowFilters] = useState(false);

  return (
    <div className="max-w-2xl mx-auto space-y-6 pb-8">
      {/* Pill Search Input Bar (matches mobile-first Global Search reference) */}
      <form
        onSubmit={(e) => e.preventDefault()}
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
          aria-label="Run Search"
          className="w-10 h-10 rounded-full bg-primary hover:bg-primary-hover text-primary-foreground flex items-center justify-center shrink-0 transition-colors"
        >
          <Search className="w-4 h-4" />
        </button>
      </form>

      {/* Collapsible Filter Panel */}
      {showFilters && (
        <div className="rounded-2xl border border-border bg-surface p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block font-semibold text-muted-foreground mb-1">Madhhab</label>
            <select className="w-full rounded-xl border border-border bg-background px-3 py-2">
              <option value="all">All Madhhabs (Shafi&apos;i Priority)</option>
              <option value="Shafii">Shafi&apos;i (الشافعي)</option>
              <option value="Hanafi">Hanafi (الحنفي)</option>
              <option value="Maliki">Maliki (المالكي)</option>
              <option value="Hanbali">Hanbali (الحنبلي)</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold text-muted-foreground mb-1">Discipline (الفن)</label>
            <select className="w-full rounded-xl border border-border bg-background px-3 py-2">
              <option value="all">All 10 Islamic Disciplines</option>
              <option value="fiqh">Fiqh (الفقه)</option>
              <option value="tafsir">Tafsir (التفسير)</option>
              <option value="hadith">Hadith (الحديث)</option>
              <option value="usul-al-fiqh">Usul al-Fiqh (أصول الفقه)</option>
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
    </div>
  );
}
