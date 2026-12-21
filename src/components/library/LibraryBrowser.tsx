'use client';

import React, { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import {
  BookOpen,
  Users,
  Layers,
  Search,
  SlidersHorizontal,
  X,
  Bookmark,
  StickyNote,
  ChevronLeft,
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
      Show more ({shown.toLocaleString()} / {total.toLocaleString()})
    </button>
  );
}

type BrowseTab = 'books' | 'authors' | 'disciplines';
type QuickChip = 'all' | 'bookmarks' | 'notes';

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
      ? initialView
      : initialCategorySlug
        ? 'books'
        : 'disciplines';

  const [activeTab, setActiveTabRaw] = useState<BrowseTab>(initialTab);
  const [, startTransition] = useTransition();
  const setActiveTab = (tab: BrowseTab) => startTransition(() => setActiveTabRaw(tab));
  const [visibleBooks, setVisibleBooks] = useState(PAGE_SIZE);
  const [visibleAuthors, setVisibleAuthors] = useState(PAGE_SIZE);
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
    sort: 'recent',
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
    setVisibleAuthors(PAGE_SIZE);
  }, [searchQuery]);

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
  }, [books, searchQuery, quickChip, bookmarkedSet, notedSet, filters, authorBookIdSet]);

  const filteredAuthors = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return authors;
    return authors.filter((a) =>
      matchesBookSearchQuery(q, {
        authorAr: a.name_ar,
        authorEn: a.name_en,
      })
    );
  }, [authors, searchQuery]);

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
    (filters.sort !== 'recent' ? 1 : 0);

  const activeCategoryObj = categories.find((c) => c.slug === filters.categorySlug);
  const activeAuthorObj = authors.find((a) => a.id === filters.authorId);

  return (
    <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 pt-4 pb-24 lg:pb-12 space-y-5">
      {/* 1. Header & Search Row (Matching funun-library-v2) */}
      <header className="space-y-4">
        <div className="space-y-1">
          <h1 className="text-[26px] sm:text-[29px] font-bold tracking-tight text-[#947326] dark:text-primary-strong leading-tight">
            Book Library
          </h1>
          <p className="text-sm text-[#77766f] dark:text-muted-foreground">
            Explore verified classical Islamic texts, scholars, and sciences.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex-1 flex items-center gap-3 rounded-[18px] border border-[#e8dfc4] dark:border-border bg-white dark:bg-surface px-4 h-[54px] sm:h-[58px] shadow-2xs focus-within:border-[#bd9638] focus-within:ring-2 focus-within:ring-[#bd9638]/15 transition-all">
            <Search className="w-5 h-5 text-[#bd9638] shrink-0" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search book title or author..."
              aria-label="Search books or authors"
              className="flex-1 min-w-0 bg-transparent text-[15px] text-foreground placeholder:text-muted-foreground focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="p-1 rounded-lg text-muted-foreground hover:text-foreground"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setFilterSheetOpen(true)}
            aria-label="Open sort and filter options"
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

      {/* 2. Quick Chips (Backed by Real Data Only) */}
      {(bookmarkedBookIds.length > 0 || notedBookIds.length > 0) && (
        <div
          role="group"
          aria-label="Quick filters"
          className="flex items-center gap-2 overflow-x-auto pb-0.5"
        >
          <button
            type="button"
            onClick={() => setQuickChip('all')}
            className={`shrink-0 min-h-[38px] px-3.5 rounded-full text-xs font-semibold border transition-colors ${
              quickChip === 'all'
                ? 'bg-[#C49A3A] text-white border-[#C49A3A]'
                : 'bg-surface text-foreground border-[#E8D5A5] dark:border-border hover:border-[#C49A3A]'
            }`}
          >
            All ({books.length})
          </button>
          {bookmarkedBookIds.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setQuickChip('bookmarks');
                setActiveTab('books');
              }}
              className={`shrink-0 inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-full text-xs font-semibold border transition-colors ${
                quickChip === 'bookmarks'
                  ? 'bg-[#C49A3A] text-white border-[#C49A3A]'
                  : 'bg-surface text-foreground border-[#E8D5A5] dark:border-border hover:border-[#C49A3A]'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5" />
              <span>Bookmarks ({bookmarkedBookIds.length})</span>
            </button>
          )}
          {notedBookIds.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setQuickChip('notes');
                setActiveTab('books');
              }}
              className={`shrink-0 inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-full text-xs font-semibold border transition-colors ${
                quickChip === 'notes'
                  ? 'bg-[#C49A3A] text-white border-[#C49A3A]'
                  : 'bg-surface text-foreground border-[#E8D5A5] dark:border-border hover:border-[#C49A3A]'
              }`}
            >
              <StickyNote className="w-3.5 h-3.5" />
              <span>Notes ({notedBookIds.length})</span>
            </button>
          )}
        </div>
      )}

      {/* 3. Browse Section with Pill Segmented Tabs: Disciplines | Books | Authors */}
      <section id="browse-section" className="space-y-4">
        <div
          role="tablist"
          aria-label="Browse library by"
          className="grid grid-cols-3 gap-[7px] p-[7px] rounded-[20px] border border-[#e8dfc4] dark:border-border bg-[#faf6e9] dark:bg-surface"
        >
          {(
            [
              {
                id: 'disciplines',
                label: 'Disciplines',
                count: filteredCategories.length,
                icon: Layers,
              },
              { id: 'books', label: 'Books', count: filteredBooks.length, icon: BookOpen },
              { id: 'authors', label: 'Authors', count: filteredAuthors.length, icon: Users },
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

        {/* Section Title Row */}
        <div className="flex items-center justify-between px-0.5">
          <h2 className="text-base font-bold text-[#292824] dark:text-foreground">
            {activeTab === 'disciplines'
              ? 'Browse disciplines'
              : activeTab === 'books'
                ? 'Browse books'
                : 'Browse authors'}
          </h2>
          <span className="text-xs text-[#77766f] dark:text-muted-foreground">
            {activeTab === 'disciplines'
              ? `${filteredCategories.length} categories`
              : activeTab === 'books'
                ? `${filteredBooks.length} books`
                : `${filteredAuthors.length} scholars`}
          </span>
        </div>

        {/* Active Removable Filter Chips */}
        {activeFilterCount > 0 && activeTab === 'books' && (
          <div className="flex flex-wrap items-center gap-1.5">
            {activeCategoryObj && (
              <button
                type="button"
                onClick={() => setFilters((f) => ({ ...f, categorySlug: '' }))}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#F5EEDB] dark:bg-[#2E2616] text-primary-strong text-xs font-semibold"
              >
                <span>{activeCategoryObj.name_ar}</span>
                <X className="w-3 h-3" />
              </button>
            )}
            {activeAuthorObj && (
              <button
                type="button"
                onClick={() => setFilters((f) => ({ ...f, authorId: '' }))}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#F5EEDB] dark:bg-[#2E2616] text-primary-strong text-xs font-semibold"
              >
                <span>{activeAuthorObj.name_ar}</span>
                <X className="w-3 h-3" />
              </button>
            )}
            {filters.madhhab && (
              <button
                type="button"
                onClick={() => setFilters((f) => ({ ...f, madhhab: '' }))}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#F5EEDB] dark:bg-[#2E2616] text-primary-strong text-xs font-semibold"
              >
                <span>{filters.madhhab}</span>
                <X className="w-3 h-3" />
              </button>
            )}
            {filters.language && (
              <button
                type="button"
                onClick={() => setFilters((f) => ({ ...f, language: '' }))}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#F5EEDB] dark:bg-[#2E2616] text-primary-strong text-xs font-semibold uppercase"
              >
                <span>{filters.language}</span>
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        )}

        {/* BOOKS TAB (Paginated 48/page for smooth 20,000-book mobile & desktop browsing) */}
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
                <p className="text-sm font-bold text-foreground">No Matching Books Found</p>
                <p className="text-xs text-muted-foreground">
                  Try clearing your search or adjusting the active filters.
                </p>
              </div>
            )}
          </div>
        )}

        {/* AUTHORS TAB */}
        {activeTab === 'authors' && (
          <div role="tabpanel" className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3">
            {filteredAuthors.length > 0 ? (
              <>
              {filteredAuthors.slice(0, visibleAuthors).map((author) => (
                <button
                  key={author.id}
                  type="button"
                  onClick={() => {
                    setFilters((f) => ({ ...f, authorId: author.id }));
                    setActiveTab('books');
                  }}
                  className="w-full flex items-center gap-3.5 px-4 py-3.5 min-h-[68px] rounded-2xl border border-[#E8D5A5]/85 dark:border-border bg-surface hover:border-[#C49A3A] transition-colors text-start"
                >
                  <div className="w-10 h-10 rounded-xl bg-[#F5EEDB] dark:bg-[#2E2616] text-primary-strong flex items-center justify-center shrink-0">
                    <Users className="w-4 h-4" />
                  </div>
                  <div className="flex-1 min-w-0 space-y-0.5">
                    <h3
                      dir="rtl"
                      lang="ar"
                      className="text-right font-arabic text-base font-bold text-foreground leading-loose tracking-normal truncate"
                    >
                      {author.name_ar}
                    </h3>
                    <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                      <span>
                        {author.books.length}{' '}
                        {author.books.length === 1 ? 'Book' : 'Books'}
                      </span>
                      {author.death_year_hijri && (
                        <span dir="rtl" className="font-arabic text-primary-strong">
                          ت <bdi>{author.death_year_hijri}</bdi> هـ
                        </span>
                      )}
                    </div>
                  </div>
                  <ChevronLeft className="w-4 h-4 text-muted-foreground shrink-0" />
                </button>
              ))}
              <div className="col-span-full">
                <LoadMore
                  shown={Math.min(visibleAuthors, filteredAuthors.length)}
                  total={filteredAuthors.length}
                  onMore={() => setVisibleAuthors((n) => n + PAGE_SIZE)}
                />
              </div>
              </>
            ) : (
              <div className="col-span-full rounded-2xl border border-[#E8D5A5] dark:border-border bg-surface p-8 text-center space-y-2">
                <p className="text-sm font-bold text-foreground">No Authors Found</p>
                <p className="text-xs text-muted-foreground">
                  Classical scholars will appear here as books are published.
                </p>
              </div>
            )}
          </div>
        )}

        {/* DISCIPLINES TAB (Warm Ivory Gradient Cards with Discipline Icons) */}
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
                        {count} {count === 1 ? 'Book' : 'Books'}
                      </p>
                    </div>
                  </button>
                );
              })
            ) : (
              <div className="col-span-full rounded-[20px] border border-[#e8dfc4] dark:border-border bg-white dark:bg-surface p-8 text-center">
                <p className="text-sm font-bold text-foreground">No matching disciplines found.</p>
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
