'use client';

import React, { useEffect, useMemo, useState } from 'react';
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
} from 'lucide-react';
import {
  RECENT_BOOKS_STORAGE_KEY,
  type RecentBookEntry,
} from '@/components/home/RecentBooksSection';
import { BookRow } from '@/components/library/BookRow';
import { ContinueReadingSection } from '@/components/library/ContinueReadingSection';
import {
  LibraryFilterSheet,
  type LibraryFilters,
} from '@/components/library/LibraryFilterSheet';
import { getFavoriteBooksAction, toggleFavoriteBookAction } from '@/lib/library/actions';
import type { AuthorRecord, BookRecord, CategoryRecord } from '@/types/database';

type BrowseTab = 'books' | 'authors' | 'disciplines';
type QuickChip = 'all' | 'bookmarks' | 'notes';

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
  initialRecentBooks?: RecentBookEntry[];
  bookmarkedBookIds?: string[];
  notedBookIds?: string[];
}

export function LibraryBrowser({
  books,
  authors,
  categories,
  initialCategorySlug = '',
  initialView = '',
  initialRecentBooks = [],
  bookmarkedBookIds = [],
  notedBookIds = [],
}: LibraryBrowserProps) {
  const initialTab: BrowseTab =
    initialView === 'authors' || initialView === 'disciplines'
      ? initialView
      : 'books';

  const [activeTab, setActiveTab] = useState<BrowseTab>(initialTab);
  const [quickChip, setQuickChip] = useState<QuickChip>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [recentBooks, setRecentBooks] = useState<RecentBookEntry[]>(initialRecentBooks);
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

  // Merge account-synced initialRecentBooks with localStorage recents
  useEffect(() => {
    try {
      const raw = localStorage.getItem(RECENT_BOOKS_STORAGE_KEY);
      const localList: RecentBookEntry[] = raw ? JSON.parse(raw) : [];
      const mergedMap = new Map<string, RecentBookEntry>();

      for (const item of [
        ...initialRecentBooks,
        ...(Array.isArray(localList) ? localList : []),
      ]) {
        if (!item?.slug) continue;
        const existing = mergedMap.get(item.slug);
        if (!existing || (item.openedAt || 0) > (existing.openedAt || 0)) {
          mergedMap.set(item.slug, item);
        }
      }

      const merged = Array.from(mergedMap.values()).sort(
        (a, b) => (b.openedAt || 0) - (a.openedAt || 0)
      );
      setRecentBooks(merged);
    } catch {
      setRecentBooks(initialRecentBooks);
    }
  }, [initialRecentBooks]);

  const handleRemoveRecent = (slug: string) => {
    const next = recentBooks.filter((b) => b.slug !== slug);
    setRecentBooks(next);
    try {
      localStorage.setItem(RECENT_BOOKS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
    void fetch('/api/v1/auth/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ recentBooks: next }),
    }).catch(() => {});
  };

  const coverBySlug = useMemo(() => {
    const map: Record<string, { coverUrl?: string | null; disciplineKey?: string | null }> = {};
    for (const b of books) {
      map[b.slug] = {
        coverUrl: b.cover_image_url,
        disciplineKey: b.categorySlug || b.madhhab,
      };
    }
    return map;
  }, [books]);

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
      return (
        book.title_ar.toLowerCase().includes(q) ||
        (book.title_en || '').toLowerCase().includes(q) ||
        (book.authorNameAr || '').toLowerCase().includes(q) ||
        (book.authorNameEn || '').toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      switch (filters.sort) {
        case 'title':
          return a.title_ar.localeCompare(b.title_ar, 'ar');
        case 'author':
          return (a.authorNameAr || '').localeCompare(b.authorNameAr || '', 'ar');
        case 'death_year':
          return (a.authorDeathHijri ?? 9999) - (b.authorDeathHijri ?? 9999);
        case 'recent':
        default:
          return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      }
    });
  }, [books, searchQuery, quickChip, bookmarkedSet, notedSet, filters, authorBookIdSet]);

  const filteredAuthors = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return authors;
    return authors.filter(
      (a) =>
        a.name_ar.toLowerCase().includes(q) ||
        (a.name_en || '').toLowerCase().includes(q)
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

  const activeFilterCount =
    (filters.categorySlug ? 1 : 0) +
    (filters.authorId ? 1 : 0) +
    (filters.language ? 1 : 0) +
    (filters.madhhab ? 1 : 0) +
    (filters.sort !== 'recent' ? 1 : 0);

  const activeCategoryObj = categories.find((c) => c.slug === filters.categorySlug);
  const activeAuthorObj = authors.find((a) => a.id === filters.authorId);

  return (
    <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-24 lg:pb-12 space-y-5">
      {/* 1. Compact Header & Non-Autofocused Search + Filter Trigger */}
      <header className="space-y-3">
        <div className="space-y-0.5">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-primary-strong">
            Book Library
          </h1>
          <p className="text-xs text-muted-foreground">
            Explore verified classical Islamic texts, scholars, and sciences.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex-1 flex items-center gap-2.5 rounded-2xl border border-[#E8D5A5] dark:border-border bg-surface px-3.5 min-h-[44px] shadow-xs focus-within:border-[#C49A3A] focus-within:ring-2 focus-within:ring-[#C49A3A]/15 transition-all">
            <Search className="w-4 h-4 text-primary shrink-0" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search book title or author..."
              aria-label="Search books or authors"
              className="flex-1 min-w-0 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="p-1 rounded-lg text-muted-foreground hover:text-foreground"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setFilterSheetOpen(true)}
            aria-label="Open sort and filter options"
            className="relative w-11 h-11 rounded-2xl border border-[#E8D5A5] dark:border-border bg-surface hover:border-[#C49A3A] flex items-center justify-center text-primary-strong shrink-0 transition-colors"
          >
            <SlidersHorizontal className="w-4 h-4" />
            {activeFilterCount > 0 && (
              <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#C49A3A] text-white text-[10px] font-bold flex items-center justify-center">
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* 2. Continue Reading (Visible Above the Fold on 390x844) */}
      <ContinueReadingSection
        recentBooks={recentBooks}
        onRemoveBook={handleRemoveRecent}
        onBrowseBooks={() => {
          setActiveTab('books');
          document.getElementById('browse-section')?.scrollIntoView({ behavior: 'smooth' });
        }}
        coverBySlug={coverBySlug}
      />

      {/* 3. Quick Chips (Backed by Real Data Only — TODO: add Favorites/Collections/Offline when backend supports them) */}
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

      {/* 4. Browse Section with Segmented Tabs: Books | Authors | Disciplines */}
      <section id="browse-section" className="space-y-3.5">
        <div
          role="tablist"
          aria-label="Browse library by"
          className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl border border-[#E8D5A5] dark:border-border bg-[#FAF4E4]/65 dark:bg-surface"
        >
          {(
            [
              { id: 'books', label: 'Books', count: filteredBooks.length, icon: BookOpen },
              { id: 'authors', label: 'Authors', count: filteredAuthors.length, icon: Users },
              {
                id: 'disciplines',
                label: 'Disciplines',
                count: filteredCategories.length,
                icon: Layers,
              },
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
                className={`min-h-[44px] px-2 rounded-xl flex items-center justify-center gap-1.5 text-xs font-bold transition-all ${
                  selected
                    ? 'bg-[#C49A3A] text-white shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{tab.label}</span>
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                    selected
                      ? 'bg-white/20 text-white'
                      : 'bg-[#C49A3A]/15 text-primary-strong'
                  }`}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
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
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                  {filteredBooks.map((book) => (
                    <BookRow
                      key={book.id}
                      href={`/library/books/${book.slug}`}
                      titleAr={book.title_ar}
                      authorAr={book.authorNameAr || book.authorNameEn}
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
          <div role="tabpanel" className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {filteredAuthors.length > 0 ? (
              filteredAuthors.map((author) => (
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
              ))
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

        {/* DISCIPLINES TAB (Responsive Multi-Column Grid, Arabic Name Only + Book Count) */}
        {activeTab === 'disciplines' && (
          <div role="tabpanel" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {filteredCategories.length > 0 ? (
              filteredCategories.map((cat) => {
                const count = books.filter((b) => b.category_id === cat.id).length;
                return (
                  <button
                    key={cat.slug}
                    type="button"
                    onClick={() => {
                      setFilters((f) => ({ ...f, categorySlug: cat.slug }));
                      setActiveTab('books');
                    }}
                    className="rounded-2xl border border-[#E8D5A5]/85 dark:border-border bg-gradient-to-br from-white via-[#FFFDF7] to-[#FAF3E0]/70 dark:from-surface dark:to-surface hover:border-[#C49A3A] p-3.5 min-h-[84px] flex flex-col justify-between gap-2 text-start transition-colors"
                  >
                    <h3
                      dir="rtl"
                      lang="ar"
                      className="w-full text-right font-arabic text-base font-bold text-primary-strong leading-loose tracking-normal line-clamp-2"
                    >
                      {cat.name_ar}
                    </h3>
                    <span className="inline-flex self-start px-2 py-0.5 rounded-full bg-[#C49A3A]/12 text-[11px] font-bold text-primary-strong">
                      {count} {count === 1 ? 'Book' : 'Books'}
                    </span>
                  </button>
                );
              })
            ) : (
              <div className="col-span-full rounded-2xl border border-[#E8D5A5] dark:border-border bg-surface p-8 text-center">
                <p className="text-sm font-bold text-foreground">No Disciplines Available</p>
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
