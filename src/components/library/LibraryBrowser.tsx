'use client';

import React, { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import {
  BookOpen,
  Layers,
  Search,
  SlidersHorizontal,
  X,
  Bookmark,
  StickyNote,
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
import { BookRow } from '@/components/library/BookRow';
import { useUI } from '@/components/layout/UIProvider';
import {
  RECENT_BOOKS_STORAGE_KEY,
  type RecentBookEntry,
} from '@/components/home/RecentBooksSection';
import { matchesBookSearchQuery } from '@/lib/arabic/transliterate';
import dynamic from 'next/dynamic';
import type { LibraryFilters } from '@/components/library/LibraryFilterSheet';

const LibraryFilterSheet = dynamic(
  () => import('@/components/library/LibraryFilterSheet').then((m) => m.LibraryFilterSheet),
  { ssr: false }
);
import { getFavoriteBooksAction, toggleFavoriteBookAction } from '@/lib/library/actions';
import type { AuthorRecord, BookRecord, CategoryRecord } from '@/types/database';

const PAGE_SIZE = 48;
const arCollator = new Intl.Collator('ar');

/** Renders a "load more" sentinel: grows the visible count when scrolled near, or on tap. */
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
      {locale === 'ar' ? 'عرض المزيد' : 'Show more'} ({shown.toLocaleString()} / {total.toLocaleString()})
    </button>
  );
}

type BrowseTab = 'books' | 'disciplines';
type QuickChip = 'all' | 'favorites' | 'bookmarks' | 'notes';

const STRINGS = {
  en: {
    title: 'Library',
    subtitle: 'Explore verified classical Islamic texts, scholars, and sciences.',
    searchPlaceholder: 'Search book title or author...',
    searchAria: 'Search books or authors',
    clearSearch: 'Clear search',
    filterAria: 'Open sort and filter options',
    quickFilters: 'Quick filters',
    all: 'All',
    favorites: 'Favorites',
    bookmarks: 'Bookmarks',
    notes: 'Notes',
    browseBy: 'Browse library by',
    disciplines: 'Disciplines',
    books: 'All Books',
    browseDisciplines: 'Browse disciplines',
    browseBooks: 'Browse books',
    categoriesCount: 'categories',
    booksCount: 'books',
    book: 'Book',
    booksWord: 'Books',
    noBooksTitle: 'No Matching Books Found',
    noBooksDesc: 'Try clearing your search or adjusting the active filters.',
    noDisciplines: 'No matching disciplines found.',
    continueReading: 'Continue reading',
    resume: 'Resume',
  },
  ar: {
    title: 'المكتبة',
    subtitle: 'تصفّح الكتب الإسلامية الأصيلة والعلماء والعلوم.',
    searchPlaceholder: 'ابحث باسم الكتاب أو المؤلف...',
    searchAria: 'البحث في الكتب أو المؤلفين',
    clearSearch: 'مسح البحث',
    filterAria: 'فتح خيارات الترتيب والتصفية',
    quickFilters: 'تصفية سريعة',
    all: 'الكل',
    favorites: 'المفضلة',
    bookmarks: 'الإشارات',
    notes: 'الملاحظات',
    browseBy: 'تصفّح المكتبة حسب',
    disciplines: 'الفنون',
    books: 'كل الكتب',
    browseDisciplines: 'تصفّح الفنون',
    browseBooks: 'تصفّح الكتب',
    categoriesCount: 'فنّاً',
    booksCount: 'كتاباً',
    book: 'كتاب',
    booksWord: 'كتب',
    noBooksTitle: 'لا توجد كتب مطابقة',
    noBooksDesc: 'جرّب مسح البحث أو تعديل عوامل التصفية.',
    noDisciplines: 'لا توجد فنون مطابقة.',
    continueReading: 'تابع القراءة',
    resume: 'متابعة',
  },
} as const;

function getDisciplineIcon(slug: string) {
  const s = slug.toLowerCase();
  if (s.includes('usul')) return GitFork;
  if (s.includes('fiqh')) return Scale;
  if (s.includes('tafsir') || s.includes('quran')) return BookOpen;
  if (s.includes('hadith')) return BookMarked;
  if (s.includes('aqeed') || s.includes('aqid')) return ShieldCheck;
  if (s.includes('nahw') || s.includes('grammar') || s.includes('sarf')) return PenTool;
  if (s.includes('adab') || s.includes('balagha')) return Feather;
  if (s.includes('tasawwuf') || s.includes('tazki')) return Heart;
  if (s.includes('history') || s.includes('tarikh') || s.includes('sirah')) return Landmark;
  return Library;
}

export interface LibraryBookWithMeta extends BookRecord {
  authorNameAr?: string;
  authorNameEn?: string;
  authorDeathHijri?: number | null;
  categoryNameAr?: string;
  categoryNameEn?: string;
  categorySlug?: string;
}

export interface LibraryAuthorWithBooks extends AuthorRecord {
  books: Array<{ id: string; slug: string; title_ar: string; title_en: string }>;
}

interface LibraryBrowserProps {
  books: LibraryBookWithMeta[];
  authors: LibraryAuthorWithBooks[];
  categories: CategoryRecord[];
  initialCategorySlug?: string;
  initialView?: string;
  bookmarkedBookIds?: string[];
  notedBookIds?: string[];
}

export function LibraryBrowser({
  books,
  authors,
  categories,
  initialCategorySlug = '',
  initialView = '',
  bookmarkedBookIds = [],
  notedBookIds = [],
}: LibraryBrowserProps) {
  const initialTab: BrowseTab =
    initialView === 'books' || initialView === 'authors'
      ? 'books'
      : initialCategorySlug
        ? 'books'
        : 'disciplines';

  const { locale } = useUI();
  const t = STRINGS[locale === 'ar' ? 'ar' : 'en'];
  const [activeTab, setActiveTabRaw] = useState<BrowseTab>(initialTab);
  const [, startTransition] = useTransition();
  const setActiveTab = (tab: BrowseTab) => startTransition(() => setActiveTabRaw(tab));
  const [visibleBooks, setVisibleBooks] = useState(PAGE_SIZE);
  const [lastRead, setLastRead] = useState<RecentBookEntry | null>(null);
  const [quickChip, setQuickChip] = useState<QuickChip>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [liveBookmarkedIds, setLiveBookmarkedIds] = useState<string[]>(bookmarkedBookIds);
  const [liveNotedIds, setLiveNotedIds] = useState<string[]>(notedBookIds);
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

  const handleToggleBookFavorite = async (book: LibraryBookWithMeta) => {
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
    sort: 'title',
    categorySlug: initialCategorySlug,
    authorId: '',
    language: '',
    madhhab: '',
  });

  // Non-blocking background fetch for user's bookmarked & noted book IDs
  useEffect(() => {
    if (bookmarkedBookIds.length > 0 || notedBookIds.length > 0) return;
    let active = true;
    fetch('/api/v1/library/marks')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        if (Array.isArray(data.bookmarkedBookIds)) setLiveBookmarkedIds(data.bookmarkedBookIds);
        if (Array.isArray(data.notedBookIds)) setLiveNotedIds(data.notedBookIds);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [bookmarkedBookIds.length, notedBookIds.length]);

  useEffect(() => {
    setVisibleBooks(PAGE_SIZE);
  }, [searchQuery, quickChip, filters]);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(RECENT_BOOKS_STORAGE_KEY);
      const list: RecentBookEntry[] = raw ? JSON.parse(raw) : [];
      const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
      const latest = (Array.isArray(list) ? list : [])
        .filter((b) => b?.slug && (b.openedAt || 0) >= cutoff)
        .sort((a, b) => (b.openedAt || 0) - (a.openedAt || 0))[0];
      setLastRead(latest || null);
    } catch {
      setLastRead(null);
    }
  }, []);

  const bookmarkedSet = useMemo(() => new Set(liveBookmarkedIds), [liveBookmarkedIds]);
  const notedSet = useMemo(() => new Set(liveNotedIds), [liveNotedIds]);

  const authorBookIdSet = useMemo(() => {
    if (!filters.authorId) return null;
    const found = authors.find((a) => a.id === filters.authorId);
    return new Set((found?.books || []).map((b) => b.id));
  }, [authors, filters.authorId]);

  const availableLanguages = useMemo(
    () => Array.from(new Set(books.map((b) => b.language).filter(Boolean))),
    [books]
  );

  const availableMadhhabs = useMemo(
    () => Array.from(new Set(books.map((b) => b.madhhab).filter(Boolean))),
    [books]
  );

  const filteredBooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const list = books.filter((book) => {
      if (quickChip === 'favorites' && !favoriteBookIds.has(book.id)) return false;
      if (quickChip === 'bookmarks' && !bookmarkedSet.has(book.id)) return false;
      if (quickChip === 'notes' && !notedSet.has(book.id)) return false;
      if (filters.categorySlug && book.categorySlug !== filters.categorySlug) return false;
      if (authorBookIdSet && !authorBookIdSet.has(book.id)) return false;
      if (filters.language && book.language !== filters.language) return false;
      if (filters.madhhab && book.madhhab !== filters.madhhab) return false;

      if (!q) return true;
      return matchesBookSearchQuery(q, {
        titleAr: book.title_ar,
        titleEn: book.title_en,
        authorAr: book.authorNameAr,
        authorEn: book.authorNameEn,
      });
    });

    const ts = new Map<string, number>();
    if (filters.sort === 'recent') for (const b of list) ts.set(b.id, new Date(b.created_at).getTime());
    return [...list].sort((a, b) => {
      switch (filters.sort) {
        case 'title':
          return arCollator.compare(a.title_ar, b.title_ar);
        case 'author':
          return arCollator.compare(a.authorNameAr || '', b.authorNameAr || '');
        case 'death_year':
          return (a.authorDeathHijri ?? 9999) - (b.authorDeathHijri ?? 9999);
        case 'recent':
        default:
          return (ts.get(b.id) ?? 0) - (ts.get(a.id) ?? 0);
      }
    });
  }, [books, searchQuery, quickChip, bookmarkedSet, notedSet, favoriteBookIds, filters, authorBookIdSet]);

  const filteredCategories = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter(
      (c) =>
        c.name_ar.toLowerCase().includes(q) ||
        (c.name_en || '').toLowerCase().includes(q)
    );
  }, [categories, searchQuery]);

  const categoryCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const b of books) m.set(b.category_id, (m.get(b.category_id) ?? 0) + 1);
    return m;
  }, [books]);

  const activeFilterCount =
    (filters.categorySlug ? 1 : 0) +
    (filters.authorId ? 1 : 0) +
    (filters.language ? 1 : 0) +
    (filters.madhhab ? 1 : 0) +
    (filters.sort !== 'title' ? 1 : 0);

  const activeCategoryObj = categories.find((c) => c.slug === filters.categorySlug);
  const activeAuthorObj = authors.find((a) => a.id === filters.authorId);

  return (
    <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 pt-4 pb-24 lg:pb-12 space-y-5">
      {/* 1. Header & Search Row */}
      <header className="space-y-4">
        <div className="space-y-1">
          <h1 className="text-[26px] sm:text-[29px] font-bold tracking-tight text-[#947326] dark:text-primary-strong leading-tight">
            {t.title}
          </h1>
          <p className="text-sm text-[#77766f] dark:text-muted-foreground">{t.subtitle}</p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex-1 flex items-center gap-3 rounded-[18px] border border-[#e8dfc4] dark:border-border bg-white dark:bg-surface px-4 h-[54px] sm:h-[58px] shadow-2xs focus-within:border-[#bd9638] focus-within:ring-2 focus-within:ring-[#bd9638]/15 transition-all">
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
            className="relative w-[54px] h-[54px] sm:w-[58px] sm:h-[58px] rounded-[18px] border border-[#e8dfc4] dark:border-border bg-white dark:bg-surface hover:border-[#bd9638] flex items-center justify-center text-[#947326] dark:text-primary-strong shrink-0 transition-colors shadow-2xs"
          >
            <SlidersHorizontal className="w-5 h-5" />
            {activeFilterCount > 0 && (
              <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-[#bd9638] text-white text-[10px] font-bold flex items-center justify-center">
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* 2. Continue reading (last opened book, local history) */}
      {lastRead && !searchQuery.trim() && (
        <section aria-label={t.continueReading} className="space-y-2">
          <h2 className="text-sm font-bold text-foreground">{t.continueReading}</h2>
          <BookRow
            href={`/read/${lastRead.slug}/${lastRead.page_number || 1}`}
            titleAr={lastRead.title_ar}
            authorAr={lastRead.author_name_ar || null}
            volumeLabel={lastRead.volume_label}
            pageNumber={lastRead.page_number}
          />
        </section>
      )}

      {/* 3. Quick chips (live data from /api/v1/library/marks and favorites) */}
      {(favoriteBookIds.size > 0 || liveBookmarkedIds.length > 0 || liveNotedIds.length > 0) && (
        <div
          role="group"
          aria-label={t.quickFilters}
          className="flex items-center gap-2 overflow-x-auto pb-0.5"
        >
          {(
            [
              { id: 'all' as const, label: t.all, count: books.length, icon: null },
              { id: 'favorites' as const, label: t.favorites, count: favoriteBookIds.size, icon: Heart },
              { id: 'bookmarks' as const, label: t.bookmarks, count: liveBookmarkedIds.length, icon: Bookmark },
              { id: 'notes' as const, label: t.notes, count: liveNotedIds.length, icon: StickyNote },
            ]
          )
            .filter((c) => c.id === 'all' || c.count > 0)
            .map((chip) => {
              const ChipIcon = chip.icon;
              const selected = quickChip === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => {
                    setQuickChip(chip.id);
                    if (chip.id !== 'all') setActiveTab('books');
                  }}
                  className={`shrink-0 inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-full text-xs font-semibold border transition-colors ${
                    selected
                      ? 'bg-[#C49A3A] text-white border-[#C49A3A]'
                      : 'bg-surface text-foreground border-[#E8D5A5] dark:border-border hover:border-[#C49A3A]'
                  }`}
                >
                  {ChipIcon && <ChipIcon className="w-3.5 h-3.5" />}
                  <span>
                    {chip.label} ({chip.count.toLocaleString()})
                  </span>
                </button>
              );
            })}
        </div>
      )}

      {/* 4. Browse section: Disciplines | All Books */}
      <section id="browse-section" className="space-y-4">
        <div
          role="tablist"
          aria-label={t.browseBy}
          className="grid grid-cols-2 gap-[7px] p-[7px] rounded-[20px] border border-[#e8dfc4] dark:border-border bg-[#faf6e9] dark:bg-surface"
        >
          {(
            [
              { id: 'disciplines', label: t.disciplines, count: filteredCategories.length, icon: Layers },
              { id: 'books', label: t.books, count: filteredBooks.length, icon: BookOpen },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={selected}
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[68px] sm:min-h-[72px] px-2 py-2 rounded-[15px] flex flex-col items-center justify-center gap-1.5 transition-all ${
                  selected
                    ? 'bg-[#bd9638] text-white shadow-sm'
                    : 'text-[#69665e] dark:text-muted-foreground hover:text-foreground'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Icon className="w-[18px] h-[18px] shrink-0" />
                  <span
                    className={`text-[12px] font-bold tabular-nums px-2.5 py-0.5 rounded-full leading-tight ${
                      selected
                        ? 'bg-white/25 text-white'
                        : 'bg-[#eee4c8] dark:bg-muted text-[#947326] dark:text-primary-strong'
                    }`}
                  >
                    {tab.count.toLocaleString()}
                  </span>
                </div>
                <span className="text-[13px] sm:text-[14px] font-semibold leading-tight whitespace-nowrap">
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between px-0.5">
          <h2 className="text-base font-bold text-[#292824] dark:text-foreground">
            {activeTab === 'disciplines' ? t.browseDisciplines : t.browseBooks}
          </h2>
          <span className="text-xs text-[#77766f] dark:text-muted-foreground">
            {activeTab === 'disciplines'
              ? `${filteredCategories.length} ${t.categoriesCount}`
              : `${filteredBooks.length} ${t.booksCount}`}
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
              activeAuthorObj && {
                key: 'author',
                label: activeAuthorObj.name_ar,
                clear: () => setFilters((f) => ({ ...f, authorId: '' })),
              },
              filters.madhhab && {
                key: 'madhhab',
                label: filters.madhhab,
                clear: () => setFilters((f) => ({ ...f, madhhab: '' })),
              },
              filters.language && {
                key: 'lang',
                label: filters.language,
                clear: () => setFilters((f) => ({ ...f, language: '' })),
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
          <div role="tabpanel" className="space-y-4">
            {filteredBooks.length > 0 ? (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3">
                  {filteredBooks.slice(0, visibleBooks).map((book) => (
                    <BookRow
                      key={book.id}
                      href={`/library/books/${book.slug}`}
                      titleAr={book.title_ar}
                      titleEn={book.title_en}
                      authorAr={book.authorNameAr || book.authorNameEn}
                      authorEn={book.authorNameEn}
                      coverImageUrl={book.cover_image_url}
                      disciplineKey={book.categorySlug || book.madhhab}
                      disciplineLabel={book.categoryNameEn || book.madhhab}
                      volumeCount={book.total_volumes}
                      deathYearHijri={book.authorDeathHijri}
                      isFavorited={favoriteBookIds.has(book.id)}
                      onToggleFavorite={() => void handleToggleBookFavorite(book)}
                    />
                  ))}
                </div>
                <LoadMore
                  shown={Math.min(visibleBooks, filteredBooks.length)}
                  total={filteredBooks.length}
                  onMore={() => setVisibleBooks((n) => n + PAGE_SIZE)}
                />
              </>
            ) : (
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
                const count = categoryCounts.get(cat.id) ?? 0;
                const DiscIcon = getDisciplineIcon(cat.slug);
                return (
                  <button
                    key={cat.slug}
                    type="button"
                    onClick={() => {
                      setFilters((f) => ({ ...f, categorySlug: cat.slug }));
                      setActiveTab('books');
                    }}
                    className="rounded-[20px] border border-[#e8dfc4] dark:border-border bg-gradient-to-br from-white via-white to-[#fbf7eb] dark:from-surface dark:to-surface hover:-translate-y-0.5 hover:border-[#c7a34c] hover:shadow-md p-3.5 sm:p-4 min-h-[108px] flex flex-col items-end justify-between gap-1.5 text-right transition-all"
                  >
                    <span className="w-[34px] h-[34px] rounded-[11px] bg-[#f5efde] dark:bg-[#2E2616] text-[#947326] dark:text-primary flex items-center justify-center shrink-0">
                      <DiscIcon className="w-[18px] h-[18px]" strokeWidth={1.8} />
                    </span>
                    <div className="w-full space-y-0.5">
                      <h3
                        dir="rtl"
                        lang="ar"
                        className="w-full text-right font-arabic text-[18px] sm:text-[19px] font-bold text-[#292824] dark:text-foreground leading-snug line-clamp-2"
                      >
                        {cat.name_ar}
                      </h3>
                      <p className="text-[13px] font-bold text-[#947326] dark:text-primary-strong">
                        {count} {count === 1 ? t.book : t.booksWord}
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
        authors={authors.map((a) => ({ id: a.id, name_ar: a.name_ar }))}
        availableLanguages={availableLanguages}
        availableMadhhabs={availableMadhhabs}
      />
    </div>
  );
}
