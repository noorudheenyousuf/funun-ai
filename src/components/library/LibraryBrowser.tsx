'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  BookOpen,
  Users,
  Layers,
  FolderTree,
  Search,
  ArrowRight,
  ArrowLeft,
  Clock,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { useUI } from '@/components/layout/UIProvider';
import {
  RECENT_BOOKS_STORAGE_KEY,
  type RecentBookEntry,
} from '@/components/home/RecentBooksSection';
import type { AuthorRecord, BookRecord, CategoryRecord } from '@/types/database';

type LibraryView = 'hub' | 'books' | 'authors' | 'disciplines' | 'categories';

export interface LibraryBookWithMeta extends BookRecord {
  authorNameAr?: string;
  authorNameEn?: string;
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
}

export function LibraryBrowser({
  books,
  authors,
  categories,
  initialCategorySlug = '',
  initialView = '',
}: LibraryBrowserProps) {
  const { locale, dict } = useUI();

  const resolvedInitialView: LibraryView = initialCategorySlug
    ? 'books'
    : initialView === 'books' ||
      initialView === 'authors' ||
      initialView === 'disciplines' ||
      initialView === 'categories'
    ? initialView
    : 'hub';

  const [view, setView] = useState<LibraryView>(resolvedInitialView);
  const [bookSearch, setBookSearch] = useState('');
  const [authorSearch, setAuthorSearch] = useState('');
  const [selectedCategorySlug, setSelectedCategorySlug] = useState(initialCategorySlug);
  const [recentBooks, setRecentBooks] = useState<RecentBookEntry[]>([]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(RECENT_BOOKS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setRecentBooks(
            [...parsed].sort((a, b) => (b.openedAt || 0) - (a.openedAt || 0))
          );
        }
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const ArrowIcon = locale === 'ar' ? ArrowLeft : ArrowRight;
  const BackIcon = locale === 'ar' ? ChevronRight : ChevronLeft;

  const filteredBooks = useMemo(() => {
    const q = bookSearch.trim().toLowerCase();
    return books.filter((book) => {
      if (selectedCategorySlug && book.categorySlug !== selectedCategorySlug) {
        return false;
      }
      if (!q) return true;
      return (
        book.title_ar.toLowerCase().includes(q) ||
        (book.title_en || '').toLowerCase().includes(q) ||
        (book.authorNameAr || '').toLowerCase().includes(q) ||
        (book.authorNameEn || '').toLowerCase().includes(q) ||
        (book.madhhab || '').toLowerCase().includes(q)
      );
    });
  }, [books, bookSearch, selectedCategorySlug]);

  const filteredAuthors = useMemo(() => {
    const q = authorSearch.trim().toLowerCase();
    if (!q) return authors;
    return authors.filter(
      (a) =>
        a.name_ar.toLowerCase().includes(q) ||
        (a.name_en || '').toLowerCase().includes(q) ||
        (a.laqab_ar || '').toLowerCase().includes(q)
    );
  }, [authors, authorSearch]);

  const rootCategories = useMemo(
    () => categories.filter((c) => !c.parent_id),
    [categories]
  );

  const subCategoriesMap = useMemo(() => {
    const map = new Map<string, CategoryRecord[]>();
    for (const c of categories) {
      if (c.parent_id) {
        const list = map.get(c.parent_id) || [];
        list.push(c);
        map.set(c.parent_id, list);
      }
    }
    return map;
  }, [categories]);

  const mainBlocks: Array<{
    id: Exclude<LibraryView, 'hub'>;
    title: string;
    count: number;
    unit: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: 'books',
      title: locale === 'ar' ? 'الكتب' : 'Books',
      count: books.length,
      unit: locale === 'ar' ? 'كتاب' : books.length === 1 ? 'Book' : 'Books',
      icon: BookOpen,
    },
    {
      id: 'authors',
      title: locale === 'ar' ? 'المؤلفون' : 'Authors',
      count: authors.length,
      unit: locale === 'ar' ? 'مؤلف' : authors.length === 1 ? 'Author' : 'Authors',
      icon: Users,
    },
    {
      id: 'disciplines',
      title: locale === 'ar' ? 'العلوم والفنون' : 'Disciplines',
      count: categories.length,
      unit: locale === 'ar' ? 'فن' : categories.length === 1 ? 'Discipline' : 'Disciplines',
      icon: Layers,
    },
    {
      id: 'categories',
      title: locale === 'ar' ? 'التصنيفات' : 'Categories',
      count: rootCategories.length,
      unit: locale === 'ar' ? 'تصنيف' : rootCategories.length === 1 ? 'Category' : 'Categories',
      icon: FolderTree,
    },
  ];

  const latestBook = recentBooks[0];

  const handleHubSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookSearch.trim()) return;
    setView('books');
  };

  return (
    <div className="w-full min-h-[calc(100dvh-7.5rem)] lg:min-h-[calc(100dvh-4rem)] bg-gold-hero px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Top Header Row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            {view !== 'hub' && (
              <button
                type="button"
                onClick={() => {
                  setView('hub');
                  setSelectedCategorySlug('');
                }}
                className="inline-flex items-center gap-1 text-xs font-bold text-[#292929] dark:text-primary hover:underline mb-1"
              >
                <BackIcon className="w-4 h-4" />
                <span>{locale === 'ar' ? 'العودة إلى المكتبة' : 'Back to Library'}</span>
              </button>
            )}
            <h1 className="text-2xl sm:text-3xl font-bold text-[#292929] dark:text-[#F5F5F5]">
              {view === 'hub'
                ? dict.libraryPage.title
                : mainBlocks.find((b) => b.id === view)?.title || dict.libraryPage.title}
            </h1>
            <p className="text-xs sm:text-sm text-[#292929]/80 dark:text-[#A3A3A3]">
              {dict.libraryPage.subtitle}
            </p>
          </div>
        </div>

        {/* HUB VIEW: 4 Large Main Blocks + Special Recent Block */}
        {view === 'hub' && (
          <div className="space-y-5">
            {/* Quick Library Search Bar */}
            <form
              onSubmit={handleHubSearchSubmit}
              className="flex items-center gap-2 rounded-2xl border border-[#A77D24]/30 dark:border-border bg-surface px-4 py-2.5 shadow-sm focus-within:border-[#A77D24] transition-colors"
            >
              <Search className="w-4 h-4 text-primary shrink-0" />
              <input
                type="text"
                value={bookSearch}
                onChange={(e) => setBookSearch(e.target.value)}
                placeholder={
                  locale === 'ar'
                    ? 'ابحث باسم الكتاب أو المؤلف...'
                    : 'Search library by Book title or Author...'
                }
                className="flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none font-arabic"
              />
              {bookSearch.trim() && (
                <button
                  type="submit"
                  className="px-3.5 py-1.5 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold shrink-0"
                >
                  {locale === 'ar' ? 'بحث' : 'Search'}
                </button>
              )}
            </form>

            {/* 4 Large White Main Blocks */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {mainBlocks.map((block) => {
                const Icon = block.icon;
                return (
                  <button
                    key={block.id}
                    type="button"
                    onClick={() => setView(block.id)}
                    className="group text-start rounded-2xl border border-[#E8D5A5] dark:border-border bg-surface hover:border-[#A77D24] dark:hover:border-primary p-5 sm:p-6 shadow-sm hover:shadow-md transition-all flex flex-col justify-between gap-5 min-h-[155px]"
                  >
                    <div className="flex items-center justify-between w-full">
                      <div className="w-12 h-12 rounded-2xl bg-primary-soft text-primary-strong flex items-center justify-center group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
                        <Icon className="w-6 h-6" />
                      </div>
                      <ArrowIcon className="w-4 h-4 text-muted-foreground group-hover:text-primary transition-colors" />
                    </div>

                    <div className="space-y-1">
                      <h2 className="text-base sm:text-lg font-bold text-foreground">
                        {block.title}
                      </h2>
                      <p className="text-xs sm:text-sm font-semibold text-primary-strong">
                        <span className="text-lg sm:text-xl font-extrabold">{block.count}</span>{' '}
                        <span className="text-muted-foreground font-medium">{block.unit}</span>
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Special Large Recent Block below the 4 main blocks */}
            <Link
              href="/library/recent"
              className="group block rounded-2xl border border-[#E8D5A5] dark:border-border bg-surface hover:border-[#A77D24] dark:hover:border-primary p-5 sm:p-6 shadow-sm hover:shadow-md transition-all"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start sm:items-center gap-4">
                  <div className="w-12 h-12 rounded-2xl bg-primary text-primary-foreground flex items-center justify-center shrink-0">
                    <Clock className="w-6 h-6" />
                  </div>
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <h2 className="text-lg font-bold text-foreground">
                        {locale === 'ar' ? 'الكتب المقروءة مؤخراً' : 'Recent Books'}
                      </h2>
                      <span className="px-2.5 py-0.5 rounded-full bg-primary-soft text-primary-strong text-xs font-bold">
                        {recentBooks.length}{' '}
                        {locale === 'ar' ? 'كتاب' : recentBooks.length === 1 ? 'Book' : 'Books'}
                      </span>
                    </div>
                    {latestBook ? (
                      <p className="text-xs text-muted-foreground truncate">
                        {locale === 'ar' ? 'آخر قراءة: ' : 'Last opened: '}
                        <span dir="rtl" lang="ar" className="font-arabic font-semibold text-foreground">
                          {latestBook.title_ar}
                        </span>
                        {latestBook.author_name_ar ? ` — ${latestBook.author_name_ar}` : ''}
                      </p>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        {locale === 'ar'
                          ? 'تظهر هنا الكتب التي فتحتها مؤخراً مرتبة من الأحدث إلى الأقدم.'
                          : 'Access the classical books you opened recently, newest at the top.'}
                      </p>
                    )}
                  </div>
                </div>

                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-primary-strong shrink-0">
                  <span>{locale === 'ar' ? 'فتح السجل' : 'Open Recent'}</span>
                  <ArrowIcon className="w-4 h-4 group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5 transition-transform" />
                </span>
              </div>
            </Link>
          </div>
        )}

        {/* DETAIL VIEW 1: BOOKS */}
        {view === 'books' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="flex-1 flex items-center gap-2 rounded-2xl border border-[#A77D24]/30 dark:border-border bg-surface px-4 py-2.5 shadow-sm focus-within:border-primary transition-colors">
                <Search className="w-4 h-4 text-primary shrink-0" />
                <input
                  type="text"
                  value={bookSearch}
                  onChange={(e) => setBookSearch(e.target.value)}
                  placeholder={
                    locale === 'ar'
                      ? 'ابحث في عناوين الكتب أو المؤلفين...'
                      : 'Search books by title, author, or madhhab...'
                  }
                  className="flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none font-arabic"
                />
              </div>

              {selectedCategorySlug && (
                <button
                  type="button"
                  onClick={() => setSelectedCategorySlug('')}
                  className="px-4 py-2 rounded-2xl border border-border bg-surface text-primary-strong text-xs font-semibold shrink-0 shadow-xs"
                >
                  {locale === 'ar' ? 'إزالة تصفية التصنيف ×' : 'Clear Filter ×'}
                </button>
              )}
            </div>

            {filteredBooks.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredBooks.map((book) => (
                  <div
                    key={book.id}
                    className="rounded-2xl border border-border bg-surface p-5 flex flex-col justify-between gap-4 hover:border-primary shadow-sm transition-all"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="px-2.5 py-0.5 rounded-full bg-primary-soft text-primary-strong font-semibold truncate">
                          {locale === 'ar'
                            ? book.categoryNameAr || book.madhhab
                            : book.categoryNameEn || book.madhhab}
                        </span>
                        <span className="text-muted-foreground shrink-0">
                          {book.total_volumes}{' '}
                          {book.total_volumes > 1
                            ? dict.libraryPage.volumes
                            : dict.libraryPage.volume}
                        </span>
                      </div>

                      <h2
                        dir="rtl"
                        lang="ar"
                        className="font-classical text-xl font-bold text-foreground"
                      >
                        {book.title_ar}
                      </h2>

                      {locale === 'en' && book.title_en && (
                        <p className="text-xs text-muted-foreground line-clamp-1">
                          {book.title_en}
                        </p>
                      )}

                      {(book.authorNameAr || book.authorNameEn) && (
                        <p dir="rtl" lang="ar" className="text-xs font-arabic text-muted-foreground">
                          {book.authorNameAr || book.authorNameEn}
                        </p>
                      )}
                    </div>

                    <div className="pt-3 border-t border-border flex items-center justify-between text-xs">
                      <span className="text-muted-foreground uppercase">{book.madhhab}</span>
                      <Link
                        href={`/read/${book.slug}/1`}
                        className="inline-flex items-center gap-1 font-semibold text-primary-strong hover:underline"
                      >
                        <span>{dict.libraryPage.openReader}</span>
                        <ArrowIcon className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-2xl border border-border bg-surface p-10 text-center space-y-2 shadow-sm">
                <BookOpen className="w-8 h-8 text-primary mx-auto" />
                <h2 className="text-base font-bold text-foreground">
                  {dict.libraryPage.emptyTitle}
                </h2>
                <p className="text-xs text-muted-foreground max-w-md mx-auto">
                  {dict.libraryPage.emptyDesc}
                </p>
              </div>
            )}
          </div>
        )}

        {/* DETAIL VIEW 2: AUTHORS */}
        {view === 'authors' && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 rounded-2xl border border-[#A77D24]/30 dark:border-border bg-surface px-4 py-2.5 shadow-sm focus-within:border-primary transition-colors max-w-md">
              <Search className="w-4 h-4 text-primary shrink-0" />
              <input
                type="text"
                value={authorSearch}
                onChange={(e) => setAuthorSearch(e.target.value)}
                placeholder={locale === 'ar' ? 'ابحث باسم المؤلف...' : 'Search authors...'}
                className="flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none font-arabic"
              />
            </div>

            {filteredAuthors.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredAuthors.map((author) => (
                  <div
                    key={author.id}
                    className="rounded-2xl border border-border bg-surface p-5 space-y-3 shadow-sm"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h2
                          dir="rtl"
                          lang="ar"
                          className="font-classical text-xl font-bold text-foreground"
                        >
                          {author.name_ar}
                        </h2>
                        {locale === 'en' && author.name_en && (
                          <p className="text-xs text-muted-foreground">{author.name_en}</p>
                        )}
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full bg-primary-soft text-primary-strong text-xs font-semibold shrink-0">
                        {author.madhhab}
                      </span>
                    </div>

                    {author.books.length > 0 && (
                      <div className="pt-2 border-t border-border space-y-1.5">
                        {author.books.map((b) => (
                          <Link
                            key={b.id}
                            href={`/read/${b.slug}/1`}
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg hover:bg-muted text-xs transition-colors"
                          >
                            <span
                              dir="rtl"
                              lang="ar"
                              className="font-arabic font-medium text-foreground truncate"
                            >
                              {b.title_ar}
                            </span>
                            <ArrowIcon className="w-3.5 h-3.5 text-primary shrink-0" />
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-2xl border border-border bg-surface p-10 text-center space-y-2 shadow-sm">
                <Users className="w-8 h-8 text-primary mx-auto" />
                <p className="text-sm font-semibold text-foreground">
                  {locale === 'ar' ? 'لا يوجد مؤلفون مطابقون' : 'No Authors Found'}
                </p>
              </div>
            )}
          </div>
        )}

        {/* DETAIL VIEW 3: DISCIPLINES */}
        {view === 'disciplines' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {categories.map((cat) => {
              const count = books.filter((b) => b.category_id === cat.id).length;
              return (
                <button
                  key={cat.slug}
                  type="button"
                  onClick={() => {
                    setSelectedCategorySlug(cat.slug);
                    setView('books');
                  }}
                  className="text-start rounded-2xl border border-border bg-surface hover:border-primary p-5 space-y-2.5 shadow-sm transition-all flex flex-col justify-between"
                >
                  <div className="space-y-1.5 w-full">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-primary-strong">
                        {count} {locale === 'ar' ? 'كتاب' : count === 1 ? 'Book' : 'Books'}
                      </span>
                      <ArrowIcon className="w-4 h-4 text-muted-foreground" />
                    </div>
                    <div className="flex items-baseline justify-between gap-2">
                      <h3 className="text-base font-bold text-foreground">
                        {locale === 'ar' ? cat.name_ar : cat.name_en}
                      </h3>
                      {locale === 'en' && (
                        <span
                          dir="rtl"
                          lang="ar"
                          className="font-classical text-lg font-bold text-primary-strong shrink-0"
                        >
                          {cat.name_ar}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed line-clamp-2">
                      {locale === 'ar' ? cat.description_ar : cat.description_en}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* DETAIL VIEW 4: HIERARCHICAL CATEGORIES */}
        {view === 'categories' && (
          <div className="space-y-3">
            {rootCategories.map((root) => {
              const children = subCategoriesMap.get(root.id) || [];
              return (
                <div
                  key={root.id}
                  className="rounded-2xl border border-border bg-surface p-5 space-y-3 shadow-sm"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="text-base font-bold text-foreground">
                        {locale === 'ar' ? root.name_ar : root.name_en}
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        {locale === 'ar' ? root.description_ar : root.description_en}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCategorySlug(root.slug);
                        setView('books');
                      }}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-primary-strong hover:underline shrink-0"
                    >
                      <span>{dict.categoriesPage.viewBooks}</span>
                      <ArrowIcon className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {children.length > 0 && (
                    <div className="pt-2 border-t border-border flex flex-wrap gap-2">
                      {children.map((sub) => (
                        <button
                          key={sub.id}
                          type="button"
                          onClick={() => {
                            setSelectedCategorySlug(sub.slug);
                            setView('books');
                          }}
                          className="px-3 py-1 rounded-full border border-border bg-background hover:border-primary text-xs font-medium text-foreground transition-colors"
                        >
                          {locale === 'ar' ? sub.name_ar : sub.name_en}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
