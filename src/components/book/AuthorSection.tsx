import React from 'react';
import Link from 'next/link';
import { User, ArrowRight } from 'lucide-react';
import type { BookDetailAuthor, BookDetailRelated } from '@/components/book/types';
import { BookRow } from '@/components/library/BookRow';

interface AuthorSectionProps {
  author: BookDetailAuthor | null;
  moreFromAuthor: BookDetailRelated[];
  disciplineLabel?: string | null;
}

export function AuthorSection({
  author,
  moreFromAuthor,
  disciplineLabel,
}: AuthorSectionProps) {
  if (!author || (!author.name_ar && !author.name_en)) {
    return (
      <div className="rounded-2xl border border-dashed border-border bg-surface p-6 text-center text-xs text-muted-foreground">
        Author information is not available for this book yet.
      </div>
    );
  }

  const authorFilterHref = author.id
    ? `/library?view=books&author=${encodeURIComponent(author.id)}`
    : '/library?view=authors';

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-[#F5EEDB] dark:bg-[#2E2616] text-primary-strong flex items-center justify-center shrink-0">
              <User className="w-5 h-5" />
            </div>
            <div className="min-w-0 space-y-0.5">
              {author.name_ar && (
                <h3
                  dir="rtl"
                  lang="ar"
                  className="text-right font-arabic text-base sm:text-lg font-bold text-foreground leading-relaxed"
                >
                  {author.name_ar}
                </h3>
              )}
              {author.name_en && (
                <p className="text-xs font-medium text-muted-foreground truncate">
                  {author.name_en}
                </p>
              )}
            </div>
          </div>

          <Link
            href={authorFilterHref}
            className="inline-flex items-center gap-1 text-xs font-semibold text-primary-strong hover:underline shrink-0 min-h-[36px]"
          >
            <span>Library</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {author.death_year_hijri && (
            <span
              dir="rtl"
              className="px-2.5 py-1 rounded-full bg-background border border-border font-arabic text-muted-foreground"
            >
              ت <bdi>{author.death_year_hijri}</bdi> هـ
            </span>
          )}
          {author.madhhab && (
            <span className="px-2.5 py-1 rounded-full bg-background border border-border text-foreground font-medium">
              {author.madhhab}
            </span>
          )}
        </div>

        {author.biography_ar && (
          <p
            dir="rtl"
            lang="ar"
            className="text-right font-arabic text-sm text-foreground leading-loose pt-1"
          >
            {author.biography_ar}
          </p>
        )}

        {author.biography_en && (
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            {author.biography_en}
          </p>
        )}
      </div>

      {moreFromAuthor.length > 0 && (
        <div className="space-y-2.5">
          <h4 className="text-xs font-bold uppercase tracking-wider text-primary-strong">
            More books by this author
          </h4>
          <div className="flex gap-2.5 overflow-x-auto pb-1 snap-x">
            {moreFromAuthor.map((rel) => (
              <BookRow
                key={rel.slug}
                variant="compact"
                href={`/library/books/${rel.slug}`}
                titleAr={rel.title_ar}
                authorAr={author.name_ar}
                coverImageUrl={rel.cover_image_url}
                disciplineKey={disciplineLabel}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
