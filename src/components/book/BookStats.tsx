import React from 'react';
import type { BookDetailData } from '@/components/book/types';

interface BookStatsProps {
  book: BookDetailData;
}

const LANGUAGE_DISPLAY: Record<string, string> = {
  ar: 'العربية',
  en: 'English',
  multilingual: 'Multi',
};

export function BookStats({ book }: BookStatsProps) {
  const cells: Array<{ label: string; value: React.ReactNode }> = [];

  if (book.totalVolumes > 0) {
    cells.push({
      label: 'Volumes',
      value: <bdi>{book.totalVolumes}</bdi>,
    });
  }

  if (typeof book.totalPages === 'number' && book.totalPages > 0) {
    cells.push({
      label: 'Pages',
      value: <bdi>{book.totalPages.toLocaleString()}</bdi>,
    });
  }

  if (book.author?.death_year_hijri) {
    cells.push({
      label: 'Author Died',
      value: (
        <span dir="rtl" className="font-arabic">
          <bdi>{book.author.death_year_hijri}</bdi> هـ
        </span>
      ),
    });
  }

  if (book.language) {
    cells.push({
      label: 'Language',
      value: LANGUAGE_DISPLAY[book.language] || book.language.toUpperCase(),
    });
  }

  if (cells.length === 0) return null;

  return (
    <section aria-label="Book statistics" className="w-full px-4 sm:px-6 lg:px-0">
      <div
        className="max-w-3xl mx-auto grid divide-x divide-border rounded-2xl border border-[#E8D5A5]/70 dark:border-border bg-surface py-3 shadow-xs"
        style={{ gridTemplateColumns: `repeat(${cells.length}, minmax(0, 1fr))` }}
      >
        {cells.map((cell) => (
          <div key={cell.label} className="px-2 text-center space-y-0.5">
            <div className="text-sm sm:text-base font-bold text-foreground truncate">
              {cell.value}
            </div>
            <div className="text-[11px] font-medium text-muted-foreground truncate">
              {cell.label}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
