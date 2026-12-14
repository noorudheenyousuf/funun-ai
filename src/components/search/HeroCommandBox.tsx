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
import { useUI } from '@/components/layout/UIProvider';
import { GoldGlassDropdown } from '@/components/ui/GoldGlassDropdown';

type SearchMode = 'ai' | 'text';
type AIProvider = 'gemini';

const POPULAR_SEARCHES = [
  'الفقه الشافعي',
  'مواقيت الصلاة',
  'شروط الطهارة',
  'الإمام النووي',
];

export function HeroCommandBox() {
  const router = useRouter();
  const { dict, locale } = useUI();
  const [mode, setMode] = useState<SearchMode>('ai');
  const [provider] = useState<AIProvider>('gemini');
  const [selectedModel, setSelectedModel] = useState<string>('gemini-4-hydrogen');
  const [query, setQuery] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);

  const quickChips = [
    {
      label: dict.searchBox.chipFiqh,
      mode: 'ai' as const,
      prompt: 'ما هي شروط الطهارة في الفقه الشافعي؟',
    },
    {
      label: dict.searchBox.chipTafsir,
      mode: 'ai' as const,
      prompt: 'تفسير قوله تعالى: وأنزلنا من السماء ماء طهورا',
    },
    {
      label: dict.searchBox.chipHadith,
      mode: 'text' as const,
      prompt: 'إنما الأعمال بالنيات',
    },
    {
      label: dict.searchBox.chipBrowse,
      mode: 'browse' as const,
      prompt: '',
    },
  ];

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = query.trim();
    const params = new URLSearchParams();
    if (trimmed) params.set('q', trimmed);

    if (mode === 'ai') {
      params.set('provider', provider);
      params.set('model', selectedModel);
      router.push(`/research?${params.toString()}`);
    } else {
      router.push(`/search?${params.toString()}`);
    }
  };

  return (
    <div className="w-full max-w-2xl mx-auto space-y-3.5">
      {/* Main Floating White Command Card */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl bg-surface text-foreground shadow-sm border border-border p-3.5 sm:p-4 space-y-3"
      >
        {/* Top Mode Tabs: AI Search vs Exact Text Search */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-border">
          <div
            role="tablist"
            aria-label="Search Mode"
            className="inline-flex items-center rounded-xl bg-muted p-1 text-xs font-semibold"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'ai'}
              onClick={() => {
                setMode('ai');
                setShowSuggestions(false);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors ${
                mode === 'ai'
                  ? 'bg-primary text-primary-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Sparkles className={`w-3.5 h-3.5 ${mode === 'ai' ? 'text-primary' : ''}`} />
              <span>{dict.searchBox.aiMode}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'text'}
              onClick={() => setMode('text')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors ${
                mode === 'text'
                  ? 'bg-primary text-primary-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Search className={`w-3.5 h-3.5 ${mode === 'text' ? 'text-primary' : ''}`} />
              <span>{dict.searchBox.textMode}</span>
            </button>
          </div>

          {mode === 'ai' && (
            <GoldGlassDropdown
              ariaLabel={dict.searchBox.providerLabel}
              modalTitle={dict.searchBox.providerLabel}
              value={selectedModel}
              onChange={setSelectedModel}
              buttonClassName="font-semibold"
              options={[
                { value: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen' },
                { value: 'gemini-3.8-flash', label: 'Gemini Flash' },
              ]}
            />
          )}
        </div>

        {/* Input + Submit Row */}
        <div className="flex items-end gap-2.5">
          <textarea
            rows={2}
            value={query}
            onFocus={() => {
              if (mode === 'text') setShowSuggestions(true);
            }}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSubmit();
              }
            }}
            placeholder={
              mode === 'ai' ? dict.searchBox.aiPlaceholder : dict.searchBox.textPlaceholder
            }
            className={`flex-1 resize-none bg-transparent text-sm sm:text-base text-foreground placeholder:text-muted-foreground focus:outline-none leading-relaxed ${
              locale === 'ar' ? 'font-arabic' : ''
            }`}
          />

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => router.push(mode === 'ai' ? '/research' : '/search')}
              aria-label={dict.searchBox.filters}
              title={dict.searchBox.filters}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background hover:border-primary/50 px-2.5 py-2.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
            >
              <SlidersHorizontal className="w-4 h-4" />
              <span className="hidden sm:inline">{dict.searchBox.filters}</span>
            </button>

            <button
              type="submit"
              aria-label={mode === 'ai' ? dict.searchBox.submitAi : dict.searchBox.submitText}
              className="w-10 h-10 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground flex items-center justify-center shadow-sm transition-colors shrink-0"
            >
              {mode === 'ai' ? (
                <ArrowUp className="w-4 h-4 text-primary" />
              ) : (
                <Search className="w-4 h-4 text-primary" />
              )}
            </button>
          </div>
        </div>
      </form>

      {/* Text Search Popular Suggestions Popover */}
      {mode === 'text' && showSuggestions && (
        <div className="rounded-2xl gold-glass-surface animate-gold-glass-in p-4 space-y-3 text-start">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-foreground">
              {dict.searchBox.suggestionsTitle}
            </h3>
            <button
              type="button"
              onClick={() => setShowSuggestions(false)}
              className="text-xs text-muted-foreground hover:text-primary-strong"
            >
              {dict.searchBox.close}
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {POPULAR_SEARCHES.map((term) => (
              <button
                key={term}
                type="button"
                onClick={() => {
                  setQuery(term);
                  setShowSuggestions(false);
                }}
                dir="rtl"
                lang="ar"
                className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background hover:border-primary/60 px-3 py-1.5 text-xs font-arabic text-foreground transition-colors"
              >
                <TrendingUp className="w-3.5 h-3.5 text-primary" />
                <span>{term}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Quick Prompt Chips */}
      <div className="flex flex-wrap items-center justify-center gap-2">
        {quickChips.map((chip) => (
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
            className="rounded-full bg-surface hover:bg-primary-soft text-foreground border border-border px-3.5 py-1.5 text-xs font-semibold shadow-xs transition-all"
          >
            {chip.label}
          </button>
        ))}
      </div>
    </div>
  );
}
