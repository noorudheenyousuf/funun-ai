'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { User } from 'lucide-react';
import type { BookDetailData } from '@/components/book/types';
import { useUI } from '@/components/layout/UIProvider';
import { disciplineColour } from '@/lib/library/disciplineColours';
import { madhhabNameAr } from '@/lib/i18n/categoryNames';

interface BookHeroProps {
  book: BookDetailData;
}

export function BookHero({ book }: BookHeroProps) {
  const { locale, disciplineColours } = useUI();
  const colour = disciplineColour(book.disciplineSlug || book.title_ar, disciplineColours);
  const [imgFailed, setImgFailed] = useState(false);
  const showRealCover = Boolean(book.cover_image_url) && !imgFailed;

  const authorHref = book.author?.id
    ? `/library?view=books&author=${encodeURIComponent(book.author.id)}`
    : '/library?view=authors';

  const editionChip =
    book.edition?.name_ar || book.edition?.publisher_ar || null;

  return (
    <section dir="rtl" className="flex items-center gap-4 animate-fade-in">
      <div className="bk-cover w-[98px] md:max-lg:w-[76px] aspect-[100/142] shrink-0 overflow-hidden rounded-[6px] rotate-2">
        {showRealCover ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={book.cover_image_url!} alt={book.title_ar} onError={() => setImgFailed(true)} className="w-full h-full object-cover" />
        ) : (
          // A drawn cover in the discipline's colour
          <div
            aria-hidden="true"
            className="relative w-full h-full flex flex-col items-center justify-center gap-1.5 ps-1.5 pe-1"
            style={{ background: `linear-gradient(135deg, ${colour}, color-mix(in srgb, ${colour} 55%, #000))` }}
          >
            <span className="absolute inset-y-0 right-[7px] w-[2px] bg-black/30" />
            <span className="absolute top-[6px] bottom-[6px] left-[6px] right-[13px] rounded-[3px] border-[1.5px] border-[#E9CD7E]" />
            <span className="w-2.5 h-2.5 rotate-45 border border-[#E9CD7E]" />
            <span lang="ar" className="px-3 pe-4 font-classical text-[15px] md:max-lg:text-xs font-bold leading-snug text-center text-[#FFF3D0] line-clamp-4">
              {book.title_ar}
            </span>
            <span className="w-2.5 h-2.5 rotate-45 border border-[#E9CD7E]" />
          </div>
        )}
      </div>

      <div className="flex-1 min-w-0 text-right">
        {/* Title (always Arabic) */}
        <h1 lang="ar" className="font-arabic text-[22px] md:max-lg:text-lg font-semibold text-foreground leading-[1.5] tracking-normal break-words">
          {book.title_ar}
        </h1>

        {book.author?.name_ar && (
          <Link href={authorHref} className="inline-flex items-center gap-1.5 min-h-[32px] text-sm text-primary-strong hover:underline">
            <User aria-hidden className="w-[15px] h-[15px] shrink-0" />
            <span lang="ar" className="font-arabic tracking-normal">
              {book.author.name_ar}
              {book.author.death_year_hijri ? (
                <span className="text-[13px] text-muted-foreground">
                  {' '}
                  (ت <bdi>{book.author.death_year_hijri}</bdi> هـ)
                </span>
              ) : null}
            </span>
          </Link>
        )}

        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {book.disciplineLabel && (
            <span lang="ar" className="px-2.5 py-0.5 rounded-lg bg-primary-soft text-primary-strong text-xs font-arabic font-semibold">
              {book.disciplineLabel}
            </span>
          )}
          {book.madhhab && (
            <span lang="ar" className="px-2.5 py-0.5 rounded-lg bg-background text-muted-foreground text-xs font-arabic">
              {madhhabNameAr(book.madhhab)}
            </span>
          )}
          {editionChip && (
            <span lang="ar" className="px-2.5 py-0.5 rounded-lg bg-background text-muted-foreground text-xs font-arabic tracking-normal">
              {editionChip}
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
