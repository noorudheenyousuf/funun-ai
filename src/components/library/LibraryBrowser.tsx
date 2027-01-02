'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import {
  BookOpen,
  Search,
  SlidersHorizontal, ListFilter,
  X,
  Scale,
  BookMarked,
  ShieldCheck,
  GitFork,
  PenTool,
  Feather,
  Heart,
  Landmark,
  Library,
} from 'lucide-react';
import { LibraryBookCard } from '@/components/library/LibraryBookCard';
import { ContinueReadingCard } from '@/components/library/ContinueReadingCard';
import { useUI } from '@/components/layout/UIProvider';
import { PAGE_WIDTH, PageBand, SectionTitle } from '@/components/ui/PageBand';
import {
  RECENT_BOOKS_STORAGE_KEY,
  type RecentBookEntry,
} from '@/components/home/RecentBooksSection';
import {
  type LibraryBooksPage,
  type LibraryCardBook,
} from '@/lib/library/libraryTypes';
import dynamic from 'next/dynamic';
import type { LibraryFilters, LibrarySortOption } from '@/components/library/LibraryFilterSheet';


const LibraryFilterSheet = dynamic(
  () => import('@/components/library/LibraryFilterSheet').then((m) => m.LibraryFilterSheet),
  { ssr: false }
);
import { getFavoriteBooksAction, toggleFavoriteBookAction } from '@/lib/library/actions';
import type { AuthorRecord, BookRecord, CategoryRecord } from '@/types/database';
import { countBooks, countDisciplines, pick } from '@/lib/i18n/locale';
import { categoryHelpName, categoryMatches, madhhabNameAr } from '@/lib/i18n/categoryNames';

/** Typing waits this long before the server is asked. */
const SEARCH_DELAY_MS = 250;

async function fetchBooks(query: string, offset: number, signal?: AbortSignal): Promise<LibraryBooksPage> {
  const params = new URLSearchParams(query);
  if (offset) params.set('offset', String(offset));
  const res = await fetch(`/api/v1/library/books?${params}`, { signal });
  if (!res.ok) throw new Error(`Library books: ${res.status}`);
  return res.json();
}

/** Renders a "load more" sentinel: asks for the next books when scrolled near, or on tap. */
function LoadMore({ shown, total, onMore }: { shown: number; total: number; onMore: () => void }) {
  const { locale } = useUI();
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || shown >= total) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) onMore();
      },
      { rootMargin: '600px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [shown, total, onMore]);
  if (shown >= total) return null;
  return (
    <button
      ref={ref}
      type="button"
      onClick={onMore}
      className="w-full py-3 text-sm font-semibold text-primary-strong"
    >
      {pick(locale, 'Show more', 'കൂടുതൽ കാണുക', 'عرض المزيد')} ({shown.toLocaleString()} / {total.toLocaleString()})
    </button>
  );
}

type BrowseTab = 'books' | 'disciplines';

const STRINGS = {
  en: {
    title: 'Library',
    subtitle: 'Explore verified classical Islamic texts, scholars, and sciences.',
    searchPlaceholder: 'Book or author...',
    searchAria: 'Search books or authors',
    clearSearch: 'Clear search',
    filterAria: 'Open sort and filter options',
    browseBy: 'Browse library by',
    disciplines: 'Disciplines',
    books: 'All Books',
    browseDisciplines: 'Browse disciplines',
    browseBooks: 'Browse books',
    noBooksTitle: 'No Matching Books Found',
    noBooksDesc: 'Try clearing your search or adjusting the active filters.',
    noDisciplines: 'No matching disciplines found.',
    continueReading: 'Continue reading',
  },
  ml: {
    title: 'ലൈബ്രറി',
    subtitle: 'അറബി കിതാബുകൾ ഫന്നനുസരിച്ച് കണ്ടെത്തി വായിക്കാം.',
    searchPlaceholder: 'കിതാബ്, മുസന്നിഫ്',
    searchAria: 'കിതാബോ മുസന്നിഫോ തിരയുക',
    clearSearch: 'തിരയൽ മായ്ക്കുക',
    filterAria: 'ക്രമവും ഫിൽറ്ററും തുറക്കുക',
    browseBy: 'ലൈബ്രറി കാണുന്ന രീതി',
    disciplines: 'ഫന്നുകൾ',
    books: 'എല്ലാ കിതാബും',
    browseDisciplines: 'ഫന്നുകൾ കാണുക',
    browseBooks: 'കിതാബുകൾ കാണുക',
    noBooksTitle: 'കിതാബുകളൊന്നും കണ്ടെത്തിയില്ല',
    noBooksDesc: 'തിരയൽ മായ്ച്ചോ ഫിൽറ്റർ മാറ്റിയോ നോക്കൂ.',
    noDisciplines: 'ഫന്നുകളൊന്നും കണ്ടെത്തിയില്ല.',
    continueReading: 'വായന തുടരുക',
  },
  ar: {
    title: 'المكتبة',
    subtitle: 'تصفّح الكتب الإسلامية الأصيلة والعلماء والعلوم.',
    searchPlaceholder: 'كتاب أو مؤلف...',
    searchAria: 'البحث في الكتب أو المؤلفين',
    clearSearch: 'مسح البحث',
    filterAria: 'فتح خيارات الترتيب والتصفية',
    browseBy: 'تصفّح المكتبة حسب',
    disciplines: 'الفنون',
    books: 'كل الكتب',
    browseDisciplines: 'تصفّح الفنون',
    browseBooks: 'تصفّح الكتب',
    noBooksTitle: 'لا توجد كتب مطابقة',
    noBooksDesc: 'جرّب مسح البحث أو تعديل عوامل التصفية.',
    noDisciplines: 'لا توجد فنون مطابقة.',
    continueReading: 'تابع القراءة',
  },
} as const;

function getDisciplineIcon(slug: string) {
  const s = slug.toLowerCase();
  if (s.includes('usul')) return GitFork;
  if (s.includes('fiqh')) return Scale;
  if (s.includes('tafsir') || s.includes('quran') || s.includes('tajweed')) return BookOpen;
  if (s.includes('hadith') || s.includes('sunnah') || s.includes('takhrij') || s.includes('ilal')) return BookMarked;
  if (s.includes('aqeed') || s.includes('aqid') || s.includes('firaq')) return ShieldCheck;
  if (s.includes('nahw') || s.includes('grammar') || s.includes('sarf') || s.includes('lughah') || s.includes('gharib')) return PenTool;
  if (s.includes('adab') || s.includes('balagha') || s.includes('literature') || s.includes('shir') || s.includes('arud')) return Feather;
  if (s.includes('tasawwuf') || s.includes('tazki')) return Heart;
  if (s.includes('history') || s.includes('tarikh') || s.includes('sirah') || s.includes('tarajim') || s.includes('ansab') || s.includes('buldan')) return Landmark;
  return Library;
}

export interface LibraryBookWithMeta extends BookRecord {
  authorNameAr?: string;
  authorNameEn?: string;
  authorDeathHijri?: number | null;
  categoryNameAr?: string;
  categoryNameEn?: string;
  categorySlug?: string;
  /** Place in the admin's Top 10 of its discipline */
  topRank?: number | null;
  /** Reader-days this book was opened on */
  openCount?: number;
}

export interface LibraryAuthorWithBooks extends AuthorRecord {
  books: Array<{ id: string; slug: string; title_ar: string; title_en: string }>;
}

interface LibraryBrowserProps {
  /** The first books of the list; the rest come from /api/v1/library/books */
  initialPage: LibraryBooksPage;
  categories: CategoryRecord[];
  /** Books per discipline, by category id */
  categoryCounts: Record<string, number>;
  madhhabs: string[];
  initialCategorySlug?: string;
  initialView?: string;
}

export function LibraryBrowser({
  initialPage,
  categories,
  categoryCounts,
  madhhabs,
  initialCategorySlug = '',
  initialView = '',
}: LibraryBrowserProps) {
  const initialTab: BrowseTab =
    initialView === 'books' || initialView === 'authors'
      ? 'books'
      : initialCategorySlug
        ? 'books'
        : 'disciplines';

  const { locale, showCategoryLocalNames } = useUI();
  const t = STRINGS[locale];
  const [activeTab, setActiveTabRaw] = useState<BrowseTab>(initialTab);
  const [, startTransition] = useTransition();
  const setActiveTab = (tab: BrowseTab) => startTransition(() => setActiveTabRaw(tab));
  const [lastRead, setLastRead] = useState<RecentBookEntry | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [favoriteBookIds, setFavoriteBookIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    let active = true;
    void getFavoriteBooksAction().then((list) => {
      if (active) setFavoriteBookIds(new Set(list.map((f) => f.bookId)));
    });
    return () => {
      active = false;
    };
  }, []);

  const handleToggleBookFavorite = async (book: LibraryCardBook) => {
    const wasFav = favoriteBookIds.has(book.id);
    setFavoriteBookIds((prev) => {
      const next = new Set(prev);
      if (wasFav) next.delete(book.id);
      else next.add(book.id);
      return next;
    });
    const res = await toggleFavoriteBookAction({
      bookId: book.id,
      slug: book.slug,
      titleAr: book.title_ar,
      authorAr: book.authorNameAr || book.authorNameEn || null,
    });
    if (!res.ok) {
      setFavoriteBookIds((prev) => {
        const next = new Set(prev);
        if (wasFav) next.add(book.id);
        else next.delete(book.id);
        return next;
      });
    }
  };
  const [filters, setFilters] = useState<LibraryFilters>({
    sort: '',
    categorySlug: initialCategorySlug,
    authorId: '',
    madhhab: '',
  });

  useEffect(() => {
    try {
      const raw = localStorage.getItem(RECENT_BOOKS_STORAGE_KEY);
      const list: RecentBookEntry[] = raw ? JSON.parse(raw) : [];
      const latest = (Array.isArray(list) ? list : [])
        .filter((b) => b?.slug)
        .sort((a, b) => (b.openedAt || 0) - (a.openedAt || 0))[0];
      setLastRead(latest || null);
    } catch {
      setLastRead(null);
    }
  }, []);

  // Inside one discipline the admin's Top 10 leads; the mixed list stays alphabetical
  const defaultSort: LibrarySortOption = filters.categorySlug ? 'recommended' : 'title';

  const [search, setSearch] = useState('');
  useEffect(() => {
    const value = searchQuery.trim();
    const timer = setTimeout(() => setSearch(value), value ? SEARCH_DELAY_MS : 0);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // The server searches, sorts and cuts the list; `result.query` says what `result` answers
  const query = new URLSearchParams(
    Object.entries({
      q: search,
      category: filters.categorySlug,
      author: filters.authorId,
      madhhab: filters.madhhab,
      sort: filters.sort === defaultSort ? '' : filters.sort,
    }).filter(([, value]) => value)
  ).toString();
  const [result, setResult] = useState(() => ({
    ...initialPage,
    query: new URLSearchParams(initialCategorySlug ? { category: initialCategorySlug } : {}).toString(),
  }));
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const loadingMore = useRef('');
  const stale = result.query !== query;

  useEffect(() => {
    setFailed(false);
    if (!stale) return;
    const abort = new AbortController();
    fetchBooks(query, 0, abort.signal)
      .then((page) => setResult({ ...page, query }))
      .catch(() => {
        if (!abort.signal.aborted) setFailed(true);
      });
    return () => abort.abort();
    // `stale` is left out on purpose: it turns false as soon as the answer is in
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, attempt]);

  const shownCount = result.books.length;
  const loadMore = useCallback(() => {
    const key = `${query}@${shownCount}`;
    if (stale || loadingMore.current === key) return;
    loadingMore.current = key;
    setFailed(false);
    fetchBooks(query, shownCount)
      .then((page) =>
        setResult((prev) =>
          prev.query === query && prev.books.length === shownCount
            ? { query, total: page.total, books: [...prev.books, ...page.books] }
            : prev
        )
      )
      .catch(() => setFailed(true))
      .finally(() => {
        loadingMore.current = '';
      });
  }, [query, shownCount, stale]);

  const filteredCategories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter(
      (c) => categoryMatches(c, q)
    );
  }, [categories, searchQuery]);

  const activeFilterCount =
    (filters.categorySlug ? 1 : 0) +
    (filters.authorId ? 1 : 0) +
    (filters.madhhab ? 1 : 0) +
    (filters.sort && filters.sort !== defaultSort ? 1 : 0);

  const activeCategoryObj = categories.find((c) => c.slug === filters.categorySlug);

  return (
    <div className="w-full pb-24 md:pb-12">
      {/* 1. Gold band: continues the app header's colour, the search row sits half over its edge */}
      <PageBand title={t.title} subtitle={t.subtitle} />

      <div className={`m-lib ${PAGE_WIDTH} space-y-6`}>
        <div className="folio m-find relative -mt-7 flex items-center gap-2.5">
          <div className="flex-1 min-w-0 flex items-center gap-3 rounded-[18px] border border-[#e8dfc4] dark:border-border bg-white dark:bg-surface px-4 h-[54px] sm:h-[58px] shadow-[0_6px_20px_rgba(90,70,20,0.12)] focus-within:border-[#bd9638] focus-within:ring-2 focus-within:ring-[#bd9638]/15 transition-all">
            <Search className="w-5 h-5 text-[#bd9638] shrink-0" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (e.target.value.trim()) setActiveTab('books');
              }}
              placeholder={t.searchPlaceholder}
              aria-label={t.searchAria}
              className="flex-1 min-w-0 bg-transparent text-[15px] text-foreground placeholder:text-muted-foreground focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label={t.clearSearch}
                className="p-1 rounded-lg text-muted-foreground hover:text-foreground"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setFilterSheetOpen(true)}
            aria-label={t.filterAria}
            className="relative w-[54px] h-[54px] sm:w-[58px] sm:h-[58px] rounded-[18px] border border-[#e8dfc4] dark:border-border bg-white dark:bg-surface hover:border-[#bd9638] flex items-center justify-center text-[#947326] dark:text-primary-strong shrink-0 transition-colors shadow-[0_6px_20px_rgba(90,70,20,0.12)]"
          >
            <SlidersHorizontal className="w-5 h-5 v2:hidden" />
            <ListFilter className="hidden w-5 h-5 v2:block" />
            {activeFilterCount > 0 && (
              <span className="absolute -top-1 -end-1 w-5 h-5 rounded-full bg-[#bd9638] text-white text-[10px] font-bold flex items-center justify-center">
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>

      {/* 2. Continue reading (last opened book, local history) */}
      {lastRead && !searchQuery.trim() && (
        <section aria-label={t.continueReading} className="m-cont space-y-3">
          <SectionTitle>{t.continueReading}</SectionTitle>
          <ContinueReadingCard book={lastRead} />
        </section>
      )}

      {/* 4. Browse section: Disciplines | All Books */}
      <section id="browse-section" className="space-y-4">
        <div
          role="tablist"
          aria-label={t.browseBy}
          className="m-tabs grid grid-cols-2 gap-1.5 p-1.5 rounded-[22px] border border-[#e8dfc4] dark:border-border bg-surface"
        >
          {(
            [
              { id: 'disciplines', label: t.disciplines, count: filteredCategories.length },
              { id: 'books', label: t.books, count: result.total },
            ] as const
          ).map((tab) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={selected}
                onClick={() => setActiveTab(tab.id)}
                className={`px-2 py-2.5 rounded-[17px] text-center transition-colors ${
                  selected ? 'bg-[#A77D24] text-white' : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <span
                  className={`block text-[22px] font-extrabold leading-tight tabular-nums ${
                    selected ? 'text-white' : 'text-[#84611B] dark:text-primary-strong'
                  }`}
                >
                  {tab.count.toLocaleString('en')}
                </span>
                <span className="block text-[13px] sm:text-sm font-semibold leading-snug">{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between px-0.5">
          <SectionTitle>{activeTab === 'disciplines' ? t.browseDisciplines : t.browseBooks}</SectionTitle>
          <span className="text-xs text-[#77766f] dark:text-muted-foreground">
            {activeTab === 'disciplines'
              ? countDisciplines(filteredCategories.length, locale)
              : countBooks(result.total, locale)}
          </span>
        </div>

        {/* Active removable filter chips */}
        {activeFilterCount > 0 && activeTab === 'books' && (
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              activeCategoryObj && {
                key: 'cat',
                label: activeCategoryObj.name_ar,
                clear: () => setFilters((f) => ({ ...f, categorySlug: '' })),
              },
              filters.authorId && {
                key: 'author',
                label: filters.authorName || '',
                clear: () => setFilters((f) => ({ ...f, authorId: '' })),
              },
              filters.madhhab && {
                key: 'madhhab',
                label: madhhabNameAr(filters.madhhab),
                clear: () => setFilters((f) => ({ ...f, madhhab: '' })),
              },
            ]
              .filter((c): c is { key: string; label: string; clear: () => void } => Boolean(c))
              .map((c) => (
                <button
                  key={c.key}
                  type="button"
                  onClick={c.clear}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#F5EEDB] dark:bg-[#2E2616] text-primary-strong text-xs font-semibold"
                >
                  <span>{c.label}</span>
                  <X className="w-3 h-3" />
                </button>
              ))}
          </div>
        )}

        {/* BOOKS TAB */}
        {activeTab === 'books' && (
          <div
            role="tabpanel"
            aria-busy={stale}
            className={`space-y-4 transition-opacity ${stale && !failed ? 'opacity-60' : ''}`}
          >
            {failed && (
              <button
                type="button"
                onClick={() => {
                  if (stale) {
                    setFailed(false);
                    setAttempt((n) => n + 1);
                  } else loadMore();
                }}
                className="w-full py-3 text-sm font-semibold text-red-600 dark:text-red-400"
              >
                {pick(locale, 'Could not load the books. Tap to try again.', 'കിതാബുകൾ ലോഡ് ആയില്ല. വീണ്ടും ശ്രമിക്കാൻ തൊടുക.', 'تعذّر تحميل الكتب. اضغط لإعادة المحاولة.')}
              </button>
            )}
            {result.books.length > 0 ? (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3">
                  {result.books.map((book) => (
                    <LibraryBookCard
                      key={book.id}
                      href={`/library/books/${book.slug}`}
                      titleAr={book.title_ar}
                      titleEn={book.title_en}
                      authorAr={book.authorNameAr}
                      authorEn={book.authorNameEn}
                      coverImageUrl={book.cover_image_url}
                      disciplineKey={book.categorySlug || book.madhhab}
                      disciplineLabel={book.categoryNameAr || madhhabNameAr(book.madhhab)}
                      volumeCount={book.total_volumes}
                      deathYearHijri={book.authorDeathHijri}
                      isFavorited={favoriteBookIds.has(book.id)}
                      onToggleFavorite={() => void handleToggleBookFavorite(book)}
                    />
                  ))}
                </div>
                {!stale && (
                  <LoadMore shown={result.books.length} total={result.total} onMore={loadMore} />
                )}
              </>
            ) : stale ? null : (
              <div className="col-span-full rounded-2xl border border-[#E8D5A5] dark:border-border bg-surface p-8 text-center space-y-2">
                <p className="text-sm font-bold text-foreground">{t.noBooksTitle}</p>
                <p className="text-xs text-muted-foreground">{t.noBooksDesc}</p>
              </div>
            )}
          </div>
        )}

        {/* DISCIPLINES TAB */}
        {activeTab === 'disciplines' && (
          <div role="tabpanel" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5 gap-3 sm:gap-3.5">
            {filteredCategories.length > 0 ? (
              filteredCategories.map((cat) => {
                const count = categoryCounts[cat.id] ?? 0;
                const helpName = showCategoryLocalNames ? categoryHelpName(cat, locale) : null;
                const DiscIcon = getDisciplineIcon(cat.slug);
                return (
                  <button
                    key={cat.slug}
                    type="button"
                    dir="rtl"
                    onClick={() => {
                      setFilters((f) => ({ ...f, categorySlug: cat.slug }));
                      setActiveTab('books');
                    }}
                    className="m-disc rounded-[20px] border border-[#e8dfc4] dark:border-border bg-gradient-to-br from-white via-white to-[#fbf7eb] dark:from-surface dark:to-surface hover:-translate-y-0.5 hover:border-[#c7a34c] hover:shadow-md p-3.5 sm:p-4 min-h-[108px] flex flex-col items-start justify-between gap-1.5 text-right transition-all"
                  >
                    <span className="w-[34px] h-[34px] rounded-[11px] bg-[#f5efde] dark:bg-[#2E2616] text-[#947326] dark:text-primary flex items-center justify-center shrink-0">
                      <DiscIcon className="w-[18px] h-[18px]" strokeWidth={1.8} />
                    </span>
                    <div className="w-full space-y-0.5">
                      <h3
                        dir="rtl"
                        lang="ar"
                        className="w-full text-right font-category text-[18px] sm:text-[19px] font-bold text-[#292824] dark:text-foreground leading-snug line-clamp-2"
                      >
                        {cat.name_ar}
                      </h3>
                      {helpName && (
                        <p
                          dir="ltr"
                          lang={locale}
                          className="text-right text-xs leading-snug text-[#77766f] dark:text-muted-foreground line-clamp-2"
                        >
                          {helpName}
                        </p>
                      )}
                      <p
                        dir={locale === 'ar' ? 'rtl' : 'ltr'}
                        className="text-right text-[13px] font-bold text-[#947326] dark:text-primary-strong"
                      >
                        {countBooks(count, locale)}
                      </p>
                    </div>
                  </button>
                );
              })
            ) : (
              <div className="col-span-full rounded-[20px] border border-[#e8dfc4] dark:border-border bg-white dark:bg-surface p-8 text-center">
                <p className="text-sm font-bold text-foreground">{t.noDisciplines}</p>
              </div>
            )}
          </div>
        )}
      </section>

      {/* 5. Sort & Filter Bottom Sheet */}
      <LibraryFilterSheet
        open={filterSheetOpen}
        onClose={() => setFilterSheetOpen(false)}
        filters={filters}
        onChangeFilters={(next) => {
          setFilters(next);
          setActiveTab('books');
        }}
        categories={categories}
        availableMadhhabs={madhhabs}
        resultCount={result.total}
        defaultSort={defaultSort}
      />
      </div>
    </div>
  );
}
