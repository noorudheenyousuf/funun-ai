'use client';

import React from 'react';
import { X, RotateCcw } from 'lucide-react';
import type { CategoryRecord } from '@/types/database';
import { GoldGlassDropdown } from '@/components/ui/GoldGlassDropdown';

export type LibrarySortOption = 'recent' | 'title' | 'author' | 'death_year';

export interface LibraryFilters {
  sort: LibrarySortOption;
  categorySlug: string;
  authorId: string;
  language: string;
  madhhab: string;
}

interface LibraryFilterSheetProps {
  open: boolean;
  onClose: () => void;
  filters: LibraryFilters;
  onChangeFilters: (next: LibraryFilters) => void;
  categories: CategoryRecord[];
  authors: Array<{ id: string; name_ar: string }>;
  availableLanguages: string[];
  availableMadhhabs: string[];
}

export function LibraryFilterSheet({
  open,
  onClose,
  filters,
  onChangeFilters,
  categories,
  authors,
  availableLanguages,
  availableMadhhabs,
}: LibraryFilterSheetProps) {
  if (!open) return null;

  const update = (patch: Partial<LibraryFilters>) => {
    onChangeFilters({ ...filters, ...patch });
  };

  const resetAll = () => {
    onChangeFilters({
      sort: 'title',
      categorySlug: '',
      authorId: '',
      language: '',
      madhhab: '',
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Sort and Filter Library"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center"
    >
      <div
        onClick={onClose}
        className="fixed inset-0 bg-black/45 backdrop-blur-[2px] animate-gold-backdrop-in"
      />

      <div className="relative z-10 w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-[#FFFDF7] dark:bg-[#1E1E1E] border border-[#E8DFC8] dark:border-[#383838] shadow-2xl overflow-hidden max-h-[85vh] flex flex-col animate-gold-sheet-in">
        {/* Top Drag Handle */}
        <div className="flex justify-center pt-2.5 pb-1 shrink-0 sm:hidden">
          <span className="w-10 h-1 rounded-full bg-[#D5C9A8] dark:bg-[#4A4A4A]" />
        </div>

        <div className="px-5 py-3.5 border-b border-[#E8DFC8]/70 dark:border-[#383838] flex items-center justify-between shrink-0">
          <h2 className="text-sm font-bold text-foreground">Sort &amp; Filter</h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={resetAll}
              className="inline-flex items-center gap-1 px-2.5 min-h-[36px] rounded-xl text-xs font-semibold text-primary-strong hover:bg-[#C49A3A]/15"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close filter sheet"
              className="w-10 h-10 rounded-xl flex items-center justify-center hover:bg-[#C49A3A]/20"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Sort */}
          <div className="space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Sort By
            </p>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'title', label: 'Title (A–Z)' },
                  { id: 'author', label: 'Author' },
                  { id: 'death_year', label: 'Author Death Year' },
                  { id: 'recent', label: 'Recently Added' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => update({ sort: opt.id })}
                  className={`min-h-[44px] px-3 rounded-xl text-xs font-semibold text-start transition-colors ${
                    filters.sort === opt.id
                      ? 'gold-glass-item-active'
                      : 'gold-glass-item'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Discipline */}
          <div className="space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Discipline
            </p>
            <GoldGlassDropdown
              ariaLabel="Discipline"
              modalTitle="Select Discipline"
              value={filters.categorySlug}
              onChange={(val) => update({ categorySlug: val })}
              buttonClassName="min-h-[44px] text-sm"
              options={[
                { value: '', label: 'All Disciplines' },
                ...categories.map((c) => ({
                  value: c.slug,
                  label: `${c.name_ar} — ${c.name_en}`,
                })),
              ]}
            />
          </div>

          {/* Author */}
          <div className="space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Author
            </p>
            <GoldGlassDropdown
              ariaLabel="Author"
              modalTitle="Select Author"
              value={filters.authorId}
              onChange={(val) => update({ authorId: val })}
              buttonClassName="min-h-[44px] text-sm"
              options={[
                { value: '', label: 'All Authors' },
                ...authors.map((a) => ({
                  value: a.id,
                  label: a.name_ar,
                })),
              ]}
            />
          </div>

          {/* School of Thought (Madhhab) */}
          {availableMadhhabs.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                School of Thought (Madhhab)
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => update({ madhhab: '' })}
                  className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold ${
                    filters.madhhab === '' ? 'gold-glass-item-active' : 'gold-glass-item'
                  }`}
                >
                  All
                </button>
                {availableMadhhabs.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => update({ madhhab: m })}
                    className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold ${
                      filters.madhhab === m ? 'gold-glass-item-active' : 'gold-glass-item'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Language */}
          {availableLanguages.length > 1 && (
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Language
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => update({ language: '' })}
                  className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold ${
                    filters.language === '' ? 'gold-glass-item-active' : 'gold-glass-item'
                  }`}
                >
                  All
                </button>
                {availableLanguages.map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => update({ language: lang })}
                    className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold uppercase ${
                      filters.language === lang ? 'gold-glass-item-active' : 'gold-glass-item'
                    }`}
                  >
                    {lang}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="p-4 border-t border-[#C49A3A]/20 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[44px] rounded-xl bg-[#C49A3A] hover:bg-[#A77D24] text-white text-sm font-bold transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
