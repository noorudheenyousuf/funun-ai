'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  BookOpen,
  Bookmark,
  FileText,
  Highlighter,
  History,
  BookMarked,
  Search,
  ArrowUpRight,
} from 'lucide-react';
import { useUI } from '@/components/layout/UIProvider';
import { cleanShamelaPlainText } from '@/lib/arabic/shamelaMarkup';
import {
  RECENT_BOOKS_STORAGE_KEY,
  type RecentBookEntry,
} from '@/components/home/RecentBooksSection';
import type {
  BookmarkRecord,
  PersonalNoteRecord,
  SearchHistoryRecord,
} from '@/types/database';

type WorkspaceTab = 'recent' | 'bookmarks' | 'notes' | 'annotations' | 'history';

interface WorkspaceHubProps {
  bookmarks: BookmarkRecord[];
  notes: PersonalNoteRecord[];
  searches: SearchHistoryRecord[];
  totalBooksCount: number;
  initialRecentBooks?: RecentBookEntry[];
  isAuthenticated: boolean;
}

export function WorkspaceHub({
  bookmarks,
  notes,
  searches,
  totalBooksCount,
  initialRecentBooks = [],
  isAuthenticated,
}: WorkspaceHubProps) {
  const { locale, dict } = useUI();
  const [tab, setTab] = useState<WorkspaceTab>('recent');
  const [recentBooks, setRecentBooks] = useState<RecentBookEntry[]>(initialRecentBooks);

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
      setRecentBooks(
        Array.from(mergedMap.values()).sort((a, b) => (b.openedAt || 0) - (a.openedAt || 0))
      );
    } catch {
      setRecentBooks(initialRecentBooks);
    }
  }, [initialRecentBooks]);

  const annotations = notes.filter(
    (n) =>
      n.tags?.includes('annotation') ||
      n.tags?.includes('highlight') ||
      n.tags?.includes('notebook')
  );
  const regularNotes = notes.filter(
    (n) =>
      !n.tags?.includes('annotation') &&
      !n.tags?.includes('highlight') &&
      !n.tags?.includes('notebook')
  );

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      {/* Single Clean Title */}
      <h1 className="text-2xl font-bold tracking-tight text-foreground">
        {locale === 'ar' ? 'مساحة العمل' : 'Workspace'}
      </h1>

      {!isAuthenticated && (
        <div className="rounded-2xl border border-[#E8D5A5] dark:border-primary/40 bg-[#FAF3E0]/70 dark:bg-primary-soft/60 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <span className="text-foreground font-medium">
            {locale === 'ar'
              ? 'سجّل الدخول لمزامنة إشاراتك المرجعية وملاحظاتك وسجل قراءتك عبر أجهزتك.'
              : 'Sign in to sync your bookmarks, notes, annotations, and reading history privately.'}
          </span>
          <Link
            href="/login"
            className="px-3.5 py-1.5 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground font-semibold"
          >
            {dict.nav.signIn}
          </Link>
        </div>
      )}

      {/* 2-Column Gold & White Card Grid */}
      <div
        role="tablist"
        aria-label="Workspace Sections"
        className="grid grid-cols-2 gap-3"
      >
        <Link
          href="/library"
          className="rounded-2xl border border-[#E8D5A5] dark:border-border bg-surface hover:border-[#C49A3A] p-4 flex flex-col justify-between gap-3 shadow-xs transition-colors"
        >
          <div className="flex items-center justify-between gap-2">
            <BookOpen className="w-4 h-4 text-[#C49A3A]" />
            <span className="text-base font-mono font-semibold text-muted-foreground">
              {totalBooksCount}
            </span>
          </div>
          <span className="text-sm font-bold text-foreground">
            {locale === 'ar' ? 'جميع الكتب' : 'All Books'}
          </span>
        </Link>

        {(
          [
            {
              id: 'bookmarks' as const,
              label: locale === 'ar' ? 'الإشارات المرجعية' : 'Bookmarks',
              count: bookmarks.length,
              icon: Bookmark,
            },
            {
              id: 'notes' as const,
              label: locale === 'ar' ? 'ملاحظاتي' : 'My Notes',
              count: regularNotes.length,
              icon: FileText,
            },
            {
              id: 'annotations' as const,
              label: locale === 'ar' ? 'الشروح والتظليل' : 'Annotations',
              count: annotations.length,
              icon: Highlighter,
            },
            {
              id: 'history' as const,
              label: locale === 'ar' ? 'سجل البحث' : 'Reading History',
              count: searches.length,
              icon: History,
            },
            {
              id: 'recent' as const,
              label: locale === 'ar' ? 'المقروءة مؤخراً' : 'Recently Read',
              count: recentBooks.length,
              icon: BookMarked,
            },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.id)}
              className={`text-start rounded-2xl border p-4 flex flex-col justify-between gap-3 shadow-xs transition-colors ${
                active
                  ? 'border-[#C49A3A] bg-[#FAF3E0]/75 dark:bg-[#2E2616]'
                  : 'border-[#E8D5A5] dark:border-border bg-surface hover:border-[#C49A3A]'
              }`}
            >
              <div className="flex items-center justify-between gap-2 w-full">
                <Icon className="w-4 h-4 text-[#C49A3A]" />
                <span className="text-base font-mono font-semibold text-muted-foreground">
                  {item.count}
                </span>
              </div>
              <span className="text-sm font-bold text-foreground">{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: RECENTLY READ & READING HISTORY */}
      {tab === 'recent' && (
        <div>
          {recentBooks.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {recentBooks.map((book) => (
                <Link
                  key={book.slug}
                  href={`/read/${book.slug}/${book.page_number}`}
                  className="rounded-2xl border border-border bg-surface hover:border-primary/70 p-5 flex flex-col justify-between gap-3 transition-colors"
                >
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-semibold text-primary-strong">
                      {book.volume_label ? `ج ${book.volume_label} • ` : ''}ص {book.page_number}
                    </span>
                    <h2 dir="rtl" lang="ar" className="font-classical text-xl font-bold text-foreground">
                      {book.title_ar}
                    </h2>
                    {book.author_name_ar && (
                      <p dir="rtl" lang="ar" className="text-xs font-arabic text-muted-foreground">
                        {book.author_name_ar}
                      </p>
                    )}
                  </div>
                  <div className="pt-2.5 border-t border-border flex items-center justify-between text-xs font-semibold text-primary-strong">
                    <span>{dict.home.continueReading}</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-border bg-surface p-10 text-center space-y-3">
              <BookOpen className="w-8 h-8 text-primary mx-auto" />
              <p className="text-sm font-bold text-foreground">
                {locale === 'ar' ? 'لا توجد كتب مقروءة مؤخراً' : 'No Recently Read Books Yet'}
              </p>
              <Link
                href="/library"
                className="inline-flex items-center px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold"
              >
                {dict.bookmarksPage.exploreLibrary}
              </Link>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: BOOKMARKS & SAVED BOOKS */}
      {tab === 'bookmarks' && (
        <div className="space-y-3">
          {bookmarks.length > 0 ? (
            bookmarks.map((bm) => (
              <div key={bm.id} className="rounded-2xl border border-border bg-surface p-5 space-y-2">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span className="font-semibold text-primary-strong uppercase">
                    {bm.bookmark_type}
                  </span>
                  <span>{new Date(bm.created_at).toLocaleDateString()}</span>
                </div>
                {bm.quoted_original_text && (
                  <blockquote
                    dir="rtl"
                    lang="ar"
                    className="arabic-classical text-lg text-foreground border-r-2 border-primary pr-3"
                  >
                    {cleanShamelaPlainText(bm.quoted_original_text)}
                  </blockquote>
                )}
                {bm.label && <p className="text-xs font-medium text-foreground">{bm.label}</p>}
              </div>
            ))
          ) : (
            <div className="rounded-2xl border border-border bg-surface p-10 text-center space-y-2">
              <Bookmark className="w-8 h-8 text-primary mx-auto" />
              <p className="text-sm font-bold text-foreground">{dict.bookmarksPage.emptyTitle}</p>
              <p className="text-xs text-muted-foreground">{dict.bookmarksPage.emptyDesc}</p>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: MY NOTES */}
      {tab === 'notes' && (
        <div>
          {regularNotes.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {regularNotes.map((note) => (
                <div key={note.id} className="rounded-2xl border border-border bg-surface p-5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-foreground">{note.title}</h3>
                    <span className="text-[11px] text-muted-foreground">
                      {new Date(note.updated_at).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground whitespace-pre-wrap leading-relaxed">
                    {note.content}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-border bg-surface p-10 text-center space-y-2">
              <FileText className="w-8 h-8 text-primary mx-auto" />
              <p className="text-sm font-bold text-foreground">{dict.notesPage.emptyTitle}</p>
              <p className="text-xs text-muted-foreground">{dict.notesPage.emptyDesc}</p>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: MY ANNOTATIONS & NOTEBOOK */}
      {tab === 'annotations' && (
        <div>
          {annotations.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {annotations.map((ann) => (
                <div key={ann.id} className="rounded-2xl border border-border bg-surface p-5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2 py-0.5 rounded-full bg-primary-soft text-primary-strong text-[10px] font-semibold uppercase">
                      {ann.tags?.find((t) => ['annotation', 'highlight', 'notebook'].includes(t)) ||
                        'annotation'}
                    </span>
                    <span className="text-[11px] text-muted-foreground">
                      {new Date(ann.updated_at).toLocaleDateString()}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-foreground">{ann.title}</h3>
                  <p className="text-xs text-muted-foreground whitespace-pre-wrap leading-relaxed">
                    {ann.content}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-border bg-surface p-10 text-center space-y-2">
              <Highlighter className="w-8 h-8 text-primary mx-auto" />
              <p className="text-sm font-bold text-foreground">
                {locale === 'ar' ? 'لا توجد شروح أو تظليلات بعد' : 'No Annotations or Notebook Notes Yet'}
              </p>
              <p className="text-xs text-muted-foreground">
                {locale === 'ar'
                  ? 'افتح أي كتاب واختر وضع التظليل (Annotate) أو الدفتر (Notebook) لحفظ تعليقاتك.'
                  : 'Open any book in the Reader and use Annotate or Notebook mode to save highlights and handwritten notes.'}
              </p>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: SEARCH HISTORY */}
      {tab === 'history' && (
        <div className="space-y-2.5">
          {searches.length > 0 ? (
            searches.map((item) => (
              <Link
                key={item.id}
                href={`/?mode=text&q=${encodeURIComponent(item.query_text)}`}
                className="rounded-xl border border-border bg-surface hover:border-primary/70 p-4 flex items-center justify-between gap-3 transition-colors"
              >
                <div className="min-w-0 space-y-0.5">
                  <p dir="auto" className="text-sm font-bold font-arabic text-foreground truncate">
                    {item.query_text}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {dict.historyPage.resultsCount.replace('{count}', String(item.results_count))} •{' '}
                    {new Date(item.created_at).toLocaleDateString()}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary-strong shrink-0">
                  <Search className="w-3.5 h-3.5" />
                  <span>{dict.historyPage.runAgain}</span>
                </span>
              </Link>
            ))
          ) : (
            <div className="rounded-2xl border border-border bg-surface p-10 text-center space-y-2">
              <History className="w-8 h-8 text-primary mx-auto" />
              <p className="text-sm font-bold text-foreground">
                {dict.historyPage.noSearchesTitle}
              </p>
              <p className="text-xs text-muted-foreground">{dict.historyPage.noSearchesDesc}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
