import React from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import type { BookDetailRelated } from '@/components/book/types';
import { BookRow } from '@/components/library/BookRow';

interface RelatedBooksProps {
  moreFromAuthor: BookDetailRelated[];
  moreInDiscipline: BookDetailRelated[];
  authorNameAr?: string | null;
  authorId?: string;
  disciplineLabel?: string | null;
  disciplineSlug?: string | null;
}

export function RelatedBooks({
  moreFromAuthor,
  moreInDiscipline,
  authorNameAr,
  authorId,
  disciplineLabel,
  disciplineSlug,
}: RelatedBooksProps) {
  if (moreFromAuthor.length === 0 && moreInDiscipline.length === 0) {
    return null;
  }

  return (
    <section className="w-full px-4 sm:px-6 space-y-6 pt-2">
      <div className="max-w-3xl mx-auto space-y-6">
        {moreFromAuthor.length > 0 && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-foreground">
                More from this author
              </h2>
              {authorId && (
                <Link
                  href={`/library?view=books&author=${encodeURIComponent(authorId)}`}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-primary-strong hover:underline min-h-[36px]"
                >
                  <span>See all</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              )}
            </div>
            <div className="flex gap-2.5 overflow-x-auto pb-1 snap-x">
              {moreFromAuthor.map((b) => (
                <BookRow
                  key={b.slug}
                  variant="compact"
                  href={`/library/books/${b.slug}`}
                  titleAr={b.title_ar}
                  authorAr={authorNameAr}
                  coverImageUrl={b.cover_image_url}
                  disciplineKey={disciplineSlug || disciplineLabel}
                />
              ))}
            </div>
          </div>
        )}

        {moreInDiscipline.length > 0 && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-foreground">
                More in {disciplineLabel || 'this discipline'}
              </h2>
              {disciplineSlug && (
                <Link
                  href={`/library?view=books&category=${encodeURIComponent(disciplineSlug)}`}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-primary-strong hover:underline min-h-[36px]"
                >
                  <span>See all</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              )}
            </div>
            <div className="flex gap-2.5 overflow-x-auto pb-1 snap-x">
              {moreInDiscipline.map((b) => (
                <BookRow
                  key={b.slug}
                  variant="compact"
                  href={`/library/books/${b.slug}`}
                  titleAr={b.title_ar}
                  coverImageUrl={b.cover_image_url}
                  disciplineKey={disciplineSlug || disciplineLabel}
                />
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
