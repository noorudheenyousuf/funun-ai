'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { BookOpen, MoreHorizontal, Play, Trash2, ArrowRight } from 'lucide-react';
import type { RecentBookEntry } from '@/components/home/RecentBooksSection';
import { BookRow } from '@/components/library/BookRow';

interface ContinueReadingSectionProps {
  recentBooks: RecentBookEntry[];
  onRemoveBook: (slug: string) => void;
  onBrowseBooks: () => void;
  coverBySlug: Record<string, { coverUrl?: string | null; disciplineKey?: string | null }>;
}

function formatRelativeTime(timestamp?: number): string {
  if (!timestamp) return 'Recently';
  const diffMs = Math.max(0, Date.now() - timestamp);
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(timestamp).toLocaleDateString();
}

export function ContinueReadingSection({
  recentBooks,
  onRemoveBook,
  onBrowseBooks,
  coverBySlug,
}: ContinueReadingSectionProps) {
  const [openMenuSlug, setOpenMenuSlug] = useState<string | null>(null);

  const featured = recentBooks[0] || null;
  const secondary = recentBooks.slice(1, 5);

  return (
    <section aria-labelledby="continue-reading-heading" className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2
          id="continue-reading-heading"
          className="text-base font-bold text-foreground"
        >
          Continue Reading
        </h2>
        {recentBooks.length > 0 && (
          <Link
            href="/library/recent"
            className="inline-flex items-center gap-1 text-xs font-semibold text-primary-strong hover:underline min-h-[36px] px-1"
          >
            <span>View All</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        )}
      </div>

      {!featured ? (
        <div className="rounded-2xl border border-dashed border-[#E8D5A5] dark:border-border bg-surface p-5 text-center space-y-3">
          <div className="w-11 h-11 mx-auto rounded-2xl bg-[#F5EEDB] dark:bg-[#2E2616] text-primary-strong flex items-center justify-center">
            <BookOpen className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-semibold text-foreground">
              You haven&apos;t started reading yet
            </p>
            <p className="text-xs text-muted-foreground">
              Pick any classical book below to start reading and track your place.
            </p>
          </div>
          <button
            type="button"
            onClick={onBrowseBooks}
            className="inline-flex items-center justify-center px-4 min-h-[44px] rounded-xl bg-[#C49A3A] hover:bg-[#A77D24] text-white text-xs font-semibold transition-colors"
          >
            Browse Books
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Featured Most Recent Book (Flat Layout — No Nested Cards) */}
          <div className="relative rounded-2xl border border-[#C49A3A]/55 bg-gradient-to-br from-white via-[#FFFDF7] to-[#FAF3E0]/80 dark:from-surface dark:to-surface-elevated p-4 shadow-xs space-y-3">
            <div className="flex items-start justify-between gap-2">
              <span className="text-[11px] font-medium text-muted-foreground">
                {formatRelativeTime(featured.openedAt)}
              </span>

              <div className="relative">
                <button
                  type="button"
                  onClick={() =>
                    setOpenMenuSlug((prev) =>
                      prev === featured.slug ? null : featured.slug
                    )
                  }
                  aria-label="Recent book options"
                  className="w-9 h-9 -m-1.5 rounded-xl flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                >
                  <MoreHorizontal className="w-4 h-4" />
                </button>
                {openMenuSlug === featured.slug && (
                  <div className="absolute right-0 mt-1 z-20 w-44 rounded-xl gold-glass-surface p-1 shadow-lg">
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenuSlug(null);
                        onRemoveBook(featured.slug);
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-500/10"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove from history</span>
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-1">
              <h3
                dir="rtl"
                lang="ar"
                className="text-right font-arabic text-lg font-bold text-foreground leading-loose tracking-normal line-clamp-2"
              >
                {featured.title_ar}
              </h3>
              {featured.author_name_ar && (
                <p
                  dir="rtl"
                  lang="ar"
                  className="text-right font-arabic text-xs text-muted-foreground tracking-normal truncate"
                >
                  {featured.author_name_ar}
                </p>
              )}
            </div>

            {/* TODO: Render reading progress % bar once backend stores total_pages per book */}
            <div className="flex items-center justify-between gap-3 pt-1">
              <Link
                href={`/read/${featured.slug}/${featured.page_number}`}
                className="inline-flex items-center justify-center gap-2 px-4 min-h-[44px] rounded-xl bg-[#C49A3A] hover:bg-[#A77D24] text-white text-xs font-bold transition-colors shrink-0"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Resume</span>
              </Link>

              <p
                dir="rtl"
                className="text-right font-arabic text-xs font-bold text-primary-strong tracking-normal"
              >
                {featured.volume_label ? (
                  <>
                    ج <bdi>{featured.volume_label}</bdi> •{' '}
                  </>
                ) : null}
                ص <bdi>{featured.page_number}</bdi>
              </p>
            </div>
          </div>

          {/* Horizontal Scroll Row of Next 3-4 Recent Books */}
          {secondary.length > 0 && (
            <div className="flex gap-2.5 overflow-x-auto pb-1 snap-x">
              {secondary.map((item) => {
                const meta = coverBySlug[item.slug] || {};
                return (
                  <BookRow
                    key={item.slug}
                    variant="compact"
                    href={`/read/${item.slug}/${item.page_number}`}
                    titleAr={item.title_ar}
                    authorAr={item.author_name_ar}
                    coverImageUrl={meta.coverUrl}
                    disciplineKey={meta.disciplineKey}
                    volumeLabel={item.volume_label}
                    pageNumber={item.page_number}
                    actionSlot={
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          onRemoveBook(item.slug);
                        }}
                        aria-label={`Remove ${item.title_ar} from history`}
                        title="Remove from history"
                        className="w-7 h-7 rounded-lg bg-surface/90 border border-border/80 flex items-center justify-center text-muted-foreground hover:text-red-600 transition-colors"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    }
                  />
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
