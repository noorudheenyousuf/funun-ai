'use client';

import React from 'react';
import Link from 'next/link';
import { BookOpen } from 'lucide-react';
import type { BookDetailVolume } from '@/components/book/types';
import { pick } from '@/lib/i18n/locale';
import { useUI } from '@/components/layout/UIProvider';

interface VolumeGridProps {
  slug: string;
  volumes: BookDetailVolume[];
  currentVolumeNumber?: number | null;
}

export function VolumeGrid({
  slug,
  volumes,
  currentVolumeNumber,
}: VolumeGridProps) {
  const { locale } = useUI();
  if (volumes.length === 0) {
    return (
      <p className="text-xs text-muted-foreground py-4 text-center">
        {pick(locale, 'Volume breakdown is not available for this book yet.', 'വാല്യങ്ങളുടെ വിവരം ലഭ്യമല്ല.', 'بيانات المجلدات غير متوفرة بعد.')}
      </p>
    );
  }

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-2 lg:max-xl:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3">
      {volumes.map((vol) => {
        const isCurrent = currentVolumeNumber === vol.volume_number;
        const targetPage = vol.start_page && vol.start_page > 0 ? vol.start_page : 1;
        const hasRange =
          typeof vol.start_page === 'number' &&
          typeof vol.end_page === 'number' &&
          vol.end_page >= vol.start_page;

        return (
          <Link
            key={vol.volume_number}
            href={`/read/${slug}/${targetPage}`}
            data-haptic="selection"
            className={`rounded-2xl border p-3.5 min-h-[68px] flex flex-col justify-between gap-1.5 transition-colors ${
              isCurrent
                ? 'border-[#C49A3A] bg-[#C49A3A]/12 shadow-xs'
                : 'border-border bg-surface hover:border-[#C49A3A]/70'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                dir="rtl"
                className={`font-arabic text-sm font-bold ${
                  isCurrent ? 'text-primary-strong' : 'text-foreground'
                }`}
              >
                ج <bdi>{vol.volume_number}</bdi>
              </span>
              <BookOpen
                className={`w-3.5 h-3.5 shrink-0 ${
                  isCurrent ? 'text-[#C49A3A]' : 'text-muted-foreground'
                }`}
              />
            </div>

            {vol.title_ar && (
              <p
                dir="rtl"
                lang="ar"
                className="text-right font-arabic text-[11px] text-muted-foreground truncate"
              >
                {vol.title_ar}
              </p>
            )}

            {hasRange ? (
              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                <span dir="rtl" className="font-arabic">
                  ص <bdi>{vol.start_page}</bdi>–<bdi>{vol.end_page}</bdi>
                </span>
                {vol.total_pages ? <span>{pick(locale, `${vol.total_pages}p`, `${vol.total_pages} പേജ്`, `${vol.total_pages} ص`)}</span> : null}
              </div>
            ) : (
              <span className="text-[11px] text-muted-foreground">
                {isCurrent
                  ? pick(locale, 'Reading now', 'ഇപ്പോൾ വായിക്കുന്നു', 'تقرؤه الآن')
                  : pick(locale, 'Open volume', 'തുറക്കുക', 'فتح المجلد')}
              </span>
            )}

            {isCurrent && (
              <div className="h-1 w-full rounded-full bg-[#C49A3A]/25 overflow-hidden">
                <div className="h-full w-1/2 rounded-full bg-[#C49A3A]" />
              </div>
            )}
          </Link>
        );
      })}
    </div>
  );
}
