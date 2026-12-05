'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  BookOpen,
  Users,
  Layers,
  Search,
  ChevronRight,
  ChevronLeft,
  ArrowRight,
  ArrowLeft,
  Clock,
} from 'lucide-react';
import { useUI } from '@/components/layout/UIProvider';
import {
  RECENT_BOOKS_STORAGE_KEY,
  type RecentBookEntry,
} from '@/components/home/RecentBooksSection';
import type { AuthorRecord, BookRecord, CategoryRecord } from '@/types/database';

type LibraryView = 'hub' | 'books' | 'authors' | 'disciplines';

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
  initialRecentBooks?: RecentBookEntry[];
}

function EmptyIllustration({ icon: Icon }: { icon: React.ComponentType<{ className?: string }> }) {
  return (
    <div className="relative w-16 h-16 mx-auto flex items-center justify-center">
      <div className="absolute inset-0 rounded-2xl bg-[#E8D5A5]/45 dark:bg-[#C49A3A]/15 rotate-6" />
      <div className="relative w-14 h-14 rounded-2xl bg-surface border border-[#E8D5A5] dark:border-[#C49A3A]/35 flex items-center justify-center shadow-xs">
        <Icon className="w-6 h-6 text-[#A77D24] dark:text-[#E8D5A5]" />
      </div>
    </div>
  );
}

export function LibraryBrowser({
  books,
  authors,
  categories,
  initialCategorySlug = '',
  initialView = '',
  initialRecentBooks = [],
}: LibraryBrowserProps) {
  const { locale } = useUI();

  const resolvedInitialView: LibraryView = initialCategorySlug
    ? 'books'
    : initialView === 'books' ||
      initialView === 'authors' ||
      initialView === 'disciplines'
    ? initialView
    : 'hub';

  const [view, setView] = useState<LibraryView>(resolvedInitialView);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategorySlug, setSelectedCategorySlug] = useState(initialCategorySlug);
  const [recentBooks, setRecentBooks] = useState<RecentBookEntry[]>(initialRecentBooks);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(RECENT_BOOKS_STORAGE_KEY);
      const localList: RecentBookEntry[] = raw ? JSON.parse(raw) : [];
      const mergedMap = new Map<string, RecentBookEntry>();

      for (const item of [...initialRecentBooks, ...(Array.isArray(localList) ? localList : [])]) {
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

  const NavArrow = locale === 'ar' ? ChevronLeft : ChevronRight;
  const BackIcon = locale === 'ar' ? ChevronRight : ChevronLeft;
  const ViewAllArrow = locale === 'ar' ? ArrowLeft : ArrowRight;

  // Simple search by Book Title and Author Name
  const filteredBooks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return books.filter((book) => {
      if (selectedCategorySlug && book.categorySlug !== selectedCategorySlug) {
        return false;
      }
      if (!q) return true;
      return (
        book.title_ar.toLowerCase().includes(q) ||
        (book.title_en || '').toLowerCase().includes(q) ||
        (book.authorNameAr || '').toLowerCase().includes(q) ||
        (book.authorNameEn || '').toLowerCase().includes(q)
      );
    });
  }, [books, searchQuery, selectedCategorySlug]);

  const filteredAuthors = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return authors;
    return authors.filter(
      (a) =>
        a.name_ar.toLowerCase().includes(q) ||
        (a.name_en || '').toLowerCase().includes(q)
    );
  }, [authors, searchQuery]);

  const mainCards: Array<{
    id: Exclude<LibraryView, 'hub'>;
    title: string;
    desc: string;
    count: number;
    unit: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: 'books',
      title: locale === 'ar' ? 'الكتب' : 'Books',
      desc: locale === 'ar' ? 'تصفح جميع الكتب المنشورة' : 'Explore all published books',
      count: books.length,
      unit: locale === 'ar' ? 'كتاب' : books.length === 1 ? 'Book' : 'Books',
      icon: BookOpen,
    },
    {
      id: 'authors',
      title: locale === 'ar' ? 'المؤلفون' : 'Authors',
      desc: locale === 'ar' ? 'اكتشف العلماء والمؤلفين' : 'Discover Islamic scholars and authors',
      count: authors.length,
      unit: locale === 'ar' ? 'مؤلف' : authors.length === 1 ? 'Author' : 'Authors',
      icon: Users,
    },
    {
      id: 'disciplines',
      title: locale === 'ar' ? 'العلوم والفنون' : 'Disciplines',
      desc: locale === 'ar' ? 'تصفح مجالات المعرفة الإسلامية' : 'Browse Islamic knowledge fields',
      count: categories.length,
      unit: locale === 'ar' ? 'فن' : categories.length === 1 ? 'Discipline' : 'Disciplines',
      icon: Layers,
    },
  ];

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (view === 'hub' && searchQuery.trim()) {
      setView('books');
    }
  };

  return (
    <div className="w-full max-w-3xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      {/* 1. Library Header */}
      <header className="space-y-1.5">
        {view !== 'hub' && (
          <button
            type="button"
            onClick={() => {
              setView('hub');
              setSelectedCategorySlug('');
            }}
            className="inline-flex items-center gap-1 text-xs font-semibold text-primary-strong hover:underline mb-1"
          >
            <BackIcon className="w-4 h-4" />
            <span>{locale === 'ar' ? 'العودة إلى المكتبة' : 'Back to Library'}</span>
          </button>
        )}

        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-primary-strong">
          {view === 'hub'
            ? locale === 'ar'
              ? 'مكتبة الكتب'
              : 'Book Library'
            : mainCards.find((c) => c.id === view)?.title}
        </h1>
        <p className="text-xs sm:text-sm text-muted-foreground">
          {locale === 'ar'
            ? 'استكشف أمهات الكتب الإسلامية الكلاسيكية الموثقة.'
            : 'Explore verified Islamic classical texts.'}
        </p>
      </header>

      {/* 2. Minimal Library Search Bar (Book Title & Author Name — No Filter Button) */}
      <form
        onSubmit={handleSearchSubmit}
        className="flex items-center gap-2.5 rounded-2xl border border-[#E8D5A5] dark:border-border bg-surface px-4 py-3 shadow-xs focus-within:border-[#C49A3A] focus-within:ring-2 focus-within:ring-[#C49A3A]/15 transition-all"
      >
        <Search className="w-4 h-4 text-primary shrink-0" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={
            locale === 'ar'
              ? 'ابحث بعنوان الكتاب أو اسم المؤلف...'
              : 'Search by book title or author name...'
          }
          className="flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none font-arabic"
        />
      </form>

      {/* HUB VIEW: 3 Vertical List Cards + Recently Opened */}
      {view === 'hub' && (
        <div className="space-y-6">
          {/* 3. Main Library Navigation (Books, Authors, Disciplines) */}
          <div className="space-y-3">
            {mainCards.map((card) => {
              const Icon = card.icon;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => setView(card.id)}
                  className="w-full text-start rounded-2xl border border-[#E8D5A5] dark:border-border bg-gradient-to-br from-white via-[#FFFDF7] to-[#FAF3E0]/75 dark:from-surface dark:to-surface hover:border-[#C49A3A] hover:-translate-y-0.5 hover:shadow-md hover:shadow-[#C49A3A]/10 px-4 py-4 sm:px-5 sm:py-4 shadow-xs transition-all flex items-center justify-between gap-4 group"
                >
                  <div className="flex items-center gap-4 min-w-0">
                    <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#FBF4E2] to-[#EFE0BA] dark:from-[#2E2616] dark:to-[#241D11] ring-1 ring-[#C49A3A]/25 text-[#A77D24] dark:text-[#E8D5A5] flex items-center justify-center shrink-0 transition-transform group-hover:scale-105">
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 space-y-0.5">
                      <h2 className="text-base font-bold text-foreground group-hover:text-primary-strong transition-colors">
                        {card.title}
                      </h2>
                      <p className="text-xs text-muted-foreground truncate">{card.desc}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <span className="px-2.5 py-0.5 rounded-full bg-[#C49A3A]/12 text-[11px] font-bold text-primary-strong">
                      {card.count} {card.unit}
                    </span>
                    <NavArrow className="w-4 h-4 text-muted-foreground group-hover:text-primary transition-colors" />
                  </div>
                </button>
              );
            })}
          </div>

          {/* 6. Recently Opened Section */}
          <section className="rounded-3xl border border-[#E8D5A5] dark:border-border bg-gradient-to-b from-[#FFFDF7] to-[#FAF3E0]/55 dark:from-surface dark:to-surface p-4 sm:p-5 space-y-3.5 shadow-xs">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-xl bg-[#C49A3A]/15 text-primary-strong flex items-center justify-center">
                  <Clock className="w-3.5 h-3.5" />
                </span>
                <h2 className="text-base font-bold text-primary-strong">
                  {locale === 'ar' ? 'المفتوحة مؤخراً' : 'Recently Opened'}
                </h2>
              </div>
              <Link
                href="/library/recent"
                className="inline-flex items-center gap-1 text-xs font-semibold text-primary-strong hover:underline shrink-0"
              >
                <span>{locale === 'ar' ? 'عرض الكل' : 'View All'}</span>
                <ViewAllArrow className="w-3.5 h-3.5" />
              </Link>
            </div>

            {recentBooks.length > 0 ? (
              <div className="space-y-2.5">
                {recentBooks.slice(0, 3).map((book) => (
                  <Link
                    key={book.slug}
                    href={`/read/${book.slug}/${book.page_number}`}
                    className="group rounded-2xl border border-[#E8D5A5]/75 dark:border-border bg-white/95 dark:bg-surface hover:border-[#C49A3A] hover:shadow-sm p-3.5 flex items-center justify-between gap-3 transition-all"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-11 h-12 rounded-xl bg-gradient-to-br from-[#FBF4E2] to-[#E8D5A5] dark:from-[#2E2616] dark:to-[#222222] border border-[#C49A3A]/30 text-[#A77D24] dark:text-[#E8D5A5] flex items-center justify-center shrink-0">
                        <BookOpen className="w-5 h-5" />
                      </div>
                      <div className="min-w-0 space-y-0.5">
                        <h3
                          dir="rtl"
                          lang="ar"
                          className="font-classical text-base font-bold text-foreground group-hover:text-primary-strong transition-colors truncate"
                        >
                          {book.title_ar}
                        </h3>
                        {book.author_name_ar && (
                          <p
                            dir="rtl"
                            lang="ar"
                            className="text-xs font-arabic text-muted-foreground truncate"
                          >
                            {book.author_name_ar}
                          </p>
                        )}
                        <div className="flex items-center gap-1.5 pt-0.5">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#C49A3A]/12 text-[10px] font-bold text-primary-strong">
                            {book.volume_label ? `ج ${book.volume_label} • ` : ''}ص {book.page_number}
                          </span>
                        </div>
                      </div>
                    </div>
                    <NavArrow className="w-4 h-4 text-primary-strong shrink-0 group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5 transition-transform" />
                  </Link>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-[#E8D5A5] dark:border-border bg-surface p-6 text-center space-y-2.5">
                <EmptyIllustration icon={Clock} />
                <p className="text-xs font-semibold text-foreground">
                  {locale === 'ar' ? 'لا توجد كتب مفتوحة مؤخراً' : 'No Recently Opened Books'}
                </p>
                <p className="text-[11px] text-muted-foreground max-w-xs mx-auto">
                  {locale === 'ar'
                    ? 'افتح أي كتاب من المكتبة ليظهر هنا للوصول السريع.'
                    : 'Open any book from the library to continue reading here quickly.'}
                </p>
              </div>
            )}
          </section>
        </div>
      )}

      {/* 4. BOOKS SECTION — LIST VIEW ONLY */}
      {view === 'books' && (
        <div className="space-y-3">
          {selectedCategorySlug && (
            <div className="flex items-center justify-between rounded-xl border border-[#E8D5A5] dark:border-border bg-[#FFFDF7] dark:bg-surface px-3.5 py-2 text-xs">
              <span className="font-medium text-foreground">
                {locale === 'ar' ? 'التصنيف:' : 'Discipline:'}{' '}
                <strong className="text-primary-strong">{selectedCategorySlug}</strong>
              </span>
              <button
                type="button"
                onClick={() => setSelectedCategorySlug('')}
                className="font-semibold text-primary-strong hover:underline"
              >
                {locale === 'ar' ? 'عرض الكل' : 'Show All'}
              </button>
            </div>
          )}

          {filteredBooks.length > 0 ? (
            <div className="space-y-2.5">
              {filteredBooks.map((book) => (
                <Link
                  key={book.id}
                  href={`/library/books/${book.slug}`}
                  className="group rounded-2xl border border-[#E8D5A5] dark:border-border bg-surface hover:border-primary p-3.5 sm:p-4 shadow-xs transition-all flex items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    {/* Book Cover Thumbnail */}
                    {book.cover_image_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={book.cover_image_url}
                        alt={book.title_ar}
                        className="w-12 h-16 rounded-xl object-cover border border-[#E8D5A5] shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-16 rounded-xl bg-gradient-to-br from-[#F5EEDB] to-[#E8D5A5] dark:from-[#2E2616] dark:to-[#222222] border border-[#C49A3A]/35 flex flex-col items-center justify-center shrink-0 text-[#A77D24] dark:text-[#E8D5A5]">
                        <BookOpen className="w-5 h-5" />
                      </div>
                    )}

                    <div className="min-w-0 space-y-1">
                      <h2
                        dir="rtl"
                        lang="ar"
                        className="font-classical text-lg font-bold text-foreground group-hover:text-primary-strong transition-colors truncate"
                      >
                        {book.title_ar}
                      </h2>

                      {(book.authorNameAr || book.authorNameEn) && (
                        <p
                          dir="rtl"
                          lang="ar"
                          className="text-xs font-arabic text-muted-foreground truncate"
                        >
                          {locale === 'ar'
                            ? book.authorNameAr || book.authorNameEn
                            : book.authorNameEn || book.authorNameAr}
                        </p>
                      )}

                      <div className="flex items-center gap-2 text-[11px]">
                        <span className="px-2 py-0.5 rounded-full bg-[#F5EEDB] dark:bg-[#2E2616] text-primary-strong font-semibold">
                          {locale === 'ar'
                            ? book.categoryNameAr || book.madhhab
                            : book.categoryNameEn || book.madhhab}
                        </span>
                      </div>
                    </div>
                  </div>

                  <NavArrow className="w-4 h-4 text-muted-foreground group-hover:text-primary shrink-0 transition-colors" />
                </Link>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-[#E8D5A5] dark:border-border bg-surface p-10 text-center space-y-3 shadow-xs">
              <EmptyIllustration icon={BookOpen} />
              <h2 className="text-base font-bold text-foreground">
                {locale === 'ar' ? 'لا توجد كتب مطابقة' : 'No Published Books Found'}
              </h2>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                {locale === 'ar'
                  ? 'لم نجد كتباً مطابقة لبحثك. جرّب البحث بكلمات أخرى.'
                  : 'No matching books are available right now. Try a different title or author name.'}
              </p>
            </div>
          )}
        </div>
      )}

      {/* AUTHORS SECTION */}
      {view === 'authors' && (
        <div className="space-y-3">
          {filteredAuthors.length > 0 ? (
            filteredAuthors.map((author) => (
              <div
                key={author.id}
                className="rounded-2xl border border-[#E8D5A5] dark:border-border bg-surface p-4 sm:p-5 space-y-3 shadow-xs"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-0.5">
                    <h2 dir="rtl" lang="ar" className="font-classical text-xl font-bold text-foreground">
                      {author.name_ar}
                    </h2>
                    {locale === 'en' && author.name_en && (
                      <p className="text-xs text-muted-foreground">{author.name_en}</p>
                    )}
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#F5EEDB] dark:bg-[#2E2616] text-primary-strong text-xs font-semibold shrink-0">
                    {author.madhhab}
                  </span>
                </div>

                {author.books.length > 0 && (
                  <div className="pt-2 border-t border-border space-y-1">
                    {author.books.map((b) => (
                      <Link
                        key={b.id}
                        href={`/library/books/${b.slug}`}
                        className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl hover:bg-muted text-xs transition-colors"
                      >
                        <span
                          dir="rtl"
                          lang="ar"
                          className="font-arabic font-medium text-foreground truncate"
                        >
                          {b.title_ar}
                        </span>
                        <NavArrow className="w-3.5 h-3.5 text-primary shrink-0" />
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            ))
          ) : (
            <div className="rounded-2xl border border-[#E8D5A5] dark:border-border bg-surface p-10 text-center space-y-3 shadow-xs">
              <EmptyIllustration icon={Users} />
              <h2 className="text-base font-bold text-foreground">
                {locale === 'ar' ? 'لا يوجد مؤلفون مطابقون' : 'No Authors Found'}
              </h2>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                {locale === 'ar'
                  ? 'سيظهر المؤلفون والعلماء هنا عند إضافة الكتب.'
                  : 'Classical scholars and authors will appear here as books are published.'}
              </p>
            </div>
          )}
        </div>
      )}

      {/* DISCIPLINES SECTION */}
      {view === 'disciplines' && (
        <div className="space-y-2.5">
          {categories.length > 0 ? (
            categories.map((cat) => {
              const count = books.filter((b) => b.category_id === cat.id).length;
              return (
                <button
                  key={cat.slug}
                  type="button"
                  onClick={() => {
                    setSelectedCategorySlug(cat.slug);
                    setView('books');
                  }}
                  className="w-full text-start rounded-2xl border border-[#E8D5A5] dark:border-border bg-gradient-to-br from-white via-[#FFFDF7] to-[#FAF3E0]/60 dark:from-surface dark:to-surface hover:border-[#C49A3A] hover:-translate-y-0.5 hover:shadow-sm p-4 shadow-xs transition-all flex items-center justify-between gap-4 group"
                >
                  <div className="space-y-1.5 min-w-0">
                    <h2
                      dir="rtl"
                      lang="ar"
                      className="font-classical text-lg sm:text-xl font-bold text-primary-strong group-hover:text-primary transition-colors"
                    >
                      {cat.name_ar}
                    </h2>
                    <p className="text-xs text-muted-foreground line-clamp-1">
                      {locale === 'ar' ? cat.description_ar : cat.description_en}
                    </p>
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#C49A3A]/12 text-[11px] font-bold text-primary-strong">
                      {count} {locale === 'ar' ? 'كتاب' : count === 1 ? 'Book' : 'Books'}
                    </span>
                  </div>
                  <NavArrow className="w-4 h-4 text-muted-foreground group-hover:text-primary shrink-0" />
                </button>
              );
            })
          ) : (
            <div className="rounded-2xl border border-[#E8D5A5] dark:border-border bg-surface p-10 text-center space-y-3 shadow-xs">
              <EmptyIllustration icon={Layers} />
              <h2 className="text-base font-bold text-foreground">
                {locale === 'ar' ? 'لا توجد علوم مسجلة' : 'No Disciplines Available'}
              </h2>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                {locale === 'ar'
                  ? 'ستظهر العلوم والفنون الإسلامية هنا.'
                  : 'Islamic knowledge fields will appear here once configured.'}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
