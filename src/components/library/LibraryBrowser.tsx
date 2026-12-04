'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  BookOpen,
  Users,
  Layers,
  FolderTree,
  Search,
  ArrowRight,
  ArrowLeft,
} from 'lucide-react';
import { useUI } from '@/components/layout/UIProvider';
import type { AuthorRecord, BookRecord, CategoryRecord } from '@/types/database';

type LibraryTab = 'books' | 'authors' | 'disciplines' | 'categories';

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
}

export function LibraryBrowser({
  books,
  authors,
  categories,
  initialCategorySlug = '',
}: LibraryBrowserProps) {
  const { locale, dict } = useUI();
  const [tab, setTab] = useState<LibraryTab>('books');
  const [bookSearch, setBookSearch] = useState('');
  const [authorSearch, setAuthorSearch] = useState('');
  const [selectedCategorySlug, setSelectedCategorySlug] = useState(initialCategorySlug);

  const ArrowIcon = locale === 'ar' ? ArrowLeft : ArrowRight;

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

  const tabs: Array<{
    id: LibraryTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'books', label: locale === 'ar' ? 'الكتب' : 'Books', icon: BookOpen },
    { id: 'authors', label: locale === 'ar' ? 'المؤلفون' : 'Authors', icon: Users },
    { id: 'disciplines', label: locale === 'ar' ? 'العلوم والفنون' : 'Disciplines', icon: Layers },
    { id: 'categories', label: locale === 'ar' ? 'التصنيفات' : 'Categories', icon: FolderTree },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="border-b border-border pb-5 space-y-1">
        <span className="text-xs font-semibold uppercase tracking-wider text-primary-strong">
          {dict.libraryPage.eyebrow}
        </span>
        <h1 className="text-2xl font-bold text-foreground">{dict.libraryPage.title}</h1>
        <p className="text-xs text-muted-foreground">{dict.libraryPage.subtitle}</p>
      </div>

      {/* 4 Primary Library Tabs */}
      <div
        role="tablist"
        aria-label="Library Categories"
        className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-2xl border border-border bg-surface p-1.5"
      >
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-colors ${
                active
                  ? 'bg-primary text-primary-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted/60'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: BOOKS */}
      {tab === 'books' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="flex-1 flex items-center gap-2 rounded-xl border border-border bg-surface px-3.5 py-2 focus-within:border-primary transition-colors">
              <Search className="w-4 h-4 text-muted-foreground shrink-0" />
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
                className="px-3.5 py-2 rounded-xl border border-primary bg-primary-soft text-primary-strong text-xs font-semibold shrink-0"
              >
                {locale === 'ar' ? 'إزالة تصفية التصنيف ×' : 'Clear Discipline Filter ×'}
              </button>
            )}
          </div>

          {filteredBooks.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredBooks.map((book) => (
                <div
                  key={book.id}
                  className="rounded-2xl border border-border bg-surface p-5 flex flex-col justify-between gap-4 hover:border-primary/70 transition-colors"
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
                        {book.total_volumes > 1 ? dict.libraryPage.volumes : dict.libraryPage.volume}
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
                      <p className="text-xs text-muted-foreground line-clamp-1">{book.title_en}</p>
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
            <div className="rounded-2xl border border-border bg-surface p-10 text-center space-y-2">
              <BookOpen className="w-8 h-8 text-primary mx-auto" />
              <h2 className="text-base font-bold text-foreground">{dict.libraryPage.emptyTitle}</h2>
              <p className="text-xs text-muted-foreground max-w-md mx-auto">
                {dict.libraryPage.emptyDesc}
              </p>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: AUTHORS */}
      {tab === 'authors' && (
        <div className="space-y-4">
          <div className="flex items-center gap-2 rounded-xl border border-border bg-surface px-3.5 py-2 focus-within:border-primary transition-colors max-w-md">
            <Search className="w-4 h-4 text-muted-foreground shrink-0" />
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
                  className="rounded-2xl border border-border bg-surface p-5 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 dir="rtl" lang="ar" className="font-classical text-xl font-bold text-foreground">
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
                          <span dir="rtl" lang="ar" className="font-arabic font-medium text-foreground truncate">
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
            <div className="rounded-2xl border border-border bg-surface p-10 text-center space-y-2">
              <Users className="w-8 h-8 text-primary mx-auto" />
              <p className="text-sm font-semibold text-foreground">
                {locale === 'ar' ? 'لا يوجد مؤلفون مطابقون' : 'No Authors Found'}
              </p>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: DISCIPLINES */}
      {tab === 'disciplines' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {categories.map((cat) => {
            const count = books.filter((b) => b.category_id === cat.id).length;
            return (
              <button
                key={cat.slug}
                type="button"
                onClick={() => {
                  setSelectedCategorySlug(cat.slug);
                  setTab('books');
                }}
                className="text-start rounded-2xl border border-border bg-surface hover:border-primary/70 p-5 space-y-2.5 transition-colors flex flex-col justify-between"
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
                      <span dir="rtl" lang="ar" className="font-classical text-lg font-bold text-primary-strong shrink-0">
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

      {/* TAB 4: HIERARCHICAL CATEGORIES */}
      {tab === 'categories' && (
        <div className="space-y-3">
          {rootCategories.map((root) => {
            const children = subCategoriesMap.get(root.id) || [];
            return (
              <div
                key={root.id}
                className="rounded-2xl border border-border bg-surface p-5 space-y-3"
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
                      setTab('books');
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
                          setTab('books');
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
  );
}
