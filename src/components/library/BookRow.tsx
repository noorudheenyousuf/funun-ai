'use client';

import React from 'react';
import Link from 'next/link';
import { ChevronLeft, Heart } from 'lucide-react';
import { hasLatinText, transliterateArabicToLatin } from '@/lib/arabic/transliterate';
import { useUI } from '@/components/layout/UIProvider';
import { warmBookFromHref } from '@/lib/library/warmBook';
import { countVolumes, pick } from '@/lib/i18n/locale';

export interface BookRowProps {
  href: string;
  titleAr: string;
  /** English title; shown only when the admin switch is on (falls back to a transliteration). */
  titleEn?: string | null;
  authorAr?: string | null;
  authorEn?: string | null;
  coverImageUrl?: string | null;
  disciplineKey?: string | null;
  /** Arabic name of the discipline (shown in Arabic in every language). */
  disciplineLabel?: string | null;
  volumeLabel?: string | null;
  pageNumber?: number | null;
  volumeCount?: number | null;
  deathYearHijri?: number | null;
  progressPercent?: number | null;
  variant?: 'default' | 'compact';
  actionSlot?: React.ReactNode;
  isFavorited?: boolean;
  onToggleFavorite?: () => void;
  /** Puts the cover on the right and the chevron on the left, in every UI language. */
  coverRight?: boolean;
}

const TILE_PALETTES = [
  'from-[#FBF4E2] to-[#E8D5A5] text-[#84611B] border-[#C49A3A]/35 dark:from-[#332917] dark:to-[#241D11] dark:text-[#E8D5A5]',
  'from-[#EEF5F0] to-[#CFE3D6] text-[#24593B] border-[#4E8C68]/30 dark:from-[#1A2B22] dark:to-[#132019] dark:text-[#9FD3B4]',
  'from-[#EFF3FA] to-[#D4E0F5] text-[#26467A] border-[#5278B8]/30 dark:from-[#1A2334] dark:to-[#131A27] dark:text-[#A8C2EE]',
  'from-[#F9EFEF] to-[#EBD0D0] text-[#7D2E2E] border-[#B85C5C]/30 dark:from-[#311C1C] dark:to-[#231414] dark:text-[#E5A9A9]',
  'from-[#F5F0FA] to-[#E1D4F2] text-[#4E2E7A] border-[#825CB8]/30 dark:from-[#261D33] dark:to-[#1C1526] dark:text-[#C7B0E8]',
];

function pickTilePalette(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return TILE_PALETTES[Math.abs(hash) % TILE_PALETTES.length];
}

function getArabicInitial(title: string): string {
  const cleaned = title.trim().replace(/^ال/, '');
  const match = cleaned.match(/[\u0621-\u064A]/);
  if (match) return match[0];
  return title.trim().charAt(0) || 'ك';
}

export function BookRow({
  href,
  titleAr,
  titleEn,
  authorAr,
  authorEn,
  coverImageUrl,
  disciplineKey,
  disciplineLabel,
  volumeLabel,
  pageNumber,
  volumeCount,
  deathYearHijri,
  progressPercent,
  variant = 'default',
  actionSlot,
  isFavorited = false,
  onToggleFavorite,
  coverRight = false,
}: BookRowProps) {
  const { locale, showBookEnglishNames } = useUI();
  const resolvedTitleEn = showBookEnglishNames
    ? hasLatinText(titleEn)
      ? titleEn!.trim()
      : transliterateArabicToLatin(titleAr)
    : null;
  const resolvedAuthorEn = showBookEnglishNames
    ? hasLatinText(authorEn)
      ? authorEn!.trim()
      : authorAr && !hasLatinText(authorAr)
        ? transliterateArabicToLatin(authorAr)
        : null
    : null;
  const tileClass = pickTilePalette(disciplineKey || titleAr);
  const initial = getArabicInitial(titleAr);
  const hasPosition = typeof pageNumber === 'number' && pageNumber > 0;

  if (variant === 'compact') {
    return (
      <div className="relative shrink-0 w-[236px] snap-start rounded-2xl border border-[#E8D5A5]/80 dark:border-border bg-surface hover:border-[#C49A3A] transition-colors">
        <Link
          href={href}
          onPointerEnter={(e) => e.pointerType === 'mouse' && warmBookFromHref(href)}
          onPointerDown={() => warmBookFromHref(href)}
          className="flex items-center gap-3 p-3 min-h-[76px] focus-visible:rounded-2xl"
        >
          {coverImageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={coverImageUrl}
              alt={titleAr}
              className="w-11 h-14 rounded-xl object-cover border border-[#E8D5A5]/80 shrink-0"
            />
          ) : (
            <div
              aria-hidden="true"
              className={`w-11 h-14 rounded-xl bg-gradient-to-br border flex items-center justify-center shrink-0 font-classical text-xl font-bold ${tileClass}`}
            >
              {initial}
            </div>
          )}

          <div className="flex-1 min-w-0 space-y-0.5">
            <h3
              dir="rtl"
              lang="ar"
              className="text-right font-arabic text-sm font-bold text-foreground leading-loose tracking-normal truncate"
            >
              {titleAr}
            </h3>
            {resolvedTitleEn && (
              <p dir="ltr" lang="en" className="text-left text-[11px] font-semibold text-foreground/80 truncate">
                {resolvedTitleEn}
              </p>
            )}
            {authorAr && (
              <p
                dir="rtl"
                lang="ar"
                className="text-right font-arabic text-xs text-muted-foreground tracking-normal truncate"
              >
                {authorAr}
              </p>
            )}
            {hasPosition && (
              <p
                dir="rtl"
                className="text-right font-arabic text-[11px] font-semibold text-primary-strong tracking-normal"
              >
                {volumeLabel ? (
                  <>
                    ج <bdi>{volumeLabel}</bdi> •{' '}
                  </>
                ) : null}
                ص <bdi>{pageNumber}</bdi>
              </p>
            )}
          </div>

          <ChevronLeft className="w-4 h-4 text-muted-foreground shrink-0" />
        </Link>
        {actionSlot && (
          <div className="absolute top-1.5 left-1.5 z-10">{actionSlot}</div>
        )}
      </div>
    );
  }

  return (
    <div className="relative rounded-2xl border border-[#E8D5A5]/85 dark:border-border bg-surface hover:border-[#C49A3A] transition-colors">
      <Link
        href={href}
        onPointerEnter={(e) => e.pointerType === 'mouse' && warmBookFromHref(href)}
        onPointerDown={() => warmBookFromHref(href)}
        dir={coverRight ? 'ltr' : undefined}
        className="flex items-center gap-3.5 px-3.5 py-3 min-h-[72px] focus-visible:rounded-2xl"
      >
        {coverImageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={coverImageUrl}
            alt={titleAr}
            className={`w-11 h-14 rounded-xl object-cover border border-[#E8D5A5]/80 shrink-0 ${coverRight ? 'order-last' : ''}`}
          />
        ) : (
          <div
            aria-hidden="true"
            className={`w-11 h-14 rounded-xl bg-gradient-to-br border flex items-center justify-center shrink-0 font-classical text-xl font-bold ${tileClass} ${coverRight ? 'order-last' : ''}`}
          >
            {initial}
          </div>
        )}

        <div className="flex-1 min-w-0 space-y-1">
          <h3
            dir="rtl"
            lang="ar"
            className="text-right font-arabic text-base font-bold text-foreground leading-loose tracking-normal line-clamp-2"
          >
            {titleAr}
          </h3>

          {resolvedTitleEn && (
            <p dir="ltr" lang="en" className="text-left text-xs font-semibold text-foreground/80 leading-snug line-clamp-1">
              {resolvedTitleEn}
            </p>
          )}

          {(authorAr || resolvedAuthorEn) && (
            <div className="flex items-baseline justify-between gap-2">
              {resolvedAuthorEn ? (
                <p dir="ltr" lang="en" className="text-left text-[11px] text-muted-foreground truncate">
                  {resolvedAuthorEn}
                </p>
              ) : (
                <span />
              )}
              {authorAr && (
                <p
                  dir="rtl"
                  lang="ar"
                  className="text-right font-arabic text-xs text-muted-foreground tracking-normal truncate shrink-0 max-w-[55%]"
                >
                  {authorAr}
                  {deathYearHijri ? (
                    <span className="text-muted-foreground/80">
                      {' '}
                      (ت <bdi>{deathYearHijri}</bdi> هـ)
                    </span>
                  ) : null}
                </p>
              )}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 flex-wrap pt-0.5">
            {onToggleFavorite && (
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onToggleFavorite();
                }}
                aria-label={isFavorited ? pick(locale, 'Remove from Favorites', 'ഇഷ്ടപ്പെട്ടവയിൽനിന്ന് മാറ്റുക', 'إزالة من المفضلة') : pick(locale, 'Add to Favorites', 'ഇഷ്ടപ്പെട്ടവയിൽ ചേർക്കുക', 'إضافة إلى المفضلة')}
                className="p-1 rounded-lg hover:bg-[#C49A3A]/15 transition-colors"
              >
                <Heart
                  className={`w-4 h-4 transition-colors ${
                    isFavorited ? 'text-red-500 fill-red-500' : 'text-muted-foreground hover:text-red-500'
                  }`}
                />
              </button>
            )}
            {hasPosition && (
              <span
                dir="rtl"
                className="font-arabic text-xs font-semibold text-primary-strong tracking-normal"
              >
                {volumeLabel ? (
                  <>
                    ج <bdi>{volumeLabel}</bdi> •{' '}
                  </>
                ) : null}
                ص <bdi>{pageNumber}</bdi>
              </span>
            )}
            {typeof volumeCount === 'number' && volumeCount > 1 && !hasPosition && (
              <span className="text-[11px] font-medium text-primary-strong">
                {countVolumes(volumeCount, locale)}
              </span>
            )}
            {disciplineLabel && (
              <span lang="ar" className="font-arabic px-2 py-0.5 rounded-full bg-[#F5EEDB] dark:bg-[#2E2616] text-primary-strong text-[11px] font-semibold">
                {disciplineLabel}
              </span>
            )}
          </div>

          {typeof progressPercent === 'number' && (
            <div className="pt-1 flex items-center gap-2">
              <div className="flex-1 h-1.5 rounded-full bg-muted overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#C49A3A]"
                  style={{ width: `${Math.min(100, Math.max(0, progressPercent))}%` }}
                />
              </div>
              <span className="text-[10px] font-mono text-muted-foreground">
                {Math.round(progressPercent)}%
              </span>
            </div>
          )}
        </div>

        <ChevronLeft className={`w-4 h-4 text-muted-foreground shrink-0 ${coverRight ? 'order-first' : ''}`} />
      </Link>
      {actionSlot && (
        <div className="absolute top-2 left-2 z-10">{actionSlot}</div>
      )}
    </div>
  );
}
