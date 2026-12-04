'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  BookOpen,
  Clock,
  Search,
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  ArrowLeft,
  X,
} from 'lucide-react';
import { useUI } from '@/components/layout/UIProvider';
import {
  RECENT_BOOKS_STORAGE_KEY,
  type RecentBookEntry,
} from '@/components/home/RecentBooksSection';

export default function RecentBooksPage() {
  const { locale, dict } = useUI();
  const [books, setBooks] = useState<RecentBookEntry[]>([]);
  const [query, setQuery] = useState('');

  useEffect(() => {
    try {
      const raw = localStorage.getItem(RECENT_BOOKS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setBooks(
            [...parsed].sort((a, b) => (b.openedAt || 0) - (a.openedAt || 0))
          );
        }
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const filteredBooks = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return books;
    return books.filter(
      (b) =>
        b.title_ar.toLowerCase().includes(q) ||
        (b.author_name_ar || '').toLowerCase().includes(q) ||
        b.slug.toLowerCase().includes(q)
    );
  }, [books, query]);

  const removeBook = (slug: string) => {
    const next = books.filter((b) => b.slug !== slug);
    setBooks(next);
    try {
      localStorage.setItem(RECENT_BOOKS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const BackIcon = locale === 'ar' ? ChevronRight : ChevronLeft;
  const ArrowIcon = locale === 'ar' ? ArrowLeft : ArrowRight;

  return (
    <div className="w-full min-h-[calc(100dvh-7.5rem)] lg:min-h-[calc(100dvh-4rem)] bg-gold-hero px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
      <div className="max-w-4xl mx-auto space-y-5">
        {/* Header & Back to Library */}
        <div className="space-y-1">
          <Link
            href="/library"
            className="inline-flex items-center gap-1 text-xs font-bold text-[#292929] dark:text-primary hover:underline mb-1"
          >
            <BackIcon className="w-4 h-4" />
            <span>{locale === 'ar' ? 'العودة إلى المكتبة' : 'Back to Library'}</span>
          </Link>
          <div className="flex items-center gap-2.5">
            <Clock className="w-6 h-6 text-[#292929] dark:text-primary shrink-0" />
            <h1 className="text-2xl sm:text-3xl font-bold text-[#292929] dark:text-[#F5F5F5]">
              {locale === 'ar' ? 'الكتب المقروءة مؤخراً' : 'Recent Books'}
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-[#292929]/80 dark:text-[#A3A3A3]">
            {locale === 'ar'
              ? 'آخر كتاب فتحته يظهر دائماً في الأعلى.'
              : 'Your most recently opened book appears at the very top.'}
          </p>
        </div>

        {/* Top Search Bar (Kitab Title or Author) */}
        <div className="flex items-center gap-2 rounded-2xl border border-[#A77D24]/30 dark:border-border bg-surface px-4 py-2.5 shadow-sm focus-within:border-[#A77D24] transition-colors">
          <Search className="w-4 h-4 text-primary shrink-0" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              locale === 'ar'
                ? 'ابحث باسم الكتاب أو المؤلف...'
                : 'Search by Kitab title or Author...'
            }
            className="flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none font-arabic"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="p-1 rounded-lg text-muted-foreground hover:text-foreground"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Most-Recent-First List */}
        {filteredBooks.length > 0 ? (
          <div className="space-y-3">
            {filteredBooks.map((book, idx) => (
              <div
                key={book.slug}
                className="rounded-2xl border border-[#E8D5A5] dark:border-border bg-surface hover:border-[#A77D24] dark:hover:border-primary p-4 sm:p-5 shadow-sm transition-all flex items-center justify-between gap-4"
              >
                <Link
                  href={`/read/${book.slug}/${book.page_number}`}
                  className="flex-1 min-w-0 space-y-1.5"
                >
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {idx === 0 && !query && (
                      <span className="px-2 py-0.5 rounded-full bg-primary text-primary-foreground text-[10px] font-bold">
                        {locale === 'ar' ? 'الأحدث' : 'Latest'}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 font-semibold text-primary-strong">
                      <BookOpen className="w-3.5 h-3.5 text-primary" />
                      <span>
                        {book.volume_label ? `ج ${book.volume_label} • ` : ''}
                        ص {book.page_number}
                      </span>
                    </span>
                    {book.openedAt && (
                      <span className="text-[11px] text-muted-foreground">
                        • {new Date(book.openedAt).toLocaleDateString()}
                      </span>
                    )}
                  </div>

                  <h2
                    dir="rtl"
                    lang="ar"
                    className="font-classical text-lg sm:text-xl font-bold text-foreground truncate"
                  >
                    {book.title_ar}
                  </h2>

                  {book.author_name_ar && (
                    <p dir="rtl" lang="ar" className="text-xs font-arabic text-muted-foreground truncate">
                      {book.author_name_ar}
                    </p>
                  )}
                </Link>

                <div className="flex items-center gap-2 shrink-0">
                  <Link
                    href={`/read/${book.slug}/${book.page_number}`}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold transition-colors"
                  >
                    <span className="hidden sm:inline">{dict.home.continueReading}</span>
                    <ArrowIcon className="w-3.5 h-3.5" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => removeBook(book.slug)}
                    aria-label="Remove from recent"
                    title="Remove from recent"
                    className="p-2 rounded-xl border border-border text-muted-foreground hover:text-red-600 hover:border-red-400/50 transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-border bg-surface p-10 text-center space-y-3 shadow-sm">
            <Clock className="w-8 h-8 text-primary mx-auto" />
            <h2 className="text-base font-bold text-foreground">
              {query
                ? locale === 'ar'
                  ? 'لا توجد نتائج مطابقة في السجل الأخير'
                  : 'No Matching Recent Books'
                : locale === 'ar'
                ? 'لا توجد كتب مقروءة مؤخراً'
                : 'No Recently Opened Books Yet'}
            </h2>
            <p className="text-xs text-muted-foreground max-w-md mx-auto">
              {query
                ? locale === 'ar'
                  ? 'جرّب البحث في جميع كتب المكتبة.'
                  : 'Try searching across all books in the Library.'
                : locale === 'ar'
                ? 'عندما تفتح أي كتاب من المكتبة سيظهر هنا تلقائياً.'
                : 'Open any book from the Library and it will appear here automatically.'}
            </p>
            <Link
              href="/library?view=books"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold"
            >
              <span>{locale === 'ar' ? 'تصفح جميع الكتب' : 'Browse All Books'}</span>
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
