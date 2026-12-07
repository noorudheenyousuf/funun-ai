'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { BookOpen, User } from 'lucide-react';
import type { BookDetailData } from '@/components/book/types';

interface BookHeroProps {
  book: BookDetailData;
}

const LANGUAGE_LABELS: Record<string, string> = {
  ar: 'Arabic',
  en: 'English',
  multilingual: 'Multilingual',
};

export function BookHero({ book }: BookHeroProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const showRealCover = Boolean(book.cover_image_url) && !imgFailed;

  const authorHref = book.author?.id
    ? `/library?view=books&author=${encodeURIComponent(book.author.id)}`
    : '/library?view=authors';

  const editionChip =
    book.edition?.name_ar || book.edition?.publisher_ar || null;

  return (
    <section className="w-full bg-gradient-to-b from-[#FBF4E2] via-[#FAF0D7]/70 to-background dark:from-[#2C2314] dark:via-[#211B11]/80 dark:to-background pt-5 pb-7 px-4 sm:px-6 lg:px-5 lg:rounded-3xl border-b lg:border border-[#E8D5A5]/60 dark:border-border/60 animate-fade-in">
      <div className="max-w-3xl mx-auto flex flex-col items-center text-center space-y-5">
        {/* Large Centered Cover (~55% width on mobile, 2:3 aspect ratio) */}
        <div className="w-[55vw] max-w-[210px] aspect-[2/3] rounded-2xl overflow-hidden shadow-lg ring-1 ring-[#C49A3A]/35 shrink-0">
          {showRealCover ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={book.cover_image_url!}
              alt={book.title_ar}
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-[#FBF4E2] via-[#EBD7A7] to-[#D4B162] dark:from-[#382C18] dark:via-[#2A2112] dark:to-[#1E180D] flex flex-col items-center justify-between p-4 text-center">
              <div className="w-full flex justify-center pt-1">
                <div className="w-9 h-9 rounded-xl bg-[#C49A3A]/20 border border-[#C49A3A]/40 flex items-center justify-center">
                  <BookOpen className="w-4 h-4 text-[#84611B] dark:text-[#E8D5A5]" />
                </div>
              </div>
              <span
                dir="rtl"
                lang="ar"
                className="font-classical text-base sm:text-lg font-bold text-[#292929] dark:text-[#FFFDF7] leading-relaxed line-clamp-4 px-1"
              >
                {book.title_ar}
              </span>
              <div className="w-10 h-0.5 rounded-full bg-[#C49A3A]/50 mb-1" />
            </div>
          )}
        </div>

        {/* Arabic Title & Optional English Title */}
        <div className="w-full max-w-xl space-y-1.5">
          <h1
            dir="rtl"
            lang="ar"
            className="font-arabic text-2xl sm:text-3xl font-bold text-foreground leading-loose tracking-normal text-center break-words"
          >
            {book.title_ar}
          </h1>
          {book.title_en && (
            <p className="text-xs sm:text-sm font-medium text-muted-foreground">
              {book.title_en}
            </p>
          )}
        </div>

        {/* Tappable Author Row */}
        {book.author?.name_ar && (
          <Link
            href={authorHref}
            className="inline-flex items-center justify-center gap-2 px-3.5 min-h-[44px] rounded-full bg-surface/80 hover:bg-surface border border-[#E8D5A5]/80 dark:border-border text-sm text-foreground transition-colors"
          >
            <User className="w-3.5 h-3.5 text-[#C49A3A] shrink-0" />
            <span dir="rtl" lang="ar" className="font-arabic font-semibold tracking-normal">
              {book.author.name_ar}
              {book.author.death_year_hijri ? (
                <span className="text-muted-foreground font-normal">
                  {' '}
                  (ت <bdi>{book.author.death_year_hijri}</bdi> هـ)
                </span>
              ) : null}
            </span>
          </Link>
        )}

        {/* Metadata Chips Row */}
        <div className="flex flex-wrap items-center justify-center gap-2">
          {book.disciplineLabel && (
            <span className="px-3 py-1 rounded-full bg-[#C49A3A]/15 border border-[#C49A3A]/30 text-primary-strong text-xs font-semibold">
              {book.disciplineLabel}
            </span>
          )}
          {book.madhhab && (
            <span className="px-3 py-1 rounded-full bg-surface border border-border text-foreground text-xs font-medium">
              {book.madhhab}
            </span>
          )}
          {book.language && (
            <span className="px-3 py-1 rounded-full bg-surface border border-border text-muted-foreground text-xs font-medium">
              {LANGUAGE_LABELS[book.language] || book.language.toUpperCase()}
            </span>
          )}
          {editionChip && (
            <span
              dir="rtl"
              lang="ar"
              className="px-3 py-1 rounded-full bg-surface border border-border text-muted-foreground text-xs font-arabic tracking-normal"
            >
              {editionChip}
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
