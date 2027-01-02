'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Layers, PenLine, RotateCcw, Sparkles, type LucideIcon, Flame, Star } from 'lucide-react';
import type { CategoryRecord } from '@/types/database';
import { useUI } from '@/components/layout/UIProvider';
import type { LibraryAuthorName, LibraryAuthorsPage } from '@/lib/library/libraryTypes';
import { categoryMatches, madhhabNameAr } from '@/lib/i18n/categoryNames';
import { countBooks } from '@/lib/i18n/locale';

export type LibrarySortOption = 'recommended' | 'popular' | 'recent' | 'title' | 'author' | 'death_year';

export interface LibraryFilters {
  /** '' = the default for what is being shown */
  sort: LibrarySortOption | '';
  categorySlug: string;
  authorId: string;
  /** The picked author's name, for the chip and the closed picker */
  authorName?: string;
  madhhab: string;
}

interface LibraryFilterSheetProps {
  open: boolean;
  onClose: () => void;
  filters: LibraryFilters;
  onChangeFilters: (next: LibraryFilters) => void;
  categories: CategoryRecord[];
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
    sortRecommended: 'Recommended',
    sortPopular: 'Most opened',
    sortTitle: 'Title (A–Z)',
    sortAuthor: 'Author',
    sortDeath: 'Author Death Year',
    sortRecent: 'Recently Added',
    discipline: 'Discipline',
    allDisciplines: 'All Disciplines',
    author: 'Author',
    allAuthors: 'All Authors',
    searchDiscipline: 'Search discipline...',
    searchAuthor: 'Search author...',
    noMatch: 'No matches',
    madhhab: 'School of Thought (Madhhab)',
    showBooks: (n: number) => `Show ${countBooks(n, 'en')}`,
  },
  ml: {
    dialog: 'ലൈബ്രറി ക്രമവും ഫിൽറ്ററും',
    title: 'ക്രമവും ഫിൽറ്ററും',
    reset: 'പഴയപടി',
    sortBy: 'ക്രമം',
    sortRecommended: 'പ്രധാന കിതാബുകൾ',
    sortPopular: 'കൂടുതൽ തുറന്നവ',
    sortTitle: 'പേര് (أ–ي)',
    sortAuthor: 'മുസന്നിഫ്',
    sortDeath: 'മുസന്നിഫിന്റെ വഫാത്ത്',
    sortRecent: 'പുതുതായി ചേർത്തവ',
    discipline: 'ഫന്ന്',
    allDisciplines: 'എല്ലാ ഫന്നുകളും',
    author: 'മുസന്നിഫ്',
    allAuthors: 'എല്ലാ മുസന്നിഫുമാരും',
    searchDiscipline: 'ഫന്ന് തിരയൂ...',
    searchAuthor: 'മുസന്നിഫിനെ തിരയൂ...',
    noMatch: 'കണ്ടെത്തിയില്ല',
    madhhab: 'മദ്ഹബ്',
    showBooks: (n: number) => `${countBooks(n, 'ml')} കാണിക്കുക`,
  },
  ar: {
    dialog: 'ترتيب وتصفية المكتبة',
    title: 'الترتيب والتصفية',
    reset: 'إعادة تعيين',
    sortBy: 'الترتيب حسب',
    sortRecommended: 'الكتب المعتمدة',
    sortPopular: 'الأكثر فتحاً',
    sortTitle: 'العنوان (أ–ي)',
    sortAuthor: 'المؤلف',
    sortDeath: 'سنة وفاة المؤلف',
    sortRecent: 'المضاف حديثاً',
    discipline: 'الفن',
    allDisciplines: 'كل الفنون',
    author: 'المؤلف',
    allAuthors: 'كل المؤلفين',
    searchDiscipline: 'ابحث عن فن...',
    searchAuthor: 'ابحث عن مؤلف...',
    noMatch: 'لا توجد نتائج',
    madhhab: 'المذهب',
    showBooks: (n: number) => `عرض ${countBooks(n, 'ar')}`,
  },
} as const;

const PAGE_SIZE = 60;
const SECTION_TITLE = 'mb-2 mt-4 px-1 text-xs font-semibold tracking-wide text-muted-foreground';
const ICON_BOX = 'flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[11px]';
const GOLD = 'bg-gradient-to-br from-[#B58B2E] to-[#84611B] text-white';

interface PickerOption {
  value: string;
  label: string;
}

/** A row that opens a searchable list right below it. */
function InlinePicker({
  icon: Icon,
  label,
  allLabel,
  searchLabel,
  noMatchLabel,
  value,
  options,
  matches,
  remote,
  selectedLabel,
  open,
  onToggle,
  onPick,
}: {
  icon: LucideIcon;
  label: string;
  allLabel: string;
  searchLabel: string;
  noMatchLabel: string;
  value: string;
  options: PickerOption[];
  /** For a list that is already here: which options the typed text keeps */
  matches?: (query: string, value: string) => boolean;
  /** For a list the server searches: `options` is what it has sent so far */
  remote?: { loading: boolean; onQuery: (query: string) => void; onNearEnd: () => void };
  selectedLabel?: string;
  open: boolean;
  onToggle: () => void;
  onPick: (value: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [visible, setVisible] = useState(PAGE_SIZE);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setVisible(PAGE_SIZE);
    boxRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [open]);

  const q = query.trim();
  const shown = open && q && matches ? options.filter((o) => matches(q, o.value)) : options;
  const selected = value
    ? options.find((o) => o.value === value) ?? (selectedLabel ? { value, label: selectedLabel } : undefined)
    : undefined;

  const row = (optionValue: string, text: string, arabic: boolean) => {
    const on = value === optionValue;
    return (
      <button
        key={optionValue || 'all'}
        type="button"
        role="option"
        aria-selected={on}
        dir={arabic ? 'rtl' : undefined}
        onClick={() => onPick(optionValue)}
        className={`flex min-h-[40px] w-full items-center justify-between gap-3 rounded-xl px-3 py-1 text-start ${
          arabic ? 'font-classical text-base font-bold leading-relaxed' : 'text-sm font-semibold'
        } ${on ? 'bg-[#F5EEDB] text-[#84611B] dark:bg-[#2E2616] dark:text-primary-strong' : 'text-foreground'}`}
      >
        <span lang={arabic ? 'ar' : undefined}>{text}</span>
        {on && <Check className="h-4 w-4 shrink-0" />}
      </button>
    );
  };

  return (
    <div ref={boxRef}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-label={`${label}: ${selected?.label ?? allLabel}`}
        className={`flex w-full items-center gap-3 rounded-[18px] border-[1.5px] bg-muted px-3.5 py-2.5 text-start transition-colors ${
          open || selected ? 'border-primary' : 'border-transparent'
        }`}
      >
        <span className={`${ICON_BOX} bg-surface text-primary`}>
          <Icon className="h-[18px] w-[18px]" />
        </span>
        {selected ? (
          <span lang="ar" dir="rtl" className="min-w-0 flex-1 truncate font-classical text-[17px] font-bold leading-relaxed">
            {selected.label}
          </span>
        ) : (
          <span className="min-w-0 flex-1 truncate text-sm font-semibold">{allLabel}</span>
        )}
        <ChevronDown className={`h-5 w-5 shrink-0 text-primary transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="mt-2 rounded-[18px] border border-border p-2.5">
          <input
            type="text"
            dir="auto"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setVisible(PAGE_SIZE);
              remote?.onQuery(e.target.value);
            }}
            placeholder={searchLabel}
            aria-label={searchLabel}
            className="mb-1.5 w-full rounded-xl bg-muted px-3 py-2.5 text-base placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-[#C49A3A]/50"
          />
          <div
            role="listbox"
            aria-label={label}
            className="max-h-[190px] overflow-y-auto overscroll-contain"
            onScroll={(e) => {
              const el = e.currentTarget;
              if (el.scrollHeight - el.scrollTop - el.clientHeight >= 300) return;
              if (remote) remote.onNearEnd();
              else if (visible < shown.length) setVisible((n) => n + PAGE_SIZE);
            }}
          >
            {!q && row('', allLabel, false)}
            {(remote ? shown : shown.slice(0, visible)).map((o) => row(o.value, o.label, true))}
            {q && shown.length === 0 && !remote?.loading && (
              <p className="py-5 text-center text-sm text-muted-foreground">{noMatchLabel}</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** The author list of the picker, asked from the server as it is opened, searched and scrolled. */
function useAuthorSearch(open: boolean) {
  const [query, setQuery] = useState('');
  const [list, setList] = useState<{ query: string; authors: LibraryAuthorName[]; total: number } | null>(null);
  const [more, setMore] = useState(0);
  const loaded = list?.query === query ? list.authors.length : 0;
  const total = list?.query === query ? list.total : 0;

  useEffect(() => {
    if (open) setQuery('');
  }, [open]);

  useEffect(() => {
    if (!open || (list?.query === query && more === 0)) return;
    const abort = new AbortController();
    const timer = setTimeout(
      () => {
        const params = new URLSearchParams({ q: query, offset: String(loaded) });
        fetch(`/api/v1/library/authors?${params}`, { signal: abort.signal })
          .then((res) => {
            if (!res.ok) throw new Error(`Library authors: ${res.status}`);
            return res.json() as Promise<LibraryAuthorsPage>;
          })
          .then((page) => {
            setList((prev) => ({
              query,
              total: page.total,
              authors: loaded && prev ? [...prev.authors, ...page.authors] : page.authors,
            }));
            setMore(0);
          })
          // The next keystroke, scroll or opening asks again
          .catch(() => setMore(0));
      },
      query && !loaded ? 250 : 0
    );
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
    // `list` and `loaded` only change with an answer, which must not ask again
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, query, more]);

  return {
    authors: list?.authors ?? [],
    loading: list?.query !== query,
    onQuery: (value: string) => {
      setMore(0);
      setQuery(value.trim());
    },
    onNearEnd: () => {
      if (loaded < total) setMore(1);
    },
  };
}

export function LibraryFilterSheet(props: LibraryFilterSheetProps) {
  return props.open ? <LibraryFilterDialog {...props} /> : null;
}

function LibraryFilterDialog({
  onClose,
  filters,
  onChangeFilters,
  categories,
  availableMadhhabs,
  resultCount,
  defaultSort,
}: LibraryFilterSheetProps) {
  const { locale } = useUI();
  const t = STRINGS[locale];
  const [openPicker, setOpenPicker] = useState<'discipline' | 'author' | null>(null);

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

  const categoryBySlug = useMemo(() => new Map(categories.map((c) => [c.slug, c])), [categories]);
  const authorSearch = useAuthorSearch(openPicker === 'author');

  const isDirty =
    Boolean(filters.sort && filters.sort !== defaultSort) ||
    Boolean(filters.categorySlug || filters.authorId || filters.madhhab);

  const update = (patch: Partial<LibraryFilters>) => {
    onChangeFilters({ ...filters, ...patch });
  };

  const resetAll = () => {
    setOpenPicker(null);
    onChangeFilters({ sort: '', categorySlug: '', authorId: '', authorName: '', madhhab: '' });
  };

  const togglePicker = (key: 'discipline' | 'author') =>
    setOpenPicker((current) => (current === key ? null : key));

  const sortOptions: Array<{ id: LibrarySortOption; label: string; icon: React.ReactNode }> = [
    ...(filters.categorySlug
      ? [{ id: 'recommended' as const, label: t.sortRecommended, icon: <Star className="h-4 w-4" /> }]
      : []),
    { id: 'popular', label: t.sortPopular, icon: <Flame className="h-4 w-4" /> },
    { id: 'title', label: t.sortTitle, icon: 'أ' },
    { id: 'author', label: t.sortAuthor, icon: <PenLine className="h-4 w-4" /> },
    { id: 'death_year', label: t.sortDeath, icon: 'هـ' },
    { id: 'recent', label: t.sortRecent, icon: <Sparkles className="h-4 w-4" /> },
  ];

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.dialog}
      className="fixed inset-0 z-[1100] flex items-end justify-center sm:items-center sm:p-4"
    >
      <div
        onClick={onClose}
        className="fixed inset-0 bg-[#141006]/55 backdrop-blur-[6px] animate-gold-backdrop-in"
      />

      <div className="relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[32px] bg-surface text-foreground shadow-2xl animate-gold-sheet-in sm:max-w-lg sm:rounded-[32px]">
        <span aria-hidden="true" className="mx-auto mt-2 h-1 w-11 shrink-0 rounded-full bg-border sm:hidden" />
        <div className="flex shrink-0 items-center justify-between gap-3 px-5 py-3">
          <h2 className="text-xl font-extrabold leading-snug tracking-tight">{t.title}</h2>
          <button
            type="button"
            onClick={resetAll}
            disabled={!isDirty}
            className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full bg-[#F5EEDB] px-4 text-[13px] font-semibold text-[#84611B] disabled:opacity-40 dark:bg-[#2E2616] dark:text-primary-strong"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{t.reset}</span>
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
          <h3 className={`${SECTION_TITLE} !mt-1`}>{t.sortBy}</h3>
          <div className="grid grid-cols-2 gap-2.5">
            {sortOptions.map((opt) => {
              const on = (filters.sort || defaultSort) === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => update({ sort: opt.id })}
                  className={`flex items-center gap-2.5 rounded-[18px] border-[1.5px] p-2.5 text-start text-[13px] font-semibold leading-snug transition-colors ${
                    on ? 'border-primary bg-[#F5EEDB] dark:bg-[#2E2616]' : 'border-transparent bg-muted'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`${ICON_BOX} font-classical text-base font-bold ${on ? GOLD : 'bg-surface text-primary'}`}
                  >
                    {opt.icon}
                  </span>
                  <span className="min-w-0">{opt.label}</span>
                </button>
              );
            })}
          </div>

          <h3 className={SECTION_TITLE}>{t.discipline}</h3>
          <InlinePicker
            icon={Layers}
            label={t.discipline}
            allLabel={t.allDisciplines}
            searchLabel={t.searchDiscipline}
            noMatchLabel={t.noMatch}
            value={filters.categorySlug}
            options={categories.map((c) => ({ value: c.slug, label: c.name_ar }))}
            matches={(query, slug) => {
              const category = categoryBySlug.get(slug);
              return Boolean(category && categoryMatches(category, query.toLowerCase()));
            }}
            open={openPicker === 'discipline'}
            onToggle={() => togglePicker('discipline')}
            onPick={(categorySlug) => {
              update({ categorySlug });
              setOpenPicker(null);
            }}
          />

          <h3 className={SECTION_TITLE}>{t.author}</h3>
          <InlinePicker
            icon={PenLine}
            label={t.author}
            allLabel={t.allAuthors}
            searchLabel={t.searchAuthor}
            noMatchLabel={t.noMatch}
            value={filters.authorId}
            options={authorSearch.authors.map((a) => ({ value: a.id, label: a.name_ar }))}
            remote={authorSearch}
            selectedLabel={filters.authorName}
            open={openPicker === 'author'}
            onToggle={() => togglePicker('author')}
            onPick={(authorId) => {
              update({
                authorId,
                authorName: authorSearch.authors.find((a) => a.id === authorId)?.name_ar || '',
              });
              setOpenPicker(null);
            }}
          />

          {/* Only when the catalog has madhhab values */}
          {availableMadhhabs.length > 0 && (
            <>
              <h3 className={SECTION_TITLE}>{t.madhhab}</h3>
              <div dir="rtl" className="grid grid-cols-3 gap-2">
                {['', ...availableMadhhabs].map((m) => {
                  const on = filters.madhhab === m;
                  return (
                    <button
                      key={m || 'all'}
                      type="button"
                      lang="ar"
                      aria-pressed={on}
                      onClick={() => update({ madhhab: m })}
                      className={`min-h-[42px] rounded-[14px] px-1.5 py-1 font-classical text-[17px] font-bold leading-relaxed transition-colors ${
                        on ? GOLD : 'bg-muted'
                      }`}
                    >
                      {m ? madhhabNameAr(m) : 'الكل'}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>

        <div className="shrink-0 border-t border-border px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-2.5">
          <button
            type="button"
            onClick={onClose}
            className={`min-h-[50px] w-full rounded-[18px] text-base font-extrabold ${GOLD}`}
          >
            {t.showBooks(resultCount)}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
