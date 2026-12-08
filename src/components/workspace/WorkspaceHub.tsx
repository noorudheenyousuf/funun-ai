'use client';

import React from 'react';
import Link from 'next/link';
import {
  BookOpen,
  Bookmark,
  FileText,
  Highlighter,
  History,
  Search,
} from 'lucide-react';
import { useUI } from '@/components/layout/UIProvider';
import { useTabState } from '@/components/layout/TabStateProvider';
import { cleanShamelaPlainText } from '@/lib/arabic/shamelaMarkup';
import type {
  BookmarkRecord,
  PersonalNoteRecord,
  SearchHistoryRecord,
} from '@/types/database';

interface WorkspaceHubProps {
  bookmarks: BookmarkRecord[];
  notes: PersonalNoteRecord[];
  searches: SearchHistoryRecord[];
  totalBooksCount: number;
  isAuthenticated: boolean;
}

export function WorkspaceHub({
  bookmarks,
  notes,
  searches,
  totalBooksCount,
  isAuthenticated,
}: WorkspaceHubProps) {
  const { locale, dict } = useUI();
  const { workspaceTab: tab, setWorkspaceTab: setTab } = useTabState();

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
    <div className="max-w-5xl mx-auto space-y-5">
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

      {/* Responsive Multi-Column Gold & White Card Grid */}
      <div
        role="tablist"
        aria-label="Workspace Sections"
        className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3"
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

      {/* TAB 1: BOOKMARKS & SAVED BOOKS */}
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
