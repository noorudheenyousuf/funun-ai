'use client';

import React from 'react';
import { RotateCcw } from 'lucide-react';
import type { CategoryRecord } from '@/types/database';
import { GoldGlassDropdown } from '@/components/ui/GoldGlassDropdown';
import { useUI } from '@/components/layout/UIProvider';
import { matchesBookSearchQuery } from '@/lib/arabic/transliterate';
import { madhhabNameAr } from '@/lib/i18n/categoryNames';
import { countBooks } from '@/lib/i18n/locale';

export type LibrarySortOption = 'recent' | 'title' | 'author' | 'death_year';

export interface LibraryFilters {
  sort: LibrarySortOption;
  categorySlug: string;
  authorId: string;
  madhhab: string;
}

interface LibraryFilterSheetProps {
  open: boolean;
  onClose: () => void;
  filters: LibraryFilters;
  onChangeFilters: (next: LibraryFilters) => void;
  categories: CategoryRecord[];
  authors: Array<{ id: string; name_ar: string; name_en?: string | null }>;
  availableMadhhabs: string[];
  resultCount: number;
  defaultSort: LibrarySortOption;
}

const STRINGS = {
  en: {
    dialog: 'Sort and Filter Library',
    title: 'Sort & Filter',
    reset: 'Reset',
    sortBy: 'Sort By',
    sortTitle: 'Title (A–Z)',
    sortAuthor: 'Author',
    sortDeath: 'Author Death Year',
    sortRecent: 'Recently Added',
    discipline: 'Discipline',
    selectDiscipline: 'Select Discipline',
    allDisciplines: 'All Disciplines',
    author: 'Author',
    selectAuthor: 'Select Author',
    allAuthors: 'All Authors',
    searchAuthor: 'Search author...',
    madhhab: 'School of Thought (Madhhab)',
    all: 'All',
    showBooks: (n: number) => `Show ${countBooks(n, 'en')}`,
  },
  ml: {
    dialog: 'ലൈബ്രറി ക്രമവും ഫിൽറ്ററും',
    title: 'ക്രമവും ഫിൽറ്ററും',
    reset: 'പഴയപടി',
    sortBy: 'ക്രമം',
    sortTitle: 'പേര് (أ–ي)',
    sortAuthor: 'മുസന്നിഫ്',
    sortDeath: 'മുസന്നിഫിന്റെ വഫാത്ത്',
    sortRecent: 'പുതുതായി ചേർത്തവ',
    discipline: 'ഫന്ന്',
    selectDiscipline: 'ഫന്ന് തിരഞ്ഞെടുക്കുക',
    allDisciplines: 'എല്ലാ ഫന്നുകളും',
    author: 'മുസന്നിഫ്',
    selectAuthor: 'മുസന്നിഫിനെ തിരഞ്ഞെടുക്കുക',
    allAuthors: 'എല്ലാ മുസന്നിഫുമാരും',
    searchAuthor: 'മുസന്നിഫിനെ തിരയൂ...',
    madhhab: 'മദ്ഹബ്',
    all: 'എല്ലാം',
    showBooks: (n: number) => `${countBooks(n, 'ml')} കാണിക്കുക`,
  },
  ar: {
    dialog: 'ترتيب وتصفية المكتبة',
    title: 'الترتيب والتصفية',
    reset: 'إعادة تعيين',
    sortBy: 'الترتيب حسب',
    sortTitle: 'العنوان (أ–ي)',
    sortAuthor: 'المؤلف',
    sortDeath: 'سنة وفاة المؤلف',
    sortRecent: 'المضاف حديثاً',
    discipline: 'الفن',
    selectDiscipline: 'اختر الفن',
    allDisciplines: 'كل الفنون',
    author: 'المؤلف',
    selectAuthor: 'اختر المؤلف',
    allAuthors: 'كل المؤلفين',
    searchAuthor: 'ابحث عن مؤلف...',
    madhhab: 'المذهب',
    all: 'الكل',
    showBooks: (n: number) => `عرض ${countBooks(n, 'ar')}`,
  },
} as const;

export function LibraryFilterSheet({
  open,
  onClose,
  filters,
  onChangeFilters,
  categories,
  authors,
  availableMadhhabs,
  resultCount,
  defaultSort,
}: LibraryFilterSheetProps) {
  const { locale } = useUI();
  if (!open) return null;

  const t = STRINGS[locale];
  const isDirty =
    filters.sort !== defaultSort ||
    Boolean(filters.categorySlug || filters.authorId || filters.madhhab);

  const update = (patch: Partial<LibraryFilters>) => {
    onChangeFilters({ ...filters, ...patch });
  };

  const resetAll = () => {
    onChangeFilters({
      sort: defaultSort,
      categorySlug: '',
      authorId: '',
      madhhab: '',
    });
  };

  const authorEnById = new Map(authors.map((a) => [a.id, a.name_en || null]));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.dialog}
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
          <h2 className="text-sm font-bold text-foreground">{t.title}</h2>
          <button
            type="button"
            onClick={resetAll}
            disabled={!isDirty}
            className="inline-flex items-center gap-1 px-2.5 min-h-[36px] rounded-xl text-xs font-semibold text-primary-strong hover:bg-[#C49A3A]/15 disabled:opacity-40 disabled:hover:bg-transparent"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{t.reset}</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Sort */}
          <div className="space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              {t.sortBy}
            </p>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: 'title', label: t.sortTitle },
                  { id: 'author', label: t.sortAuthor },
                  { id: 'death_year', label: t.sortDeath },
                  { id: 'recent', label: t.sortRecent },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => update({ sort: opt.id })}
                  className={`min-h-[44px] px-3 rounded-xl text-xs font-semibold text-start transition-colors ${
                    filters.sort === opt.id ? 'gold-glass-item-active' : 'gold-glass-item'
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
              {t.discipline}
            </p>
            <GoldGlassDropdown
              ariaLabel={t.discipline}
              modalTitle={t.selectDiscipline}
              value={filters.categorySlug}
              onChange={(val) => update({ categorySlug: val })}
              buttonClassName="min-h-[44px] text-sm"
              options={[
                { value: '', label: t.allDisciplines },
                ...categories.map((c) => ({
                  value: c.slug,
                  label: c.name_ar,
                })),
              ]}
            />
          </div>

          {/* Author (searchable: there can be thousands) */}
          <div className="space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              {t.author}
            </p>
            <GoldGlassDropdown
              ariaLabel={t.author}
              modalTitle={t.selectAuthor}
              value={filters.authorId}
              onChange={(val) => update({ authorId: val })}
              buttonClassName="min-h-[44px] text-sm"
              searchable
              searchPlaceholder={t.searchAuthor}
              matchOption={(query, opt) =>
                matchesBookSearchQuery(query, {
                  authorAr: opt.label,
                  authorEn: authorEnById.get(opt.value) || null,
                })
              }
              options={[
                { value: '', label: t.allAuthors },
                ...authors.map((a) => ({
                  value: a.id,
                  label: a.name_ar,
                })),
              ]}
            />
          </div>

          {/* School of Thought (Madhhab), only when the catalog has values */}
          {availableMadhhabs.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                {t.madhhab}
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => update({ madhhab: '' })}
                  className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold ${
                    filters.madhhab === '' ? 'gold-glass-item-active' : 'gold-glass-item'
                  }`}
                >
                  {t.all}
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
                    <span lang="ar" className="font-arabic">{madhhabNameAr(m)}</span>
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
            {t.showBooks(resultCount)}
          </button>
        </div>
      </div>
    </div>
  );
}
