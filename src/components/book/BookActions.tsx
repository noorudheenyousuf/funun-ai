'use client';

import React from 'react';
import Link from 'next/link';
import { BookOpen, Play, RotateCcw, Bookmark, StickyNote } from 'lucide-react';
import type { BookDetailProgress } from '@/components/book/types';
import { pick } from '@/lib/i18n/locale';
import { useUI } from '@/components/layout/UIProvider';

interface BookActionsProps {
  slug: string;
  progress: BookDetailProgress | null;
  bookmarkCount: number;
  noteCount: number;
  onJumpToNotes: () => void;
  showStickyBar: boolean;
}

export function BookActions({
  slug,
  progress,
  bookmarkCount,
  noteCount,
  onJumpToNotes,
  showStickyBar,
}: BookActionsProps) {
  const { locale } = useUI();
  const hasProgress = Boolean(progress && progress.page_number > 0);
  const readLabel = hasProgress
    ? pick(locale, 'Continue Reading', 'വായന തുടരുക', 'تابع القراءة')
    : pick(locale, 'Start Reading', 'വായന തുടങ്ങുക', 'ابدأ القراءة');
  const primaryHref = hasProgress
    ? `/read/${slug}/${progress!.page_number}`
    : `/read/${slug}/1`;

  return (
    <>
      <section className="w-full space-y-3">
        <div className="max-w-3xl mx-auto space-y-3">
          {/* Primary Read / Continue CTA */}
          <Link
            href={primaryHref}
            data-haptic="medium"
            className={`bk-go w-full min-h-[48px] px-5 md:max-lg:px-3.5 py-3 rounded-[14px] bg-[#C49A3A] hover:bg-[#A77D24] text-white flex items-center gap-3 shadow-sm transition-colors ${hasProgress ? 'justify-between' : 'justify-center'}`}
          >
            <span className="flex items-center gap-2.5 font-bold text-sm sm:text-base md:max-lg:text-sm">
              {hasProgress ? (
                <Play className="w-4 h-4 fill-current shrink-0" />
              ) : (
                <BookOpen className="w-4 h-4 shrink-0" />
              )}
              <span>{readLabel}</span>
            </span>

            {hasProgress && (
              <span
                dir="rtl"
                className="font-arabic text-xs sm:text-sm md:max-lg:text-xs font-semibold text-white/95 tracking-normal whitespace-nowrap"
              >
                {progress?.volume_label ? (
                  <>
                    ج <bdi>{progress.volume_label}</bdi> •{' '}
                  </>
                ) : null}
                ص <bdi>{progress!.page_number}</bdi>
              </span>
            )}
          </Link>

          {/* Progress Bar (shown when totalPages is known and progress exists) */}
          {hasProgress && typeof progress?.percent === 'number' && (
            <div className="flex items-center gap-2.5 px-1">
              <div className="flex-1 h-1.5 rounded-full bg-muted overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#C49A3A] transition-all"
                  style={{ width: `${Math.min(100, Math.max(2, progress.percent))}%` }}
                />
              </div>
              <span className="text-[11px] font-mono font-semibold text-primary-strong">
                {Math.round(progress.percent)}%
              </span>
            </div>
          )}

          {/* Secondary Actions Row */}
          {(hasProgress || bookmarkCount > 0 || noteCount > 0) && (
            <div className="flex flex-wrap items-center gap-2">
              {hasProgress && (
                <Link
                  href={`/read/${slug}/1`}
                  data-haptic="light"
                  className="inline-flex items-center gap-1.5 px-3.5 min-h-[44px] rounded-xl border border-border bg-surface hover:border-[#C49A3A] text-xs font-semibold text-foreground transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-[#C49A3A]" />
                  <span>{pick(locale, 'Start from beginning', 'ആദ്യം മുതൽ', 'من البداية')}</span>
                </Link>
              )}

              {bookmarkCount > 0 && (
                <button
                  type="button"
                  data-haptic="selection"
                  onClick={onJumpToNotes}
                  className="inline-flex items-center gap-1.5 px-3.5 min-h-[44px] rounded-xl border border-border bg-surface hover:border-[#C49A3A] text-xs font-semibold text-foreground transition-colors"
                >
                  <Bookmark className="w-3.5 h-3.5 text-[#C49A3A]" />
                  <span>{pick(locale, 'Bookmarks', 'ബുക്ക്മാർക്ക്', 'الإشارات')} ({bookmarkCount})</span>
                </button>
              )}

              {noteCount > 0 && (
                <button
                  type="button"
                  data-haptic="selection"
                  onClick={onJumpToNotes}
                  className="inline-flex items-center gap-1.5 px-3.5 min-h-[44px] rounded-xl border border-border bg-surface hover:border-[#C49A3A] text-xs font-semibold text-foreground transition-colors"
                >
                  <StickyNote className="w-3.5 h-3.5 text-[#C49A3A]" />
                  <span>{pick(locale, 'Notes', 'കുറിപ്പുകൾ', 'الملاحظات')} ({noteCount})</span>
                </button>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Sticky Bottom CTA Bar above MobileBottomNav once user scrolls past Hero (phones only; from md the book column is sticky) */}
      {showStickyBar && (
        <div className="md:hidden fixed bottom-[calc(86px+env(safe-area-inset-bottom))] inset-x-3.5 z-30 rounded-[20px] bg-surface/95 backdrop-blur-md p-2 shadow-xl animate-fade-in">
          <div className="max-w-3xl mx-auto">
            <Link
              href={primaryHref}
              data-haptic="medium"
              className="bk-go w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#C49A3A] hover:bg-[#A77D24] text-white flex items-center justify-between gap-3 text-sm font-bold transition-colors"
            >
              <span className="flex items-center gap-2">
                {hasProgress ? (
                  <Play className="w-4 h-4 fill-current shrink-0" />
                ) : (
                  <BookOpen className="w-4 h-4 shrink-0" />
                )}
                <span>{readLabel}</span>
              </span>
              {hasProgress && (
                <span dir="rtl" className="font-arabic text-xs font-semibold text-white/95">
                  {progress?.volume_label ? (
                    <>
                      ج <bdi>{progress.volume_label}</bdi> •{' '}
                    </>
                  ) : null}
                  ص <bdi>{progress!.page_number}</bdi>
                </span>
              )}
            </Link>
          </div>
        </div>
      )}
    </>
  );
}
