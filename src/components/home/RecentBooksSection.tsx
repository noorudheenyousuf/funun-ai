'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { BookOpen, ArrowRight, ArrowLeft } from 'lucide-react';
import { useUI } from '@/components/layout/UIProvider';

export interface RecentBookEntry {
  slug: string;
  title_ar: string;
  author_name_ar?: string;
  volume_label?: string;
  page_number: number;
  /** Last page number of the whole book, for the progress bar. */
  total_pages?: number;
  openedAt: number;
}

export const RECENT_BOOKS_STORAGE_KEY = 'funun_recent_books_v1';

export function recordRecentBook(entry: Omit<RecentBookEntry, 'openedAt'>) {
  if (typeof window === 'undefined') return;
  try {
    const raw = localStorage.getItem(RECENT_BOOKS_STORAGE_KEY);
    const prev: RecentBookEntry[] = raw ? JSON.parse(raw) : [];
    const filtered = prev.filter((item) => item.slug !== entry.slug);
    const next: RecentBookEntry[] = [
      { ...entry, openedAt: Date.now() },
      ...filtered,
    ].slice(0, 30);
    localStorage.setItem(RECENT_BOOKS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

export function RecentBooksSection() {
  const { dict, locale } = useUI();
  const [books, setBooks] = useState<RecentBookEntry[]>([]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(RECENT_BOOKS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setBooks(parsed.slice(0, 4));
      }
    } catch {
      // Ignore parse errors
    }
  }, []);

  if (books.length === 0) return null;

  const ArrowIcon = locale === 'ar' ? ArrowLeft : ArrowRight;

  return (
    <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-4">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 className="text-lg sm:text-xl font-bold text-foreground">
            {dict.home.recentBooksTitle}
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            {dict.home.recentBooksSubtitle}
          </p>
        </div>
        <Link
          href="/library"
          className="inline-flex items-center gap-1 text-xs font-semibold text-primary-strong hover:underline shrink-0"
        >
          <span>{dict.home.viewAll}</span>
          <ArrowIcon className="w-3.5 h-3.5" />
        </Link>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {books.map((book) => (
          <Link
            key={book.slug}
            href={`/read/${book.slug}/${book.page_number}`}
            className="group rounded-2xl border border-border bg-surface hover:border-primary/60 hover:shadow-sm p-4 flex flex-col justify-between gap-3 transition-all"
          >
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                <span className="inline-flex items-center gap-1 text-primary-strong font-semibold">
                  <BookOpen className="w-3.5 h-3.5 text-primary" />
                  <span>
                    {book.volume_label
                      ? `${dict.home.volShort} ${book.volume_label} • `
                      : ''}
                    {dict.home.pageShort} {book.page_number}
                  </span>
                </span>
              </div>
              <h3
                dir="rtl"
                lang="ar"
                className="font-classical text-lg font-bold text-foreground group-hover:text-primary-strong transition-colors line-clamp-2"
              >
                {book.title_ar}
              </h3>
              {book.author_name_ar && (
                <p dir="rtl" lang="ar" className="text-xs font-arabic text-muted-foreground truncate">
                  {book.author_name_ar}
                </p>
              )}
            </div>

            <div className="pt-2.5 border-t border-border flex items-center justify-between text-xs font-semibold text-primary-strong">
              <span>{dict.home.continueReading}</span>
              <ArrowIcon className="w-3.5 h-3.5 group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5 transition-transform" />
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
