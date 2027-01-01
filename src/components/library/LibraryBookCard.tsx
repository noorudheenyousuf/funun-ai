'use client';

import React from 'react';
import Link from 'next/link';
import { Heart } from 'lucide-react';
import { useUI } from '@/components/layout/UIProvider';
import { hasLatinText } from '@/lib/arabic/transliterate';
import { countVolumes, pick } from '@/lib/i18n/locale';
import { disciplineColour } from '@/lib/library/disciplineColours';
import { warmBookFromHref } from '@/lib/library/warmBook';

export function firstArabicLetter(title: string): string {
  return title.trim().replace(/^ال/, '').match(/[\u0621-\u064A]/)?.[0] ?? 'ك';
}

/** A book in the Library and My Shelf lists: coloured spine on the right, like a book on an Arabic shelf. */
export function LibraryBookCard({
  href,
  titleAr,
  titleEn,
  authorAr,
  authorEn,
  coverImageUrl,
  disciplineKey,
  disciplineLabel,
  volumeCount,
  volumeLabel,
  pageNumber,
  deathYearHijri,
  isFavorited,
  onToggleFavorite,
}: {
  href: string;
  titleAr: string;
  titleEn?: string | null;
  authorAr?: string | null;
  authorEn?: string | null;
  coverImageUrl?: string | null;
  disciplineKey?: string | null;
  disciplineLabel?: string | null;
  volumeCount?: number | null;
  /** Where the reader stopped; shown instead of the number of volumes. */
  volumeLabel?: string | null;
  pageNumber?: number | null;
  deathYearHijri?: number | null;
  isFavorited: boolean;
  onToggleFavorite: () => void;
}) {
  const { locale, showBookEnglishNames, disciplineColours } = useUI();
  const colour = disciplineColour(disciplineKey || titleAr, disciplineColours);
  const englishLine = showBookEnglishNames
    ? [titleEn, authorEn].filter((s) => hasLatinText(s)).join(' · ')
    : '';

  return (
    <article
      dir="rtl"
      style={{ borderRightColor: colour }}
      className="relative flex items-center gap-3.5 rounded-[18px] border border-r-[5px] border-[#e8dfc4] dark:border-border bg-surface p-3.5 shadow-[0_6px_20px_rgba(90,70,20,0.08)] dark:shadow-none transition-transform hover:-translate-y-0.5 v2:gap-3 v2:p-3 v2:border-border"
    >
      {coverImageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={coverImageUrl} alt="" className="w-[52px] h-[72px] v2:w-[50px] v2:h-[68px] shrink-0 rounded-[10px] object-cover" />
      ) : (
        <div
          aria-hidden="true"
          style={{ backgroundColor: colour }}
          className="w-[52px] h-[72px] v2:w-[50px] v2:h-[68px] shrink-0 rounded-[10px] flex items-center justify-center font-card text-[26px] font-bold text-white"
        >
          {firstArabicLetter(titleAr)}
        </div>
      )}

      <div className="flex-1 min-w-0 v2:pl-9">
        <h3 lang="ar" className="font-card text-lg font-bold leading-[1.7] text-foreground v2:text-[17px] v2:leading-[1.6]">
          {/* The link covers the whole card; the heart sits above it. */}
          <Link
            href={href}
            onPointerEnter={(e) => e.pointerType === 'mouse' && warmBookFromHref(href)}
            onPointerDown={() => warmBookFromHref(href)}
            className="line-clamp-2 after:absolute after:inset-0 after:rounded-[18px] focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-primary"
          >
            {titleAr}
          </Link>
        </h3>
        {englishLine && (
          <p dir="ltr" lang="en" className="text-right text-[11px] leading-snug text-muted-foreground truncate">
            {englishLine}
          </p>
        )}
        {authorAr && (
          <p lang="ar" className="font-card text-[15px] leading-[1.7] text-muted-foreground truncate v2:![font-family:inherit] v2:text-[13px] v2:leading-[1.6]">
            {authorAr}
            {deathYearHijri ? (
              <>
                {' '}
                (ت <bdi>{deathYearHijri}</bdi> هـ)
              </>
            ) : null}
          </p>
        )}
        <div className="mt-1 flex items-center gap-2">
          {disciplineLabel && (
            <span
              lang="ar"
              className="min-w-0 truncate rounded-full bg-[#F5EEDB] dark:bg-[#2E2616] px-3 font-card text-[13px] font-bold leading-[1.9] text-[#84611B] dark:text-primary-strong v2:![font-family:inherit] v2:text-xs v2:!font-normal v2:bg-primary-soft"
            >
              {disciplineLabel}
            </span>
          )}
          {pageNumber ? (
            <span lang="ar" className="shrink-0 font-card text-sm font-bold leading-[1.9] text-[#84611B] dark:text-primary-strong v2:![font-family:inherit] v2:text-[12.5px]">
              {volumeLabel ? (
                <>
                  ج <bdi>{volumeLabel}</bdi> •{' '}
                </>
              ) : null}
              ص <bdi>{pageNumber}</bdi>
            </span>
          ) : typeof volumeCount === 'number' && volumeCount > 1 ? (
            <span dir="auto" className="shrink-0 text-[11px] font-medium text-muted-foreground">
              {countVolumes(volumeCount, locale)}
            </span>
          ) : null}
          <button
            type="button"
            onClick={onToggleFavorite}
            aria-pressed={isFavorited}
            aria-label={
              isFavorited
                ? pick(locale, 'Remove from Favorites', 'ഇഷ്ടപ്പെട്ടവയിൽനിന്ന് മാറ്റുക', 'إزالة من المفضلة')
                : pick(locale, 'Add to Favorites', 'ഇഷ്ടപ്പെട്ടവയിൽ ചേർക്കുക', 'إضافة إلى المفضلة')
            }
            className="relative z-10 ms-auto -my-2 -me-2 w-10 h-10 shrink-0 flex items-center justify-center rounded-xl v2:absolute v2:left-1.5 v2:top-1/2 v2:-mt-3"
          >
            <Heart
              className={`w-[21px] h-[21px] transition-colors ${
                isFavorited ? 'text-red-500 fill-red-500' : 'text-muted-foreground hover:text-red-500'
              }`}
            />
          </button>
        </div>
      </div>
    </article>
  );
}
