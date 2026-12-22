'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { BookOpen, MoreHorizontal, Play, Trash2 } from 'lucide-react';
import { useUI } from '@/components/layout/UIProvider';
import type { RecentBookEntry } from '@/components/home/RecentBooksSection';
import { formatRelativeTime, pick } from '@/lib/i18n/locale';

interface ContinueReadingSectionProps {
  recentBooks: RecentBookEntry[];
  onRemoveBook: (slug: string) => void;
  onBrowseBooks: () => void;
  coverBySlug?: Record<string, { coverUrl?: string | null; disciplineKey?: string | null }>;
}

export function ContinueReadingSection({
  recentBooks,
  onRemoveBook,
  onBrowseBooks,
}: ContinueReadingSectionProps) {
  const { locale } = useUI();
  const [openMenuSlug, setOpenMenuSlug] = useState<string | null>(null);

  const featured = recentBooks[0] || null;

  return (
    <section aria-labelledby="continue-reading-heading" className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2
          id="continue-reading-heading"
          className="text-base font-bold text-foreground"
        >
          {pick(locale, 'Continue Reading', 'വായന തുടരുക', 'تابع القراءة')}
        </h2>
      </div>

      {!featured ? (
        <div className="rounded-2xl border border-dashed border-[#E8D5A5] dark:border-border bg-surface p-5 text-center space-y-3">
          <div className="w-11 h-11 mx-auto rounded-2xl bg-[#F5EEDB] dark:bg-[#2E2616] text-primary-strong flex items-center justify-center">
            <BookOpen className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-semibold text-foreground">
              {pick(locale, "You haven't started reading yet", 'വായന തുടങ്ങിയിട്ടില്ല', 'لم تبدأ القراءة بعد')}
            </p>
            <p className="text-xs text-muted-foreground">
              {pick(locale, 'Open any book from the Library and your place will be kept here.', 'ലൈബ്രറിയിൽനിന്ന് ഒരു കിതാബ് തുറന്നാൽ നിർത്തിയ പേജ് ഇവിടെ കാണാം.', 'افتح أي كتاب من المكتبة ليظهر هنا مكان توقفك.')}
            </p>
          </div>
          <button
            type="button"
            onClick={onBrowseBooks}
            className="inline-flex items-center justify-center px-4 min-h-[44px] rounded-xl bg-[#C49A3A] hover:bg-[#A77D24] text-white text-xs font-semibold transition-colors"
          >
            {pick(locale, 'Browse Books', 'കിതാബുകൾ കാണുക', 'تصفح الكتب')}
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Featured Most Recent Book (Flat Layout — No Nested Cards) */}
          <div className="relative rounded-2xl border border-[#C49A3A]/55 bg-gradient-to-br from-white via-[#FFFDF7] to-[#FAF3E0]/80 dark:from-surface dark:to-surface-elevated p-4 shadow-xs space-y-3">
            <div className="flex items-start justify-between gap-2">
              <span className="text-[11px] font-medium text-muted-foreground">
                {formatRelativeTime(featured.openedAt, locale)}
              </span>

              <div className="relative">
                <button
                  type="button"
                  onClick={() =>
                    setOpenMenuSlug((prev) =>
                      prev === featured.slug ? null : featured.slug
                    )
                  }
                  aria-label={pick(locale, 'Recent book options', 'ഓപ്ഷനുകൾ', 'خيارات')}
                  className="w-9 h-9 -m-1.5 rounded-xl flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                >
                  <MoreHorizontal className="w-4 h-4" />
                </button>
                {openMenuSlug === featured.slug && (
                  <div className="absolute end-0 mt-1 z-20 w-44 rounded-xl gold-glass-surface p-1 shadow-lg">
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenuSlug(null);
                        onRemoveBook(featured.slug);
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-500/10"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{pick(locale, 'Remove from history', 'ഇവിടെനിന്ന് മാറ്റുക', 'إزالة من السجل')}</span>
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
                href={`/read/${featured.slug}/${featured.page_number}?from=saved`}
                className="inline-flex items-center justify-center gap-2 px-4 min-h-[44px] rounded-xl bg-[#C49A3A] hover:bg-[#A77D24] text-white text-xs font-bold transition-colors shrink-0"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>{pick(locale, 'Resume', 'തുടരുക', 'متابعة')}</span>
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
        </div>
      )}
    </section>
  );
}
