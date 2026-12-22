'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Check, Loader2, Search, Tag, Users, X } from 'lucide-react';
import { matchesBookSearchQuery } from '@/lib/arabic/transliterate';
import { countBooks, pick, type Locale } from '@/lib/i18n/locale';
import { categoryMatches } from '@/lib/i18n/categoryNames';

export interface ScopeBookItem {
  id: string;
  slug?: string;
  title_ar: string;
  title_en?: string;
  author_name_ar?: string | null;
  category_id?: string | null;
}

export interface ScopeAuthorItem {
  id: string;
  name_ar: string;
  name_en?: string;
  bookIds: string[];
}

export interface ScopeCategoryItem {
  id: string;
  slug?: string;
  name_ar: string;
  name_en: string;
}

interface SearchScopeSheetProps {
  open: boolean;
  onClose: () => void;
  locale: Locale;
  loading?: boolean;
  books: ScopeBookItem[];
  authors: ScopeAuthorItem[];
  categories: ScopeCategoryItem[];
  selectedBookIds: string[];
  selectedAuthorIds: string[];
  selectedCategoryIds: string[];
  onToggleBook: (id: string) => void;
  onToggleAuthor: (id: string) => void;
  onToggleCategory: (id: string) => void;
  onClearAll: () => void;
}

type ScopeTab = 'books' | 'authors' | 'categories';

export function SearchScopeSheet({
  open,
  onClose,
  locale,
  loading = false,
  books,
  authors,
  categories,
  selectedBookIds,
  selectedAuthorIds,
  selectedCategoryIds,
  onToggleBook,
  onToggleAuthor,
  onToggleCategory,
  onClearAll,
}: SearchScopeSheetProps) {
  const [activeTab, setActiveTab] = useState<ScopeTab>('books');
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const authorByBookId = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of authors) {
      for (const bid of a.bookIds || []) {
        if (!map.has(bid)) map.set(bid, a.name_ar);
      }
    }
    return map;
  }, [authors]);

  const bookCountByCategoryId = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of books) {
      if (b.category_id) {
        map.set(b.category_id, (map.get(b.category_id) || 0) + 1);
      }
    }
    return map;
  }, [books]);

  const q = query.trim().toLowerCase();

  const filteredBooks = useMemo(() => {
    if (!q) return books;
    return books.filter((b) => {
      const author = b.author_name_ar || authorByBookId.get(b.id) || '';
      return matchesBookSearchQuery(q, {
        titleAr: b.title_ar,
        titleEn: b.title_en,
        authorAr: author,
      });
    });
  }, [books, q, authorByBookId]);

  const filteredAuthors = useMemo(() => {
    if (!q) return authors;
    return authors.filter(
      (a) => a.name_ar.toLowerCase().includes(q) || (a.name_en || '').toLowerCase().includes(q)
    );
  }, [authors, q]);

  const filteredCategories = useMemo(() => {
    if (!q) return categories;
    return categories.filter(
      (c) =>
        categoryMatches({ ...c, slug: c.slug || '' }, q) ||
        (c.slug || '').toLowerCase().includes(q)
    );
  }, [categories, q]);

  if (!open) return null;

  const totalSelected =
    selectedBookIds.length + selectedAuthorIds.length + selectedCategoryIds.length;

  const tabs: Array<{ key: ScopeTab; label: string; count: number }> = [
    {
      key: 'books',
      label: pick(locale, 'Books', 'കിതാബ്', 'الكتب'),
      count: selectedBookIds.length,
    },
    {
      key: 'authors',
      label: pick(locale, 'Authors', 'മുസന്നിഫ്', 'المؤلفون'),
      count: selectedAuthorIds.length,
    },
    {
      key: 'categories',
      label: pick(locale, 'Categories', 'ഫന്ന്', 'الفنون'),
      count: selectedCategoryIds.length,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={pick(locale, 'Search scope', 'തിരയേണ്ട ഇടം', 'نطاق البحث')}
    >
      <div
        onClick={onClose}
        className="fixed inset-0 bg-black/45 backdrop-blur-[2px] transition-opacity"
      />

      <div className="relative z-10 w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-[#FFFDF7] dark:bg-[#1E1E1E] border border-[#E8DFC8] dark:border-[#383838] shadow-2xl flex flex-col h-[calc(78dvh+15px)] sm:h-[calc(72dvh+15px)] max-h-[695px] overflow-hidden animate-gold-sheet-in">
        {/* Top Drag Handle */}
        <div className="flex justify-center pt-2.5 pb-1 shrink-0 sm:hidden">
          <span className="w-10 h-1 rounded-full bg-[#D5C9A8] dark:bg-[#4A4A4A]" />
        </div>

        {/* Header: Search scope + Clear / Done */}
        <div className="px-5 pt-3 pb-3 flex items-center justify-between gap-3 shrink-0">
          <h2 className="text-lg font-bold text-[#171717] dark:text-[#F5F5F5] tracking-tight">
            {pick(locale, 'Search scope', 'തിരയേണ്ട ഇടം', 'نطاق البحث')}
          </h2>
          <div className="flex items-center gap-3 shrink-0">
            {totalSelected > 0 && (
              <button
                type="button"
                data-haptic="light"
                onClick={onClearAll}
                className="text-xs font-semibold text-[#737373] hover:text-[#171717] dark:text-[#A3A3A3] dark:hover:text-white transition-colors"
              >
                {pick(locale, 'Clear', 'മായ്ക്കുക', 'مسح الكل')}
              </button>
            )}
            <button
              type="button"
              data-haptic="medium"
              onClick={onClose}
              className="text-sm font-bold text-[#A77D24] hover:text-[#84611B] dark:text-[#D4AF5A] transition-colors"
            >
              {pick(locale, 'Done', 'ശരി', 'تم')}
            </button>
          </div>
        </div>

        {/* Unified Search Input */}
        <div className="px-5 pb-3 shrink-0">
          <div className="relative">
            <Search className="w-4 h-4 text-[#737373] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              dir="auto"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                pick(locale, 'Search books, authors or categories', 'കിതാബ്, മുസന്നിഫ്, ഫന്ന് തിരയൂ...', 'ابحث عن كتاب أو مؤلف أو فن...')
              }
              className="w-full rounded-2xl border border-[#D8CCA8] dark:border-[#3D3D3D] bg-white dark:bg-[#262626] ps-10 pe-9 py-2.5 text-sm text-[#171717] dark:text-[#F5F5F5] placeholder:text-[#737373] focus:outline-none focus:border-[#C49A3A] transition-colors"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label={pick(locale, 'Clear search', 'തിരയൽ മായ്ക്കുക', 'مسح البحث')}
                className="absolute end-3 top-1/2 -translate-y-1/2 text-[#737373] hover:text-[#171717]"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* 3-Tab Switcher: Books | Authors | Categories */}
        <div className="grid grid-cols-3 border-b border-[#E8DFC8] dark:border-[#383838] px-3 shrink-0">
          {tabs.map((tab) => {
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                data-haptic="selection"
                onClick={() => setActiveTab(tab.key)}
                className={`relative py-2.5 text-sm font-semibold transition-colors flex items-center justify-center gap-1.5 ${
                  active
                    ? 'text-[#A77D24] dark:text-[#E2BF6B]'
                    : 'text-[#666666] dark:text-[#A3A3A3] hover:text-[#171717]'
                }`}
              >
                <span>{tab.label}</span>
                {tab.count > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-[#C49A3A]/15 text-[#A77D24] dark:text-[#E2BF6B] text-[10px] font-bold">
                    {tab.count}
                  </span>
                )}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 inset-x-3 h-[2.5px] rounded-full bg-[#C49A3A]"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Scrollable Checklist */}
        <div className="flex-1 overflow-y-auto px-4 py-2 divide-y divide-[#F0E8D5]/70 dark:divide-[#2F2F2F]">
          {loading ? (
            <div className="py-12 flex justify-center">
              <Loader2 className="w-5 h-5 animate-spin text-[#C49A3A]" />
            </div>
          ) : activeTab === 'books' ? (
            filteredBooks.length > 0 ? (
              filteredBooks.map((book) => {
                const checked = selectedBookIds.includes(book.id);
                const authorName = book.author_name_ar || authorByBookId.get(book.id) || '';
                return (
                  <button
                    key={book.id}
                    type="button"
                    data-haptic="selection"
                    onClick={() => onToggleBook(book.id)}
                    className="w-full py-3 px-2 flex items-center gap-3.5 text-start hover:bg-[#F5EFE0]/60 dark:hover:bg-[#2A2A2A] rounded-xl transition-colors"
                  >
                    <span
                      className={`w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 transition-colors ${
                        checked
                          ? 'bg-[#C49A3A] border-[#C49A3A] text-white'
                          : 'border-[#8C8474] dark:border-[#666666] bg-transparent'
                      }`}
                    >
                      {checked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </span>
                    <div dir="rtl" className="flex-1 min-w-0 text-right space-y-0.5">
                      <div className="font-arabic text-[15px] font-semibold text-[#171717] dark:text-[#F5F5F5] leading-snug">
                        {book.title_ar}
                      </div>
                      {authorName && (
                        <div className="font-arabic text-xs text-[#737373] dark:text-[#A3A3A3] truncate">
                          {authorName}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })
            ) : (
              <p className="text-xs text-[#737373] text-center py-10">
                {pick(locale, 'No matching books', 'കിതാബ് കണ്ടെത്തിയില്ല', 'لا توجد كتب مطابقة')}
              </p>
            )
          ) : activeTab === 'authors' ? (
            filteredAuthors.length > 0 ? (
              filteredAuthors.map((author) => {
                const checked = selectedAuthorIds.includes(author.id);
                return (
                  <button
                    key={author.id}
                    type="button"
                    data-haptic="selection"
                    onClick={() => onToggleAuthor(author.id)}
                    className="w-full py-3 px-2 flex items-center gap-3.5 text-start hover:bg-[#F5EFE0]/60 dark:hover:bg-[#2A2A2A] rounded-xl transition-colors"
                  >
                    <span
                      className={`w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 transition-colors ${
                        checked
                          ? 'bg-[#C49A3A] border-[#C49A3A] text-white'
                          : 'border-[#8C8474] dark:border-[#666666] bg-transparent'
                      }`}
                    >
                      {checked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </span>
                    <div dir="rtl" className="flex-1 min-w-0 text-right space-y-0.5">
                      <div className="font-arabic text-[15px] font-semibold text-[#171717] dark:text-[#F5F5F5] leading-snug">
                        {author.name_ar}
                      </div>
                      <div className="text-xs text-[#737373] dark:text-[#A3A3A3]">
                        <bdi>{countBooks(author.bookIds.length, locale)}</bdi>
                      </div>
                    </div>
                  </button>
                );
              })
            ) : (
              <p className="text-xs text-[#737373] text-center py-10">
                {pick(locale, 'No matching authors', 'മുസന്നിഫിനെ കണ്ടെത്തിയില്ല', 'لا يوجد مؤلفون مطابقون')}
              </p>
            )
          ) : filteredCategories.length > 0 ? (
            filteredCategories.map((cat) => {
              const checked = selectedCategoryIds.includes(cat.id);
              const count = bookCountByCategoryId.get(cat.id) || 0;
              return (
                <button
                  key={cat.id}
                  type="button"
                  data-haptic="selection"
                  onClick={() => onToggleCategory(cat.id)}
                  className="w-full py-3 px-2 flex items-center gap-3.5 text-start hover:bg-[#F5EFE0]/60 dark:hover:bg-[#2A2A2A] rounded-xl transition-colors"
                >
                  <span
                    className={`w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 transition-colors ${
                      checked
                        ? 'bg-[#C49A3A] border-[#C49A3A] text-white'
                        : 'border-[#8C8474] dark:border-[#666666] bg-transparent'
                    }`}
                  >
                    {checked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                  </span>
                  <div dir="rtl" className="flex-1 min-w-0 text-right space-y-0.5">
                    <div lang="ar" className="font-arabic text-[15px] font-semibold text-[#171717] dark:text-[#F5F5F5] leading-snug">
                      {cat.name_ar}
                    </div>
                    <div className="text-xs text-[#737373] dark:text-[#A3A3A3]">
                      <bdi>{countBooks(count, locale)}</bdi>
                    </div>
                  </div>
                </button>
              );
            })
          ) : (
            <p className="text-xs text-[#737373] text-center py-10">
              {pick(locale, 'No matching categories', 'ഫന്ന് കണ്ടെത്തിയില്ല', 'لا توجد فنون مطابقة')}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

interface SelectedScopeBadgesProps {
  locale: Locale;
  books: ScopeBookItem[];
  authors: ScopeAuthorItem[];
  categories: ScopeCategoryItem[];
  selectedBookIds: string[];
  selectedAuthorIds: string[];
  selectedCategoryIds: string[];
  onRemoveBook: (id: string) => void;
  onRemoveAuthor: (id: string) => void;
  onRemoveCategory: (id: string) => void;
}

export function SelectedScopeBadges({
  locale,
  books,
  authors,
  categories,
  selectedBookIds,
  selectedAuthorIds,
  selectedCategoryIds,
  onRemoveBook,
  onRemoveAuthor,
  onRemoveCategory,
}: SelectedScopeBadgesProps) {
  if (
    selectedBookIds.length === 0 &&
    selectedAuthorIds.length === 0 &&
    selectedCategoryIds.length === 0
  ) {
    return null;
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5 pb-1">
      {selectedBookIds.map((id) => {
        const b = books.find((x) => x.id === id);
        if (!b) return null;
        return (
          <span
            key={`book-${id}`}
            className="inline-flex items-center gap-1.5 max-w-full rounded-full bg-[#292929] dark:bg-[#333333] text-[#FFFDF7] px-2.5 py-1 text-[11px] font-medium shadow-xs"
          >
            <BookOpen className="w-3 h-3 text-[#E2BF6B] shrink-0" />
            <span dir="rtl" className="font-arabic truncate max-w-[180px]">
              {b.title_ar}
            </span>
            <button
              type="button"
              onClick={() => onRemoveBook(id)}
              aria-label={pick(locale, `Remove ${b.title_ar}`, `${b.title_ar} മാറ്റുക`, `إزالة ${b.title_ar}`)}
              className="hover:text-[#E2BF6B] transition-colors shrink-0"
            >
              <X className="w-3 h-3" />
            </button>
          </span>
        );
      })}

      {selectedAuthorIds.map((id) => {
        const a = authors.find((x) => x.id === id);
        if (!a) return null;
        return (
          <span
            key={`author-${id}`}
            className="inline-flex items-center gap-1.5 max-w-full rounded-full bg-[#292929] dark:bg-[#333333] text-[#FFFDF7] px-2.5 py-1 text-[11px] font-medium shadow-xs"
          >
            <Users className="w-3 h-3 text-[#E2BF6B] shrink-0" />
            <span dir="rtl" className="font-arabic truncate max-w-[160px]">
              {a.name_ar}
            </span>
            <button
              type="button"
              onClick={() => onRemoveAuthor(id)}
              aria-label={pick(locale, `Remove ${a.name_ar}`, `${a.name_ar} മാറ്റുക`, `إزالة ${a.name_ar}`)}
              className="hover:text-[#E2BF6B] transition-colors shrink-0"
            >
              <X className="w-3 h-3" />
            </button>
          </span>
        );
      })}

      {selectedCategoryIds.map((id) => {
        const c = categories.find((x) => x.id === id);
        if (!c) return null;
        return (
          <span
            key={`cat-${id}`}
            className="inline-flex items-center gap-1.5 max-w-full rounded-full bg-[#292929] dark:bg-[#333333] text-[#FFFDF7] px-2.5 py-1 text-[11px] font-medium shadow-xs"
          >
            <Tag className="w-3 h-3 text-[#E2BF6B] shrink-0" />
            <span className="truncate max-w-[150px]">{c.name_ar}</span>
            <button
              type="button"
              onClick={() => onRemoveCategory(id)}
              aria-label={pick(locale, `Remove ${c.name_ar}`, `${c.name_ar} മാറ്റുക`, `إزالة ${c.name_ar}`)}
              className="hover:text-[#E2BF6B] transition-colors shrink-0"
            >
              <X className="w-3 h-3" />
            </button>
          </span>
        );
      })}
    </div>
  );
}
