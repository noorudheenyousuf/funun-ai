import React from 'react';
import { categorySlugsForDiscipline } from '@/lib/library/categoryGroups';

/** Cover colour by broad science; everything else is gold. */
const COVER_COLOURS: Array<[string, string]> = [
  ['fiqh', 'from-[#1F5A46] to-[#0F3327]'],
  ['usul-al-fiqh', 'from-[#1F5A46] to-[#0F3327]'],
  ['aqeedah', 'from-[#6B2430] to-[#3F121B]'],
  ['tafsir', 'from-[#24466E] to-[#12243F]'],
  ['hadith', 'from-[#5A3A22] to-[#331F10]'],
];
const DEFAULT_COLOUR = 'from-[#A8873A] to-[#6E561D]';

function coverColour(categorySlug?: string | null): string {
  if (!categorySlug) return DEFAULT_COLOUR;
  const hit = COVER_COLOURS.find(([science]) =>
    categorySlugsForDiscipline(science).includes(categorySlug)
  );
  return hit ? hit[1] : DEFAULT_COLOUR;
}

/** "تحفة المحتاج في شرح المنهاج ..." does not fit on a cover: keep the part before the subtitle. */
function shortTitle(title: string): string {
  if (title.length <= 30) return title;
  const head = title.split(/\s+(?:في|بشرح|شرح|وحواشي|ومعه|على)\s+/)[0].trim();
  return head.split(/\s+/).length >= 2 ? head : title;
}

/** A printed-book cover drawn with CSS, for books without a cover image. */
export function BookCover({
  titleAr,
  authorAr,
  categorySlug,
  imageUrl,
}: {
  titleAr: string;
  authorAr?: string | null;
  categorySlug?: string | null;
  imageUrl?: string | null;
}) {
  if (imageUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={imageUrl} alt="" className="w-24 h-36 shrink-0 rounded-lg object-cover shadow-md" />
    );
  }
  return (
    <div
      aria-hidden="true"
      dir="rtl"
      lang="ar"
      className={`w-24 h-36 shrink-0 rounded-lg bg-gradient-to-br p-1.5 shadow-md border-r-4 border-r-black/25 ${coverColour(categorySlug)}`}
    >
      <div className="h-full rounded-[5px] border border-[#E9C978] p-[2px]">
        <div className="h-full rounded-[3px] border border-[#E9C978]/50 flex flex-col items-center justify-center gap-1 px-1 text-center text-[#F6E3AE] overflow-hidden">
          <span className="text-[#E9C978] text-base leading-none">۞</span>
          <span className="font-arabic font-bold text-[12px] leading-[1.55] line-clamp-3">
            {shortTitle(titleAr)}
          </span>
          <span className="w-8 h-px bg-[#E9C978] shrink-0" />
          {authorAr && (
            <span className="font-arabic text-[9px] leading-normal opacity-80 line-clamp-2">
              {authorAr}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
