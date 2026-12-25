'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Loader2, Search, X } from 'lucide-react';
import { firstArabicLetter } from '@/components/library/LibraryBookCard';
import { disciplineColour } from '@/lib/library/disciplineColours';
import type {
  ScopeAuthorItem,
  ScopeBookItem,
  ScopeCategoryItem,
} from '@/components/search/SearchScopeSheet';
import { useUI } from '@/components/layout/UIProvider';
import { matchesBookSearchQuery } from '@/lib/arabic/transliterate';
import { countBooks, countDisciplines, pick } from '@/lib/i18n/locale';

export interface TextSearchFilters {
  bookIds: string[];
  disciplineIds: string[];
  matchMode: 'keyword' | 'phrase';
  matchHarakat: boolean;
}

interface TextSearchFilterModalProps {
  onClose: () => void;
  onApply: (filters: TextSearchFilters) => void;
  initial: TextSearchFilters;
  loading: boolean;
  books: ScopeBookItem[];
  authors: ScopeAuthorItem[];
  categories: ScopeCategoryItem[];
}

const PAGE_SIZE = 60;

const toggle = (list: string[], id: string) =>
  list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

/** Text Search filters. Mounted only while open; nothing changes until Apply is pressed. */
export function TextSearchFilterModal({
  onClose,
  onApply,
  initial,
  loading,
  books,
  authors,
  categories,
}: TextSearchFilterModalProps) {
  const { locale, dict, disciplineColours } = useUI();
  const [bookIds, setBookIds] = useState(initial.bookIds);
  const [disciplineIds, setDisciplineIds] = useState(initial.disciplineIds);
  const [matchMode, setMatchMode] = useState(initial.matchMode);
  const [matchHarakat, setMatchHarakat] = useState(initial.matchHarakat);
  const [query, setQuery] = useState('');
  const [visible, setVisible] = useState(PAGE_SIZE);
  // Books that were already chosen when the modal opened are listed first
  const [pinnedIds] = useState(() => new Set(initial.bookIds));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  const authorByBookId = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of authors) for (const id of a.bookIds) if (!map.has(id)) map.set(id, a.name_ar);
    return map;
  }, [authors]);

  const slugByCategoryId = useMemo(
    () => new Map(categories.map((c) => [c.id, c.slug || c.id])),
    [categories]
  );

  const disciplines = useMemo(() => {
    const used = new Set(books.map((b) => b.category_id));
    return categories.filter((c) => used.has(c.id));
  }, [books, categories]);

  const shownBooks = useMemo(() => {
    const q = query.trim();
    const list = books.filter(
      (b) =>
        (disciplineIds.length === 0 || disciplineIds.includes(b.category_id || '')) &&
        (!q ||
          matchesBookSearchQuery(q, {
            titleAr: b.title_ar,
            titleEn: b.title_en,
            authorAr: authorByBookId.get(b.id),
          }))
    );
    if (pinnedIds.size === 0) return list;
    return [...list.filter((b) => pinnedIds.has(b.id)), ...list.filter((b) => !pinnedIds.has(b.id))];
  }, [books, query, disciplineIds, authorByBookId, pinnedIds]);

  const chooseDisciplines = (next: string[]) => {
    setDisciplineIds(next);
    setVisible(PAGE_SIZE);
    // A book outside the chosen disciplines could never match, so it is dropped
    if (next.length > 0) {
      const categoryOf = new Map(books.map((b) => [b.id, b.category_id || '']));
      setBookIds((prev) => prev.filter((id) => next.includes(categoryOf.get(id) ?? '')));
    }
  };

  const reset = () => {
    setBookIds([]);
    setDisciplineIds([]);
    setMatchMode('keyword');
    setMatchHarakat(false);
    setQuery('');
    setVisible(PAGE_SIZE);
  };

  const allLabel = pick(locale, 'All', 'എല്ലാം', 'الكل');
  const selectedLabel = (n: number) =>
    n === 0
      ? allLabel
      : pick(locale, `${n} selected`, `${n} തിരഞ്ഞെടുത്തു`, `المحدد: ${n}`);
  const applyLabel = pick(locale, 'Apply', 'തിരയുക', 'تطبيق');
  const applyDetail =
    bookIds.length > 0
      ? countBooks(bookIds.length, locale)
      : disciplineIds.length > 0
        ? countDisciplines(disciplineIds.length, locale)
        : '';

  const sectionTitle = 'text-xs font-semibold tracking-wide text-muted-foreground';
  const badge =
    'rounded-full bg-[#F5EEDB] dark:bg-[#2E2616] px-2.5 py-0.5 text-xs text-[#84611B] dark:text-primary-strong';
  const chip = (on: boolean) =>
    `rounded-full border px-4 py-1 font-classical text-[15px] font-bold leading-[1.8] whitespace-nowrap transition-colors ${
      on
        ? 'border-transparent bg-gradient-to-br from-[#B58B2E] to-[#84611B] text-white'
        : 'border-border bg-surface text-foreground'
    }`;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={pick(locale, 'Search filters', 'തിരയൽ ഫിൽറ്റർ', 'تصفية البحث')}
      className="fixed inset-0 z-[1100] flex items-end justify-center sm:items-center sm:p-4"
    >
      <div
        onClick={onClose}
        className="fixed inset-0 bg-[#141006]/55 backdrop-blur-[6px] animate-gold-backdrop-in"
      />

      <div className="relative flex h-[88dvh] w-full flex-col overflow-hidden rounded-t-[32px] bg-surface text-foreground shadow-2xl animate-gold-sheet-in sm:h-[min(88dvh,820px)] sm:max-w-lg sm:rounded-[32px]">
        <span
          aria-hidden="true"
          className="absolute left-1/2 top-2 h-1 w-11 -translate-x-1/2 rounded-full bg-border sm:hidden"
        />
        <div className="flex shrink-0 items-center justify-between gap-3 px-5 pb-2 pt-6">
          <div className="min-w-0">
            <h2 className="text-xl font-extrabold leading-snug tracking-tight">
              {pick(locale, 'Search filters', 'തിരയൽ ഫിൽറ്റർ', 'تصفية البحث')}
            </h2>
            <p className="text-xs leading-normal text-muted-foreground">
              {pick(locale, 'Choose books and disciplines', 'കിതാബുകളും ഫന്നുകളും തിരഞ്ഞെടുക്കാം', 'اختر الكتب والفنون')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={pick(locale, 'Close', 'അടയ്ക്കുക', 'إغلاق')}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          {/* Books */}
          <div className="flex min-h-[215px] flex-1 flex-col px-4 pt-2">
            <div className="mb-2 flex items-center justify-between">
              <h3 className={sectionTitle}>{pick(locale, 'Books', 'കിതാബുകൾ', 'الكتب')}</h3>
              <span className={badge}>{selectedLabel(bookIds.length)}</span>
            </div>
            <div className="mb-2 flex h-[50px] shrink-0 items-center gap-2.5 rounded-[18px] border-[1.5px] border-transparent bg-muted px-3.5 focus-within:border-primary">
              <Search className="h-5 w-5 shrink-0 text-primary" />
              <input
                type="text"
                dir="auto"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setVisible(PAGE_SIZE);
                }}
                placeholder={pick(locale, 'Book or author...', 'കിതാബ്, മുസന്നിഫ്', 'ابحث عن كتاب أو مؤلف')}
                aria-label={pick(locale, 'Search books or authors', 'കിതാബോ മുസന്നിഫോ തിരയുക', 'البحث في الكتب أو المؤلفين')}
                className="min-w-0 flex-1 bg-transparent text-base placeholder:text-muted-foreground focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label={pick(locale, 'Clear search', 'തിരയൽ മായ്ക്കുക', 'مسح البحث')}
                  className="p-1 text-muted-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
            <div
              className="min-h-0 flex-1 overflow-y-auto pb-2"
              onScroll={(e) => {
                const el = e.currentTarget;
                if (visible < shownBooks.length && el.scrollHeight - el.scrollTop - el.clientHeight < 400) {
                  setVisible((n) => n + PAGE_SIZE);
                }
              }}
            >
              {loading ? (
                <div className="flex justify-center py-10">
                  <Loader2 className="h-5 w-5 animate-spin text-primary" />
                </div>
              ) : shownBooks.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  {pick(locale, 'No books found', 'കിതാബ് കണ്ടെത്തിയില്ല', 'لا توجد كتب مطابقة')}
                </p>
              ) : (
                shownBooks.slice(0, visible).map((book) => {
                  const on = bookIds.includes(book.id);
                  const author = authorByBookId.get(book.id);
                  return (
                    <button
                      key={book.id}
                      type="button"
                      dir="rtl"
                      role="checkbox"
                      aria-checked={on}
                      onClick={() => setBookIds((prev) => toggle(prev, book.id))}
                      className={`mb-1 flex w-full items-center gap-3 rounded-[18px] border-[1.5px] px-2.5 py-2 text-right font-classical transition-colors ${
                        on ? 'border-primary bg-[#F5EEDB] dark:bg-[#2E2616]' : 'border-transparent'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        style={{
                          backgroundColor: disciplineColour(
                            slugByCategoryId.get(book.category_id || '') || book.title_ar,
                            disciplineColours
                          ),
                        }}
                        className="flex h-12 w-10 shrink-0 items-center justify-center rounded-[11px] text-[21px] font-bold text-white"
                      >
                        {firstArabicLetter(book.title_ar)}
                      </span>
                      <span lang="ar" className="min-w-0 flex-1">
                        <span className="line-clamp-2 text-[17px] font-bold leading-relaxed">{book.title_ar}</span>
                        {author && (
                          <span className="block truncate text-[13px] leading-relaxed text-muted-foreground">
                            {author}
                          </span>
                        )}
                      </span>
                      <span
                        aria-hidden="true"
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 ${
                          on ? 'border-primary bg-primary text-white' : 'border-border text-transparent'
                        }`}
                      >
                        <Check className="h-3.5 w-3.5 stroke-[3]" />
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <div className="shrink-0 space-y-3.5 rounded-t-[26px] bg-muted px-4 pb-2 pt-4">
            {/* Disciplines */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <h3 className={sectionTitle}>{pick(locale, 'Disciplines', 'ഫന്നുകൾ', 'الفنون')}</h3>
                <span className={badge}>{selectedLabel(disciplineIds.length)}</span>
              </div>
              <div dir="rtl" className="flex max-h-[96px] flex-wrap gap-2 overflow-y-auto">
                <button
                  type="button"
                  aria-pressed={disciplineIds.length === 0}
                  onClick={() => chooseDisciplines([])}
                  className={chip(disciplineIds.length === 0)}
                >
                  الكل
                </button>
                {disciplines.map((d) => {
                  const on = disciplineIds.includes(d.id);
                  return (
                    <button
                      key={d.id}
                      type="button"
                      lang="ar"
                      aria-pressed={on}
                      onClick={() => chooseDisciplines(toggle(disciplineIds, d.id))}
                      className={chip(on)}
                    >
                      {d.name_ar}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Match mode */}
            <div>
              <h3 className={`${sectionTitle} mb-2`}>{dict.searchPage.matchMode}</h3>
              <div
                role="radiogroup"
                aria-label={dict.searchPage.matchMode}
                className="grid grid-cols-2 gap-1 rounded-[18px] border border-border bg-surface p-1"
              >
                {(
                  [
                    ['keyword', pick(locale, 'All words', 'എല്ലാ വാക്കുകളും', 'كل الكلمات')],
                    ['phrase', pick(locale, 'Exact phrase', 'അതേ വാചകം', 'العبارة نفسها')],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={matchMode === value}
                    onClick={() => setMatchMode(value)}
                    className={`min-h-[40px] rounded-[14px] px-2 text-[13px] font-semibold leading-tight transition-colors ${
                      matchMode === value ? 'bg-[#A77D24] text-white' : 'text-muted-foreground'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-xs leading-normal text-muted-foreground">
                {matchMode === 'phrase'
                  ? pick(locale, 'The words together, in the same order.', 'വാക്കുകൾ അതേ ക്രമത്തിൽ ചേർന്ന് വരണം.', 'الكلمات متتابعة وبالترتيب نفسه.')
                  : pick(locale, 'All the words, anywhere on the page.', 'എല്ലാ വാക്കും പേജിൽ എവിടെയെങ്കിലും മതി.', 'كل الكلمات في أي موضع من الصفحة.')}
              </p>
              <label className="flex cursor-pointer select-none items-center gap-2.5 py-2 text-[13px]">
                <input
                  type="checkbox"
                  checked={matchHarakat}
                  onChange={(e) => setMatchHarakat(e.target.checked)}
                  className="h-5 w-5 shrink-0 accent-[#C49A3A]"
                />
                <span>{dict.searchPage.matchHarakat}</span>
              </label>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 gap-2.5 bg-muted px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-2">
          <button
            type="button"
            onClick={reset}
            className="w-28 shrink-0 rounded-2xl border border-border bg-surface px-2 py-3 text-sm font-semibold"
          >
            {pick(locale, 'Reset', 'മായ്ക്കുക', 'مسح الكل')}
          </button>
          <button
            type="button"
            onClick={() => onApply({ bookIds, disciplineIds, matchMode, matchHarakat })}
            className="flex-1 rounded-2xl bg-gradient-to-br from-[#2A6A50] to-[#153D2D] px-3 py-3 text-sm font-semibold text-[#F6EECF]"
          >
            {applyDetail ? `${applyLabel} · ${applyDetail}` : applyLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
