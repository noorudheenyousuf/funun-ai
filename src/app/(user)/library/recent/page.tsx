'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  BookOpen,
  Clock,
  Search,
  ChevronLeft,
  ChevronRight,
  X,
} from 'lucide-react';
import { useUI } from '@/components/layout/UIProvider';
import {
  RECENT_BOOKS_STORAGE_KEY,
  type RecentBookEntry,
} from '@/components/home/RecentBooksSection';

const RECENT_EXPIRY_MS = 30 * 24 * 60 * 60 * 1000;

export default function RecentBooksPage() {
  const { locale } = useUI();
  const [books, setBooks] = useState<RecentBookEntry[]>([]);
  const [query, setQuery] = useState('');

  useEffect(() => {
    let localList: RecentBookEntry[] = [];
    try {
      const raw = localStorage.getItem(RECENT_BOOKS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) localList = parsed;
      }
    } catch {
      // ignore storage errors
    }

    const cutoff = Date.now() - RECENT_EXPIRY_MS;

    const sortAndMerge = (serverList: RecentBookEntry[]) => {
      const map = new Map<string, RecentBookEntry>();
      for (const item of [...serverList, ...localList]) {
        if (!item?.slug) continue;
        if (typeof item.openedAt === 'number' && item.openedAt < cutoff) continue;
        const existing = map.get(item.slug);
        if (!existing || (item.openedAt || 0) > (existing.openedAt || 0)) {
          map.set(item.slug, item);
        }
      }
      return Array.from(map.values()).sort(
        (a, b) => (b.openedAt || 0) - (a.openedAt || 0)
      );
    };

    const initialMerged = sortAndMerge([]);
    setBooks(initialMerged);
    if (localList.some((item) => typeof item.openedAt === 'number' && item.openedAt < cutoff)) {
      try {
        localStorage.setItem(RECENT_BOOKS_STORAGE_KEY, JSON.stringify(initialMerged));
      } catch {
        // ignore
      }
    }

    void fetch('/api/v1/auth/profile')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const serverRecents = data?.profile?.reading_preferences?.recentBooks;
        if (Array.isArray(serverRecents)) {
          const merged = sortAndMerge(serverRecents);
          setBooks(merged);
          const hadExpired = serverRecents.some(
            (item: RecentBookEntry) =>
              typeof item?.openedAt === 'number' && item.openedAt < cutoff
          );
          if (hadExpired) {
            void fetch('/api/v1/auth/profile', {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ recentBooks: merged }),
            }).catch(() => {});
          }
        }
      })
      .catch(() => {});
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
    void fetch('/api/v1/auth/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ recentBooks: next }),
    }).catch(() => {});
  };

  const BackIcon = locale === 'ar' ? ChevronRight : ChevronLeft;

  return (
    <div className="w-full max-w-3xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      {/* Header */}
      <header className="space-y-1.5">
        <Link
          href="/workspace"
          className="inline-flex items-center gap-1 text-xs font-semibold text-primary-strong hover:underline mb-1"
        >
          <BackIcon className="w-4 h-4" />
          <span>{locale === 'ar' ? 'العودة إلى مكتبك الدراسي' : 'Back to Study Desk'}</span>
        </Link>

        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-primary-strong">
          {locale === 'ar' ? 'المفتوحة مؤخراً' : 'Recently Opened'}
        </h1>
        <p className="text-xs sm:text-sm text-muted-foreground">
          {locale === 'ar'
            ? 'آخر كتاب فتحته يظهر دائماً في الأعلى.'
            : 'Your most recently opened book appears at the very top.'}
        </p>
        <p className="text-[11px] text-muted-foreground/85">
          {locale === 'ar'
            ? 'يتم حذف سجل القراءة الحديث تلقائياً بعد ٣٠ يوماً.'
            : 'Recent history is automatically removed after 30 days.'}
        </p>
      </header>

      {/* Top Search Bar (Book Title & Author Name — No Filter Button) */}
      <div className="flex items-center gap-2.5 rounded-2xl border border-[#E8D5A5] dark:border-border bg-surface px-4 py-3 shadow-xs focus-within:border-primary transition-colors">
        <Search className="w-4 h-4 text-primary shrink-0" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={
            locale === 'ar'
              ? 'ابحث باسم الكتاب أو المؤلف...'
              : 'Search by book title or author...'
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

      {/* Compact Recent Book Entries */}
      {filteredBooks.length > 0 ? (
        <div className="space-y-2.5">
          {filteredBooks.map((book) => (
            <div
              key={book.slug}
              className="rounded-2xl border border-[#E8D5A5] dark:border-border bg-surface hover:border-primary p-3.5 sm:p-4 shadow-xs transition-all flex items-center justify-between gap-3"
            >
              <button
                type="button"
                onClick={() => removeBook(book.slug)}
                aria-label="Remove from recent"
                title="Remove from recent"
                className="p-2 rounded-xl text-muted-foreground hover:text-red-600 transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>

              <Link
                href={`/read/${book.slug}/${book.page_number}?from=saved`}
                className="flex items-center gap-3.5 flex-1 min-w-0"
              >
                <div className="flex-1 min-w-0 text-right space-y-0.5">
                  <h2
                    dir="rtl"
                    lang="ar"
                    className="font-classical text-base sm:text-lg font-bold text-foreground truncate text-right"
                  >
                    {book.title_ar}
                  </h2>
                  {book.author_name_ar && (
                    <p
                      dir="rtl"
                      lang="ar"
                      className="text-xs font-arabic text-muted-foreground truncate text-right"
                    >
                      {book.author_name_ar}
                    </p>
                  )}
                  <p dir="rtl" className="text-[11px] font-medium text-primary-strong text-right">
                    {locale === 'ar' ? 'فُتح مؤخراً' : 'Recently opened'} •{' '}
                    {book.volume_label ? `ج ${book.volume_label} / ` : ''}ص {book.page_number}
                  </p>
                </div>

                <div className="w-11 h-12 rounded-xl bg-[#F5EEDB] dark:bg-[#2E2616] text-[#A77D24] dark:text-[#E8D5A5] flex items-center justify-center shrink-0">
                  <BookOpen className="w-5 h-5" />
                </div>
              </Link>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-[#E8D5A5] dark:border-border bg-surface p-10 text-center space-y-3 shadow-xs">
          <div className="relative w-16 h-16 mx-auto flex items-center justify-center">
            <div className="absolute inset-0 rounded-2xl bg-[#E8D5A5]/45 dark:bg-[#C49A3A]/15 rotate-6" />
            <div className="relative w-14 h-14 rounded-2xl bg-surface border border-[#E8D5A5] dark:border-[#C49A3A]/35 flex items-center justify-center shadow-xs">
              <Clock className="w-6 h-6 text-[#A77D24] dark:text-[#E8D5A5]" />
            </div>
          </div>
          <h2 className="text-base font-bold text-foreground">
            {query
              ? locale === 'ar'
                ? 'لا توجد نتائج مطابقة'
                : 'No Matching Recent Books'
              : locale === 'ar'
              ? 'لا توجد كتب مفتوحة مؤخراً'
              : 'No Recently Opened Books Yet'}
          </h2>
          <p className="text-xs text-muted-foreground max-w-sm mx-auto">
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
            <span>{locale === 'ar' ? 'تصفح الكتب' : 'Browse Books'}</span>
          </Link>
        </div>
      )}
    </div>
  );
}
