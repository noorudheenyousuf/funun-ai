'use client';

import React, { useEffect, useState } from 'react';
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
  StickyNote,
  X,
  Loader2,
  ArrowUpRight,
  BookOpen,
  Highlighter,
  PenTool,
  Maximize2,
  Minimize2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { stripHarakatForDisplay } from '@/lib/arabic/normalize';
import {
  parseShamelaPage,
  cleanShamelaPlainText,
  type ParsedBookLayer,
} from '@/lib/arabic/shamelaMarkup';
import { saveBookmarkAction, savePersonalNoteAction } from '@/lib/library/actions';
import { useUI } from '@/components/layout/UIProvider';
import { recordRecentBook } from '@/components/home/RecentBooksSection';
import { SPenNotebook } from '@/components/reader/SPenNotebook';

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

interface InBookHit {
  text_block_id: string;
  volume_number: number;
  volume_label: string | null;
  page_number: number;
  printed_page_number: number | null;
  original_text: string;
  readerUrl: string;
}

type ReaderMode = 'read' | 'annotate' | 'notebook';
type HighlightColor = 'gold' | 'amber' | 'rose' | 'sky';

const HIGHLIGHT_STYLES: Record<HighlightColor, string> = {
  gold: 'bg-[#F2E8D3] dark:bg-[#4A3E24]',
  amber: 'bg-amber-100 dark:bg-amber-900/40',
  rose: 'bg-rose-100 dark:bg-rose-900/40',
  sky: 'bg-sky-100 dark:bg-sky-900/40',
};

interface TurathiReaderProps {
  book: {
    id: string;
    slug: string;
    title_ar: string;
    author_name_ar: string;
    edition_name_ar: string;
    edition_id: string;
    shorts?: Record<string, string>;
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
  const { dict, locale } = useUI();

  const [readerMode, setReaderMode] = useState<ReaderMode>('read');
  const [layerFilter, setLayerFilter] = useState<string>('all');
  const [showHarakat, setShowHarakat] = useState(initialPrefs.showHarakat);
  const [fontFamily, setFontFamily] = useState(initialPrefs.fontFamily);
  const [fontSize, setFontSize] = useState(initialPrefs.fontSize);
  const [lineHeight, setLineHeight] = useState(initialPrefs.lineHeight);
  const [readerTheme, setReaderTheme] = useState(initialPrefs.readerTheme);
  const [zoom, setZoom] = useState(100);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [activePanel, setActivePanel] = useState<'none' | 'controls' | 'toc' | 'search' | 'note'>('none');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [bookmarked, setBookmarked] = useState(false);

  // Annotate mode state (transparent personal layer — never mutates original_text)
  const [highlightColor, setHighlightColor] = useState<HighlightColor>('gold');
  const [highlights, setHighlights] = useState<Record<string, HighlightColor>>({});
  const [annotatingBlockId, setAnnotatingBlockId] = useState<string | null>(null);

  // In-book search state
  const [bookQuery, setBookQuery] = useState('');
  const [bookSearchLoading, setBookSearchLoading] = useState(false);
  const [bookHits, setBookHits] = useState<InBookHit[]>([]);
  const [bookSearchDone, setBookSearchDone] = useState(false);

  // Quick personal note / annotation state
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [noteSaving, setNoteSaving] = useState(false);
  const [noteMessage, setNoteMessage] = useState<string | null>(null);

  const volDisplay = page.volume_label || String(page.volume_number);
  const pageDisplay = page.printed_page_number ?? page.page_number;
  const highlightsKey = `funun_highlights_v1_${book.slug}_${page.page_number}`;

  // Calculate reading progress percentage if volume page range is available
  const maxEndPage = volumes.reduce((max, v) => Math.max(max, v.end_page || 0), 0);
  const progressPct =
    maxEndPage > 0 ? Math.min(100, Math.round((page.page_number / maxEndPage) * 100)) : null;

  useEffect(() => {
    recordRecentBook({
      slug: book.slug,
      title_ar: book.title_ar,
      author_name_ar: book.author_name_ar,
      volume_label: volDisplay,
      page_number: page.page_number,
    });
  }, [book.slug, book.title_ar, book.author_name_ar, volDisplay, page.page_number]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(highlightsKey);
      if (raw) setHighlights(JSON.parse(raw));
      else setHighlights({});
    } catch {
      setHighlights({});
    }
  }, [highlightsKey]);

  const toggleBlockHighlight = (blockId: string) => {
    setHighlights((prev) => {
      const next = { ...prev };
      if (next[blockId] === highlightColor) {
        delete next[blockId];
      } else {
        next[blockId] = highlightColor;
      }
      try {
        localStorage.setItem(highlightsKey, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const toggleFullscreen = () => {
    if (typeof document === 'undefined') return;
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen?.().catch(() => {});
      setIsFullscreen(false);
    }
  };

  const fontClass =
    fontFamily === 'scheherazade'
      ? 'font-[family-name:var(--font-scheherazade)]'
      : fontFamily === 'naskh'
      ? 'font-arabic'
      : 'font-classical';

  const surfaceClass =
    readerTheme === 'dark'
      ? 'reader-theme-dark'
      : readerTheme === 'light'
      ? 'reader-theme-light'
      : 'reader-theme-parchment';

  const togglePanel = (panel: 'controls' | 'toc' | 'search' | 'note') => {
    setActivePanel((curr) => (curr === panel ? 'none' : panel));
  };

  const copyQuoteWithCitation = async (blockId: string, rawText: string, layerLabel?: string) => {
    const cleanText = cleanShamelaPlainText(rawText);
    const sourceTitle = layerLabel ? `${book.title_ar} (${layerLabel})` : book.title_ar;
    const citation = `«${cleanText}»\n— ${sourceTitle}، ${book.author_name_ar || 'المؤلف'}، (${book.edition_name_ar})، ج ${volDisplay}، ص ${pageDisplay}.`;
    try {
      await navigator.clipboard.writeText(citation);
      setCopiedId(blockId);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      // Clipboard unavailable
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

  const handleInBookSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = bookQuery.trim();
    if (trimmed.length < 2) return;
    setBookSearchLoading(true);
    setBookSearchDone(true);
    try {
      const res = await fetch('/api/v1/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: trimmed,
          mode: 'keyword',
          bookIds: [book.id],
          limit: 20,
        }),
      });
      const data = await res.json();
      setBookHits(Array.isArray(data.results) ? data.results : []);
    } catch {
      setBookHits([]);
    } finally {
      setBookSearchLoading(false);
    }
  };

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTitle.trim() || !noteContent.trim()) return;
    setNoteSaving(true);
    setNoteMessage(null);
    const res = await savePersonalNoteAction({
      bookId: book.id,
      pageId: page.id,
      textBlockId: annotatingBlockId,
      title: noteTitle,
      content: noteContent,
      tags: annotatingBlockId || readerMode === 'annotate'
        ? ['annotation', book.title_ar]
        : [book.title_ar],
    });
    setNoteSaving(false);
    if (res.ok) {
      setNoteTitle('');
      setNoteContent('');
      setAnnotatingBlockId(null);
      setNoteMessage(dict.reader.noteSaved);
    } else {
      setNoteMessage(res.error || 'Unable to save note.');
    }
  };

  const rawMeta = book.title_ar;
  const hasShorts = Boolean(book.shorts && Object.keys(book.shorts).length > 0);
  const mainBookLabel =
    hasShorts && rawMeta.includes('وحواشي')
      ? `${rawMeta.split('وحواشي')[0].trim()} — المتن والشرح`
      : hasShorts
      ? `${rawMeta} — المتن والشرح`
      : rawMeta;

  type LayeredBlockItem = {
    block: ReaderBlock;
    layer: ParsedBookLayer;
    itemKey: string;
  };

  const layeredItems: LayeredBlockItem[] = [];
  for (const block of blocks) {
    const parsedLayers = parseShamelaPage(block.original_text, mainBookLabel, book.shorts);
    if (parsedLayers.length === 0) {
      layeredItems.push({
        block,
        itemKey: `${block.id}-matn`,
        layer: {
          key: 'matn',
          labelAr: mainBookLabel,
          isHashiyah: false,
          segments: [{ type: 'text', text: block.original_text }],
          plainText: block.original_text,
        },
      });
    } else {
      for (const layer of parsedLayers) {
        layeredItems.push({
          block,
          layer,
          itemKey: `${block.id}-${layer.key}`,
        });
      }
    }
  }

  // Unique layers present on this page (for quick mobile/desktop filter pills)
  const availableLayers: Array<{ key: string; labelAr: string }> = [];
  for (const item of layeredItems) {
    if (!availableLayers.some((l) => l.key === item.layer.key)) {
      availableLayers.push({ key: item.layer.key, labelAr: item.layer.labelAr });
    }
  }
  const hasMultipleLayers = availableLayers.length > 1;
  const activeLayerFilter =
    layerFilter === 'all' || availableLayers.some((l) => l.key === layerFilter)
      ? layerFilter
      : 'all';

  const matnItems = layeredItems.filter(
    (item) => !item.layer.isHashiyah && (activeLayerFilter === 'all' || activeLayerFilter === 'matn')
  );
  const hashiyahItems = layeredItems.filter(
    (item) =>
      item.layer.isHashiyah &&
      (activeLayerFilter === 'all' || activeLayerFilter === item.layer.key)
  );
  const distinctHashiyahKeys = Array.from(new Set(hashiyahItems.map((h) => h.layer.key)));

  return (
    <div className={`${hasMultipleLayers ? 'max-w-6xl' : 'max-w-4xl'} mx-auto space-y-4 pb-20`}>
      {/* Top Book Header + Mode Switcher */}
      <div className="flex flex-col gap-3 border-b border-border pb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <Link
              href="/library"
              className="text-xs font-semibold text-primary-strong hover:underline inline-block"
            >
              {dict.reader.backToLibrary}
            </Link>
            <h1
              dir="rtl"
              lang="ar"
              className="font-classical text-xl sm:text-2xl font-bold text-foreground truncate"
            >
              {book.title_ar}
            </h1>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
              {book.author_name_ar && (
                <span dir="rtl" lang="ar" className="font-arabic">
                  {book.author_name_ar}
                </span>
              )}
              <span>•</span>
              <span>
                {dict.reader.volume} {volDisplay} — {dict.reader.page} {pageDisplay}
              </span>
              {progressPct !== null && (
                <>
                  <span>•</span>
                  <span className="font-mono text-primary-strong">{progressPct}%</span>
                </>
              )}
            </div>
          </div>

          {/* 3-Mode Switcher: Read | Annotate | Notebook */}
          <div
            role="tablist"
            aria-label="Reader Modes"
            className="inline-flex rounded-xl border border-border bg-surface p-1 text-xs font-semibold"
          >
            {(
              [
                { id: 'read', label: locale === 'ar' ? 'قراءة' : 'Read', icon: BookOpen },
                { id: 'annotate', label: locale === 'ar' ? 'تظليل' : 'Annotate', icon: Highlighter },
                { id: 'notebook', label: locale === 'ar' ? 'الدفتر' : 'Notebook', icon: PenTool },
              ] as const
            ).map((m) => {
              const Icon = m.icon;
              const active = readerMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setReaderMode(m.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors ${
                    active
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Reading Progress Bar */}
        {progressPct !== null && (
          <div className="w-full h-1 rounded-full bg-muted overflow-hidden">
            <div
              className="h-full bg-primary transition-all"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        )}

        {/* Secondary Reader Action Controls (visible in Read & Annotate modes) */}
        {readerMode !== 'notebook' && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowHarakat((v) => !v)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                  showHarakat
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-surface text-foreground border-border hover:border-primary'
                }`}
              >
                {showHarakat ? dict.reader.harakatOn : dict.reader.harakatOff}
              </button>

              {readerMode === 'annotate' && (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-border bg-surface">
                  {(
                    [
                      { id: 'gold', swatch: '#C5A15D' },
                      { id: 'amber', swatch: '#F59E0B' },
                      { id: 'rose', swatch: '#F43F5E' },
                      { id: 'sky', swatch: '#0EA5E9' },
                    ] as const
                  ).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setHighlightColor(c.id)}
                      style={{ backgroundColor: c.swatch }}
                      aria-label={`Highlight ${c.id}`}
                      className={`w-5 h-5 rounded-full border-2 ${
                        highlightColor === c.id ? 'border-foreground scale-110' : 'border-transparent'
                      }`}
                    />
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(85, z - 10))}
                aria-label="Zoom Out"
                className="p-2 rounded-xl border border-border bg-surface text-foreground hover:border-primary"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(150, z + 10))}
                aria-label="Zoom In"
                className="p-2 rounded-xl border border-border bg-surface text-foreground hover:border-primary"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => togglePanel('search')}
                aria-label={dict.reader.inBookSearch}
                className={`p-2 rounded-xl border transition-colors ${
                  activePanel === 'search'
                    ? 'border-primary bg-primary-soft text-primary-strong'
                    : 'border-border bg-surface text-foreground hover:border-primary'
                }`}
              >
                <Search className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => togglePanel('toc')}
                aria-label={dict.reader.toc}
                className={`p-2 rounded-xl border transition-colors ${
                  activePanel === 'toc'
                    ? 'border-primary bg-primary-soft text-primary-strong'
                    : 'border-border bg-surface text-foreground hover:border-primary'
                }`}
              >
                <ListTree className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => togglePanel('note')}
                aria-label={dict.reader.addNote}
                className={`p-2 rounded-xl border transition-colors ${
                  activePanel === 'note'
                    ? 'border-primary bg-primary-soft text-primary-strong'
                    : 'border-border bg-surface text-foreground hover:border-primary'
                }`}
              >
                <StickyNote className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleBookmarkPage}
                aria-label={dict.reader.bookmarkPage}
                className={`p-2 rounded-xl border transition-colors ${
                  bookmarked
                    ? 'border-primary bg-primary-soft text-primary-strong'
                    : 'border-border bg-surface text-foreground hover:border-primary'
                }`}
              >
                <Bookmark className={`w-4 h-4 ${bookmarked ? 'fill-current' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => togglePanel('controls')}
                aria-label={dict.reader.readingControls}
                className={`p-2 rounded-xl border transition-colors ${
                  activePanel === 'controls'
                    ? 'border-primary bg-primary-soft text-primary-strong'
                    : 'border-border bg-surface text-foreground hover:border-primary'
                }`}
              >
                <SlidersHorizontal className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={toggleFullscreen}
                aria-label="Toggle Fullscreen"
                className="p-2 rounded-xl border border-border bg-surface text-foreground hover:border-primary"
              >
                {isFullscreen ? (
                  <Minimize2 className="w-4 h-4" />
                ) : (
                  <Maximize2 className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* MODE 3: S PEN DIGITAL NOTEBOOK */}
      {readerMode === 'notebook' ? (
        <SPenNotebook
          bookId={book.id}
          bookSlug={book.slug}
          bookTitleAr={book.title_ar}
          pageId={page.id}
          pageLabel={`ج ${volDisplay} / ص ${pageDisplay}`}
        />
      ) : (
        <>
          {/* Expandable Utility Panels */}
          {activePanel === 'controls' && (
            <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
              <div className="space-y-1.5">
                <label className="font-semibold text-muted-foreground">
                  {dict.reader.fontFamily}
                </label>
                <select
                  value={fontFamily}
                  onChange={(e) =>
                    setFontFamily(e.target.value as 'amiri' | 'scheherazade' | 'naskh')
                  }
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-foreground"
                >
                  <option value="amiri">Amiri Classical</option>
                  <option value="scheherazade">Scheherazade New</option>
                  <option value="naskh">IBM Plex Naskh</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="font-semibold text-muted-foreground">
                  {dict.reader.fontSize}: {fontSize}px
                </label>
                <input
                  type="range"
                  min={18}
                  max={36}
                  value={fontSize}
                  onChange={(e) => setFontSize(Number(e.target.value))}
                  className="w-full accent-[#C5A15D]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="font-semibold text-muted-foreground">
                  {dict.reader.lineSpacing}: {lineHeight.toFixed(1)}
                </label>
                <input
                  type="range"
                  min={1.6}
                  max={2.8}
                  step={0.1}
                  value={lineHeight}
                  onChange={(e) => setLineHeight(Number(e.target.value))}
                  className="w-full accent-[#C5A15D]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="font-semibold text-muted-foreground">
                  {dict.reader.paperTheme}
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'parchment', label: dict.reader.themeParchment },
                      { id: 'light', label: dict.reader.themeLight },
                      { id: 'dark', label: dict.reader.themeDark },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setReaderTheme(opt.id)}
                      className={`px-2 py-1.5 rounded-lg border text-[11px] font-semibold transition-colors ${
                        readerTheme === opt.id
                          ? 'border-primary bg-primary-soft text-primary-strong'
                          : 'border-border bg-background text-muted-foreground'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activePanel === 'toc' && (
            <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5 space-y-3 max-h-80 overflow-y-auto">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold text-foreground">{dict.reader.toc}</h2>
                <button
                  type="button"
                  onClick={() => setActivePanel('none')}
                  className="text-muted-foreground hover:text-foreground"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {volumes.length > 1 && (
                <div className="flex flex-wrap gap-1.5 pb-2 border-b border-border">
                  {volumes.map((vol) => (
                    <button
                      key={vol.id}
                      type="button"
                      onClick={() => router.push(`/read/${book.slug}/${vol.start_page}`)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                        vol.volume_number === page.volume_number
                          ? 'border-primary bg-primary-soft text-primary-strong'
                          : 'border-border bg-background text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {dict.reader.volume} {vol.volume_label || vol.volume_number}
                    </button>
                  ))}
                </div>
              )}

              {sections.length > 0 ? (
                <div className="space-y-1">
                  {sections.map((sec) => (
                    <Link
                      key={sec.id}
                      href={`/read/${book.slug}/${sec.start_page_number}`}
                      dir="rtl"
                      lang="ar"
                      className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl hover:bg-muted text-sm font-arabic text-foreground"
                    >
                      <span className="truncate">{sec.title_ar}</span>
                      <span className="text-xs text-muted-foreground shrink-0">
                        {sec.start_page_number}
                      </span>
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">{dict.reader.noToc}</p>
              )}
            </div>
          )}

          {activePanel === 'search' && (
            <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5 space-y-4">
              <form onSubmit={handleInBookSearch} className="flex items-center gap-2">
                <input
                  type="text"
                  value={bookQuery}
                  onChange={(e) => setBookQuery(e.target.value)}
                  placeholder={dict.reader.searchInBookPlaceholder}
                  className="flex-1 rounded-xl border border-border bg-background px-3.5 py-2 text-sm font-arabic text-foreground focus:outline-none focus:border-primary"
                />
                <button
                  type="submit"
                  disabled={bookSearchLoading}
                  className="px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  {bookSearchLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Search className="w-3.5 h-3.5" />
                  )}
                  <span>{dict.reader.searchBtn}</span>
                </button>
              </form>

              {bookSearchDone && !bookSearchLoading && (
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {bookHits.length === 0 ? (
                    <p className="text-xs text-muted-foreground">{dict.reader.noBookHits}</p>
                  ) : (
                    bookHits.map((hit) => (
                      <Link
                        key={hit.text_block_id}
                        href={hit.readerUrl}
                        className="block rounded-xl border border-border bg-background hover:border-primary p-3 space-y-1 transition-colors"
                      >
                        <div className="flex items-center justify-between text-[11px] text-primary-strong font-semibold">
                          <span>
                            {dict.reader.volume} {hit.volume_label || hit.volume_number} /{' '}
                            {dict.reader.page} {hit.printed_page_number ?? hit.page_number}
                          </span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </div>
                        <p dir="rtl" lang="ar" className="text-sm font-arabic text-foreground line-clamp-2">
                          {cleanShamelaPlainText(hit.original_text)}
                        </p>
                      </Link>
                    ))
                  )}
                </div>
              )}
            </div>
          )}

          {activePanel === 'note' && (
            <form
              onSubmit={handleSaveNote}
              className="rounded-2xl border border-border bg-surface p-4 sm:p-5 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold text-foreground">{dict.reader.addNote}</h2>
                <button
                  type="button"
                  onClick={() => setActivePanel('none')}
                  className="text-muted-foreground hover:text-foreground"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <input
                type="text"
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
                placeholder={dict.reader.noteTitlePlaceholder}
                required
                className="w-full rounded-xl border border-border bg-background px-3.5 py-2 text-sm text-foreground focus:outline-none focus:border-primary"
              />
              <textarea
                rows={3}
                value={noteContent}
                onChange={(e) => setNoteContent(e.target.value)}
                placeholder={dict.reader.noteBodyPlaceholder}
                required
                className="w-full rounded-xl border border-border bg-background px-3.5 py-2 text-sm text-foreground focus:outline-none focus:border-primary"
              />
              <div className="flex items-center justify-between gap-3">
                {noteMessage ? (
                  <span className="text-xs font-medium text-primary-strong">{noteMessage}</span>
                ) : (
                  <span />
                )}
                <button
                  type="submit"
                  disabled={noteSaving}
                  className="px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold"
                >
                  {noteSaving ? '...' : dict.reader.saveNote}
                </button>
              </div>
            </form>
          )}

          {readerMode === 'annotate' && (
            <div className="rounded-xl border border-primary/40 bg-primary-soft/60 px-4 py-2.5 text-xs text-foreground">
              {locale === 'ar'
                ? 'وضع التظليل والشرح نشط — انقر على أي فقرة لتظليلها أو إضافة تعليق شخصي دون تعديل النص الأصلي.'
                : 'Annotate Mode active — tap any passage to highlight it or attach a private note without altering the original text.'}
            </div>
          )}

          {/* Quick 3-Book Layer Switcher (All 3 on 1 page by default, or focus on any single book) */}
          {hasMultipleLayers && (
            <div
              dir="rtl"
              lang="ar"
              className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-border bg-surface p-2 text-xs font-arabic"
            >
              <button
                type="button"
                onClick={() => setLayerFilter('all')}
                className={`px-3 py-1.5 rounded-xl font-bold transition-colors ${
                  activeLayerFilter === 'all'
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'bg-background text-muted-foreground hover:text-foreground border border-border'
                }`}
              >
                {locale === 'ar'
                  ? `الكل (${availableLayers.length} كتب في صفحة واحدة)`
                  : `الكل (${availableLayers.length})`}
              </button>
              {availableLayers.map((layer) => (
                <button
                  key={layer.key}
                  type="button"
                  onClick={() => setLayerFilter(layer.key)}
                  className={`px-3 py-1.5 rounded-xl font-semibold transition-colors ${
                    activeLayerFilter === layer.key
                      ? 'bg-primary text-primary-foreground shadow-xs'
                      : 'bg-background text-muted-foreground hover:text-foreground border border-border'
                  }`}
                >
                  {layer.labelAr}
                </button>
              ))}
            </div>
          )}

          {/* Clean, Distraction-Free Classical 3-Book Layered Arabic Reading Canvas */}
          <article
            dir="rtl"
            lang="ar"
            style={{ fontSize: `${Math.round((fontSize * zoom) / 100)}px`, lineHeight }}
            className={`rounded-2xl px-3.5 py-4 sm:px-8 sm:py-8 transition-colors ${surfaceClass} ${fontClass}`}
          >
            {blocks.length === 0 ? (
              <p className="text-center text-sm font-sans text-muted-foreground py-12">
                {dict.reader.emptyPage}
              </p>
            ) : (
              <div className="space-y-4 sm:space-y-6">
                {/* LAYER 1: Main Book (تحفة المحتاج — المتن والشرح) */}
                {matnItems.length > 0 && (
                  <section className="space-y-3">
                    {hasMultipleLayers && (
                      <div className="flex items-center justify-between gap-2 border-b border-[#C5A15D]/40 pb-2">
                        <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#C5A15D]/15 px-2.5 py-1 text-[11px] sm:text-xs font-arabic font-bold text-primary-strong">
                          <span>١</span>
                          <span>•</span>
                          <span>{mainBookLabel}</span>
                        </span>
                      </div>
                    )}

                    <div className="space-y-3">
                      {matnItems.map(({ block, layer, itemKey }) => {
                        const hl = highlights[itemKey];
                        return (
                          <div
                            key={itemKey}
                            onClick={() => {
                              if (readerMode === 'annotate') toggleBlockHighlight(itemKey);
                            }}
                            className={`group relative rounded-xl px-2 py-1.5 transition-colors ${
                              hl ? HIGHLIGHT_STYLES[hl] : ''
                            } ${readerMode === 'annotate' ? 'cursor-pointer hover:ring-1 hover:ring-primary/50' : ''}`}
                          >
                            <div className="space-y-2.5">
                              {layer.segments.map((seg, sIdx) => {
                                const displayText = showHarakat
                                  ? seg.text
                                  : stripHarakatForDisplay(seg.text);
                                return seg.type === 'title' ? (
                                  <h3
                                    key={sIdx}
                                    className="font-bold text-primary-strong text-[1.08em] text-center py-1.5 px-3 rounded-lg bg-[#C5A15D]/10 border border-[#C5A15D]/25"
                                  >
                                    {displayText}
                                  </h3>
                                ) : (
                                  <p key={sIdx} className="text-justify whitespace-pre-line">
                                    {displayText}
                                  </p>
                                );
                              })}
                            </div>

                            <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity absolute -top-2 -left-1 flex items-center gap-1">
                              {readerMode === 'annotate' && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setAnnotatingBlockId(block.id);
                                    setNoteTitle(`${layer.labelAr} — ص ${pageDisplay}`);
                                    setActivePanel('note');
                                  }}
                                  title={dict.reader.addNote}
                                  className="p-1.5 rounded-lg bg-surface border border-border text-muted-foreground hover:text-primary-strong shadow-xs"
                                >
                                  <StickyNote className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void copyQuoteWithCitation(itemKey, layer.plainText, layer.labelAr);
                                }}
                                title={dict.reader.copyCitation}
                                className="p-1.5 rounded-lg bg-surface border border-border text-muted-foreground hover:text-primary-strong shadow-xs"
                              >
                                {copiedId === itemKey ? (
                                  <Check className="w-3.5 h-3.5 text-primary" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* LAYERS 2 & 3: Hashiyahs (حاشية الشرواني & حاشية ابن قاسم العبادي) */}
                {hashiyahItems.length > 0 && (
                  <section
                    className={`${
                      matnItems.length > 0 ? 'border-t-2 border-[#C5A15D]/45 pt-4 mt-3' : ''
                    }`}
                  >
                    <div
                      className={`grid gap-3 sm:gap-4 ${
                        distinctHashiyahKeys.length > 1 ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'
                      }`}
                    >
                      {hashiyahItems.map(({ block, layer, itemKey }) => {
                        const hl = highlights[itemKey];
                        const isFirstHashiyah = layer.key === 's0';
                        const frameStyle = isFirstHashiyah
                          ? 'bg-black/[0.025] dark:bg-white/[0.03] border-[#C5A15D]/40'
                          : 'bg-black/[0.045] dark:bg-white/[0.05] border-current/20';

                        return (
                          <div
                            key={itemKey}
                            onClick={() => {
                              if (readerMode === 'annotate') toggleBlockHighlight(itemKey);
                            }}
                            className={`group relative rounded-xl border p-3 sm:p-4 transition-colors ${frameStyle} ${
                              hl ? HIGHLIGHT_STYLES[hl] : ''
                            } ${readerMode === 'annotate' ? 'cursor-pointer hover:ring-1 hover:ring-primary/50' : ''}`}
                          >
                            {/* Distinct Hashiyah Header Badge */}
                            <div className="flex items-center justify-between gap-2 border-b border-current/15 pb-2 mb-2.5">
                              <span
                                className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-0.5 text-[11px] font-arabic font-bold ${
                                  isFirstHashiyah
                                    ? 'bg-[#C5A15D]/20 text-primary-strong'
                                    : 'bg-muted text-foreground'
                                }`}
                              >
                                <span>{isFirstHashiyah ? '٢' : '٣'}</span>
                                <span>•</span>
                                <span>{layer.labelAr}</span>
                              </span>

                              <div className="flex items-center gap-1">
                                {readerMode === 'annotate' && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setAnnotatingBlockId(block.id);
                                      setNoteTitle(`${layer.labelAr} — ص ${pageDisplay}`);
                                      setActivePanel('note');
                                    }}
                                    title={dict.reader.addNote}
                                    className="p-1 rounded-md bg-surface/80 border border-border text-muted-foreground hover:text-primary-strong"
                                  >
                                    <StickyNote className="w-3 h-3" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void copyQuoteWithCitation(itemKey, layer.plainText, layer.labelAr);
                                  }}
                                  title={dict.reader.copyCitation}
                                  className="p-1 rounded-md bg-surface/80 border border-border text-muted-foreground hover:text-primary-strong"
                                >
                                  {copiedId === itemKey ? (
                                    <Check className="w-3 h-3 text-primary" />
                                  ) : (
                                    <Copy className="w-3 h-3" />
                                  )}
                                </button>
                              </div>
                            </div>

                            {/* Compact Hashiyah Text (fits cleanly on 1 mobile/desktop page; scales with font slider) */}
                            <div
                              style={{ lineHeight: Math.max(1.55, Number((lineHeight - 0.25).toFixed(2))) }}
                              className="space-y-2 text-[0.78em] sm:text-[0.84em] opacity-95"
                            >
                              {layer.segments.map((seg, sIdx) => {
                                const displayText = showHarakat
                                  ? seg.text
                                  : stripHarakatForDisplay(seg.text);
                                return seg.type === 'title' ? (
                                  <h4
                                    key={sIdx}
                                    className="font-bold text-primary-strong text-[1.05em] py-1"
                                  >
                                    {displayText}
                                  </h4>
                                ) : (
                                  <p key={sIdx} className="text-justify whitespace-pre-line">
                                    {displayText}
                                  </p>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}
              </div>
            )}
          </article>

          {/* Bottom Page Navigation Bar */}
          <div className="flex items-center justify-between gap-4 pt-2">
            {prevPageNumber ? (
              <Link
                href={`/read/${book.slug}/${prevPageNumber}`}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-border bg-surface hover:border-primary text-xs font-semibold text-foreground transition-colors"
              >
                <ChevronLeft className="w-4 h-4 rtl:rotate-180" />
                <span>{dict.reader.prevPage}</span>
              </Link>
            ) : (
              <span />
            )}

            <span className="text-xs font-mono text-muted-foreground">
              {dict.reader.volume} {volDisplay} • {dict.reader.page} {pageDisplay}
            </span>

            {nextPageNumber ? (
              <Link
                href={`/read/${book.slug}/${nextPageNumber}`}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold transition-colors"
              >
                <span>{dict.reader.nextPage}</span>
                <ChevronRight className="w-4 h-4 rtl:rotate-180" />
              </Link>
            ) : (
              <span />
            )}
          </div>
        </>
      )}
    </div>
  );
}
