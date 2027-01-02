'use client';

import dynamic from 'next/dynamic';
import { LayerSeparator, type ReaderStyle } from './LayerSeparator';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ChevronDown,
  Bookmark,
  Copy,
  Check,
  List,
  Search,
  Sparkles,
  X,
  Loader2,
  ArrowUpRight,
  BookOpen,
  ZoomIn,
  ZoomOut,
  Info,
  User,
  SlidersHorizontal,
  Heart,
  Share2,
  RotateCcw,
  Flag,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
const TextReportModal = dynamic(
  () => import('@/components/reader/TextReportModal').then((m) => m.TextReportModal),
  { ssr: false }
);
import { prepareArabicReaderText } from '@/lib/arabic/normalize';
import {
  parseShamelaPage,
  cleanShamelaPlainText,
  type ParsedBookLayer,
} from '@/lib/arabic/shamelaMarkup';
import { BOOKS_WITH_PRINTED_LINES, joinPrintedLines } from '@/lib/arabic/printedLines';
import {
  BRACKET_MATN_BOOKS,
  DEFAULT_TYPE,
  LINE_HEIGHT,
  isReaderFont,
  parseReaderFonts,
  sheetFontSize,
  type ReaderFont,
  type ReaderFonts,
  type StyleType,
  type TypeByStyle,
} from '@/lib/reader/typography';
import { countLetters, groupScreens, startsKitab } from '@/lib/arabic/screenGroups';
import { MATN_SHARH_BOOKS, splitMatnSharh } from '@/lib/arabic/matnSharh';
import {
  saveBookmarkAction,
  saveAnnotationAction,
  getBookAnnotationsAction,
  getFavoriteBooksAction,
  toggleFavoriteBookAction,
} from '@/lib/library/actions';
import { useUI } from '@/components/layout/UIProvider';
import { useTabState } from '@/components/layout/TabStateProvider';
import { recordRecentBook } from '@/components/home/RecentBooksSection';
import { GoldGlassModal } from '@/components/ui/GoldGlassModal';
import { GoldGlassDropdown } from '@/components/ui/GoldGlassDropdown';
import { pick } from '@/lib/i18n/locale';
import { translateMessage } from '@/lib/i18n/messages';
import { madhhabNameAr } from '@/lib/i18n/categoryNames';

export interface ReaderBlock {
  id: string;
  block_position: number;
  original_text: string;
  block_type: string;
}

export interface ReaderPageData {
  id: string;
  volume_id: string;
  volume_number: number;
  volume_label: string | null;
  page_number: number;
  printed_page_number: number | null;
}

export interface ReaderVolume {
  id: string;
  volume_number: number;
  volume_label: string | null;
  title_ar: string;
  start_page: number;
  end_page: number;
  compressed_bytes?: number | null;
  total_pages?: number | null;
}

export interface ReaderSection {
  id: string;
  volume_id?: string | null;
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

type PageDisplayMode = 'single' | 'scrollable';
interface TurathiReaderProps {
  book: {
    id: string;
    slug: string;
    title_ar: string;
    title_en: string;
    madhhab: string;
    subject: string;
    original_source: string;
    total_volumes: number;
    description_ar: string;
    description_en: string;
    category_name_ar: string;
    category_name_en: string;
    author_name_ar: string;
    author_name_en: string;
    author_kunya_ar: string;
    author_laqab_ar: string;
    author_death_hijri: number | null;
    author_death_gregorian: number | null;
    author_madhhab: string;
    author_biography_ar: string;
    author_biography_en: string;
    edition_id: string;
    edition_name_ar: string;
    edition_name_en: string;
    publisher_ar: string;
    publisher_en: string;
    investigator_ar: string;
    edition_number: string;
    publication_year_hijri: number | null;
    publication_year_gregorian: number | null;
    shorts?: Record<string, string>;
  };
  page: ReaderPageData;
  blocks: ReaderBlock[];
  initialExtraPages?: Array<{ page: ReaderPageData; blocks: ReaderBlock[] }>;
  volumes: ReaderVolume[];
  sections: ReaderSection[];
  prevPageNumber: number | null;
  nextPageNumber: number | null;
  userId: string | null;
  initialPrefs: {
    fontFamily: 'amiri' | 'scheherazade' | 'naskh';
    fontSize: number;
    lineHeight: number;
    showHarakat: boolean;
    readerTheme: 'light' | 'parchment' | 'dark';
    zoom?: number;
    pageMode?: 'single' | 'scrollable';
    readerFonts?: ReaderFonts;
  };
}

const SELECTION_COLORS = [
  { id: 'yellow', label: { en: 'Yellow', ml: 'മഞ്ഞ', ar: 'أصفر' }, hex: '#FDE047' },
  { id: 'red', label: { en: 'Red', ml: 'ചുവപ്പ്', ar: 'أحمر' }, hex: '#FDA4AF' },
  { id: 'blue', label: { en: 'Blue', ml: 'നീല', ar: 'أزرق' }, hex: '#93C5FD' },
  { id: 'green', label: { en: 'Green', ml: 'പച്ച', ar: 'أخضر' }, hex: '#86EFAC' },
  { id: 'orange', label: { en: 'Orange', ml: 'ഓറഞ്ച്', ar: 'برتقالي' }, hex: '#FDBA74' },
] as const;

interface PhraseHighlight {
  id: string;
  text: string;
  hex: string;
}

const READER_DIACRITIC_CLASS = '[\\u064B-\\u065F\\u0670\\u06D6-\\u06ED\\u0640]*';

function readerCharToPattern(ch: string): string {
  if ('اأإآٱ'.includes(ch)) return `[اأإآٱ]${READER_DIACRITIC_CLASS}`;
  if ('ةه'.includes(ch)) return `[ةه]${READER_DIACRITIC_CLASS}`;
  if ('ىي'.includes(ch)) return `[ىي]${READER_DIACRITIC_CLASS}`;
  if ('ؤو'.includes(ch)) return `[ؤو]${READER_DIACRITIC_CLASS}`;
  if ('ئ'.includes(ch)) return `[ئىي]${READER_DIACRITIC_CLASS}`;
  const escaped = ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return `${escaped}${READER_DIACRITIC_CLASS}`;
}

function buildReaderArabicRegex(
  term: string,
  matchMode: 'keyword' | 'phrase',
  allowStemPrefix = true
): RegExp | null {
  const normalized = term
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .trim();
  if (normalized.length < 2) return null;
  const words = normalized.split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;

  const wordPatterns = words.map((w) => {
    const cleanW = w.replace(/^[اأإآٱ]ل/, '');
    if (allowStemPrefix && matchMode === 'keyword' && w.startsWith('ال') && cleanW.length >= 2) {
      const alPat = Array.from('ال').map(readerCharToPattern).join('');
      const stemPat = Array.from(cleanW).map(readerCharToPattern).join('');
      return `(?:${alPat})?${stemPat}`;
    }
    return Array.from(w).map(readerCharToPattern).join('');
  });

  const pattern =
    matchMode === 'phrase' || wordPatterns.length === 1
      ? wordPatterns.join(`(?:\\s|${READER_DIACRITIC_CLASS})+`)
      : wordPatterns.join('|');

  try {
    return new RegExp(`(${pattern})`, 'gi');
  } catch {
    return null;
  }
}

function renderReaderHighlightedText(
  displayText: string,
  phraseHighlights: PhraseHighlight[],
  jumpQuery: string,
  jumpMode: 'keyword' | 'phrase'
): React.ReactNode {
  if (phraseHighlights.length === 0 && !jumpQuery) return displayText;

  type Segment = { text: string; bg?: string; isJump?: boolean };
  let segments: Segment[] = [{ text: displayText }];

  for (const ph of phraseHighlights) {
    const regex = buildReaderArabicRegex(ph.text, 'phrase', false);
    if (!regex) continue;
    const next: Segment[] = [];
    for (const seg of segments) {
      if (seg.bg) {
        next.push(seg);
        continue;
      }
      const parts = seg.text.split(regex);
      parts.forEach((p, i) => {
        if (!p) return;
        next.push(i % 2 === 1 ? { text: p, bg: ph.hex } : { text: p });
      });
    }
    segments = next;
  }

  if (jumpQuery) {
    const jRegex = buildReaderArabicRegex(jumpQuery, jumpMode, true);
    if (jRegex) {
      const next: Segment[] = [];
      for (const seg of segments) {
        if (seg.bg) {
          next.push(seg);
          continue;
        }
        const parts = seg.text.split(jRegex);
        parts.forEach((p, i) => {
          if (!p) return;
          next.push(
            i % 2 === 1 ? { text: p, bg: 'transparent', isJump: true } : { text: p }
          );
        });
      }
      segments = next;
    }
  }

  if (segments.length === 1 && !segments[0].bg) return displayText;

  return segments.map((seg, i) =>
    seg.bg ? (
      <mark
        key={i}
        data-jump-match={seg.isJump ? 'true' : undefined}
        style={
          seg.isJump
            ? { backgroundColor: 'transparent', color: '#DC2626' }
            : { backgroundColor: seg.bg, color: '#171717' }
        }
        className={seg.isJump ? '' : 'rounded px-0.5'}
      >
        {seg.text}
      </mark>
    ) : (
      <React.Fragment key={i}>{seg.text}</React.Fragment>
    )
  );
}

type LayeredBlockItem = {
  block: ReaderBlock;
  layer: ParsedBookLayer;
  itemKey: string;
};

type CoalescedPageEntry = {
  page: ReaderPageData;
  blocks: ReaderBlock[];
  coveredPageNumbers: number[];
  layeredItems: LayeredBlockItem[];
};

// Book style draws each page as a sheet of paper: same shape and line breaks on every screen
function SheetFrame({
  title,
  font,
  volume,
  pageNumber,
  children,
}: {
  title: string | null;
  font: number;
  volume: string;
  pageNumber: number;
  children: React.ReactNode;
}) {
  if (title === null) return <>{children}</>;
  return (
    <div className="reader-sheet-box">
      <div className="reader-sheet" style={{ '--sheet-font': font } as React.CSSProperties}>
        <div className="reader-sheet-head" dir="rtl">
          <span className="truncate">{title}</span>
          <span className="reader-sheet-number">
            ج <bdi>{volume}</bdi> ، ص <bdi>{pageNumber}</bdi>
          </span>
        </div>
        {children}
      </div>
    </div>
  );
}

// Flip mode: how many pages on each side of the current one have their text drawn
const NEAR_SLIDES = 2;

interface ReaderSlideProps {
  entry: CoalescedPageEntry;
  isFirst: boolean;
  isLast: boolean;
  isNear: boolean;
  pageMode: PageDisplayMode;
  readerStyle: ReaderStyle;
  showHarakat: boolean;
  activeLayerFilter: string;
  phraseHighlights: PhraseHighlight[];
  jumpHighlightQuery: string;
  jumpHighlightMode: 'keyword' | 'phrase';
  locale: Parameters<typeof pick>[0];
  emptyText: string;
  /** The book marks matn and commentary with «ص» / «ش» (lib/arabic/matnSharh.ts) */
  matnSharh: boolean;
  /** Book style: the running head of the printed sheet; null in digital style */
  sheetTitle: string | null;
  sheetFont: number;
  /** Book style of a book whose brackets hold the matn (lib/reader/typography.ts) */
  boldMatn: boolean;
}

const BRACKETED = /(\([^()]{2,}\))/;
const BRACKETED_QAWLUH = /(\([\s\u064B-\u065F]*ق[\u064B-\u065F]*و[\u064B-\u065F]*ل[^()]*\))/;

function sameSlide(a: ReaderSlideProps, b: ReaderSlideProps): boolean {
  return (Object.keys(b) as Array<keyof ReaderSlideProps>).every((key) => {
    if (key !== 'entry') return a[key] === b[key];
    // Entries are rebuilt whenever more pages load; the same page with the same text need not redraw
    return (
      a.entry.page === b.entry.page &&
      a.entry.blocks.length === b.entry.blocks.length &&
      a.entry.blocks.every((block, i) => block === b.entry.blocks[i]) &&
      a.entry.coveredPageNumbers.join() === b.entry.coveredPageNumbers.join()
    );
  });
}

const ReaderSlide = React.memo(function ReaderSlide({
  entry,
  isFirst,
  isLast,
  isNear,
  pageMode,
  readerStyle,
  showHarakat,
  activeLayerFilter,
  phraseHighlights,
  jumpHighlightQuery,
  jumpHighlightMode,
  locale,
  emptyText,
  matnSharh,
  sheetTitle,
  sheetFont,
  boldMatn,
}: ReaderSlideProps) {
  const renderText = (text: string, brackets?: RegExp) => {
    const marked = renderReaderHighlightedText(text, phraseHighlights, jumpHighlightQuery, jumpHighlightMode);
    // A highlight may cross a bracket, so highlighted text is left as it is
    if (!boldMatn || !brackets || typeof marked !== 'string') return marked;
    return marked.split(brackets).map((part, i) =>
      i % 2 === 1 ? <b key={i}>{part}</b> : <React.Fragment key={i}>{part}</React.Fragment>
    );
  };
  const entryItems = entry.layeredItems;
  const matnItems = entryItems.filter(
    (item) =>
      !item.layer.isHashiyah &&
      (activeLayerFilter === 'all' || activeLayerFilter === 'matn')
  );
  const hashiyahItems = entryItems.filter(
    (item) =>
      item.layer.isHashiyah &&
      (activeLayerFilter === 'all' || activeLayerFilter === item.layer.key)
  );
  const hashiyahKeys = Array.from(new Set(hashiyahItems.map((h) => h.layer.key)));
  // Read over the whole slide, so a matn carries on across joined records
  const textSegments = matnSharh
    ? matnItems.flatMap((item) => item.layer.segments.filter((seg) => seg.type === 'text'))
    : [];
  const split = matnSharh ? splitMatnSharh(textSegments.map((seg) => seg.text)) : null;
  const matnParts = new Map(split?.map((parts, i) => [textSegments[i], parts]));
  const entryPageNum =
    entry.page.printed_page_number ?? entry.page.page_number;
  const entryVolDisplay =
    entry.page.volume_label || String(entry.page.volume_number);

  const body =
    entry.blocks.length === 0 ? (
      <p className="text-center text-sm font-sans text-muted-foreground py-12">{emptyText}</p>
    ) : null;

  return (
    <div
      data-page-num={entry.page.page_number}
      data-covered-pages={entry.coveredPageNumbers.join(',')}
      className={
        pageMode === 'single'
          ? 'w-full shrink-0 snap-start snap-always overflow-y-auto h-full [scrollbar-width:none] [&::-webkit-scrollbar]:hidden px-2 sm:px-4 pt-2 pb-4'
          : '[content-visibility:auto] [contain-intrinsic-size:auto_160px]'
      }
    >
      {pageMode === 'scrollable' && !isFirst && sheetTitle === null && (
        /* Design #1 + Clean White Gap Band Between Pages */
        <div
          dir="rtl"
          className="my-10 -mx-2 sm:-mx-4 py-3.5 px-4 bg-white/90 rdark:bg-[#222222]/90 border-y border-[#E8D5A5]/50 rdark:border-border flex items-center gap-3 select-none"
          aria-label={pick(locale, `Page ${entryPageNum}`, `പേജ് ${entryPageNum}`, `صفحة ${entryPageNum}`)}
        >
          <span className="h-px flex-1 bg-[#C49A3A]/40" />
          <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full border border-[#C49A3A]/45 bg-[#FBF6EA] rdark:bg-[#2A2316] text-[11px] font-arabic font-bold text-primary-strong shadow-2xs shrink-0">
            <span>
              ج <bdi>{entryVolDisplay}</bdi>
            </span>
            <span className="opacity-50">•</span>
            <span>
              صفحة <bdi>{entryPageNum}</bdi>
            </span>
          </span>
          <span className="h-px flex-1 bg-[#C49A3A]/40" />
        </div>
      )}

      {!isNear ? null : (
        <SheetFrame
          title={sheetTitle}
          font={sheetFont}
          volume={entryVolDisplay}
          pageNumber={entryPageNum}
        >
          {body ?? (
        <div className="space-y-4">
          {/* LAYER 1: Main Text (المتن) — Clean Unified Page Card (No Top Pill) */}
          {matnItems.length > 0 && (
            <section className="space-y-[0.6em]">
              {matnItems.map(({ block, layer, itemKey }) => {
                return (
                  <div
                    key={itemKey}
                    className="group relative rounded-xl px-1 py-0.5"
                  >
                    <div className="space-y-[0.6em]">
                      {layer.segments.map((seg, sIdx) => {
                        const parts = matnParts.get(seg);
                        if (parts) {
                          return parts.map((part, pIdx) => (
                            <p
                              key={`${sIdx}-${pIdx}`}
                              className={
                                part.isMatn
                                  ? 'reader-matn font-bold text-primary-strong text-justify whitespace-pre-line'
                                  : 'text-justify whitespace-pre-line'
                              }
                            >
                              {renderReaderHighlightedText(
                                prepareArabicReaderText(part.text, showHarakat),
                                phraseHighlights,
                                jumpHighlightQuery,
                                jumpHighlightMode
                              )}
                            </p>
                          ));
                        }
                        const displayText = prepareArabicReaderText(
                          seg.text,
                          showHarakat
                        );
                        return seg.type === 'title' ? (
                          <div
                            key={sIdx}
                            className="flex items-center justify-center my-3"
                          >
                            <h3 className="font-bold text-primary-strong text-center px-2 leading-snug max-w-[85%]">
                              {renderReaderHighlightedText(
                                displayText,
                                phraseHighlights,
                                jumpHighlightQuery,
                                jumpHighlightMode
                              )}
                            </h3>
                          </div>
                        ) : (
                          <p
                            key={sIdx}
                            className="text-justify whitespace-pre-line"
                          >
                            {renderText(displayText, BRACKETED)}
                          </p>
                        );
                      })}
                    </div>

                  </div>
                );
              })}
            </section>
          )}

          {/* LAYERS 2 & 3+: Unified Nihayah-Style Commentaries (الحواشي) — No Side Color, Centered Gold Title */}
          {hashiyahItems.length > 0 && (
            <section
              className={`reader-hashiyah space-y-[0.6em] ${matnItems.length > 0 ? 'pt-3' : ''}`}
            >
              {hashiyahItems.map(({ block, layer, itemKey }, hIdx) => {
                const prevLayerKey =
                  hIdx > 0 ? hashiyahItems[hIdx - 1].layer.key : null;
                const showLayerHeading =
                  hIdx === 0 || prevLayerKey !== layer.key;
                const cleanHeading = layer.labelAr.replace(/^\[|\]$/g, '').trim();
                // Many books open the Hashiyah text with its own bracketed name, e.g. "[مغني المحتاج]".
                // That name becomes the label of the single separator instead of a second heading.
                const leadSeg = layer.segments[0];
                const leadIsName =
                  showLayerHeading &&
                  !layer.hasExplicitLabel &&
                  leadSeg?.type === 'title' &&
                  /^\[[^\]]{2,70}\]$/.test(leadSeg.text.trim());
                const segmentsToRender = leadIsName
                  ? layer.segments.slice(1)
                  : layer.segments;

                return (
                  <div
                    key={itemKey}
                    className="group relative rounded-xl px-1 py-0.5"
                  >
                    {showLayerHeading && (
                      <LayerSeparator
                        readerStyle={readerStyle}
                        label={
                          layer.hasExplicitLabel
                            ? cleanHeading
                            : leadIsName
                              ? leadSeg.text.replace(/^\[|\]$/g, '').trim()
                              : hashiyahKeys.length > 1
                                ? `الحاشية ${hashiyahKeys.indexOf(layer.key) + 1}`
                                : 'الحاشية'
                        }
                      />
                    )}

                    <div className="space-y-[0.6em]">
                      {segmentsToRender.map((seg, sIdx) => {
                        const displayText = prepareArabicReaderText(
                          seg.text,
                          showHarakat
                        );
                        return seg.type === 'title' ? (
                          <div
                            key={sIdx}
                            className="flex items-center justify-center my-3"
                          >
                            <h4 className="font-bold text-primary-strong text-center px-2 leading-snug max-w-[85%]">
                              {renderReaderHighlightedText(
                                displayText,
                                phraseHighlights,
                                jumpHighlightQuery,
                                jumpHighlightMode
                              )}
                            </h4>
                          </div>
                        ) : (
                          <p
                            key={sIdx}
                            className="text-justify whitespace-pre-line"
                          >
                            {renderText(displayText, BRACKETED_QAWLUH)}
                          </p>
                        );
                      })}
                    </div>

                  </div>
                );
              })}
            </section>
          )}
        </div>
          )}
        </SheetFrame>
      )}

      {/* Modern Centered Pill Page Footer for Single/Last Page */}
      {pageMode === 'scrollable' && isLast && sheetTitle === null && (
        <div
          dir="rtl"
          className="mt-7 flex items-center gap-3 select-none"
        >
          <span className="h-px flex-1 bg-[#C49A3A]/30" />
          <span className="px-3 py-0.5 rounded-full border border-[#C49A3A]/35 bg-[#FBF6EA] rdark:bg-[#2A2316] text-[11px] font-arabic font-semibold text-primary-strong">
            نهاية صفحة <bdi>{entryPageNum}</bdi>
          </span>
          <span className="h-px flex-1 bg-[#C49A3A]/30" />
        </div>
      )}
    </div>
  );
}, sameSlide);

// One shared array: a new `[]` on every render would re-run the page-sync effect forever.
const NO_EXTRA_PAGES: NonNullable<TurathiReaderProps['initialExtraPages']> = [];

export function TurathiReader({
  book,
  page,
  blocks,
  initialExtraPages = NO_EXTRA_PAGES,
  volumes,
  sections,
  prevPageNumber,
  nextPageNumber,
  userId,
  initialPrefs,
}: TurathiReaderProps) {
  const router = useRouter();
  const { dict, locale, sidebarExpanded, theme: appTheme } = useUI();
  const { setTabRoute } = useTabState();

  // Core Reader State
  // Default = horizontal flip; the reader's own choice is restored from localStorage below
  const [pageMode, setPageMode] = useState<PageDisplayMode>('single');
  const [layerFilter, setLayerFilter] = useState<string>('all');
  const [showHarakat, setShowHarakat] = useState<boolean>(true);
  // Text settings are kept per style (digital | book). Default = Scheherazade New, heavier text on.
  const [typeByStyle, setTypeByStyle] = useState<TypeByStyle>({ digital: DEFAULT_TYPE, book: DEFAULT_TYPE });
  const [readerStyle, setReaderStyle] = useState<ReaderStyle>('digital');
  const fontsChangedRef = useRef(false);
  const fontsAtRef = useRef(0);
  const sheetAutoFont = useMemo(() => sheetFontSize(volumes), [volumes]);
  const { fontFamily, heavy: heavierText, fontSize: customFontSize, lineHeight: customLineHeight } =
    typeByStyle[readerStyle];
  const changeType = (patch: Partial<StyleType>) => {
    if (patch.fontFamily !== undefined || patch.heavy !== undefined) fontsChangedRef.current = true;
    setTypeByStyle((prev) => ({ ...prev, [readerStyle]: { ...prev[readerStyle], ...patch } }));
  };
  const minFontSize = 12;
  const maxFontSize = 36;
  const defaultFontSize = readerStyle === 'book' ? sheetAutoFont : 17;
  const activeFontSize = Math.min(
    maxFontSize,
    Math.max(minFontSize, customFontSize ?? defaultFontSize)
  );
  const lineHeightRange = LINE_HEIGHT[readerStyle];
  const activeLineHeight = customLineHeight ?? lineHeightRange.def;
  // Reader look = style (digital | book) x tone (light | dark | auto = follow the app theme)
  const [readerTone, setReaderTone] = useState<'auto' | 'light' | 'dark'>('auto');
  const [appIsDark, setAppIsDark] = useState(false);
  // Starts hidden so the text begins at the very top; a tap on the text toggles the bars; scrolling (scrollable mode) or a left/right page swipe (flip mode) only tucks them away, never brings them back
  const [chromeHidden, setChromeHidden] = useState(true);
  const [goToPageInput, setGoToPageInput] = useState<string>(String(page.page_number));
  const [goToPageError, setGoToPageError] = useState<string | null>(null);
  const prefsHydratedRef = useRef(false);

  const maxBookPage = Math.max(
    page.page_number,
    ...volumes.map((v) => v.end_page || 0),
    ...sections.map((s) => s.start_page_number || 0),
    1
  );

  // Drawers & Modals
  const [leftDrawerOpen, setLeftDrawerOpen] = useState(false);
  const [rightIndexOpen, setRightIndexOpen] = useState(false);
  const [subHeaderOpen, setSubHeaderOpen] = useState(false);
  const [selectedIndexVol, setSelectedIndexVol] = useState<number>(page.volume_number);
  const [activeModal, setActiveModal] = useState<
    'none' | 'search' | 'ai' | 'note' | 'about_book' | 'about_author'
  >('none');

  // Action feedback
  const searchParams = useSearchParams();
  const isFromSaved = searchParams.get('from') === 'saved';
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [bookmarked, setBookmarked] = useState(false);
  const [isFavorited, setIsFavorited] = useState(false);
  const shouldScrollIndexOnceRef = useRef(Boolean(searchParams.get('q')));

  // Selection highlights & jump highlight state
  const [phraseHighlights, setPhraseHighlights] = useState<PhraseHighlight[]>([]);
  const [selectionPopover, setSelectionPopover] = useState<{
    text: string;
    top: number;
    left: number;
    pageNum: number | null;
  } | null>(null);
  // "Report text error": draft being edited in the modal + mobile tap-a-line chip
  const [reportDraft, setReportDraft] = useState<{
    text: string;
    pageNum: number | null;
  } | null>(null);
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [jumpHighlightQuery, setJumpHighlightQuery] = useState<string>(
    () => searchParams.get('q') || ''
  );
  const jumpHighlightMode: 'keyword' | 'phrase' =
    searchParams.get('m') === 'phrase' ? 'phrase' : 'keyword';
  const [annotateToast, setAnnotateToast] = useState<string | null>(null);

  // In-book Search state
  const [bookQuery, setBookQuery] = useState('');
  const [bookSearchLoading, setBookSearchLoading] = useState(false);
  const [bookHits, setBookHits] = useState<InBookHit[]>([]);
  const [bookSearchDone, setBookSearchDone] = useState(false);

  // AI Search state (scoped to this book)
  const [aiQuery, setAiQuery] = useState('');

  // Scrollable Mode lazy-loaded pages (pre-hydrated with initialExtraPages from SSR)
  const [loadedPages, setLoadedPages] = useState<
    Array<{ page: ReaderPageData; blocks: ReaderBlock[] }>
  >(() => [{ page, blocks }, ...initialExtraPages]);
  const [hasMoreScroll, setHasMoreScroll] = useState(
    initialExtraPages.length > 0 ? initialExtraPages.length >= 2 : Boolean(nextPageNumber)
  );
  const [loadingMoreScroll, setLoadingMoreScroll] = useState(false);
  // After a failed load the automatic loading pauses; the button keeps working
  const scrollFailuresRef = useRef(0);
  const scrollBlockedRef = useRef(false);
  const [scrollRetryTick, setScrollRetryTick] = useState(0);
  const scrollSentinelRef = useRef<HTMLDivElement | null>(null);

  // Horizontal RTL Swipe Mode state (caches prev 2 + next 6 pages for zero-lag flipping)
  const [horizontalPages, setHorizontalPages] = useState<
    Array<{ page: ReaderPageData; blocks: ReaderBlock[] }>
  >(() => [{ page, blocks }, ...initialExtraPages]);
  const [activeHorizPageNum, setActiveHorizPageNum] = useState<number>(page.page_number);
  const horizontalCarouselRef = useRef<HTMLDivElement | null>(null);
  const horizFetchingRef = useRef<Set<string>>(new Set());
  const horizScrollRafRef = useRef<number | null>(null);
  const horizSettleTimerRef = useRef<number | null>(null);
  const horizScrollingRef = useRef(false);
  const horizIdleWaitersRef = useRef<Array<() => void>>([]);
  const horizUrlPageRef = useRef(page.page_number);
  const horizFailuresRef = useRef<Map<string, number>>(new Map());
  const [horizRetryTick, setHorizRetryTick] = useState(0);
  const [horizEndReached, setHorizEndReached] = useState(false);
  // Where the page on screen sat just before the loaded pages changed
  const keepViewRef = useRef<{ pageNum: number; offset: number } | null>(null);

  const volDisplay = page.volume_label || String(page.volume_number);
  const pageDisplay = page.printed_page_number ?? page.page_number;
  const prefsStorageKey = `funun_reader_prefs_v2_${userId ?? 'guest'}`;

  // Hydrate reader preferences on mount (SSR-safe, no hydration mismatch)
  useEffect(() => {
    try {
      const raw = localStorage.getItem(prefsStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<{
          customFontSize: number | null;
          customLineHeight: number | null;
          fontFamily: 'amiri' | 'markazi' | 'lateef' | 'scheherazade' | 'naskh';
          heavyText: boolean;
          byStyle: Partial<TypeByStyle>;
          fontsAt: number;
          prefsVersion: number;
          showHarakat: boolean;
          readerTheme: 'white' | 'cream' | 'dark' | 'light' | 'parchment';
          readerStyle: 'digital' | 'book';
          readerTone: 'auto' | 'light' | 'dark';
          pageMode: 'single' | 'scrollable';
        }>;
        // Reading mode is restored only from saves made since flip became the default (prefsVersion 3)
        if (
          (parsed.prefsVersion ?? 0) >= 3 &&
          (parsed.pageMode === 'single' || parsed.pageMode === 'scrollable')
        ) {
          setPageMode(parsed.pageMode);
        }
        const saved = { digital: { ...DEFAULT_TYPE }, book: { ...DEFAULT_TYPE } };
        const version = parsed.prefsVersion ?? 0;
        for (const style of ['digital', 'book'] as const) {
          // Before version 4 there was one setting for both; its size and spacing were made for digital
          const from = version >= 4 ? parsed.byStyle?.[style] : parsed;
          if (!from) continue;
          const size = version >= 4 ? parsed.byStyle?.[style]?.fontSize : parsed.customFontSize;
          const spacing = version >= 4 ? parsed.byStyle?.[style]?.lineHeight : parsed.customLineHeight;
          const heavy = version >= 4 ? parsed.byStyle?.[style]?.heavy : parsed.heavyText;
          if (version >= 2 && isReaderFont(from.fontFamily)) saved[style].fontFamily = from.fontFamily;
          if (version >= 2 && typeof heavy === 'boolean') saved[style].heavy = heavy;
          if (version < 4 && style === 'book') continue;
          if (typeof size === 'number' && size >= 12 && size <= 36) saved[style].fontSize = size;
          const range = LINE_HEIGHT[style];
          if (typeof spacing === 'number' && spacing >= range.min && spacing <= range.max) {
            saved[style].lineHeight = Number(spacing.toFixed(1));
          }
        }
        fontsAtRef.current = parsed.fontsAt ?? 0;
        setTypeByStyle(saved);
        if (typeof parsed.showHarakat === 'boolean') {
          setShowHarakat(parsed.showHarakat);
        }
        if (parsed.readerStyle === 'digital' || parsed.readerStyle === 'book') {
          setReaderStyle(parsed.readerStyle);
        }
        if (
          parsed.readerTone === 'auto' ||
          parsed.readerTone === 'light' ||
          parsed.readerTone === 'dark'
        ) {
          setReaderTone(parsed.readerTone);
        } else if (parsed.readerTheme === 'dark') {
          // Old 3-way background setting: only "dark" maps to an explicit tone
          setReaderTone('dark');
        }
      }
    } catch {
      // Ignore storage errors
    } finally {
      // The account's fonts win when they were chosen after this device's
      const account = parseReaderFonts(initialPrefs.readerFonts);
      if (account && account.at > fontsAtRef.current) {
        fontsAtRef.current = account.at;
        setTypeByStyle((prev) => ({
          digital: { ...prev.digital, ...account.digital },
          book: { ...prev.book, ...account.book },
        }));
      }
      prefsHydratedRef.current = true;
    }
    // initialPrefs is read once with the device's own settings
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefsStorageKey]);

  // A font the reader chose goes to the account too, so other devices get it (before the save below)
  useEffect(() => {
    if (!prefsHydratedRef.current || !fontsChangedRef.current) return;
    fontsChangedRef.current = false;
    fontsAtRef.current = Date.now();
    if (!userId) return;
    const pickFont = ({ fontFamily: family, heavy }: StyleType) => ({ fontFamily: family, heavy });
    void fetch('/api/v1/auth/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        readerFonts: {
          digital: pickFont(typeByStyle.digital),
          book: pickFont(typeByStyle.book),
          at: fontsAtRef.current,
        },
      }),
      keepalive: true,
    }).catch(() => {});
  }, [typeByStyle, userId]);

  // Auto-save reader settings to localStorage
  useEffect(() => {
    if (!prefsHydratedRef.current) return;

    const payload = {
      byStyle: typeByStyle,
      fontsAt: fontsAtRef.current,
      prefsVersion: 4,
      showHarakat,
      readerStyle,
      readerTone,
      pageMode,
    };
    try {
      localStorage.setItem(prefsStorageKey, JSON.stringify(payload));
    } catch {
      // Ignore storage errors
    }
  }, [typeByStyle, showHarakat, readerStyle, readerTone, pageMode, prefsStorageKey]);

  // Follow the app theme when the reader tone is "auto"
  useEffect(() => {
    setAppIsDark(document.documentElement.classList.contains('dark'));
  }, [appTheme]);

  // ---- Auto-hide header / sub-header / bottom bars while reading --------------------------------
  // CSS in globals.css reads html[data-reader-chrome]; nothing here changes layout (transform only).
  // The text never moves: the bars only slide over it. Layout is fixed by CSS whenever the reader is open.
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.readerChrome = chromeHidden ? 'hidden' : 'visible';
    root.dataset.readerMode = pageMode;
  }, [chromeHidden, pageMode]);

  useEffect(() => {
    return () => {
      delete document.documentElement.dataset.readerChrome;
      delete document.documentElement.dataset.readerMode;
    };
  }, []);

  useEffect(() => {
    if (leftDrawerOpen || rightIndexOpen || activeModal !== 'none') setChromeHidden(false);
  }, [leftDrawerOpen, rightIndexOpen, activeModal]);

  // Flip mode: swiping left/right to another page tucks the bars away (vertical scrolling never does,
  // and neither do the pager arrows: only a finger/trackpad swipe on the page counts).
  useEffect(() => {
    if (pageMode !== 'single') return;
    const el = horizontalCarouselRef.current;
    if (!el) return;
    let lastInput = 0;
    const markInput = () => {
      lastInput = Date.now();
    };
    const onScroll = (e: Event) => {
      if (e.target !== el) return; // only the horizontal carousel itself, not the page's vertical scroll
      if (Date.now() - lastInput < 900) setChromeHidden(true);
    };
    el.addEventListener('touchstart', markInput, { passive: true });
    el.addEventListener('wheel', markInput, { passive: true });
    el.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => {
      el.removeEventListener('touchstart', markInput);
      el.removeEventListener('wheel', markInput);
      el.removeEventListener('scroll', onScroll, { capture: true });
    };
  }, [pageMode]);

  // Scrollable mode: scrolling the page up or down tucks the bars away (it never brings them back;
  // only a tap on the text does). Programmatic jumps (go to page, search hit) don't count.
  useEffect(() => {
    if (pageMode !== 'scrollable') return;
    let lastInput = 0;
    const markInput = () => {
      lastInput = Date.now();
    };
    let lastY = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if (Math.abs(y - lastY) < 10) return;
      lastY = y;
      if (Date.now() - lastInput < 900) setChromeHidden(true);
    };
    window.addEventListener('touchstart', markInput, { passive: true });
    window.addEventListener('wheel', markInput, { passive: true });
    window.addEventListener('pointerdown', markInput, { passive: true });
    window.addEventListener('keydown', markInput);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('touchstart', markInput);
      window.removeEventListener('wheel', markInput);
      window.removeEventListener('pointerdown', markInput);
      window.removeEventListener('keydown', markInput);
      window.removeEventListener('scroll', onScroll);
    };
  }, [pageMode]);

  // Sync loadedPages, horizontalPages & selectedIndexVol when route page changes
  useEffect(() => {
    const initialList = [{ page, blocks }, ...initialExtraPages];
    setLoadedPages(initialList);
    setHorizontalPages(initialList);
    setActiveHorizPageNum(page.page_number);
    horizFetchingRef.current.clear();
    horizFailuresRef.current.clear();
    scrollFailuresRef.current = 0;
    scrollBlockedRef.current = false;
    keepViewRef.current = null;
    horizUrlPageRef.current = page.page_number;
    setHorizEndReached(false);
    setHasMoreScroll(
      initialExtraPages.length > 0 ? initialExtraPages.length >= 2 : Boolean(nextPageNumber)
    );
    setSelectedIndexVol(page.volume_number);
  }, [page, blocks, initialExtraPages, nextPageNumber]);

  const rememberView = useCallback(() => {
    const container = horizontalCarouselRef.current;
    if (!container) return;
    const box = container.getBoundingClientRect();
    let best: { pageNum: number; offset: number } | null = null;
    for (const el of container.querySelectorAll<HTMLElement>('[data-page-num]')) {
      const offset = el.getBoundingClientRect().left - box.left;
      if (!best || Math.abs(offset) < Math.abs(best.offset)) {
        best = { pageNum: Number(el.dataset.pageNum), offset };
      }
    }
    keepViewRef.current = best;
  }, []);

  // Pages added before the current one push it sideways; put it back before the browser paints
  useLayoutEffect(() => {
    const kept = keepViewRef.current;
    const container = horizontalCarouselRef.current;
    keepViewRef.current = null;
    if (!kept || !container) return;
    const el = container.querySelector<HTMLElement>(`[data-page-num="${kept.pageNum}"]`);
    if (!el) return;
    const moved = el.getBoundingClientRect().left - container.getBoundingClientRect().left - kept.offset;
    if (Math.abs(moved) > 1) container.scrollLeft += moved;
  }, [horizontalPages]);

  const fetchHorizontalBatch = useCallback(
    async (startPage: number, limit: number) => {
      const key = `${startPage}:${limit}`;
      if (startPage < 1 || horizFetchingRef.current.has(key)) return;
      horizFetchingRef.current.add(key);
      // A failed batch is forgotten so it can be asked for again: up to 3 timed retries, and any later swipe also retries
      const retryLater = () => {
        horizFetchingRef.current.delete(key);
        const failures = (horizFailuresRef.current.get(key) ?? 0) + 1;
        horizFailuresRef.current.set(key, failures);
        if (failures <= 3) window.setTimeout(() => setHorizRetryTick((t) => t + 1), failures * 2000);
      };
      try {
        const res = await fetch(
          `/api/v1/books/${encodeURIComponent(book.slug)}/pages?editionId=${encodeURIComponent(
            book.edition_id
          )}&start=${startPage}&limit=${limit}`
        );
        if (!res.ok) {
          retryLater();
          return;
        }
        const data = await res.json();
        horizFailuresRef.current.delete(key);
        const incoming = Array.isArray(data.pages)
          ? (data.pages as Array<{ page: ReaderPageData; blocks: ReaderBlock[] }>)
          : [];
        if (incoming.length === 0) {
          if (startPage > page.page_number) setHorizEndReached(true);
          return;
        }

        // Never change the list under a moving finger
        if (horizScrollingRef.current) {
          await new Promise<void>((resolve) => horizIdleWaitersRef.current.push(resolve));
        }
        rememberView();
        setHorizontalPages((prev) => {
          const map = new Map<number, { page: ReaderPageData; blocks: ReaderBlock[] }>();
          for (const item of prev) map.set(item.page.page_number, item);
          for (const item of incoming) map.set(item.page.page_number, item);
          return Array.from(map.values()).sort(
            (a, b) => a.page.page_number - b.page.page_number
          );
        });
      } catch {
        retryLater();
      }
    },
    [book.slug, book.edition_id, page.page_number, rememberView]
  );

  // Preload 6 pages ahead and 2 pages behind in Horizontal RTL Swipe mode
  useEffect(() => {
    if (pageMode !== 'single') return;
    if (horizontalPages.length === 0) return;

    const currentIdx = horizontalPages.findIndex(
      (p) => p.page.page_number === activeHorizPageNum
    );
    const firstNum = horizontalPages[0].page.page_number;
    const lastNum = horizontalPages[horizontalPages.length - 1].page.page_number;

    const pagesAhead = currentIdx >= 0 ? horizontalPages.length - 1 - currentIdx : 0;
    const pagesBehind = currentIdx >= 0 ? currentIdx : 0;

    if (pagesAhead < 12) {
      void fetchHorizontalBatch(lastNum + 1, 10);
    }
    if (pagesBehind < 10 && firstNum > 1) {
      const prevStart = Math.max(1, firstNum - 10);
      void fetchHorizontalBatch(prevStart, firstNum - prevStart);
    }
  }, [pageMode, activeHorizPageNum, horizontalPages, fetchHorizontalBatch, horizRetryTick]);

  // Coming back online retries at once
  useEffect(() => {
    const retry = () => {
      horizFailuresRef.current.clear();
      scrollFailuresRef.current = 0;
      scrollBlockedRef.current = false;
      setHorizRetryTick((t) => t + 1);
      setScrollRetryTick((t) => t + 1);
    };
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, []);

  const activeHorizPageNumRef = useRef<number>(page.page_number);
  const scrollToHorizSlide = useCallback(
    (targetPageNum: number, instant = false) => {
      const container = horizontalCarouselRef.current;
      if (!container) return;
      let slide = container.querySelector<HTMLElement>(
        `[data-page-num="${targetPageNum}"]`
      );
      if (!slide) {
        const allSlides = Array.from(
          container.querySelectorAll<HTMLElement>('[data-covered-pages]')
        );
        slide =
          allSlides.find((el) =>
            (el.dataset.coveredPages || '')
              .split(',')
              .some((n) => Number(n) === targetPageNum)
          ) ?? null;
      }
      if (!slide) return;
      const slides = Array.from(container.querySelectorAll<HTMLElement>('[data-page-num]'));
      const from = slides.findIndex((el) => Number(el.dataset.pageNum) === activeHorizPageNumRef.current);
      const isFar = from >= 0 && Math.abs(slides.indexOf(slide) - from) > NEAR_SLIDES;
      // Count as moving from this moment: pages that arrive during the animation would otherwise be
      // added under it and make it land several pages away (seen in a right-to-left carousel)
      if (!instant && !isFar) container.dispatchEvent(new Event('scroll'));
      slide.scrollIntoView({
        behavior: instant || isFar ? 'auto' : 'smooth',
        inline: 'start',
        block: 'nearest',
      });
      const resolvedNum = Number(slide.dataset.pageNum);
      setActiveHorizPageNum(Number.isFinite(resolvedNum) ? resolvedNum : targetPageNum);
    },
    []
  );

  useEffect(() => {
    activeHorizPageNumRef.current = activeHorizPageNum;
  }, [activeHorizPageNum]);

  // Center active slide ONLY when switching into Horizontal mode or changing route page (never mid-swipe)
  useEffect(() => {
    if (pageMode === 'single') {
      const id = window.requestAnimationFrame(() => {
        scrollToHorizSlide(activeHorizPageNumRef.current, true);
      });
      return () => window.cancelAnimationFrame(id);
    }
  }, [pageMode, page.page_number, scrollToHorizSlide]);

  // The page nearest the middle of the carousel
  const pageInView = useCallback((): number | null => {
    const container = horizontalCarouselRef.current;
    if (!container) return null;
    const containerRect = container.getBoundingClientRect();
    const centerX = containerRect.left + containerRect.width / 2;

    let closestNum: number | null = null;
    let closestDist = Infinity;
    for (const el of container.querySelectorAll<HTMLElement>('[data-page-num]')) {
      const rect = el.getBoundingClientRect();
      const dist = Math.abs(rect.left + rect.width / 2 - centerX);
      const num = Number(el.dataset.pageNum);
      if (dist < closestDist && Number.isFinite(num)) {
        closestDist = dist;
        closestNum = num;
      }
    }
    return closestNum;
  }, []);

  // Runs once the carousel has stopped moving: the URL, the tab memory and newly loaded pages wait for this
  const settleHorizontalScroll = useCallback(() => {
    horizScrollingRef.current = false;
    horizSettleTimerRef.current = null;
    const pageNum = pageInView();
    if (pageNum !== null) {
      setActiveHorizPageNum(pageNum);
      if (pageNum !== horizUrlPageRef.current) {
        horizUrlPageRef.current = pageNum;
        const nextReadUrl = `/read/${book.slug}/${pageNum}${isFromSaved ? '?from=saved' : ''}`;
        window.history.replaceState(null, '', nextReadUrl);
        setTabRoute(isFromSaved ? 'workspace' : 'library', nextReadUrl);
      }
    }
    horizIdleWaitersRef.current.splice(0).forEach((resolve) => resolve());
  }, [book.slug, isFromSaved, setTabRoute, pageInView]);

  const handleHorizontalScroll = useCallback(() => {
    horizScrollingRef.current = true;
    if (horizSettleTimerRef.current !== null) window.clearTimeout(horizSettleTimerRef.current);
    horizSettleTimerRef.current = window.setTimeout(settleHorizontalScroll, 120);
    // The drawn pages follow the finger, so quick swipes in a row never reach an empty page
    if (horizScrollRafRef.current !== null) return;
    horizScrollRafRef.current = window.requestAnimationFrame(() => {
      horizScrollRafRef.current = null;
      const pageNum = pageInView();
      if (pageNum !== null) setActiveHorizPageNum(pageNum);
    });
  }, [settleHorizontalScroll, pageInView]);

  // A pending settle must not rewrite the URL after the reader has moved to another page or closed
  useEffect(() => {
    return () => {
      if (horizSettleTimerRef.current !== null) window.clearTimeout(horizSettleTimerRef.current);
      horizSettleTimerRef.current = null;
      horizScrollingRef.current = false;
    };
  }, [book.slug, page.page_number]);

  // Record recent book visit (localStorage + cross-device Supabase profile).
  // In flip mode this follows the page swiped to, not only the page that was opened.
  const readingPageNum = pageMode === 'single' ? activeHorizPageNum : page.page_number;
  const readingPage =
    horizontalPages.find((p) => p.page.page_number === readingPageNum)?.page ?? page;
  const readingVolLabel = readingPage.volume_label || String(readingPage.volume_number);
  const unsentRecentRef = useRef<string | null>(null);

  const sendRecentBook = useCallback(() => {
    const body = unsentRecentRef.current;
    if (!body) return;
    unsentRecentRef.current = null;
    // keepalive: still delivered when the reader is being closed
    void fetch('/api/v1/auth/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
    }).catch(() => {});
  }, []);

  useEffect(() => {
    const entry = {
      slug: book.slug,
      title_ar: book.title_ar,
      author_name_ar: book.author_name_ar,
      volume_label: readingVolLabel,
      page_number: readingPageNum,
    };
    // total_pages stays on this device only; the profile API does not need it
    recordRecentBook({ ...entry, total_pages: maxBookPage });

    if (!userId) return;
    unsentRecentRef.current = JSON.stringify({ recentBook: { ...entry, openedAt: Date.now() } });
    // wait until the reader rests on a page, so quick flipping sends one request
    const timer = window.setTimeout(sendRecentBook, 2000);
    return () => window.clearTimeout(timer);
  }, [book.slug, book.title_ar, book.author_name_ar, readingVolLabel, readingPageNum, userId, maxBookPage, sendRecentBook]);

  // Leaving before the wait is over must not lose the last page
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') sendRecentBook();
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', sendRecentBook);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', sendRecentBook);
      sendRecentBook();
    };
  }, [book.slug, sendRecentBook]);

  // Near the end of a volume, ask for the first page of the next one so the server has that file ready
  const furthestPageNum =
    pageMode === 'single'
      ? activeHorizPageNum
      : loadedPages[loadedPages.length - 1]?.page.page_number ?? page.page_number;
  const preparedVolumesRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const current = volumes.find((v) => furthestPageNum >= v.start_page && furthestPageNum <= v.end_page);
    if (!current || current.end_page - furthestPageNum > 10) return;
    const start = current.end_page + 1;
    const next = volumes.find((v) => start >= v.start_page && start <= v.end_page);
    if (!next || preparedVolumesRef.current.has(next.id)) return;
    preparedVolumesRef.current.add(next.id);
    const forget = () => preparedVolumesRef.current.delete(next.id);
    void fetch(
      `/api/v1/books/${encodeURIComponent(book.slug)}/pages?editionId=${encodeURIComponent(
        book.edition_id
      )}&start=${start}&limit=1`
    )
      .then((res) => {
        if (!res.ok) forget();
      })
      .catch(forget);
  }, [furthestPageNum, volumes, book.slug, book.edition_id]);

  const loadMorePages = useCallback(async () => {
    if (loadingMoreScroll || !hasMoreScroll) return;
    const lastLoaded = loadedPages[loadedPages.length - 1];
    if (!lastLoaded) return;

    setLoadingMoreScroll(true);
    // up to 3 timed retries; after that the button or coming back online tries again
    const retryLater = () => {
      scrollBlockedRef.current = true;
      const failures = ++scrollFailuresRef.current;
      if (failures > 3) return;
      window.setTimeout(() => {
        scrollBlockedRef.current = false;
        setScrollRetryTick((t) => t + 1);
      }, failures * 2000);
    };
    try {
      const nextStart = lastLoaded.page.page_number + 1;
      const res = await fetch(
        `/api/v1/books/${encodeURIComponent(book.slug)}/pages?editionId=${encodeURIComponent(
          book.edition_id
        )}&start=${nextStart}&limit=8`
      );
      if (!res.ok) {
        retryLater();
        return;
      }
      const data = await res.json();
      scrollFailuresRef.current = 0;
      scrollBlockedRef.current = false;
      const incoming = Array.isArray(data.pages) ? data.pages : [];
      if (incoming.length > 0) {
        setLoadedPages((prev) => {
          const existingIds = new Set(prev.map((p) => p.page.id));
          const uniqueNew = incoming.filter(
            (item: { page?: ReaderPageData }) =>
              Boolean(item?.page?.id) && !existingIds.has(item.page!.id)
          );
          return [...prev, ...uniqueNew];
        });
      }
      setHasMoreScroll(Boolean(data.hasMore));
    } catch {
      retryLater();
    } finally {
      setLoadingMoreScroll(false);
    }
  }, [book.slug, book.edition_id, hasMoreScroll, loadedPages, loadingMoreScroll]);

  // IntersectionObserver for smooth Scrollable Mode lazy loading
  useEffect(() => {
    if (pageMode !== 'scrollable' || !hasMoreScroll) return;
    const el = scrollSentinelRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !scrollBlockedRef.current) {
          void loadMorePages();
        }
      },
      { rootMargin: '900px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [pageMode, hasMoreScroll, loadMorePages, scrollRetryTick]);

  // Proactively preload first next batch in Scrollable mode so initial scrolling & heading coalescing never lag
  const prefetchedFirstBatchRef = useRef<string>('');
  useEffect(() => {
    const key = `${book.slug}:${page.page_number}`;
    if (
      pageMode === 'scrollable' &&
      hasMoreScroll &&
      !loadingMoreScroll &&
      loadedPages.length <= 6 &&
      prefetchedFirstBatchRef.current !== key
    ) {
      prefetchedFirstBatchRef.current = key;
      void loadMorePages();
    }
  }, [book.slug, page.page_number, pageMode, hasMoreScroll, loadingMoreScroll, loadedPages.length, loadMorePages]);

  const phraseHighlightsKey = `funun_phrase_highlights_v1_${book.slug}_${page.page_number}`;
  const [allBookAnnotations, setAllBookAnnotations] = useState<
    Array<{ id: string; text: string; hex: string; pageNumber: number | null }>
  >([]);

  // Fetch user annotations ONCE per book (never refetch on every horizontal swipe!)
  useEffect(() => {
    if (!userId) return;
    let active = true;
    void getBookAnnotationsAction(book.id).then((items) => {
      if (!active) return;
      setAllBookAnnotations(items);
    });
    return () => {
      active = false;
    };
  }, [book.id, userId]);


  // Temporary red-text discovery marker + smooth scroll when jumping from Text Search
  useEffect(() => {
    if (!jumpHighlightQuery) return;
    const scrollTimer = window.setTimeout(() => {
      const matchEl = document.querySelector<HTMLElement>('[data-jump-match="true"]');
      if (matchEl) {
        matchEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 150);
    const clearTimer = window.setTimeout(() => {
      setJumpHighlightQuery('');
    }, 10000);
    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(clearTimer);
    };
  }, [jumpHighlightQuery]);

  // Auto-select matching volume when Right Index Drawer opens, and scroll active section into view once rendered
  useEffect(() => {
    if (!rightIndexOpen) return;
    const currentPageNum = pageMode === 'single' ? activeHorizPageNum : page.page_number;
    const matchingVol =
      volumes.find((v) => currentPageNum >= v.start_page && currentPageNum <= v.end_page) ||
      volumes.find((v) => v.volume_number === page.volume_number);
    if (matchingVol) {
      setSelectedIndexVol(matchingVol.volume_number);
    }
  }, [rightIndexOpen, pageMode, activeHorizPageNum, page.page_number, page.volume_number, volumes]);

  useEffect(() => {
    if (!rightIndexOpen || !shouldScrollIndexOnceRef.current) return;
    const timer = window.setTimeout(() => {
      const activeEl = document.querySelector<HTMLElement>('[data-active-section="true"]');
      if (activeEl) {
        activeEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        shouldScrollIndexOnceRef.current = false;
      }
    }, 120);
    return () => window.clearTimeout(timer);
  }, [rightIndexOpen, selectedIndexVol]);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    void getFavoriteBooksAction().then((list) => {
      if (active) setIsFavorited(list.some((f) => f.bookId === book.id));
    });
    return () => {
      active = false;
    };
  }, [book.id, userId]);

  const handleToggleFavorite = async () => {
    const prev = isFavorited;
    setIsFavorited(!prev);
    const res = await toggleFavoriteBookAction({
      bookId: book.id,
      slug: book.slug,
      titleAr: book.title_ar,
      authorAr: book.author_name_ar || null,
    });
    if (res.ok) {
      setIsFavorited(res.favorited);
      setAnnotateToast(
        res.favorited
          ? pick(locale, 'Added to Favorites', 'ഇഷ്ടപ്പെട്ടവയിൽ ചേർത്തു', 'تمت الإضافة إلى المفضلة')
          : pick(locale, 'Removed from Favorites', 'ഇഷ്ടപ്പെട്ടവയിൽനിന്ന് മാറ്റി', 'تمت الإزالة من المفضلة')
      );
      setTimeout(() => setAnnotateToast(null), 2000);
    } else {
      setIsFavorited(prev);
      setAnnotateToast(translateMessage(res.error || 'Sign in to save Favorites', locale));
      setTimeout(() => setAnnotateToast(null), 2000);
    }
  };

  // Clear temporary jump highlight if user flips to another page
  useEffect(() => {
    if (activeHorizPageNum !== page.page_number && jumpHighlightQuery) {
      setJumpHighlightQuery('');
    }
  }, [activeHorizPageNum, page.page_number, jumpHighlightQuery]);

  // Capture text selection in BOTH Read & Annotate modes and position floating color bar
  const handleTextSelectionCapture = useCallback(() => {
    const selObj = window.getSelection();
    const sel = selObj?.toString().trim() || '';
    if (sel.length < 2 || !selObj || selObj.rangeCount === 0) {
      setSelectionPopover(null);
      return;
    }
    const range = selObj.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return;

    const clampedLeft = Math.min(
      Math.max(125, rect.left + rect.width / 2),
      window.innerWidth - 125
    );
    const clampedTop = Math.min(rect.bottom + 10, window.innerHeight - 135);
    // Which rendered page the selection started in (used by "Report error")
    const startEl =
      range.startContainer instanceof Element
        ? range.startContainer
        : range.startContainer.parentElement;
    const pageAttr = startEl?.closest('[data-page-num]')?.getAttribute('data-page-num');
    const pageNum = pageAttr ? Number.parseInt(pageAttr, 10) || null : null;
    setSelectionPopover({ text: sel, top: clampedTop, left: clampedLeft, pageNum });
  }, []);

  useEffect(() => {
    let timer: number | undefined;
    const onSelectionChange = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const sel = window.getSelection()?.toString().trim() || '';
        if (sel.length < 2) {
          setSelectionPopover(null);
        } else {
          handleTextSelectionCapture();
        }
      }, 160);
    };
    document.addEventListener('selectionchange', onSelectionChange);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('selectionchange', onSelectionChange);
    };
  }, [handleTextSelectionCapture]);

  const handleApplyPhraseColor = async (hex: string) => {
    const textToHighlight = selectionPopover?.text;
    if (!textToHighlight) return;

    const tempId = `tmp-${Date.now()}`;
    const newItem: PhraseHighlight = {
      id: tempId,
      text: textToHighlight,
      hex,
    };
    setPhraseHighlights((prev) => {
      const next = [...prev, newItem];
      if (!userId) {
        try {
          localStorage.setItem(phraseHighlightsKey, JSON.stringify(next));
        } catch {
          // ignore storage quota errors
        }
      }
      return next;
    });

    setSelectionPopover(null);
    window.getSelection()?.removeAllRanges();

    if (!userId) {
      setAnnotateToast(
        pick(locale, 'Sign in to save highlights', 'ഹൈലൈറ്റ് സേവ് ചെയ്യാൻ ലോഗിൻ ചെയ്യുക', 'سجّل الدخول لحفظ التظليل')
      );
      setTimeout(() => setAnnotateToast(null), 2500);
      return;
    }

    const activePageNum = pageMode === 'single' ? activeHorizPageNum : page.page_number;
    const activeEntry =
      (pageMode === 'single' ? horizontalPages : loadedPages).find(
        (p) => p.page.page_number === activePageNum
      ) ?? { page, blocks };
    const activeVolLabel =
      activeEntry.page.volume_label || String(activeEntry.page.volume_number);
    const activePrinted =
      activeEntry.page.printed_page_number ?? activeEntry.page.page_number;
    const res = await saveAnnotationAction({
      bookId: book.id,
      pageId: activeEntry.page.id.startsWith('gz-page-') ? null : activeEntry.page.id,
      slug: book.slug,
      pageNumber: activePageNum,
      title: `${book.title_ar} — ج ${activeVolLabel} / ص ${activePrinted}`,
      text: textToHighlight,
      hex,
    });
    if (res.ok && res.id) {
      const savedId = res.id as string;
      setAllBookAnnotations((prev) => [
        ...prev,
        { id: savedId, text: textToHighlight, hex, pageNumber: activePageNum },
      ]);
      setPhraseHighlights((prev) =>
        prev.map((item) => (item.id === tempId ? { ...item, id: savedId } : item))
      );
      setAnnotateToast(
        pick(locale, 'Highlighted and saved to My Shelf', 'ഹൈലൈറ്റ് ചെയ്തു, ഷെൽഫിൽ സേവ് ആയി', 'تم التظليل والحفظ في رفّك')
      );
      setTimeout(() => setAnnotateToast(null), 2500);
    } else {
      setPhraseHighlights((prev) => prev.filter((item) => item.id !== tempId));
      setAnnotateToast(translateMessage(res.error || 'Could not save highlight.', locale));
      setTimeout(() => setAnnotateToast(null), 2500);
    }
  };

  const fontFamilyStack =
    fontFamily === 'scheherazade'
      ? 'var(--font-scheherazade), var(--font-noto-naskh), var(--font-amiri), "Traditional Arabic", serif'
      : fontFamily === 'amiri'
      ? 'var(--font-amiri), var(--font-noto-naskh), var(--font-scheherazade), "Traditional Arabic", serif'
      : 'var(--font-noto-naskh), var(--font-amiri), var(--font-scheherazade), "Traditional Arabic", serif';

  // Noto Naskh / Scheherazade have real 500 and 600 weights. Amiri only has 400 and 700, so its
  // "heavier" look is a thin text-stroke on the regular weight (700 would be far too bold).
  const readerFontWeight = fontFamily === 'amiri' ? 400 : heavierText ? 600 : 500;
  const readerTextStroke =
    fontFamily === 'amiri' && heavierText ? '0.45px currentColor' : undefined;

  const readerIsDark = readerTone === 'dark' || (readerTone === 'auto' && appIsDark);
  // Paint the whole page (behind and below the reader too) with the reader's paper colour
  const readerPaper = `${readerStyle}-${readerIsDark ? 'dark' : 'light'}`;
  useEffect(() => {
    document.documentElement.dataset.readerPaper = readerPaper;
    return () => {
      delete document.documentElement.dataset.readerPaper;
    };
  }, [readerPaper]);

  const surfaceClass = [
    `reader-style-${readerStyle}`,
    readerIsDark ? 'reader-tone-dark dark reader-is-dark' : 'reader-tone-light',
    !readerIsDark && appIsDark ? 'reader-force-light' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const handleGoToPage = (e: React.FormEvent) => {
    e.preventDefault();
    const target = Number.parseInt(goToPageInput.trim(), 10);
    if (!Number.isFinite(target) || target < 1 || target > maxBookPage) {
      setGoToPageError(
        pick(locale, `Enter a page between 1 and ${maxBookPage}`, `1 മുതൽ ${maxBookPage} വരെയുള്ള പേജ് നമ്പർ നൽകുക`, `أدخل رقم صفحة بين 1 و ${maxBookPage}`)
      );
      return;
    }
    setGoToPageError(null);
    setLeftDrawerOpen(false);
    if (pageMode === 'single' && pagesToRender.some((p) => p.coveredPageNumbers.includes(target))) {
      scrollToHorizSlide(target);
      return;
    }
    router.push(`/read/${book.slug}/${target}${isFromSaved ? '?from=saved' : ''}`);
  };

  const handleSharePage = async () => {
    const activePageNum = pageMode === 'single' ? activeHorizPageNum : page.page_number;
    const activeEntry =
      pagesToRender.find((p) => p.page.page_number === activePageNum) ?? { page, blocks };
    const activePageLabel =
      activeEntry.page.printed_page_number ?? activeEntry.page.page_number;
    const rawPageText = activeEntry.blocks
      .map((b) => cleanShamelaPlainText(b.original_text))
      .filter(Boolean)
      .join('\n\n');
    const displayPageText = prepareArabicReaderText(rawPageText, showHarakat);
    const citationLine = `${book.title_ar}, p. ${activePageLabel}`;
    const pageUrl = typeof window !== 'undefined' ? window.location.href : '';
    const shareBody = [displayPageText, '', citationLine, pageUrl].filter(Boolean).join('\n');

    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({
          title: citationLine,
          text: `${displayPageText}\n\n${citationLine}`,
          url: pageUrl,
        });
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(shareBody);
        setAnnotateToast(
          pick(locale, 'Page text & link copied to clipboard', 'പേജും ലിങ്കും കോപ്പി ചെയ്തു', 'تم نسخ نص الصفحة والرابط')
        );
        setTimeout(() => setAnnotateToast(null), 2200);
      }
    } catch {
      // User cancelled share or clipboard unavailable
    }
  };

  const handleResetDefaults = () => {
    fontsChangedRef.current = true;
    setTypeByStyle({ digital: DEFAULT_TYPE, book: DEFAULT_TYPE });
    setReaderStyle('digital');
    setReaderTone('auto');
    setShowHarakat(true);
    setPageMode('single');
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
    const activePageNum = pageMode === 'single' ? activeHorizPageNum : page.page_number;
    const activeEntry =
      (pageMode === 'single' ? horizontalPages : loadedPages).find(
        (p) => p.page.page_number === activePageNum
      )?.page ?? page;
    const activeVolLabel = activeEntry.volume_label || String(activeEntry.volume_number);
    const activePrinted = activeEntry.printed_page_number ?? activeEntry.page_number;
    const res = await saveBookmarkAction({
      bookId: book.id,
      editionId: book.edition_id,
      volumeId: activeEntry.volume_id,
      pageId: activeEntry.id.startsWith('gz-page-') ? null : activeEntry.id,
      bookmarkType: 'page',
      label: `${book.title_ar} — ج ${activeVolLabel} / ص ${activePrinted}`,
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

  const rawMeta = book.title_ar;
  const hasShorts = Boolean(book.shorts && Object.keys(book.shorts).length > 0);
  const shortMainTitle = rawMeta.includes('وحواشي')
    ? rawMeta.split('وحواشي')[0].trim()
    : rawMeta.split(' - ')[0].trim();
  const mainBookLabel = `المتن: ${shortMainTitle}`;


  const buildLayeredItems = useCallback(
    (pageBlocks: ReaderBlock[]) => {
      const items: LayeredBlockItem[] = [];
      for (const block of pageBlocks) {
        const parsedLayers = parseShamelaPage(block.original_text, mainBookLabel, book.shorts);
        if (parsedLayers.length === 0) {
          items.push({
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
            if (BOOKS_WITH_PRINTED_LINES.has(book.slug)) {
              layer.segments = layer.segments.map((seg) => ({ ...seg, text: joinPrintedLines(seg.text) }));
            }
            items.push({
              block,
              layer,
              itemKey: `${block.id}-${layer.key}`,
            });
          }
        }
      }
      return items;
    },
    [book.shorts, book.slug, mainBookLabel]
  );

  const rawSourcePages = pageMode === 'scrollable' ? loadedPages : horizontalPages;

  // Coalesce standalone heading/title-only Shamela pages (e.g., Sahih al-Bukhari chapter/bab pages)
  // directly onto the top of the immediately following content page so there is no blank page or forced break.
  const firstBookPage = Math.min(...volumes.map((v) => v.start_page || 1));
  const pagesToRender = useMemo(() => {
    const isHeadingOnlyEntry = (blocksList: ReaderBlock[]): boolean => {
      if (blocksList.length === 0) return false;
      const layered = buildLayeredItems(blocksList);
      if (layered.length === 0 || layered.some((it) => it.layer.isHashiyah)) return false;
      let titleCount = 0;
      let bodyTextChars = 0;
      for (const it of layered) {
        for (const seg of it.layer.segments) {
          if (seg.type === 'title') {
            titleCount += 1;
          } else {
            const stripped = seg.text
              .replace(/﷽|بسم\s+الله\s+الرحمن\s+الرحيم/g, '')
              .replace(/[\s.،؛:ـ\-_*()[\]«»]+/g, '')
              .trim();
            bodyTextChars += stripped.length;
          }
        }
      }
      return titleCount > 0 && bodyTextChars <= 45;
    };

    const result: CoalescedPageEntry[] = [];
    let pendingHeadings: Array<{ page: ReaderPageData; blocks: ReaderBlock[] }> = [];

    for (let i = 0; i < rawSourcePages.length; i++) {
      const curr = rawSourcePages[i];
      const next = rawSourcePages[i + 1];

      // Flip mode: the opened page is already on screen, so an earlier heading that loads later
      // stays on its own slide instead of being pushed in above the text being read
      const nextIsOpenedPage = pageMode === 'single' && next?.page.page_number === page.page_number;
      if (
        (next || pageMode === 'single') &&
        !nextIsOpenedPage &&
        (!next || next.page.volume_number === curr.page.volume_number) &&
        isHeadingOnlyEntry(curr.blocks)
      ) {
        pendingHeadings.push(curr);
        continue;
      }

      if (pendingHeadings.length > 0) {
        const mergedBlocks = [
          ...pendingHeadings.flatMap((h) => h.blocks),
          ...curr.blocks,
        ];
        const covered = [
          ...pendingHeadings.map((h) => h.page.page_number),
          curr.page.page_number,
        ];
        pendingHeadings = [];
        result.push({
          page: curr.page,
          blocks: mergedBlocks,
          coveredPageNumbers: covered,
          layeredItems: buildLayeredItems(mergedBlocks),
        });
      } else {
        result.push({
          page: curr.page,
          blocks: curr.blocks,
          coveredPageNumbers: [curr.page.page_number],
          layeredItems: buildLayeredItems(curr.blocks),
        });
      }
    }

    // Flush any trailing heading-only page at the end of the currently loaded window
    // In flip mode a heading whose text is still loading waits for it, so no slide disappears under the reader
    const waitForText =
      pageMode === 'single' &&
      !horizEndReached &&
      result.length > 0 &&
      pendingHeadings.every((h) => h.page.page_number !== page.page_number) &&
      pendingHeadings.some((h) => h.page.page_number < maxBookPage);

    for (const trailing of waitForText ? [] : pendingHeadings) {
      result.push({
        page: trailing.page,
        blocks: trailing.blocks,
        coveredPageNumbers: [trailing.page.page_number],
        layeredItems: buildLayeredItems(trailing.blocks),
      });
    }


    // Fill each screen with whole records
    const units = result.map((entry) => ({
      volume: entry.page.volume_number,
      letters: entry.blocks.reduce((sum, b) => sum + countLetters(b.original_text), 0),
      joinable: !entry.layeredItems.some((it) => it.layer.isHashiyah),
      startsKitab: entry.layeredItems.some((it) =>
        it.layer.segments.some((seg) => seg.type === 'title' && startsKitab(seg.text))
      ),
    }));
    const anchor = Math.max(0, result.findIndex((e) => e.coveredPageNumbers.includes(page.page_number)));
    // A sheet is one printed page, so book style never joins records
    let groups = readerStyle === 'book' ? units.map((_, i) => [i]) : groupScreens(units, anchor);

    // In flip mode a screen at the edge of the loaded window may still grow; hold it back until
    // the records beside it arrive, so text never moves under the reader
    if (pageMode === 'single' && readerStyle !== 'book' && result.length > 0) {
      const firstPage = result[0].coveredPageNumbers[0];
      const lastPage = result[result.length - 1].coveredPageNumbers.slice(-1)[0];
      const holdFirst = firstPage > firstBookPage && !groups[0].includes(anchor);
      const holdLast = !horizEndReached && lastPage < maxBookPage && !groups[groups.length - 1].includes(anchor);
      groups = groups.slice(holdFirst ? 1 : 0, holdLast ? -1 : undefined);
    }

    return groups.map((group) => {
      if (group.length === 1) return result[group[0]];
      const members = group.map((i) => result[i]);
      return {
        page: members[0].page,
        blocks: members.flatMap((m) => m.blocks),
        coveredPageNumbers: members.flatMap((m) => m.coveredPageNumbers),
        layeredItems: members.flatMap((m) => m.layeredItems),
      };
    });
  }, [rawSourcePages, buildLayeredItems, pageMode, readerStyle, page.page_number, horizEndReached, maxBookPage, firstBookPage]);

  // The two styles split the text into slides differently: stay on the page being read
  useLayoutEffect(() => {
    if (pageMode === 'single') scrollToHorizSlide(activeHorizPageNumRef.current, true);
    // Only a change of style moves the view
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readerStyle]);

  // A string, so the effect below runs only when the records on screen really change
  const onScreenKey =
    pagesToRender.find((e) => e.coveredPageNumbers.includes(activeHorizPageNum))?.coveredPageNumbers.join() ?? '';
  useEffect(() => {
    const updateHighlights = (next: PhraseHighlight[]) =>
      setPhraseHighlights((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    if (userId) {
      const activePageNum = pageMode === 'single' ? activeHorizPageNum : page.page_number;
      const onScreen = onScreenKey ? onScreenKey.split(',').map(Number) : [activePageNum];
      updateHighlights(
        allBookAnnotations
          .filter(
            (it) =>
              it.pageNumber === null ||
              onScreen.includes(it.pageNumber) ||
              it.pageNumber === page.page_number ||
              pageMode === 'scrollable'
          )
          .map((it) => ({ id: it.id, text: it.text, hex: it.hex }))
      );
      return;
    }
    try {
      const raw = localStorage.getItem(phraseHighlightsKey);
      if (raw) updateHighlights(JSON.parse(raw));
      else updateHighlights([]);
    } catch {
      updateHighlights([]);
    }
  }, [activeHorizPageNum, allBookAnnotations, page.page_number, pageMode, onScreenKey, phraseHighlightsKey, userId]);

  // ---- Report a text error (selection popover) ----------------------------
  const openTextReport = (text: string, pageNum: number | null) => {
    setReportDraft({ text, pageNum });
    setSelectionPopover(null);
    window.getSelection()?.removeAllRanges();
  };

  // One tap on the text toggles the chrome (header + bars); links, buttons and selections are left alone
  const handleArticleClick = (e: React.MouseEvent<HTMLElement>) => {
    const target = e.target instanceof Element ? e.target : null;
    if (target?.closest('a,button,input,select,textarea')) return;
    if ((window.getSelection()?.toString().trim() || '').length > 0) return;
    setChromeHidden((v) => !v);
  };

  const handleSubmitReport = async (values: { suggestedText: string; note: string }) => {
    if (!reportDraft) return;
    const entry =
      pagesToRender.find((p) => p.page.page_number === reportDraft.pageNum) ??
      pagesToRender.find((p) => p.page.page_number === page.page_number) ??
      pagesToRender[0];
    const targetPage = entry?.page ?? page;
    setReportSubmitting(true);
    let ok = false;
    try {
      const res = await fetch('/api/v1/reports/text', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookId: book.id,
          volumeNumber: targetPage.volume_number,
          pageNumber: targetPage.page_number,
          candidatePages: entry?.coveredPageNumbers ?? [],
          selectedText: reportDraft.text,
          suggestedText: values.suggestedText,
          note: values.note,
        }),
      });
      ok = res.ok;
    } catch {
      ok = false;
    }
    setReportSubmitting(false);
    if (ok) setReportDraft(null);
    setAnnotateToast(
      ok
        ? pick(locale, 'Thanks, your report was sent', 'നന്ദി, റിപ്പോർട്ട് അയച്ചു', 'شكرًا، تم إرسال البلاغ')
        : pick(locale, 'Could not send the report', 'റിപ്പോർട്ട് അയക്കാനായില്ല', 'تعذّر إرسال البلاغ')
    );
    setTimeout(() => setAnnotateToast(null), 2500);
  };

  // Universal layer discovery across ALL rendered pages + book.shorts metadata (memoized)
  const availableLayers = useMemo(() => {
    const layersList: Array<{ key: string; labelAr: string }> = [
      { key: 'matn', labelAr: 'المتن' },
    ];
    const seenLayerKeys = new Set<string>(['matn']);

    if (book.shorts) {
      const sortedShortKeys = Object.keys(book.shorts).sort(
        (a, b) => Number(a) - Number(b)
      );
      for (const idx of sortedShortKeys) {
        const layerKey = `s${idx}`;
        const rawShort = book.shorts[idx];
        if (!seenLayerKeys.has(layerKey) && rawShort) {
          seenLayerKeys.add(layerKey);
          layersList.push({
            key: layerKey,
            labelAr: rawShort.replace(/^\[|\]$/g, '').trim(),
          });
        }
      }
    }

    for (const entry of pagesToRender) {
      for (const item of entry.layeredItems) {
        if (!seenLayerKeys.has(item.layer.key)) {
          seenLayerKeys.add(item.layer.key);
          layersList.push({ key: item.layer.key, labelAr: item.layer.labelAr });
        }
      }
    }
    return layersList;
  }, [book.shorts, pagesToRender]);

  const hasMultipleLayers = availableLayers.length > 1;
  const activeLayerFilter =
    layerFilter === 'all' || availableLayers.some((l) => l.key === layerFilter)
      ? layerFilter
      : 'all';

  const isSingleReadingMode = pageMode === 'single';

  return (
    <div
      suppressHydrationWarning
      className={`${surfaceClass} ${isSingleReadingMode ? 'w-full' : 'w-full pb-24'}`}
    >
      {/* 1. Sticky Lighter Sub-Header (Solid Opaque Background + Modern SVG Icons Only) */}
      <div className="reader-chrome-sub sticky top-[calc(3.5rem+env(safe-area-inset-top))] sm:top-[calc(4rem+env(safe-area-inset-top))] z-20 border-b border-[#E8D5A5]/80 rdark:border-border bg-[#FFFDF7] rdark:bg-[#1E1E1E] shadow-2xs">
        <div className="w-full px-3 sm:px-6 lg:px-8 h-12 flex items-center justify-between gap-2">
            {/* Left: Reading Settings Slide Trigger */}
          <button
            type="button"
            onClick={() => setLeftDrawerOpen(true)}
            aria-label={pick(locale, 'Reading Settings & Book Info', 'വായനാ സെറ്റിങ്സ്', 'إعدادات القراءة')}
            title={pick(locale, 'Reading Settings & Book Info', 'വായനാ സെറ്റിങ്സ്', 'إعدادات القراءة')}
            className="w-9 h-9 rounded-xl border border-[#E8D5A5] rdark:border-border bg-surface hover:border-primary flex items-center justify-center text-foreground transition-colors shrink-0"
          >
            <SlidersHorizontal className="w-4 h-4 text-primary-strong" />
          </button>

          {/* Center: Tappable Trigger to Expand/Collapse Book Name & Layer Filters */}
          <button
            type="button"
            onClick={() => setSubHeaderOpen((v) => !v)}
            aria-expanded={subHeaderOpen}
            aria-label={pick(locale, 'Toggle book title and commentary filters', 'കിതാബിന്റെ പേരും ശർഹുകളും കാണിക്കുക', 'إظهار اسم الكتاب والشروح')}
            className="flex-1 min-w-0 h-9 px-2.5 rounded-xl hover:bg-[#C49A3A]/10 flex items-center justify-center gap-1.5 text-foreground transition-colors"
          >
            <span
              dir="rtl"
              lang="ar"
              className="font-arabic text-xs font-bold text-primary-strong truncate"
            >
              {book.title_ar}
            </span>
            <ChevronDown
              className={`w-3.5 h-3.5 text-primary-strong shrink-0 transition-transform duration-200 ${
                subHeaderOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {/* Right: 3 Icon-Only Buttons (AI Search, Text Search in Book, Index) */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                router.push(`/?mode=ai&books=${encodeURIComponent(book.id)}`)
              }
              aria-label={pick(locale, 'AI Search', 'AI തിരയൽ', 'البحث الذكي')}
              title={pick(locale, 'AI Search', 'AI തിരയൽ', 'البحث الذكي')}
              className="w-9 h-9 rounded-xl border border-[#E8D5A5] rdark:border-border bg-surface hover:border-primary flex items-center justify-center text-foreground transition-colors"
            >
              <Sparkles className="w-4 h-4 text-primary-strong" />
            </button>

            <button
              type="button"
              onClick={() =>
                router.push(
                  `/?mode=text&books=${encodeURIComponent(book.id)}&bookTitle=${encodeURIComponent(book.title_ar)}`
                )
              }
              aria-label={dict.reader.inBookSearch}
              title={dict.reader.inBookSearch}
              className="w-9 h-9 rounded-xl border border-[#E8D5A5] rdark:border-border bg-surface hover:border-primary flex items-center justify-center text-foreground transition-colors"
            >
              <Search className="w-4 h-4 text-primary-strong" />
            </button>

            <button
              type="button"
              onClick={() => setRightIndexOpen(true)}
              aria-label={dict.reader.toc}
              title={dict.reader.toc}
              className="w-9 h-9 rounded-xl border border-[#E8D5A5] rdark:border-border bg-surface hover:border-primary flex items-center justify-center text-foreground transition-colors"
            >
              <List className="w-4 h-4 text-primary-strong" />
            </button>
          </div>
        </div>

        {/* Collapsible Dropdown Panel (Book Name, Author & Commentary Layer Filters) */}
        {subHeaderOpen && (
          <div className="border-t border-[#E8D5A5]/60 rdark:border-border bg-[#FFFDF7] rdark:bg-[#1E1E1E] px-3 sm:px-6 lg:px-8 py-3.5 shadow-sm">
            <div className="w-full space-y-3">
              <div dir="rtl" lang="ar" className="text-right space-y-0.5">
                <h1 className="font-classical text-lg sm:text-xl font-bold text-foreground leading-snug">
                  {book.title_ar}
                </h1>
                {book.author_name_ar && (
                  <p className="text-xs font-arabic text-muted-foreground">
                    {book.author_name_ar}
                  </p>
                )}
              </div>

              {hasMultipleLayers && (
                <div
                  dir="rtl"
                  lang="ar"
                  className="flex items-center gap-1.5 overflow-x-auto pt-1 text-xs font-arabic"
                >
                  <button
                    type="button"
                    data-haptic="selection"
                    onClick={() => setLayerFilter('all')}
                    className={`shrink-0 px-3.5 py-1.5 rounded-xl font-bold transition-colors ${
                      activeLayerFilter === 'all'
                        ? 'bg-[#C49A3A] text-white shadow-xs'
                        : 'bg-surface text-muted-foreground hover:text-foreground border border-border'
                    }`}
                  >
                    {`الكل (${availableLayers.length})`}
                  </button>
                  {availableLayers.map((layer) => {
                    const isActive = activeLayerFilter === layer.key;
                    return (
                      <button
                        key={layer.key}
                        type="button"
                        data-haptic="selection"
                        onClick={() => setLayerFilter(layer.key)}
                        className={`shrink-0 px-3.5 py-1.5 rounded-xl font-semibold transition-colors ${
                          isActive
                            ? 'bg-[#C49A3A] text-white shadow-xs'
                            : 'bg-surface text-muted-foreground hover:text-foreground border border-border'
                        }`}
                      >
                        {layer.labelAr}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      <div
        className={`reader-canvas w-full max-w-[720px] mx-auto px-4 sm:px-5 pt-3 ${
          isSingleReadingMode
            ? 'flex flex-col pb-16 h-[calc(100dvh-10.5rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] sm:h-[calc(100dvh-11rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] lg:h-[calc(100dvh-7.5rem-env(safe-area-inset-top))]'
            : 'min-h-[calc(100dvh-6.5rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] lg:min-h-[calc(100dvh-7rem-env(safe-area-inset-top))] space-y-4'
        }`}
      >


            {annotateToast && (
              <div className="rounded-xl border border-primary/50 bg-primary-soft px-3.5 py-2 text-xs font-semibold text-foreground">
                {annotateToast}
              </div>
            )}

            {/* Floating 5-Color Selection Bar right underneath selected text (Read & Annotate modes) */}
            {selectionPopover && (
              <div
                style={{ top: `${selectionPopover.top}px`, left: `${selectionPopover.left}px` }}
                className="fixed z-40 -translate-x-1/2 flex items-center gap-2 px-3 py-2 rounded-2xl bg-surface/95 backdrop-blur-md border border-[#C49A3A]/50 shadow-lg"
              >
                {SELECTION_COLORS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => void handleApplyPhraseColor(c.hex)}
                    style={{ backgroundColor: c.hex }}
                    aria-label={pick(locale, `Highlight ${c.label.en}`, `${c.label.ml} ഹൈലൈറ്റ്`, `تظليل ${c.label.ar}`)}
                    title={pick(locale, `Highlight ${c.label.en}`, `${c.label.ml} ഹൈലൈറ്റ്`, `تظليل ${c.label.ar}`)}
                    className="w-6 h-6 rounded-full border border-black/15 hover:scale-110 active:scale-95 transition-transform shadow-2xs"
                  />
                ))}
                <span className="w-px h-4 bg-border mx-0.5" />
                <button
                  type="button"
                  onClick={() => {
                    void copyQuoteWithCitation(
                      'selection',
                      selectionPopover.text,
                      book.title_ar
                    );
                  }}
                  aria-label={pick(locale, 'Copy selected text', 'തിരഞ്ഞെടുത്തത് കോപ്പി ചെയ്യുക', 'نسخ النص المحدد')}
                  className="p-1 rounded-lg text-muted-foreground hover:text-primary-strong"
                >
                  {copiedId === 'selection' ? (
                    <Check className="w-4 h-4 text-primary" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                </button>
                {userId && (
                  <button
                    type="button"
                    onClick={() => openTextReport(selectionPopover.text, selectionPopover.pageNum)}
                    aria-label={pick(locale, 'Report error', 'തെറ്റ് അറിയിക്കുക', 'إبلاغ عن خطأ')}
                    title={pick(locale, 'Report error', 'തെറ്റ് അറിയിക്കുക', 'إبلاغ عن خطأ')}
                    className="inline-flex items-center gap-1 px-1.5 py-1 rounded-lg text-[11px] font-semibold text-muted-foreground hover:text-primary-strong"
                  >
                    <Flag className="w-3.5 h-3.5" />
                    <span>{pick(locale, 'Report error', 'തെറ്റ് അറിയിക്കുക', 'إبلاغ عن خطأ')}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setSelectionPopover(null);
                  }}
                  aria-label={pick(locale, 'Close highlight bar', 'അടയ്ക്കുക', 'إغلاق')}
                  className="p-1 rounded-lg text-muted-foreground hover:text-foreground"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Reading Canvas (Borderless Direct on Page Background — Vertical Scroll or Horizontal RTL Flip) */}
            <article
              ref={pageMode === 'single' ? horizontalCarouselRef : undefined}
              onScroll={pageMode === 'single' ? handleHorizontalScroll : undefined}
              dir="rtl"
              lang="ar"
              onMouseUp={handleTextSelectionCapture}
              onTouchEnd={handleTextSelectionCapture}
              onClick={handleArticleClick}
              style={{
                fontFamily: fontFamilyStack,
                fontWeight: readerFontWeight,
                WebkitTextStroke: readerTextStroke,
                fontSize: `${activeFontSize}px`,
                lineHeight: activeLineHeight,
                // A sheet's letters are small on a phone, so pinch zoom must work there
                touchAction: readerStyle === 'book' ? 'manipulation' : 'pan-y',
              }}
              className={
                pageMode === 'single'
                  ? 'reader-arabic-text flex-1 min-h-0 flex overflow-x-auto snap-x snap-mandatory overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden bg-transparent'
                  : 'reader-arabic-text bg-transparent py-3 sm:py-5'
              }
            >
              {(() => {
                const activeIdx = pagesToRender.findIndex((p) =>
                  p.coveredPageNumbers.includes(activeHorizPageNum)
                );
                return pagesToRender.map((entry, pageIdx) => (
                  <ReaderSlide
                    key={entry.page.id}
                    entry={entry}
                    isFirst={pageIdx === 0}
                    isLast={pageIdx === pagesToRender.length - 1}
                    // Flip mode draws the text of the nearby pages only; the others are empty placeholders
                    isNear={
                      pageMode !== 'single' || activeIdx < 0 || Math.abs(pageIdx - activeIdx) <= NEAR_SLIDES
                    }
                    pageMode={pageMode}
                    readerStyle={readerStyle}
                    showHarakat={showHarakat}
                    activeLayerFilter={activeLayerFilter}
                    phraseHighlights={phraseHighlights}
                    jumpHighlightQuery={jumpHighlightQuery}
                    jumpHighlightMode={jumpHighlightMode}
                    locale={locale}
                    emptyText={dict.reader.emptyPage}
                    matnSharh={MATN_SHARH_BOOKS.has(book.slug)}
                    sheetTitle={readerStyle === 'book' ? book.title_ar : null}
                    sheetFont={activeFontSize}
                    boldMatn={readerStyle === 'book' && BRACKET_MATN_BOOKS.has(book.slug)}
                  />
                ));
              })()}
            </article>

            {/* Bottom Page Navigation */}
            {pageMode === 'scrollable' ? (
              <div ref={scrollSentinelRef} className="flex justify-center pt-2">
                {hasMoreScroll && (
                  <button
                    type="button"
                    onClick={loadMorePages}
                    disabled={loadingMoreScroll}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-[#C49A3A]/40 bg-surface hover:border-primary text-xs font-semibold text-foreground transition-colors"
                  >
                    {loadingMoreScroll && <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />}
                    <span>
                      {pick(locale, 'Load More Pages', 'കൂടുതൽ പേജുകൾ', 'تحميل الصفحات التالية')}
                    </span>
                  </button>
                )}
              </div>
            ) : (
              /* Instant Horizontal RTL Page Navigation (No Page Reload) */
              (() => {
                const curIdx = pagesToRender.findIndex((p) =>
                  p.coveredPageNumbers.includes(activeHorizPageNum)
                );
                const prevTarget =
                  curIdx > 0 ? pagesToRender[curIdx - 1].page.page_number : null;
                const nextTarget =
                  curIdx >= 0 && curIdx < pagesToRender.length - 1
                    ? pagesToRender[curIdx + 1].page.page_number
                    : null;
                const currentEntry = curIdx >= 0 ? pagesToRender[curIdx].page : page;
                const activeDisplay =
                  currentEntry.printed_page_number ?? currentEntry.page_number;

                return (
                  <div
                    className={`reader-chrome-pager pointer-events-none fixed bottom-[calc(4rem+env(safe-area-inset-bottom)+0.75rem)] md:bottom-4 inset-x-0 z-30 flex items-center justify-center ${
                      sidebarExpanded ? 'lg:ps-56' : 'lg:ps-[72px]'
                    }`}
                  >
                    <div className="reader-pager-capsule pointer-events-auto flex items-center gap-1.5 rounded-xl border border-[#C49A3A] px-1.5 py-1 shadow-md">
                      <button
                        type="button"
                        disabled={!nextTarget}
                        onClick={() => nextTarget && scrollToHorizSlide(nextTarget)}
                        aria-label={dict.reader.nextPage}
                        className="w-7 h-7 rounded-md bg-primary hover:bg-primary-hover text-primary-foreground disabled:opacity-35 flex items-center justify-center shadow-xs transition-colors"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </button>

                      <span className="min-w-[2rem] px-0.5 text-center font-mono text-xs font-bold">
                        {activeDisplay}
                      </span>

                      <button
                        type="button"
                        disabled={!prevTarget}
                        onClick={() => prevTarget && scrollToHorizSlide(prevTarget)}
                        aria-label={dict.reader.prevPage}
                        className="w-7 h-7 rounded-md bg-primary hover:bg-primary-hover text-primary-foreground disabled:opacity-35 flex items-center justify-center shadow-xs transition-colors"
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })()
            )}
      </div>

      {/* ================================================================== */}
      {/* LEFT SLIDE-OVER DRAWER: Reading Settings (Strict 9-Item Order)     */}
      {/* ================================================================== */}
      {leftDrawerOpen && (
        // On a tablet held upright the panel opens after the side menu
        <div role="dialog" aria-modal="true" className="fixed inset-0 md:max-lg:start-[88px] z-50 flex">
          <div
            onClick={() => setLeftDrawerOpen(false)}
            className="fixed inset-0 md:max-lg:start-[88px] bg-black/40 backdrop-blur-[2px] animate-gold-backdrop-in"
          />
          <aside className="relative z-10 w-80 max-w-[86vw] h-full gold-glass-surface flex flex-col justify-between overflow-y-auto animate-gold-glass-in">
            <div className="p-4 space-y-4">
              {/* Top Bar */}
              <div className="flex items-center justify-between border-b border-[#C49A3A]/25 pb-3">
                <span className="text-sm font-bold">
                  {pick(locale, 'Reading Settings', 'വായനാ സെറ്റിങ്സ്', 'إعدادات القراءة')}
                </span>
                <button
                  type="button"
                  onClick={() => setLeftDrawerOpen(false)}
                  aria-label={pick(locale, 'Close', 'അടയ്ക്കുക', 'إغلاق')}
                  className="p-1.5 rounded-xl hover:bg-[#C49A3A]/20"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* 1. Go to page */}
              <form onSubmit={handleGoToPage} className="space-y-1.5">
                <label
                  htmlFor="reader-goto-page"
                  className="block text-xs font-semibold opacity-80"
                >
                  {pick(locale, `Go to page (1 - ${maxBookPage})`, `പേജിലേക്ക് പോകുക (1 - ${maxBookPage})`, `الانتقال إلى صفحة (1 - ${maxBookPage})`)}
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="reader-goto-page"
                    type="number"
                    min={1}
                    max={maxBookPage}
                    value={goToPageInput}
                    onChange={(e) => {
                      setGoToPageInput(e.target.value);
                      if (goToPageError) setGoToPageError(null);
                    }}
                    className="flex-1 min-w-0 rounded-xl border border-[#C49A3A]/35 bg-surface px-3 py-2 text-xs font-mono text-foreground focus:outline-none focus:border-primary"
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold shrink-0"
                  >
                    {pick(locale, 'Go', 'പോകുക', 'انتقال')}
                  </button>
                </div>
                {goToPageError && (
                  <p className="text-[11px] text-red-500 font-medium">{goToPageError}</p>
                )}
              </form>

              {/* 2. Bookmark / Favorite for the current page */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleBookmarkPage}
                  className={`rounded-xl px-3 py-2.5 flex items-center justify-between gap-1.5 text-xs font-semibold ${
                    bookmarked ? 'gold-glass-item-active' : 'gold-glass-item'
                  }`}
                >
                  <span className="truncate">
                    {bookmarked ? dict.reader.bookmarked : dict.reader.bookmarkPage}
                  </span>
                  <Bookmark
                    className={`w-4 h-4 shrink-0 ${bookmarked ? 'fill-current text-primary-strong' : ''}`}
                  />
                </button>

                <button
                  type="button"
                  onClick={() => void handleToggleFavorite()}
                  className={`rounded-xl px-3 py-2.5 flex items-center justify-between gap-1.5 text-xs font-semibold ${
                    isFavorited ? 'gold-glass-item-active' : 'gold-glass-item'
                  }`}
                >
                  <span className="truncate">
                    {isFavorited
                      ? pick(locale, 'Favorited', 'ഇഷ്ടപ്പെട്ടത്', 'في المفضلة')
                      : pick(locale, 'Favorite', 'ഇഷ്ടം', 'المفضلة')}
                  </span>
                  <Heart
                    className={`w-4 h-4 shrink-0 transition-colors ${
                      isFavorited ? 'text-red-500 fill-red-500' : ''
                    }`}
                  />
                </button>
              </div>

              {/* 2b. Reading Mode (Vertical Scroll vs Horizontal Page Flip) */}
              <div className="space-y-1.5">
                <span className="block text-xs font-semibold opacity-80">
                  {pick(locale, 'Reading Mode', 'വായനാ രീതി', 'وضع القراءة')}
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    aria-pressed={pageMode === 'single'}
                    onClick={() => setPageMode('single')}
                    className={`rounded-xl px-3 py-2.5 flex items-center justify-center gap-1.5 text-xs font-semibold transition-colors ${
                      pageMode === 'single' ? 'gold-glass-item-active' : 'gold-glass-item'
                    }`}
                  >
                    {pageMode === 'single' && <Check className="w-3.5 h-3.5 shrink-0 text-primary-strong" />}
                    <span>{pick(locale, 'Horizontal Flip', 'പേജ് മറിക്കൽ', 'تقليب أفقي')}</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={pageMode === 'scrollable'}
                    onClick={() => setPageMode('scrollable')}
                    className={`rounded-xl px-3 py-2.5 flex items-center justify-center gap-1.5 text-xs font-semibold transition-colors ${
                      pageMode === 'scrollable' ? 'gold-glass-item-active' : 'gold-glass-item'
                    }`}
                  >
                    {pageMode === 'scrollable' && <Check className="w-3.5 h-3.5 shrink-0 text-primary-strong" />}
                    <span>{pick(locale, 'Scrollable', 'സ്ക്രോൾ', 'تمرير عمودي')}</span>
                  </button>
                </div>
              </div>

              {/* 3. Font picker (Dropdown) */}
              <div className="space-y-1.5">
                <span className="block text-xs font-semibold opacity-80">
                  {dict.reader.fontFamily}
                </span>
                <GoldGlassDropdown
                  variant="popover"
                  ariaLabel={dict.reader.fontFamily}
                  value={fontFamily}
                  onChange={(val) => changeType({ fontFamily: val as ReaderFont })}
                  options={[
                    { value: 'scheherazade', label: 'Scheherazade New' },
                    { value: 'naskh', label: 'Noto Naskh Arabic' },
                    { value: 'amiri', label: 'Amiri (Classical)' },
                  ]}
                />
              </div>

              {/* 4. Font size (ZoomOut / current px / ZoomIn) */}
              <div className="space-y-1.5">
                <span className="block text-xs font-semibold opacity-80">
                  {pick(locale, 'Font Size', 'അക്ഷര വലുപ്പം', 'حجم الخط')}
                </span>
                <div className="flex items-center justify-between gap-2 rounded-xl gold-glass-item px-3 py-2">
                  <button
                    type="button"
                    disabled={activeFontSize <= minFontSize}
                    onClick={() =>
                      changeType({ fontSize: Math.max(minFontSize, activeFontSize - 1) })
                    }
                    aria-label={pick(locale, 'Decrease Font Size', 'അക്ഷരം ചെറുതാക്കുക', 'تصغير الخط')}
                    className="p-1.5 rounded-lg hover:bg-[#C49A3A]/20 disabled:opacity-35"
                  >
                    <ZoomOut className="w-4 h-4 text-primary-strong" />
                  </button>
                  <span className="font-mono text-xs font-bold tabular-nums">
                    {readerStyle === 'book'
                      ? `${Math.round((activeFontSize / sheetAutoFont) * 100)}%`
                      : `${activeFontSize}px`}
                  </span>
                  <button
                    type="button"
                    disabled={activeFontSize >= maxFontSize}
                    onClick={() =>
                      changeType({ fontSize: Math.min(maxFontSize, activeFontSize + 1) })
                    }
                    aria-label={pick(locale, 'Increase Font Size', 'അക്ഷരം വലുതാക്കുക', 'تكبير الخط')}
                    className="p-1.5 rounded-lg hover:bg-[#C49A3A]/20 disabled:opacity-35"
                  >
                    <ZoomIn className="w-4 h-4 text-primary-strong" />
                  </button>
                </div>
              </div>

              {/* 5. Line spacing slider (1.7 to 2.6, step 0.1) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-semibold opacity-80">
                  <span>{pick(locale, 'Line Spacing', 'വരി അകലം', 'تباعد الأسطر')}</span>
                  <span className="font-mono font-bold tabular-nums">
                    {activeLineHeight.toFixed(1)}
                  </span>
                </div>
                <div className="rounded-xl gold-glass-item px-3 py-2.5">
                  <input
                    type="range"
                    min={lineHeightRange.min}
                    max={lineHeightRange.max}
                    step={0.1}
                    value={activeLineHeight}
                    onChange={(e) =>
                      changeType({ lineHeight: Number(Number.parseFloat(e.target.value).toFixed(1)) })
                    }
                    aria-label={pick(locale, 'Line Spacing', 'വരി അകലം', 'تباعد الأسطر')}
                    className="w-full accent-[#C49A3A] cursor-pointer"
                  />
                </div>
              </div>

              {/* 6. Reader style (Digital | Book) */}
              <div className="space-y-1.5">
                <span className="block text-xs font-semibold opacity-80">
                  {pick(locale, 'Reading style', 'പേജ് സ്റ്റൈൽ', 'نمط القراءة')}
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: 'digital', label: pick(locale, 'Digital', 'ഡിജിറ്റൽ', 'رقمي') },
                      { id: 'book', label: pick(locale, 'Book', 'കിതാബ്', 'كتاب') },
                    ] as const
                  ).map((opt) => {
                    const selected = readerStyle === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setReaderStyle(opt.id)}
                        className={`rounded-xl py-2.5 px-2 text-xs font-semibold flex items-center justify-center gap-1 ${
                          selected ? 'gold-glass-item-active' : 'gold-glass-item'
                        }`}
                      >
                        {selected && <Check className="w-3.5 h-3.5 shrink-0 text-primary-strong" />}
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 6b. Reader tone: light / dark (reader only, independent of the app theme) */}
              <button
                type="button"
                role="switch"
                aria-checked={readerIsDark}
                onClick={() => setReaderTone(readerIsDark ? 'light' : 'dark')}
                className="w-full rounded-xl gold-glass-item px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold"
              >
                <span>{pick(locale, 'Night reading', 'രാത്രി വായന', 'القراءة الليلية')}</span>
                <span
                  dir="ltr"
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                    readerIsDark ? 'bg-[#C49A3A]' : 'bg-black/20 rdark:bg-white/20'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform ${
                      readerIsDark ? 'translate-x-[1.125rem]' : 'translate-x-1'
                    }`}
                  />
                </span>
              </button>

              {/* 6c. Heavier text (slightly bolder strokes, easier on phone screens) */}
              <button
                type="button"
                role="switch"
                aria-checked={heavierText}
                onClick={() => changeType({ heavy: !heavierText })}
                className="w-full rounded-xl gold-glass-item px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold"
              >
                <span>{pick(locale, 'Heavier text', 'കട്ടിയുള്ള അക്ഷരം', 'تثخين الخط')}</span>
                <span
                  dir="ltr"
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                    heavierText ? 'bg-[#C49A3A]' : 'bg-black/20 rdark:bg-white/20'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform ${
                      heavierText ? 'translate-x-[1.125rem]' : 'translate-x-1'
                    }`}
                  />
                </span>
              </button>

              {/* 7. Harakat show/hide switch */}
              <button
                type="button"
                role="switch"
                aria-checked={showHarakat}
                onClick={() => setShowHarakat((v) => !v)}
                className="w-full rounded-xl gold-glass-item px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold"
              >
                <span>{pick(locale, 'Show Harakat', 'ഹറകത്ത് കാണിക്കുക', 'إظهار التشكيل')}</span>
                <span
                  dir="ltr"
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                    showHarakat ? 'bg-[#C49A3A]' : 'bg-black/20 rdark:bg-white/20'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform ${
                      showHarakat ? 'translate-x-[1.125rem]' : 'translate-x-1'
                    }`}
                  />
                </span>
              </button>

              {/* 8. Share page */}
              <button
                type="button"
                onClick={() => void handleSharePage()}
                className="w-full rounded-xl gold-glass-item px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold"
              >
                <span>{pick(locale, 'Share Page', 'പേജ് ഷെയർ ചെയ്യുക', 'مشاركة الصفحة')}</span>
                <Share2 className="w-4 h-4 text-primary-strong shrink-0" />
              </button>
            </div>

            {/* 9. Reset to default (at the very bottom, visually separated, single-tap) */}
            <div className="p-4 border-t border-[#C49A3A]/30">
              <button
                type="button"
                onClick={handleResetDefaults}
                className="w-full rounded-xl gold-glass-item px-3.5 py-2.5 flex items-center justify-center gap-2 text-xs font-bold text-primary-strong hover:bg-[#C49A3A]/15"
              >
                <RotateCcw className="w-4 h-4 shrink-0" />
                <span>{pick(locale, 'Reset to Default', 'പഴയപടിയാക്കുക', 'استعادة الافتراضي')}</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* ================================================================== */}
      {/* RIGHT SLIDE-OVER DRAWER: Book Index (Sections & Volumes)           */}
      {/* ================================================================== */}
      {rightIndexOpen && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex justify-end">
          <div
            onClick={() => setRightIndexOpen(false)}
            className="fixed inset-0 bg-black/40 backdrop-blur-[2px] animate-gold-backdrop-in"
          />
          <aside className="relative z-10 w-80 max-w-[86vw] h-full gold-glass-surface flex flex-col overflow-hidden animate-gold-glass-in">
            <div className="p-4 flex items-center justify-between gold-glass-header shrink-0">
              <span className="text-sm font-bold flex items-center gap-2">
                <List className="w-4 h-4 text-primary-strong" />
                <span>{dict.reader.toc}</span>
              </span>
              <button
                type="button"
                onClick={() => setRightIndexOpen(false)}
                aria-label={pick(locale, 'Close', 'അടയ്ക്കുക', 'إغلاق')}
                className="p-1.5 rounded-xl hover:bg-[#C49A3A]/20"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-3">
              {volumes.length > 1 && (
                <div className="space-y-2 pb-2.5 border-b border-[#C49A3A]/25">
                  <div className="flex flex-wrap gap-1.5">
                    {volumes.map((vol) => (
                      <button
                        key={vol.id}
                        type="button"
                        onClick={() => setSelectedIndexVol(vol.volume_number)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
                          vol.volume_number === selectedIndexVol
                            ? 'gold-glass-item-active'
                            : 'gold-glass-item'
                        }`}
                      >
                        {dict.reader.volume} {vol.volume_label || vol.volume_number}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {(() => {
                const activeVol =
                  volumes.length > 1
                    ? volumes.find((v) => v.volume_number === selectedIndexVol)
                    : null;
                let visibleSections = activeVol
                  ? sections.filter((sec) => sec.volume_id === activeVol.id)
                  : sections;
                if (activeVol && visibleSections.length === 0) {
                  visibleSections = sections.filter(
                    (sec) =>
                      sec.start_page_number >= activeVol.start_page &&
                      sec.start_page_number <= activeVol.end_page
                  );
                }

                const currentPageNum =
                  pageMode === 'single' ? activeHorizPageNum : page.page_number;
                let activeSectionId: string | null = null;
                let bestStartPage = -1;
                for (const sec of visibleSections) {
                  if (
                    sec.start_page_number <= currentPageNum &&
                    sec.start_page_number >= bestStartPage
                  ) {
                    bestStartPage = sec.start_page_number;
                    activeSectionId = sec.id;
                  }
                }
                if (!activeSectionId && visibleSections.length > 0) {
                  activeSectionId = visibleSections[0].id;
                }

                return visibleSections.length > 0 ? (
                  <div className="space-y-1">
                    {visibleSections.map((sec) => {
                      const isActiveSec = sec.id === activeSectionId;
                      return (
                        <Link
                          key={sec.id}
                          href={`/read/${book.slug}/${sec.start_page_number}${isFromSaved ? '?from=saved' : ''}`}
                          data-active-section={isActiveSec ? 'true' : undefined}
                          onClick={() => setRightIndexOpen(false)}
                          dir="rtl"
                          lang="ar"
                          className={`flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-sm font-arabic transition-colors ${
                            isActiveSec ? 'gold-glass-item-active' : 'gold-glass-item'
                          }`}
                        >
                          <span className="truncate">{sec.title_ar}</span>
                          <span className="text-xs font-mono opacity-75 shrink-0">
                            {sec.start_page_number}
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs opacity-75 p-2">{dict.reader.noToc}</p>
                );
              })()}
            </div>
          </aside>
        </div>
      )}

      <TextReportModal
        open={reportDraft !== null}
        locale={locale}
        selectedText={reportDraft?.text ?? ''}
        submitting={reportSubmitting}
        onClose={() => setReportDraft(null)}
        onSubmit={(values) => void handleSubmitReport(values)}
      />

      {/* ================================================================== */}
      {/* GOLD GLASSMORPHISM MODALS: In-Book Search, AI Search, Note, Info   */}
      {/* ================================================================== */}
      <GoldGlassModal
        open={activeModal === 'search'}
        onClose={() => setActiveModal('none')}
        title={dict.reader.inBookSearch}
        icon={<Search className="w-4 h-4 text-primary-strong" />}
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const trimmed = bookQuery.trim();
              if (trimmed.length < 2) return;
              setActiveModal('none');
              router.push(
                `/search?mode=text&q=${encodeURIComponent(trimmed)}&books=${encodeURIComponent(book.id)}`
              );
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={bookQuery}
              onChange={(e) => setBookQuery(e.target.value)}
              placeholder={dict.reader.searchInBookPlaceholder}
              className="flex-1 rounded-xl border border-[#C49A3A]/35 bg-surface px-3.5 py-2 text-sm font-arabic text-foreground focus:outline-none focus:border-primary"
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
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {bookHits.length === 0 ? (
                <p className="text-xs opacity-75">{dict.reader.noBookHits}</p>
              ) : (
                bookHits.map((hit) => (
                  <Link
                    key={hit.text_block_id}
                    href={
                      isFromSaved
                        ? `${hit.readerUrl}${hit.readerUrl.includes('?') ? '&' : '?'}from=saved`
                        : hit.readerUrl
                    }
                    onClick={() => setActiveModal('none')}
                    className="block rounded-xl gold-glass-item p-3 space-y-1"
                  >
                    <div className="flex items-center justify-between text-[11px] text-primary-strong font-semibold">
                      <span>
                        {dict.reader.volume} {hit.volume_label || hit.volume_number} /{' '}
                        {dict.reader.page} {hit.printed_page_number ?? hit.page_number}
                      </span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </div>
                    <p dir="rtl" lang="ar" className="text-sm font-arabic line-clamp-2">
                      {cleanShamelaPlainText(hit.original_text)}
                    </p>
                  </Link>
                ))
              )}
            </div>
          )}
        </div>
      </GoldGlassModal>

      <GoldGlassModal
        open={activeModal === 'ai'}
        onClose={() => setActiveModal('none')}
        title={pick(locale, 'AI Search in This Book', 'ഈ കിതാബിൽ AI തിരയൽ', 'البحث الذكي في هذا الكتاب')}
        icon={<Sparkles className="w-4 h-4 text-primary-strong" />}
        maxWidthClass="max-w-md"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const q = aiQuery.trim() || book.title_ar;
            setActiveModal('none');
            router.push(
              `/research?q=${encodeURIComponent(q)}&books=${encodeURIComponent(book.id)}`
            );
          }}
          className="space-y-3"
        >
          <textarea
            rows={3}
            value={aiQuery}
            onChange={(e) => setAiQuery(e.target.value)}
            placeholder={
              pick(locale, 'Ask a question about this book...', 'ഈ കിതാബിനെക്കുറിച്ച് ചോദിക്കൂ...', 'اسأل عن مسألة في هذا الكتاب...')
            }
            className="w-full rounded-xl border border-[#C49A3A]/35 bg-surface px-3.5 py-2.5 text-sm font-arabic text-foreground focus:outline-none focus:border-primary resize-none"
          />
          <button
            type="submit"
            className="w-full rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground py-2.5 text-xs font-semibold"
          >
            {pick(locale, 'Continue to AI Search', 'AI-യോട് ചോദിക്കുക', 'إرسال إلى البحث الذكي')}
          </button>
        </form>
      </GoldGlassModal>

      <GoldGlassModal
        open={activeModal === 'about_book'}
        onClose={() => setActiveModal('none')}
        title={pick(locale, 'About the Book', 'കിതാബിനെക്കുറിച്ച്', 'بطاقة الكتاب')}
        icon={<Info className="w-4 h-4 text-primary-strong" />}
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-3 text-xs max-h-[70vh] overflow-y-auto">
          <div className="rounded-xl gold-glass-item p-3.5 space-y-1">
            <span className="text-[11px] opacity-75">{pick(locale, 'Title', 'കിതാബ്', 'الكتاب')}</span>
            <p dir="rtl" lang="ar" className="font-classical text-lg font-bold">
              {book.title_ar}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="rounded-xl gold-glass-item p-3 space-y-0.5">
              <span className="text-[11px] opacity-75">{pick(locale, 'Author', 'മുസന്നിഫ്', 'المؤلف')}</span>
              <p dir="rtl" lang="ar" className="font-arabic font-bold">
                {book.author_name_ar || '—'}
              </p>
            </div>

            <div className="rounded-xl gold-glass-item p-3 space-y-0.5">
              <span className="text-[11px] opacity-75">{pick(locale, 'Publisher', 'പ്രസാധകർ', 'الناشر')}</span>
              <p dir="rtl" lang="ar" className="font-arabic font-bold">
                {book.publisher_ar || book.publisher_en || '—'}
              </p>
            </div>

            <div className="rounded-xl gold-glass-item p-3 space-y-0.5">
              <span className="text-[11px] opacity-75">{pick(locale, 'Edition', 'പതിപ്പ്', 'الطبعة')}</span>
              <p dir="rtl" lang="ar" className="font-arabic font-bold">
                {book.edition_number || book.edition_name_ar || '—'}
              </p>
              {book.edition_name_ar && book.edition_number && (
                <p dir="rtl" lang="ar" className="font-arabic">
                  {book.edition_name_ar}
                </p>
              )}
            </div>

            <div className="rounded-xl gold-glass-item p-3 space-y-0.5">
              <span className="text-[11px] opacity-75">{pick(locale, 'Publication Year', 'പ്രസിദ്ധീകരിച്ച വർഷം', 'سنة النشر')}</span>
              <p className="font-bold">
                {book.publication_year_hijri || book.publication_year_gregorian
                  ? `${book.publication_year_hijri ? `${book.publication_year_hijri} هـ` : ''}${
                      book.publication_year_hijri && book.publication_year_gregorian ? ' • ' : ''
                    }${book.publication_year_gregorian ? `${book.publication_year_gregorian} م` : ''}`
                  : '—'}
              </p>
            </div>

            <div className="rounded-xl gold-glass-item p-3 space-y-0.5">
              <span className="text-[11px] opacity-75">{pick(locale, 'Editor (Muhaqqiq)', 'മുഹഖ്ഖിഖ്', 'المحقق')}</span>
              <p dir="rtl" lang="ar" className="font-arabic font-bold">
                {book.investigator_ar || '—'}
              </p>
            </div>

            <div className="rounded-xl gold-glass-item p-3 space-y-0.5">
              <span className="text-[11px] opacity-75">{pick(locale, 'Discipline / Madhhab / Source', 'ഫന്ന് / മദ്ഹബ് / ഉറവിടം', 'الفن / المذهب / المصدر')}</span>
              <p className="font-bold">
                {[
                  book.category_name_ar,
                  madhhabNameAr(book.madhhab),
                  book.original_source?.toUpperCase(),
                ]
                  .filter(Boolean)
                  .join(' • ') || '—'}
              </p>
            </div>
          </div>

          {(book.description_ar || book.description_en) && (
            <div className="rounded-xl gold-glass-item p-3.5 space-y-1">
              <span className="text-[11px] opacity-75">{pick(locale, 'Description', 'വിവരണം', 'نبذة')}</span>
              {book.description_ar && (
                <p dir="rtl" lang="ar" className="font-arabic leading-relaxed">
                  {book.description_ar}
                </p>
              )}
              {book.description_en && locale !== 'ar' && <p className="opacity-85">{book.description_en}</p>}
            </div>
          )}
        </div>
      </GoldGlassModal>

      <GoldGlassModal
        open={activeModal === 'about_author'}
        onClose={() => setActiveModal('none')}
        title={pick(locale, 'About the Author', 'മുസന്നിഫിനെക്കുറിച്ച്', 'ترجمة المؤلف')}
        icon={<User className="w-4 h-4 text-primary-strong" />}
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-3 text-xs max-h-[70vh] overflow-y-auto">
          <div className="rounded-xl gold-glass-item p-3.5 space-y-1">
            <p dir="rtl" lang="ar" className="font-classical text-lg font-bold">
              {book.author_name_ar || '—'}
            </p>
            {(book.author_kunya_ar || book.author_laqab_ar) && (
              <p dir="rtl" lang="ar" className="font-arabic opacity-80">
                {[book.author_kunya_ar, book.author_laqab_ar].filter(Boolean).join(' • ')}
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl gold-glass-item p-3 space-y-0.5">
              <span className="text-[11px] opacity-75">{pick(locale, 'Madhhab', 'മദ്ഹബ്', 'المذهب')}</span>
              <p className="font-bold">{madhhabNameAr(book.author_madhhab || book.madhhab) || '—'}</p>
            </div>
            <div className="rounded-xl gold-glass-item p-3 space-y-0.5">
              <span className="text-[11px] opacity-75">{pick(locale, 'Death Year', 'വഫാത്ത്', 'سنة الوفاة')}</span>
              <p className="font-bold">
                {book.author_death_hijri || book.author_death_gregorian
                  ? `${book.author_death_hijri ? `${book.author_death_hijri} هـ` : ''}${
                      book.author_death_hijri && book.author_death_gregorian ? ' • ' : ''
                    }${book.author_death_gregorian ? `${book.author_death_gregorian} م` : ''}`
                  : '—'}
              </p>
            </div>
          </div>

          {(book.author_biography_ar || book.author_biography_en) && (
            <div className="rounded-xl gold-glass-item p-3.5 space-y-1.5">
              <span className="text-[11px] opacity-75">{pick(locale, 'Biography', 'ജീവചരിത്രം', 'الترجمة')}</span>
              {book.author_biography_ar && (
                <p dir="rtl" lang="ar" className="font-arabic leading-relaxed">
                  {book.author_biography_ar}
                </p>
              )}
              {book.author_biography_en && locale !== 'ar' && (
                <p className="opacity-85 leading-relaxed">{book.author_biography_en}</p>
              )}
            </div>
          )}
        </div>
      </GoldGlassModal>
    </div>
  );
}
