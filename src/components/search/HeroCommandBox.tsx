'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowUp,
  Search,
  SlidersHorizontal,
  TrendingUp,
  Sparkles,
} from 'lucide-react';

type SearchMode = 'ai' | 'text';
type AIProvider = 'gemini' | 'openai' | 'anthropic';

const POPULAR_SEARCHES = [
  { label: 'الفقه الشافعي', query: 'الفقه الشافعي' },
  { label: 'مواقيت الصلاة', query: 'مواقيت الصلاة' },
  { label: 'شروط الطهارة', query: 'شروط الطهارة' },
  { label: 'الإمام النووي', query: 'الإمام النووي' },
];

const POPULAR_DISCIPLINES = [
  { label: 'Fiqh (الفقه)', slug: 'fiqh' },
  { label: 'Tafsir (التفسير)', slug: 'tafsir' },
  { label: 'Hadith (الحديث)', slug: 'hadith' },
  { label: 'Usul al-Fiqh', slug: 'usul-al-fiqh' },
];

const QUICK_CHIPS = [
  { label: 'Fiqh Rulings', mode: 'ai' as const, prompt: 'ما هي شروط الطهارة في الفقه الشافعي؟' },
  { label: 'Explain Verse', mode: 'ai' as const, prompt: 'تفسير قوله تعالى: وأنزلنا من السماء ماء طهورا' },
  { label: 'Find Hadith', mode: 'text' as const, prompt: 'إنما الأعمال بالنيات' },
  { label: 'Explore Books', mode: 'browse' as const, prompt: '' },
];

export function HeroCommandBox() {
  const router = useRouter();
  const [mode, setMode] = useState<SearchMode>('ai');
  const [provider, setProvider] = useState<AIProvider>('gemini');
  const [query, setQuery] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = query.trim();
    if (mode === 'ai') {
      const params = new URLSearchParams();
      if (trimmed) params.set('q', trimmed);
      params.set('provider', provider);
      router.push(`/research?${params.toString()}`);
    } else {
      const params = new URLSearchParams();
      if (trimmed) params.set('q', trimmed);
      router.push(`/search?${params.toString()}`);
    }
  };

  return (
    <div className="w-full max-w-2xl mx-auto space-y-4">
      {/* Text Search Suggestions Popover (matches clean mobile reference) */}
      {mode === 'text' && showSuggestions && (
        <div className="rounded-2xl bg-surface text-foreground shadow-xl border border-border p-4 sm:p-5 text-left space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
              Popular Arabic Searches
            </h3>
            <button
              type="button"
              onClick={() => setShowSuggestions(false)}
              className="text-xs text-muted-foreground hover:text-primary"
            >
              Close
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {POPULAR_SEARCHES.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => {
                  setQuery(item.query);
                  setShowSuggestions(false);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background hover:border-primary/50 px-3 py-1.5 text-xs font-arabic text-foreground transition-colors"
              >
                <TrendingUp className="w-3.5 h-3.5 text-muted-foreground" />
                <span>{item.label}</span>
              </button>
            ))}
          </div>

          <div className="space-y-2 pt-1">
            <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
              Popular Disciplines (العلوم والفنون)
            </h3>
            <div className="flex flex-wrap gap-2">
              {POPULAR_DISCIPLINES.map((col) => (
                <button
                  key={col.slug}
                  type="button"
                  onClick={() => router.push(`/categories?discipline=${col.slug}`)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background hover:border-primary/50 px-3 py-1.5 text-xs text-foreground transition-colors"
                >
                  <TrendingUp className="w-3.5 h-3.5 text-muted-foreground" />
                  <span>{col.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Main Floating White Command Card */}
      <form
        onSubmit={handleSubmit}
        className="rounded-3xl bg-white dark:bg-[#181A1F] text-foreground shadow-2xl border border-white/20 dark:border-border p-4 sm:p-5 space-y-4"
      >
        <textarea
          rows={2}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => {
            if (mode === 'text') setShowSuggestions(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleSubmit();
            }
          }}
          placeholder={
            mode === 'ai'
              ? 'Ask a scholarly question in Arabic or English...'
              : 'Search classical Arabic texts (with or without Harakat)...'
          }
          className="w-full resize-none bg-transparent text-sm sm:text-base text-foreground placeholder:text-muted-foreground focus:outline-none leading-relaxed font-arabic"
        />

        {/* Bottom Controls Row inside Card */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          {/* Left: Segmented Pill Switch [ AI Search | Text Search ] */}
          <div className="flex items-center gap-2 flex-wrap">
            <div
              role="tablist"
              aria-label="Search Mode"
              className="inline-flex items-center rounded-full bg-muted p-1 border border-border/60"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'ai'}
                onClick={() => {
                  setMode('ai');
                  setShowSuggestions(false);
                }}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all ${
                  mode === 'ai'
                    ? 'bg-white dark:bg-surface text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                AI Search
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'text'}
                onClick={() => setMode('text')}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all ${
                  mode === 'text'
                    ? 'bg-white dark:bg-surface text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Text Search
              </button>
            </div>

            {/* AI Provider Selector Pill (only in AI Search mode) */}
            {mode === 'ai' && (
              <div className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2.5 py-1 text-xs">
                <Sparkles className="w-3 h-3 text-primary shrink-0" />
                <select
                  aria-label="Select AI Model"
                  value={provider}
                  onChange={(e) => setProvider(e.target.value as AIProvider)}
                  className="bg-transparent text-xs font-semibold text-foreground focus:outline-none cursor-pointer"
                >
                  <option value="gemini">Gemini</option>
                  <option value="openai">ChatGPT</option>
                  <option value="anthropic">Claude</option>
                </select>
              </div>
            )}
          </div>

          {/* Right: Filters Button + Circular Submit Button */}
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={() => router.push(mode === 'ai' ? '/research' : '/search')}
              aria-label="Search Filters"
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background hover:bg-muted px-3 py-2 text-xs font-medium text-foreground transition-colors"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Filters</span>
            </button>

            <button
              type="submit"
              aria-label={mode === 'ai' ? 'Submit AI Question' : 'Run Text Search'}
              className="w-10 h-10 rounded-full bg-primary hover:bg-primary-hover text-white flex items-center justify-center shadow-sm transition-colors shrink-0"
            >
              {mode === 'ai' ? (
                <ArrowUp className="w-4 h-4" />
              ) : (
                <Search className="w-4 h-4" />
              )}
            </button>
          </div>
        </div>
      </form>

      {/* Quick Action Pill Chips */}
      <div className="flex flex-wrap items-center justify-center gap-2">
        {QUICK_CHIPS.map((chip) => (
          <button
            key={chip.label}
            type="button"
            onClick={() => {
              if (chip.mode === 'browse') {
                router.push('/library');
              } else {
                setMode(chip.mode);
                setQuery(chip.prompt);
              }
            }}
            className="rounded-full bg-white/95 hover:bg-white text-[#064E3B] px-4 py-2 text-xs font-semibold shadow-sm transition-all"
          >
            {chip.label}
          </button>
        ))}
      </div>
    </div>
  );
}
