'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ChevronLeft,
  ChevronRight,
  Bookmark,
  Copy,
  Check,
  ListTree,
  SlidersHorizontal,
  Search,
  X,
  BookOpen,
} from 'lucide-react';
import { stripHarakatForDisplay } from '@/lib/arabic/normalize';
import { saveBookmarkAction } from '@/lib/library/actions';

export interface ReaderBlock {
  id: string;
  block_position: number;
  original_text: string;
  block_type: string;
}

export interface ReaderVolume {
  id: string;
  volume_number: number;
  volume_label: string | null;
  title_ar: string;
  start_page: number;
  end_page: number;
}

export interface ReaderSection {
  id: string;
  title_ar: string;
  section_level: number;
  start_page_number: number;
}

interface TurathiReaderProps {
  book: {
    id: string;
    slug: string;
    title_ar: string;
    author_name_ar: string;
    edition_name_ar: string;
    edition_id: string;
  };
  page: {
    id: string;
    volume_id: string;
    volume_number: number;
    volume_label: string | null;
    page_number: number;
    printed_page_number: number | null;
  };
  blocks: ReaderBlock[];
  volumes: ReaderVolume[];
  sections: ReaderSection[];
  prevPageNumber: number | null;
  nextPageNumber: number | null;
  initialPrefs: {
    fontFamily: 'amiri' | 'scheherazade' | 'naskh';
    fontSize: number;
    lineHeight: number;
    showHarakat: boolean;
    readerTheme: 'light' | 'parchment' | 'dark';
  };
}

export function TurathiReader({
  book,
  page,
  blocks,
  volumes,
  sections,
  prevPageNumber,
  nextPageNumber,
  initialPrefs,
}: TurathiReaderProps) {
  const router = useRouter();
  const [showHarakat, setShowHarakat] = useState(initialPrefs.showHarakat);
  const [fontFamily, setFontFamily] = useState(initialPrefs.fontFamily);
  const [fontSize, setFontSize] = useState(initialPrefs.fontSize);
  const [lineHeight, setLineHeight] = useState(initialPrefs.lineHeight);
  const [readerTheme, setReaderTheme] = useState(initialPrefs.readerTheme);
  const [showControls, setShowControls] = useState(false);
  const [showToc, setShowToc] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [bookmarked, setBookmarked] = useState(false);

  const volDisplay = page.volume_label || String(page.volume_number);
  const pageDisplay = page.printed_page_number ?? page.page_number;

  const fontClass =
    fontFamily === 'scheherazade'
      ? 'font-[family-name:var(--font-scheherazade)]'
      : fontFamily === 'naskh'
      ? 'font-arabic'
      : 'font-classical';

  const themeClass =
    readerTheme === 'dark'
      ? 'reader-theme-dark border-[#2A2D36]'
      : readerTheme === 'light'
      ? 'reader-theme-light border-border'
      : 'reader-theme-parchment border-[#D6BD89]/50';

  const copyQuoteWithCitation = async (block: ReaderBlock) => {
    const citation = `«${block.original_text}»\n— ${book.title_ar}، ${book.author_name_ar || 'المؤلف'}، (${book.edition_name_ar})، ج ${volDisplay}، ص ${pageDisplay}.`;
    try {
      await navigator.clipboard.writeText(citation);
      setCopiedId(block.id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Clipboard blocked in non-HTTPS context
    }
  };

  const handleBookmarkPage = async () => {
    const res = await saveBookmarkAction({
      bookId: book.id,
      editionId: book.edition_id,
      volumeId: page.volume_id,
      pageId: page.id,
      bookmarkType: 'page',
      label: `${book.title_ar} — ج ${volDisplay} / ص ${pageDisplay}`,
    });
    if (res.ok) setBookmarked(true);
  };

  return (
    <div className="max-w-4xl mx-auto pb-24 space-y-4">
      {/* Classical Book Metadata Header */}
      <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <Link href="/library" className="hover:text-primary font-medium">
            ← Back to Library
          </Link>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowHarakat((v) => !v)}
              className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${
                showHarakat
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'bg-background text-foreground border-border'
              }`}
              title="Display-only toggle: original_text in PostgreSQL is never modified"
            >
              {showHarakat ? 'التشكيل: ظاهر' : 'التشكيل: مخفي'}
            </button>
            <button
              type="button"
              onClick={() => setShowToc((v) => !v)}
              className="p-2 rounded-xl border border-border hover:border-primary/40"
              aria-label="Table of Contents"
            >
              <ListTree className="w-4 h-4 text-primary" />
            </button>
            <button
              type="button"
              onClick={() => setShowControls((v) => !v)}
              className="p-2 rounded-xl border border-border hover:border-primary/40"
              aria-label="Reading Controls"
            >
              <SlidersHorizontal className="w-4 h-4 text-primary" />
            </button>
          </div>
        </div>

        <div dir="rtl" lang="ar" className="space-y-1">
          <h1 className="font-classical text-2xl sm:text-3xl font-bold text-foreground">
            {book.title_ar}
          </h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-arabic text-muted-foreground">
            {book.author_name_ar && <span>المؤلف: {book.author_name_ar}</span>}
            <span>•</span>
            <span>الطبعة: {book.edition_name_ar}</span>
            <span>•</span>
            <span className="font-bold text-primary">
              الجزء {volDisplay} / صفحة {pageDisplay}
            </span>
          </div>
        </div>

        {/* Collapsible Typography & Theme Controls */}
        {showControls && (
          <div className="pt-4 mt-3 border-t border-border grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-muted-foreground mb-1">Font (الخط)</label>
              <select
                value={fontFamily}
                onChange={(e) => setFontFamily(e.target.value as 'amiri' | 'scheherazade' | 'naskh')}
                className="w-full rounded-xl border border-border bg-background px-2.5 py-2"
              >
                <option value="amiri">Amiri (الأميري)</option>
                <option value="scheherazade">Scheherazade (شهرزاد)</option>
                <option value="naskh">Traditional Naskh</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-muted-foreground mb-1">Theme (السمة)</label>
              <select
                value={readerTheme}
                onChange={(e) => setReaderTheme(e.target.value as 'light' | 'parchment' | 'dark')}
                className="w-full rounded-xl border border-border bg-background px-2.5 py-2"
              >
                <option value="parchment">Sepia Parchment</option>
                <option value="light">Crisp White</option>
                <option value="dark">Charcoal Dark</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-muted-foreground mb-1">
                Size ({fontSize}px)
              </label>
              <input
                type="range"
                min={18}
                max={34}
                value={fontSize}
                onChange={(e) => setFontSize(Number(e.target.value))}
                className="w-full accent-[#96473E]"
              />
            </div>
            <div>
              <label className="block font-semibold text-muted-foreground mb-1">
                Line Spacing ({lineHeight})
              </label>
              <input
                type="range"
                min={1.6}
                max={2.8}
                step={0.1}
                value={lineHeight}
                onChange={(e) => setLineHeight(Number(e.target.value))}
                className="w-full accent-[#96473E]"
              />
            </div>
          </div>
        )}
      </div>

      {/* Table of Contents Drawer */}
      {showToc && (
        <div className="rounded-2xl border border-border bg-surface p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-border pb-2">
            <span className="text-xs font-bold text-foreground">
              Table of Contents • فهرس الأبواب والفصول ({sections.length})
            </span>
            <button type="button" onClick={() => setShowToc(false)}>
              <X className="w-4 h-4 text-muted-foreground" />
            </button>
          </div>
          {sections.length === 0 ? (
            <p className="text-xs text-muted-foreground">No chapters indexed for this edition yet.</p>
          ) : (
            <div dir="rtl" lang="ar" className="max-h-64 overflow-y-auto space-y-1 font-arabic text-sm">
              {sections.map((s) => (
                <Link
                  key={s.id}
                  href={`/read/${book.slug}/${s.start_page_number}`}
                  onClick={() => setShowToc(false)}
                  className="block px-3 py-1.5 rounded-lg hover:bg-muted text-foreground"
                >
                  {s.title_ar}
                </Link>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Classical Arabic Page Surface */}
      <article
        dir="rtl"
        lang="ar"
        className={`rounded-2xl border p-6 sm:p-10 shadow-sm min-h-[55vh] space-y-5 ${themeClass}`}
      >
        {blocks.length === 0 ? (
          <div className="py-12 text-center space-y-2 font-sans" dir="ltr">
            <BookOpen className="w-8 h-8 text-primary mx-auto opacity-70" />
            <p className="text-sm font-semibold">Page structure imported — text pending extraction.</p>
            <p className="text-xs opacity-75">
              Volume {volDisplay}, Page {pageDisplay} is registered in PostgreSQL. Once text blocks are populated, verbatim Arabic text with full Harakat will render here.
            </p>
          </div>
        ) : (
          blocks.map((block) => {
            const displayText = showHarakat
              ? block.original_text
              : stripHarakatForDisplay(block.original_text);

            return (
              <div
                key={block.id}
                id={`tb-${block.id}`}
                className="group relative rounded-xl p-2 -mx-2 hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
              >
                <p
                  style={{ fontSize: `${fontSize}px`, lineHeight }}
                  className={`${fontClass} whitespace-pre-wrap ${
                    block.block_type === 'footnote' ? 'text-[0.82em] opacity-85 border-t border-current/15 pt-3 mt-4' : ''
                  }`}
                >
                  {displayText}
                </p>

                <div className="mt-2 flex items-center justify-end gap-2 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                  <button
                    type="button"
                    onClick={() => copyQuoteWithCitation(block)}
                    className="inline-flex items-center gap-1 rounded-lg bg-surface/90 text-foreground border border-border px-2.5 py-1 text-[11px] font-sans font-semibold hover:text-primary"
                  >
                    {copiedId === block.id ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-600" />
                        <span>Copied Citation</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copy Quote</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })
        )}
      </article>

      {/* Sticky Mobile-First Bottom Reader Bar */}
      <div className="fixed bottom-0 inset-x-0 z-30 border-t border-border bg-surface/95 backdrop-blur-md px-4 py-2.5">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {prevPageNumber !== null ? (
              <Link
                href={`/read/${book.slug}/${prevPageNumber}`}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-border text-xs font-semibold hover:border-primary/50"
              >
                <ChevronLeft className="w-4 h-4" />
                <span className="hidden sm:inline">Previous</span>
              </Link>
            ) : (
              <span className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-border text-xs opacity-40">
                <ChevronLeft className="w-4 h-4" />
              </span>
            )}

            {nextPageNumber !== null ? (
              <Link
                href={`/read/${book.slug}/${nextPageNumber}`}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary-hover"
              >
                <span className="hidden sm:inline">Next</span>
                <ChevronRight className="w-4 h-4" />
              </Link>
            ) : (
              <span className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-border text-xs opacity-40">
                <ChevronRight className="w-4 h-4" />
              </span>
            )}
          </div>

          {volumes.length > 0 && (
            <select
              aria-label="Jump to Volume"
              value={page.volume_number}
              onChange={(e) => {
                const targetVol = volumes.find((v) => v.volume_number === Number(e.target.value));
                if (targetVol) router.push(`/read/${book.slug}/${targetVol.start_page}`);
              }}
              className="rounded-xl border border-border bg-background px-2.5 py-2 text-xs font-arabic"
            >
              {volumes.map((v) => (
                <option key={v.id} value={v.volume_number}>
                  ج {v.volume_label || v.volume_number}
                </option>
              ))}
            </select>
          )}

          <div className="flex items-center gap-1.5">
            <Link
              href={`/search?book=${book.id}`}
              className="p-2 rounded-xl border border-border hover:border-primary/40"
              aria-label="Search inside this book"
            >
              <Search className="w-4 h-4 text-primary" />
            </Link>
            <button
              type="button"
              onClick={handleBookmarkPage}
              className={`p-2 rounded-xl border transition-colors ${
                bookmarked
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'border-border hover:border-primary/40 text-primary'
              }`}
              aria-label="Bookmark current page"
            >
              <Bookmark className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
