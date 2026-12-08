'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Bookmark,
  Copy,
  Check,
  List,
  Search,
  Sparkles,
  StickyNote,
  X,
  Loader2,
  ArrowUpRight,
  BookOpen,
  Highlighter,
  PenTool,
  ZoomIn,
  ZoomOut,
  Info,
  User,
  SlidersHorizontal,
  ScrollText,
  FileText,
} from 'lucide-react';
import { stripHarakatForDisplay } from '@/lib/arabic/normalize';
import {
  parseShamelaPage,
  cleanShamelaPlainText,
  type ParsedBookLayer,
} from '@/lib/arabic/shamelaMarkup';
import {
  saveBookmarkAction,
  savePersonalNoteAction,
  saveAnnotationAction,
  getBookAnnotationsAction,
} from '@/lib/library/actions';
import { useUI } from '@/components/layout/UIProvider';
import { useTabState } from '@/components/layout/TabStateProvider';
import { recordRecentBook } from '@/components/home/RecentBooksSection';
import { SPenNotebook } from '@/components/reader/SPenNotebook';
import { GoldGlassModal } from '@/components/ui/GoldGlassModal';
import { GoldGlassDropdown } from '@/components/ui/GoldGlassDropdown';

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

type ReaderMode = 'read' | 'annotate' | 'notebook';
type PageDisplayMode = 'single' | 'scrollable';
type HighlightColor = 'gold' | 'amber' | 'rose' | 'sky';

const HIGHLIGHT_STYLES: Record<HighlightColor, string> = {
  gold: 'bg-[#F2E8D3] dark:bg-[#4A3E24]',
  amber: 'bg-amber-100 dark:bg-amber-900/45',
  rose: 'bg-rose-100 dark:bg-rose-900/45',
  sky: 'bg-sky-100 dark:bg-sky-900/45',
};

const HIGHLIGHT_SWATCHES: Array<{ id: HighlightColor; hex: string }> = [
  { id: 'gold', hex: '#C49A3A' },
  { id: 'amber', hex: '#F59E0B' },
  { id: 'rose', hex: '#F43F5E' },
  { id: 'sky', hex: '#0EA5E9' },
];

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
  };
}

export function TurathiReader({
  book,
  page,
  blocks,
  initialExtraPages = [],
  volumes,
  sections,
  prevPageNumber,
  nextPageNumber,
  userId,
  initialPrefs,
}: TurathiReaderProps) {
  const router = useRouter();
  const { dict, locale, sidebarExpanded } = useUI();
  const { setTabRoute } = useTabState();

  // Core Reader State
  const [readerMode, setReaderMode] = useState<ReaderMode>('read');
  const [pageMode, setPageMode] = useState<PageDisplayMode>(
    initialPrefs.pageMode ?? 'scrollable'
  );
  const [layerFilter, setLayerFilter] = useState<string>('all');
  const [showHarakat, setShowHarakat] = useState(initialPrefs.showHarakat);
  const [fontFamily, setFontFamily] = useState(initialPrefs.fontFamily);
  const baseFontSize = initialPrefs.fontSize || 22;
  const [lineHeight] = useState(initialPrefs.lineHeight);
  const [readerTheme] = useState(initialPrefs.readerTheme);
  const [zoom, setZoom] = useState(initialPrefs.zoom ?? 100);
  const prefsHydratedRef = useRef(false);

  // Drawers & Modals
  const [leftDrawerOpen, setLeftDrawerOpen] = useState(false);
  const [rightIndexOpen, setRightIndexOpen] = useState(false);
  const [subHeaderOpen, setSubHeaderOpen] = useState(false);
  const [selectedIndexVol, setSelectedIndexVol] = useState<number>(page.volume_number);
  const [activeModal, setActiveModal] = useState<
    'none' | 'search' | 'ai' | 'note' | 'about_book' | 'about_author'
  >('none');

  // Action feedback
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [bookmarked, setBookmarked] = useState(false);

  // Annotate mode state (block highlights + text selection highlights)
  const searchParams = useSearchParams();
  const [highlightColor, setHighlightColor] = useState<HighlightColor>('gold');
  const [highlights, setHighlights] = useState<Record<string, HighlightColor>>({});
  const [phraseHighlights, setPhraseHighlights] = useState<PhraseHighlight[]>([]);
  const [selectionPopover, setSelectionPopover] = useState<{
    text: string;
    top: number;
    left: number;
  } | null>(null);
  const [jumpHighlightQuery, setJumpHighlightQuery] = useState<string>(
    () => searchParams.get('q') || ''
  );
  const jumpHighlightMode: 'keyword' | 'phrase' =
    searchParams.get('m') === 'phrase' ? 'phrase' : 'keyword';
  const [selectedQuote, setSelectedQuote] = useState('');
  const [annotatingBlockId, setAnnotatingBlockId] = useState<string | null>(null);
  const [annotateToast, setAnnotateToast] = useState<string | null>(null);

  // In-book Search state
  const [bookQuery, setBookQuery] = useState('');
  const [bookSearchLoading, setBookSearchLoading] = useState(false);
  const [bookHits, setBookHits] = useState<InBookHit[]>([]);
  const [bookSearchDone, setBookSearchDone] = useState(false);

  // AI Search state (scoped to this book)
  const [aiQuery, setAiQuery] = useState('');

  // Quick personal note / annotation state
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [noteSaving, setNoteSaving] = useState(false);
  const [noteMessage, setNoteMessage] = useState<string | null>(null);

  // Scrollable Mode lazy-loaded pages (pre-hydrated with initialExtraPages from SSR)
  const [loadedPages, setLoadedPages] = useState<
    Array<{ page: ReaderPageData; blocks: ReaderBlock[] }>
  >(() => [{ page, blocks }, ...initialExtraPages]);
  const [hasMoreScroll, setHasMoreScroll] = useState(
    initialExtraPages.length > 0 ? initialExtraPages.length >= 2 : Boolean(nextPageNumber)
  );
  const [loadingMoreScroll, setLoadingMoreScroll] = useState(false);
  const scrollSentinelRef = useRef<HTMLDivElement | null>(null);

  // Horizontal RTL Swipe Mode state (caches prev 2 + next 6 pages for zero-lag flipping)
  const [horizontalPages, setHorizontalPages] = useState<
    Array<{ page: ReaderPageData; blocks: ReaderBlock[] }>
  >(() => [{ page, blocks }, ...initialExtraPages]);
  const [activeHorizPageNum, setActiveHorizPageNum] = useState<number>(page.page_number);
  const horizontalCarouselRef = useRef<HTMLDivElement | null>(null);
  const horizFetchingRef = useRef<Set<string>>(new Set());
  const horizScrollRafRef = useRef<number | null>(null);

const SELECTION_COLORS = [
  { id: 'yellow', label: 'Yellow', hex: '#FDE047' },
  { id: 'red', label: 'Red', hex: '#FDA4AF' },
  { id: 'blue', label: 'Blue', hex: '#93C5FD' },
  { id: 'green', label: 'Green', hex: '#86EFAC' },
  { id: 'orange', label: 'Orange', hex: '#FDBA74' },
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
            i % 2 === 1 ? { text: p, bg: '#FDE047', isJump: true } : { text: p }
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
        style={{ backgroundColor: seg.bg, color: '#171717' }}
        className={`rounded px-0.5 ${seg.isJump ? 'font-semibold shadow-2xs' : ''}`}
      >
        {seg.text}
      </mark>
    ) : (
      <React.Fragment key={i}>{seg.text}</React.Fragment>
    )
  );
}

  const volDisplay = page.volume_label || String(page.volume_number);
  const pageDisplay = page.printed_page_number ?? page.page_number;
  const highlightsKey = `funun_highlights_v1_${book.slug}_${page.page_number}`;
  const prefsStorageKey = `funun_reader_prefs_v1_${userId ?? 'guest'}`;

  // Hydrate guest/local preferences on mount
  useEffect(() => {
    try {
      const raw = localStorage.getItem(prefsStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<{
          zoom: number;
          fontFamily: 'amiri' | 'scheherazade' | 'naskh';
          showHarakat: boolean;
          pageMode: PageDisplayMode;
        }>;
        if (!userId) {
          if (typeof parsed.zoom === 'number') setZoom(parsed.zoom);
          if (
            parsed.fontFamily === 'amiri' ||
            parsed.fontFamily === 'scheherazade' ||
            parsed.fontFamily === 'naskh'
          ) {
            setFontFamily(parsed.fontFamily);
          }
          if (typeof parsed.showHarakat === 'boolean') {
            setShowHarakat(parsed.showHarakat);
          }
          if (parsed.pageMode === 'single' || parsed.pageMode === 'scrollable') {
            setPageMode(parsed.pageMode);
          }
        }
      }
    } catch {
      // Ignore storage errors
    } finally {
      prefsHydratedRef.current = true;
    }
  }, [prefsStorageKey, userId]);

  // Auto-save reader settings for this user (localStorage + Supabase profile)
  useEffect(() => {
    if (!prefsHydratedRef.current) return;

    const payload = { zoom, fontFamily, showHarakat, pageMode };
    try {
      localStorage.setItem(prefsStorageKey, JSON.stringify(payload));
    } catch {
      // Ignore storage errors
    }

    if (!userId) return;
    const timer = window.setTimeout(() => {
      void fetch('/api/v1/auth/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }).catch(() => {});
    }, 400);

    return () => window.clearTimeout(timer);
  }, [zoom, fontFamily, showHarakat, pageMode, prefsStorageKey, userId]);

  // Sync loadedPages, horizontalPages & selectedIndexVol when route page changes
  useEffect(() => {
    const initialList = [{ page, blocks }, ...initialExtraPages];
    setLoadedPages(initialList);
    setHorizontalPages(initialList);
    setActiveHorizPageNum(page.page_number);
    horizFetchingRef.current.clear();
    setHasMoreScroll(
      initialExtraPages.length > 0 ? initialExtraPages.length >= 2 : Boolean(nextPageNumber)
    );
    setSelectedIndexVol(page.volume_number);
  }, [page, blocks, initialExtraPages, nextPageNumber]);

  const fetchHorizontalBatch = useCallback(
    async (startPage: number, limit: number) => {
      const key = `${startPage}:${limit}`;
      if (startPage < 1 || horizFetchingRef.current.has(key)) return;
      horizFetchingRef.current.add(key);
      try {
        const res = await fetch(
          `/api/v1/books/${encodeURIComponent(book.slug)}/pages?editionId=${encodeURIComponent(
            book.edition_id
          )}&start=${startPage}&limit=${limit}`
        );
        if (!res.ok) return;
        const data = await res.json();
        const incoming = Array.isArray(data.pages)
          ? (data.pages as Array<{ page: ReaderPageData; blocks: ReaderBlock[] }>)
          : [];
        if (incoming.length === 0) return;

        setHorizontalPages((prev) => {
          const map = new Map<number, { page: ReaderPageData; blocks: ReaderBlock[] }>();
          for (const item of prev) map.set(item.page.page_number, item);
          for (const item of incoming) map.set(item.page.page_number, item);
          return Array.from(map.values()).sort(
            (a, b) => a.page.page_number - b.page.page_number
          );
        });
      } catch {
        // Silent background prefetch
      }
    },
    [book.slug, book.edition_id]
  );

  // Preload 6 pages ahead and 2 pages behind in Horizontal RTL Swipe mode
  useEffect(() => {
    if (pageMode !== 'single' || readerMode === 'notebook') return;
    if (horizontalPages.length === 0) return;

    const currentIdx = horizontalPages.findIndex(
      (p) => p.page.page_number === activeHorizPageNum
    );
    const firstNum = horizontalPages[0].page.page_number;
    const lastNum = horizontalPages[horizontalPages.length - 1].page.page_number;

    const pagesAhead = currentIdx >= 0 ? horizontalPages.length - 1 - currentIdx : 0;
    const pagesBehind = currentIdx >= 0 ? currentIdx : 0;

    if (pagesAhead < 5) {
      void fetchHorizontalBatch(lastNum + 1, 6);
    }
    if (pagesBehind < 2 && firstNum > 1) {
      const prevStart = Math.max(1, firstNum - 3);
      void fetchHorizontalBatch(prevStart, firstNum - prevStart);
    }
  }, [pageMode, readerMode, activeHorizPageNum, horizontalPages, fetchHorizontalBatch]);

  const scrollToHorizSlide = useCallback(
    (targetPageNum: number, instant = false) => {
      const container = horizontalCarouselRef.current;
      if (!container) return;
      const slide = container.querySelector<HTMLElement>(
        `[data-page-num="${targetPageNum}"]`
      );
      if (!slide) return;
      slide.scrollIntoView({
        behavior: instant ? 'auto' : 'smooth',
        inline: 'start',
        block: 'nearest',
      });
      setActiveHorizPageNum(targetPageNum);
    },
    []
  );

  const activeHorizPageNumRef = useRef<number>(page.page_number);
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

  const handleHorizontalScroll = useCallback(() => {
    if (horizScrollRafRef.current !== null) return;
    horizScrollRafRef.current = window.requestAnimationFrame(() => {
      horizScrollRafRef.current = null;
      const container = horizontalCarouselRef.current;
      if (!container) return;
      const slides = Array.from(
        container.querySelectorAll<HTMLElement>('[data-page-num]')
      );
      if (slides.length === 0) return;
      const containerRect = container.getBoundingClientRect();
      const centerX = containerRect.left + containerRect.width / 2;

      let closestNum = activeHorizPageNum;
      let closestDist = Infinity;
      for (const el of slides) {
        const rect = el.getBoundingClientRect();
        const dist = Math.abs(rect.left + rect.width / 2 - centerX);
        if (dist < closestDist) {
          closestDist = dist;
          const num = Number(el.dataset.pageNum);
          if (Number.isFinite(num)) closestNum = num;
        }
      }

      if (closestNum !== activeHorizPageNum) {
        setActiveHorizPageNum(closestNum);
        const nextReadUrl = `/read/${book.slug}/${closestNum}`;
        window.history.replaceState(null, '', nextReadUrl);
        setTabRoute('library', nextReadUrl);
      }
    });
  }, [activeHorizPageNum, book.slug, setTabRoute]);

  // Record recent book visit (localStorage + cross-device Supabase profile)
  useEffect(() => {
    const entry = {
      slug: book.slug,
      title_ar: book.title_ar,
      author_name_ar: book.author_name_ar,
      volume_label: volDisplay,
      page_number: page.page_number,
    };
    recordRecentBook(entry);

    if (!userId) return;
    void fetch('/api/v1/auth/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        recentBook: { ...entry, openedAt: Date.now() },
      }),
    }).catch(() => {});
  }, [book.slug, book.title_ar, book.author_name_ar, volDisplay, page.page_number, userId]);

  // Load saved highlights for this page
  useEffect(() => {
    try {
      const raw = localStorage.getItem(highlightsKey);
      if (raw) setHighlights(JSON.parse(raw));
      else setHighlights({});
    } catch {
      setHighlights({});
    }
  }, [highlightsKey]);

  const loadMorePages = useCallback(async () => {
    if (loadingMoreScroll || !hasMoreScroll) return;
    const lastLoaded = loadedPages[loadedPages.length - 1];
    if (!lastLoaded) return;

    setLoadingMoreScroll(true);
    try {
      const nextStart = lastLoaded.page.page_number + 1;
      const res = await fetch(
        `/api/v1/books/${encodeURIComponent(book.slug)}/pages?editionId=${encodeURIComponent(
          book.edition_id
        )}&start=${nextStart}&limit=8`
      );
      if (!res.ok) {
        setHasMoreScroll(false);
        return;
      }
      const data = await res.json();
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
      setHasMoreScroll(false);
    } finally {
      setLoadingMoreScroll(false);
    }
  }, [book.slug, book.edition_id, hasMoreScroll, loadedPages, loadingMoreScroll]);

  // IntersectionObserver for smooth Scrollable Mode lazy loading
  useEffect(() => {
    if (pageMode !== 'scrollable' || !hasMoreScroll || readerMode === 'notebook') return;
    const el = scrollSentinelRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          void loadMorePages();
        }
      },
      { rootMargin: '900px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [pageMode, hasMoreScroll, readerMode, loadMorePages]);

  const toggleBlockHighlight = (itemKey: string) => {
    setHighlights((prev) => {
      const next = { ...prev };
      if (next[itemKey] === highlightColor) {
        delete next[itemKey];
      } else {
        next[itemKey] = highlightColor;
      }
      try {
        localStorage.setItem(highlightsKey, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const phraseHighlightsKey = `funun_phrase_highlights_v1_${book.slug}_${page.page_number}`;

  useEffect(() => {
    if (userId) {
      let active = true;
      const activePageNum = pageMode === 'single' ? activeHorizPageNum : page.page_number;
      void getBookAnnotationsAction(book.id).then((items) => {
        if (!active) return;
        setPhraseHighlights(
          items
            .filter((it) => it.pageNumber === activePageNum || it.pageNumber === page.page_number)
            .map((it) => ({ id: it.id, text: it.text, hex: it.hex }))
        );
      });
      return () => {
        active = false;
      };
    }
    try {
      const raw = localStorage.getItem(phraseHighlightsKey);
      if (raw) setPhraseHighlights(JSON.parse(raw));
      else setPhraseHighlights([]);
    } catch {
      setPhraseHighlights([]);
    }
  }, [activeHorizPageNum, book.id, page.page_number, pageMode, phraseHighlightsKey, userId]);

  // Temporary yellow discovery highlight + smooth scroll when jumping from Text Search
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
    }, 7000);
    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(clearTimer);
    };
  }, [jumpHighlightQuery]);

  // Auto-select the matching volume & scroll to active section when Right Index Drawer opens
  useEffect(() => {
    if (!rightIndexOpen) return;
    const currentPageNum = pageMode === 'single' ? activeHorizPageNum : page.page_number;
    const matchingVol = volumes.find(
      (v) => currentPageNum >= v.start_page && currentPageNum <= v.end_page
    );
    if (matchingVol) {
      setSelectedIndexVol(matchingVol.volume_number);
    }
    const timer = window.setTimeout(() => {
      const activeEl = document.querySelector<HTMLElement>('[data-active-section="true"]');
      if (activeEl) {
        activeEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 80);
    return () => window.clearTimeout(timer);
  }, [rightIndexOpen, pageMode, activeHorizPageNum, page.page_number, volumes]);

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
    setSelectionPopover({ text: sel, top: clampedTop, left: clampedLeft });
    setSelectedQuote(sel);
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
    const textToHighlight = selectionPopover?.text || selectedQuote;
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
    setSelectedQuote('');
    window.getSelection()?.removeAllRanges();

    if (!userId) {
      setAnnotateToast(
        locale === 'ar'
          ? 'سجّل الدخول لحفظ التظليل في مساحتك'
          : 'Sign in to save highlights to your Workspace'
      );
      setTimeout(() => setAnnotateToast(null), 2500);
      return;
    }

    const activePageNum = pageMode === 'single' ? activeHorizPageNum : page.page_number;
    const res = await saveAnnotationAction({
      bookId: book.id,
      pageId: page.id,
      slug: book.slug,
      pageNumber: activePageNum,
      title: `${book.title_ar} — ج ${volDisplay} / ص ${pageDisplay}`,
      text: textToHighlight,
      hex,
    });
    if (res.ok && res.id) {
      setPhraseHighlights((prev) =>
        prev.map((item) => (item.id === tempId ? { ...item, id: res.id as string } : item))
      );
      setAnnotateToast(
        locale === 'ar'
          ? 'تم التظليل والحفظ في مساحتك'
          : 'Highlighted & saved to your Workspace'
      );
      setTimeout(() => setAnnotateToast(null), 2500);
    } else {
      setPhraseHighlights((prev) => prev.filter((item) => item.id !== tempId));
      setAnnotateToast(res.error || 'Could not save highlight.');
      setTimeout(() => setAnnotateToast(null), 2500);
    }
  };

  const handleSaveSelectedHighlight = async () => {
    if (!selectedQuote) return;
    const res = await saveBookmarkAction({
      bookId: book.id,
      editionId: book.edition_id,
      volumeId: page.volume_id,
      pageId: page.id,
      bookmarkType: 'quotation',
      quotedOriginalText: selectedQuote,
      label: `${book.title_ar} — ج ${volDisplay} / ص ${pageDisplay}`,
    });
    if (res.ok) {
      setAnnotateToast(
        locale === 'ar' ? 'تم حفظ الاقتباس والتظليل في مساحتك' : 'Highlight saved to your Workspace'
      );
      setSelectedQuote('');
      window.getSelection()?.removeAllRanges();
      setTimeout(() => setAnnotateToast(null), 2500);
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
      tags: ['annotation', book.title_ar],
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
  const shortMainTitle = rawMeta.includes('وحواشي')
    ? rawMeta.split('وحواشي')[0].trim()
    : rawMeta.split(' - ')[0].trim();
  const mainBookLabel = `المتن: ${shortMainTitle}`;

  type LayeredBlockItem = {
    block: ReaderBlock;
    layer: ParsedBookLayer;
    itemKey: string;
  };

  const buildLayeredItems = (pageBlocks: ReaderBlock[]) => {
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
          items.push({
            block,
            layer,
            itemKey: `${block.id}-${layer.key}`,
          });
        }
      }
    }
    return items;
  };

  const pagesToRender =
    pageMode === 'scrollable' ? loadedPages : horizontalPages;

  // Universal layer discovery across ALL rendered pages + book.shorts metadata
  const availableLayers: Array<{ key: string; labelAr: string }> = [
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
        availableLayers.push({
          key: layerKey,
          labelAr: rawShort.replace(/^\[|\]$/g, '').trim(),
        });
      }
    }
  }

  for (const entry of pagesToRender) {
    for (const item of buildLayeredItems(entry.blocks)) {
      if (!seenLayerKeys.has(item.layer.key)) {
        seenLayerKeys.add(item.layer.key);
        availableLayers.push({ key: item.layer.key, labelAr: item.layer.labelAr });
      }
    }
  }

  const hasMultipleLayers = availableLayers.length > 1;
  const activeLayerFilter =
    layerFilter === 'all' || availableLayers.some((l) => l.key === layerFilter)
      ? layerFilter
      : 'all';

  const scaledFontPx = Math.round((baseFontSize * zoom) / 100);

  const isSingleReadingMode = pageMode === 'single' && readerMode !== 'notebook';

  return (
    <div className={isSingleReadingMode ? 'w-full' : 'w-full pb-24'}>
      {/* 1. Sticky Lighter Sub-Header (Solid Opaque Background + Modern SVG Icons Only) */}
      <div className="sticky top-[calc(3.5rem+env(safe-area-inset-top))] sm:top-[calc(4rem+env(safe-area-inset-top))] z-20 border-b border-[#E8D5A5]/80 dark:border-border bg-[#FFFDF7] dark:bg-[#1E1E1E] shadow-2xs">
        <div className="max-w-5xl mx-auto px-3 sm:px-6 h-12 flex items-center justify-between gap-2">
            {/* Left: Reading Settings Slide Trigger */}
          <button
            type="button"
            onClick={() => setLeftDrawerOpen(true)}
            aria-label="Reading Settings & Book Info"
            title="Reading Settings & Book Info"
            className="w-9 h-9 rounded-xl border border-[#E8D5A5] dark:border-border bg-surface hover:border-primary flex items-center justify-center text-foreground transition-colors shrink-0"
          >
            <SlidersHorizontal className="w-4 h-4 text-primary-strong" />
          </button>

          {/* Center: Tappable Trigger to Expand/Collapse Book Name & Layer Filters */}
          <button
            type="button"
            onClick={() => setSubHeaderOpen((v) => !v)}
            aria-expanded={subHeaderOpen}
            aria-label="Toggle book title and commentary filters"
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
              onClick={() => setActiveModal('ai')}
              aria-label="AI Search"
              title="AI Search"
              className="w-9 h-9 rounded-xl border border-[#E8D5A5] dark:border-border bg-surface hover:border-primary flex items-center justify-center text-foreground transition-colors"
            >
              <Sparkles className="w-4 h-4 text-primary-strong" />
            </button>

            <button
              type="button"
              onClick={() => setActiveModal('search')}
              aria-label={dict.reader.inBookSearch}
              title={dict.reader.inBookSearch}
              className="w-9 h-9 rounded-xl border border-[#E8D5A5] dark:border-border bg-surface hover:border-primary flex items-center justify-center text-foreground transition-colors"
            >
              <Search className="w-4 h-4 text-primary-strong" />
            </button>

            <button
              type="button"
              onClick={() => setRightIndexOpen(true)}
              aria-label={dict.reader.toc}
              title={dict.reader.toc}
              className="w-9 h-9 rounded-xl border border-[#E8D5A5] dark:border-border bg-surface hover:border-primary flex items-center justify-center text-foreground transition-colors"
            >
              <List className="w-4 h-4 text-primary-strong" />
            </button>
          </div>
        </div>

        {/* Collapsible Dropdown Panel (Book Name, Author & Commentary Layer Filters) */}
        {subHeaderOpen && (
          <div className="border-t border-[#E8D5A5]/60 dark:border-border bg-[#FFFDF7] dark:bg-[#1E1E1E] px-3 sm:px-6 py-3.5 shadow-sm">
            <div className="max-w-5xl mx-auto space-y-3">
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
        className={`${hasMultipleLayers ? 'max-w-5xl' : 'max-w-4xl'} mx-auto px-3 sm:px-6 pt-3 ${
          isSingleReadingMode
            ? 'flex flex-col h-[calc(100dvh-10.5rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] sm:h-[calc(100dvh-11rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] lg:h-[calc(100dvh-7.5rem-env(safe-area-inset-top))]'
            : 'space-y-4'
        }`}
      >

        {/* MODE 3: S PEN DIGITAL NOTEBOOK (Linked per Book + Page) */}
        {readerMode === 'notebook' ? (
          <SPenNotebook
            bookId={book.id}
            bookSlug={book.slug}
            bookTitleAr={book.title_ar}
            pageId={page.id}
            pageNumber={page.page_number}
            pageLabel={`ج ${volDisplay} / ص ${pageDisplay}`}
          />
        ) : (
          <>
            {/* Annotate Mode Active Toolbar (Color Swatches + Selected Quote Actions) */}
            {readerMode === 'annotate' && (
              <div className="rounded-2xl border border-[#C49A3A]/45 bg-[#F5EEDB]/80 dark:bg-[#2E2616]/80 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <Highlighter className="w-4 h-4 text-primary-strong shrink-0" />
                  <span className="font-semibold text-foreground">
                    {locale === 'ar' ? 'اختر لون التظليل أو حدد نصاً' : 'Tap a paragraph or select text'}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  {HIGHLIGHT_SWATCHES.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setHighlightColor(c.id)}
                      style={{ backgroundColor: c.hex }}
                      aria-label={`Highlight ${c.id}`}
                      className={`w-5 h-5 rounded-full border-2 transition-transform ${
                        highlightColor === c.id
                          ? 'border-foreground scale-115'
                          : 'border-transparent'
                      }`}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Floating Selection Bar when text is selected in Annotate mode */}
            {readerMode === 'annotate' && selectedQuote && (
              <div className="rounded-2xl gold-glass-surface animate-gold-glass-in p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <p dir="rtl" lang="ar" className="font-arabic truncate max-w-xs sm:max-w-md font-medium">
                  «{selectedQuote}»
                </p>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleSaveSelectedHighlight}
                    className="px-3 py-1.5 rounded-xl bg-primary text-primary-foreground font-semibold"
                  >
                    {locale === 'ar' ? 'حفظ التظليل' : 'Save Highlight'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNoteTitle(`${book.title_ar} — ص ${pageDisplay}`);
                      setNoteContent(`«${selectedQuote}»\n\n`);
                      setActiveModal('note');
                    }}
                    className="px-3 py-1.5 rounded-xl border border-[#C49A3A]/40 bg-surface font-semibold"
                  >
                    {dict.reader.addNote}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedQuote('')}
                    className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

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
                    aria-label={`Highlight ${c.label}`}
                    title={`Highlight ${c.label} & Save to Workspace`}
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
                  aria-label="Copy selected text"
                  className="p-1 rounded-lg text-muted-foreground hover:text-primary-strong"
                >
                  {copiedId === 'selection' ? (
                    <Check className="w-4 h-4 text-primary" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectionPopover(null);
                    setSelectedQuote('');
                  }}
                  aria-label="Close highlight bar"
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
              style={{ fontSize: `${scaledFontPx}px`, lineHeight }}
              className={
                pageMode === 'single'
                  ? `flex-1 min-h-0 flex overflow-x-auto snap-x snap-mandatory overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden bg-transparent ${fontClass}`
                  : `bg-transparent px-2 py-3 sm:px-4 sm:py-5 ${fontClass}`
              }
            >
              {pagesToRender.map((entry, pageIdx) => {
                const isActiveSlide =
                  pageMode !== 'single' || entry.page.page_number === activeHorizPageNum;
                const entryItems = buildLayeredItems(entry.blocks);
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
                const entryPageNum =
                  entry.page.printed_page_number ?? entry.page.page_number;
                const entryVolDisplay =
                  entry.page.volume_label || String(entry.page.volume_number);

                return (
                  <div
                    key={entry.page.id}
                    data-page-num={entry.page.page_number}
                    className={
                      pageMode === 'single'
                        ? `w-full shrink-0 snap-start snap-always overflow-y-auto h-full [scrollbar-width:none] [&::-webkit-scrollbar]:hidden px-2 sm:px-4 pt-2 pb-20 transition-[opacity,transform] duration-300 ease-out ${
                            isActiveSlide ? 'opacity-100 scale-100' : 'opacity-75 scale-[0.985]'
                          }`
                        : '[content-visibility:auto] [contain-intrinsic-size:auto_700px]'
                    }
                  >
                    {pageMode === 'scrollable' && pageIdx > 0 && (
                      /* Design #1 + Clean White Gap Band Between Pages */
                      <div
                        dir="rtl"
                        className="my-10 -mx-2 sm:-mx-4 py-3.5 px-4 bg-white/90 dark:bg-[#222222]/90 border-y border-[#E8D5A5]/50 dark:border-border flex items-center gap-3 select-none"
                        aria-label={`Page ${entryPageNum}`}
                      >
                        <span className="h-px flex-1 bg-[#C49A3A]/40" />
                        <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full border border-[#C49A3A]/45 bg-[#FBF6EA] dark:bg-[#2A2316] text-[11px] font-arabic font-bold text-primary-strong shadow-2xs shrink-0">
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

                    {entry.blocks.length === 0 ? (
                      <p className="text-center text-sm font-sans text-muted-foreground py-12">
                        {dict.reader.emptyPage}
                      </p>
                    ) : (
                      <div className="space-y-4">
                        {/* LAYER 1: Main Text (المتن) — Clean Unified Page Card (No Top Pill) */}
                        {matnItems.length > 0 && (
                          <section
                            style={{ fontSize: `${Math.round(scaledFontPx * 1.04)}px`, lineHeight }}
                            className="space-y-3"
                          >
                            {matnItems.map(({ block, layer, itemKey }) => {
                              const hl = highlights[itemKey];
                              return (
                                <div
                                  key={itemKey}
                                  onClick={() => {
                                    if (readerMode === 'annotate') toggleBlockHighlight(itemKey);
                                  }}
                                  className={`group relative rounded-xl px-1.5 py-1 transition-colors ${
                                    hl ? HIGHLIGHT_STYLES[hl] : ''
                                  } ${
                                    readerMode === 'annotate'
                                      ? 'cursor-pointer hover:ring-1 hover:ring-primary/60'
                                      : ''
                                  }`}
                                >
                                  <div className="space-y-2.5">
                                    {layer.segments.map((seg, sIdx) => {
                                      const displayText = showHarakat
                                        ? seg.text
                                        : stripHarakatForDisplay(seg.text);
                                      return seg.type === 'title' ? (
                                        <div
                                          key={sIdx}
                                          className="flex items-center gap-3 my-3"
                                        >
                                          <span className="h-px flex-1 bg-[#C49A3A]/35" />
                                          <h3 className="font-bold text-primary-strong text-center px-2 leading-snug max-w-[85%]">
                                            {renderReaderHighlightedText(
                                              displayText,
                                              phraseHighlights,
                                              jumpHighlightQuery,
                                              jumpHighlightMode
                                            )}
                                          </h3>
                                          <span className="h-px flex-1 bg-[#C49A3A]/35" />
                                        </div>
                                      ) : (
                                        <p
                                          key={sIdx}
                                          className="text-justify whitespace-pre-line text-foreground"
                                        >
                                          {renderReaderHighlightedText(
                                            displayText,
                                            phraseHighlights,
                                            jumpHighlightQuery,
                                            jumpHighlightMode
                                          )}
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
                                          setNoteTitle(`${layer.labelAr} — ص ${entryPageNum}`);
                                          setActiveModal('note');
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
                                        void copyQuoteWithCitation(
                                          itemKey,
                                          layer.plainText,
                                          layer.labelAr
                                        );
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
                          </section>
                        )}

                        {/* LAYERS 2 & 3+: Unified Nihayah-Style Commentaries (الحواشي) — No Side Color, Centered Gold Title */}
                        {hashiyahItems.length > 0 && (
                          <section
                            style={{ fontSize: `${Math.round(scaledFontPx * 1.04)}px`, lineHeight }}
                            className={matnItems.length > 0 ? 'pt-3 space-y-3' : 'space-y-3'}
                          >
                            {hashiyahItems.map(({ block, layer, itemKey }, hIdx) => {
                              const hl = highlights[itemKey];
                              const prevLayerKey =
                                hIdx > 0 ? hashiyahItems[hIdx - 1].layer.key : null;
                              const showLayerHeading =
                                hIdx === 0 || prevLayerKey !== layer.key;
                              const cleanHeading = layer.labelAr.replace(/^\[|\]$/g, '').trim();

                              return (
                                <div
                                  key={itemKey}
                                  onClick={() => {
                                    if (readerMode === 'annotate') toggleBlockHighlight(itemKey);
                                  }}
                                  className={`group relative rounded-xl px-1.5 py-1 transition-colors ${
                                    hl ? HIGHLIGHT_STYLES[hl] : ''
                                  } ${
                                    readerMode === 'annotate'
                                      ? 'cursor-pointer hover:ring-1 hover:ring-primary/60'
                                      : ''
                                  }`}
                                >
                                  {showLayerHeading && (
                                    <div className="flex items-center gap-3 my-3">
                                      <span className="h-px flex-1 bg-[#C49A3A]/35" />
                                      <h3 className="font-bold text-primary-strong text-center px-2 leading-snug max-w-[85%]">
                                        [{cleanHeading}]
                                      </h3>
                                      <span className="h-px flex-1 bg-[#C49A3A]/35" />
                                    </div>
                                  )}

                                  <div className="space-y-2.5">
                                    {layer.segments.map((seg, sIdx) => {
                                      const displayText = showHarakat
                                        ? seg.text
                                        : stripHarakatForDisplay(seg.text);
                                      return seg.type === 'title' ? (
                                        <div
                                          key={sIdx}
                                          className="flex items-center gap-3 my-3"
                                        >
                                          <span className="h-px flex-1 bg-[#C49A3A]/35" />
                                          <h4 className="font-bold text-primary-strong text-center px-2 leading-snug max-w-[85%]">
                                            {renderReaderHighlightedText(
                                              displayText,
                                              phraseHighlights,
                                              jumpHighlightQuery,
                                              jumpHighlightMode
                                            )}
                                          </h4>
                                          <span className="h-px flex-1 bg-[#C49A3A]/35" />
                                        </div>
                                      ) : (
                                        <p
                                          key={sIdx}
                                          className="text-justify whitespace-pre-line text-foreground"
                                        >
                                          {renderReaderHighlightedText(
                                            displayText,
                                            phraseHighlights,
                                            jumpHighlightQuery,
                                            jumpHighlightMode
                                          )}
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
                                          setNoteTitle(`${layer.labelAr} — ص ${entryPageNum}`);
                                          setActiveModal('note');
                                        }}
                                        title={dict.reader.addNote}
                                        className="p-1.5 rounded-lg bg-surface border border-border text-muted-foreground hover:text-primary-strong shadow-xs"
                                      >
                                        <StickyNote className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      data-haptic="success"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        void copyQuoteWithCitation(
                                          itemKey,
                                          layer.plainText,
                                          layer.labelAr
                                        );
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
                          </section>
                        )}
                      </div>
                    )}

                    {/* Modern Centered Pill Page Footer for Single/Last Page */}
                    {pageMode === 'scrollable' && pageIdx === pagesToRender.length - 1 && (
                      <div
                        dir="rtl"
                        className="mt-7 flex items-center gap-3 select-none"
                      >
                        <span className="h-px flex-1 bg-[#C49A3A]/30" />
                        <span className="px-3 py-0.5 rounded-full border border-[#C49A3A]/35 bg-[#FBF6EA] dark:bg-[#2A2316] text-[11px] font-arabic font-semibold text-primary-strong">
                          نهاية صفحة <bdi>{entryPageNum}</bdi>
                        </span>
                        <span className="h-px flex-1 bg-[#C49A3A]/30" />
                      </div>
                    )}
                  </div>
                );
              })}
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
                      {locale === 'ar' ? 'تحميل الصفحات التالية' : 'Load More Pages'}
                    </span>
                  </button>
                )}
              </div>
            ) : (
              /* Instant Horizontal RTL Page Navigation (No Page Reload) */
              (() => {
                const curIdx = horizontalPages.findIndex(
                  (p) => p.page.page_number === activeHorizPageNum
                );
                const prevTarget = curIdx > 0 ? horizontalPages[curIdx - 1].page.page_number : null;
                const nextTarget =
                  curIdx >= 0 && curIdx < horizontalPages.length - 1
                    ? horizontalPages[curIdx + 1].page.page_number
                    : null;
                const currentEntry = curIdx >= 0 ? horizontalPages[curIdx].page : page;
                const activeDisplay =
                  currentEntry.printed_page_number ?? currentEntry.page_number;

                return (
                  <div
                    className={`fixed bottom-[calc(4rem+env(safe-area-inset-bottom))] lg:bottom-0 inset-x-0 z-30 bg-[#FFFDF7] dark:bg-[#1E1E1E] pt-2.5 pb-4 lg:py-3 flex items-center justify-center gap-3 transition-[padding] duration-200 ${
                      sidebarExpanded ? 'lg:ps-56' : 'lg:ps-[72px]'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={!nextTarget}
                      onClick={() => nextTarget && scrollToHorizSlide(nextTarget)}
                      aria-label={dict.reader.nextPage}
                      className="w-9 h-9 rounded-lg bg-primary hover:bg-primary-hover text-primary-foreground disabled:opacity-35 flex items-center justify-center shadow-xs transition-colors"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>

                    <span className="min-w-[2.5rem] text-center font-mono text-sm font-bold text-foreground">
                      {activeDisplay}
                    </span>

                    <button
                      type="button"
                      disabled={!prevTarget}
                      onClick={() => prevTarget && scrollToHorizSlide(prevTarget)}
                      aria-label={dict.reader.prevPage}
                      className="w-9 h-9 rounded-lg bg-primary hover:bg-primary-hover text-primary-foreground disabled:opacity-35 flex items-center justify-center shadow-xs transition-colors"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                );
              })()
            )}
          </>
        )}
      </div>

      {/* ================================================================== */}
      {/* LEFT SLIDE-OVER DRAWER: Reading Settings, Modes, About Book/Author */}
      {/* ================================================================== */}
      {leftDrawerOpen && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex">
          <div
            onClick={() => setLeftDrawerOpen(false)}
            className="fixed inset-0 bg-black/40 backdrop-blur-[2px] animate-gold-backdrop-in"
          />
          <aside className="relative z-10 w-80 max-w-[86vw] h-full gold-glass-surface flex flex-col justify-between overflow-y-auto animate-gold-glass-in">
            <div className="p-4 space-y-5">
              {/* Top Bar */}
              <div className="flex items-center justify-between border-b border-[#C49A3A]/25 pb-3">
                <span className="text-sm font-bold">
                  {locale === 'ar' ? 'إعدادات القراءة' : 'Reading Experience'}
                </span>
                <button
                  type="button"
                  onClick={() => setLeftDrawerOpen(false)}
                  aria-label="Close"
                  className="p-1.5 rounded-xl hover:bg-[#C49A3A]/20"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* 1. Top 3-Mode Switcher: Read | Annotate | Notebook */}
              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-black/5 dark:bg-white/5">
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
                      onClick={() => {
                        setReaderMode(m.id);
                        setLeftDrawerOpen(false);
                      }}
                      className={`flex flex-col items-center justify-center gap-1 py-2 rounded-lg text-[11px] font-semibold transition-colors ${
                        active
                          ? 'bg-primary text-primary-foreground shadow-xs'
                          : 'text-foreground/80 hover:bg-white/40 dark:hover:bg-white/10'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span>{m.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* 2. Zoom In & Zoom Out (Lens + / -) */}
              <div className="space-y-1.5">
                <span className="text-xs font-semibold opacity-80">
                  {locale === 'ar' ? 'التكبير والتصغير' : 'Zoom'}
                </span>
                <div className="flex items-center justify-between gap-2 rounded-xl gold-glass-item px-3 py-2">
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(70, z - 10))}
                    aria-label="Zoom Out"
                    className="p-1.5 rounded-lg hover:bg-[#C49A3A]/20"
                  >
                    <ZoomOut className="w-4 h-4 text-primary-strong" />
                  </button>
                  <span className="font-mono text-xs font-bold">{zoom}%</span>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(160, z + 10))}
                    aria-label="Zoom In"
                    className="p-1.5 rounded-lg hover:bg-[#C49A3A]/20"
                  >
                    <ZoomIn className="w-4 h-4 text-primary-strong" />
                  </button>
                </div>
              </div>

              {/* 3. Font Text Selector */}
              <div className="space-y-1.5">
                <span className="text-xs font-semibold opacity-80">
                  {dict.reader.fontFamily}
                </span>
                <GoldGlassDropdown
                  ariaLabel={dict.reader.fontFamily}
                  value={fontFamily}
                  onChange={(val) =>
                    setFontFamily(val as 'amiri' | 'scheherazade' | 'naskh')
                  }
                  options={[
                    { value: 'amiri', label: 'Amiri Classical' },
                    { value: 'scheherazade', label: 'Scheherazade New' },
                    { value: 'naskh', label: 'IBM Plex Naskh' },
                  ]}
                />
              </div>

              {/* 5. Harakat Shown Toggle */}
              <button
                type="button"
                onClick={() => setShowHarakat((v) => !v)}
                className={`w-full rounded-xl px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold ${
                  showHarakat ? 'gold-glass-item-active' : 'gold-glass-item'
                }`}
              >
                <span>{locale === 'ar' ? 'إظهار التشكيل' : 'Harakat Shown'}</span>
                <span>{showHarakat ? 'ON' : 'OFF'}</span>
              </button>

              {/* 6. Bookmark Page */}
              <button
                type="button"
                onClick={handleBookmarkPage}
                className={`w-full rounded-xl px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold ${
                  bookmarked ? 'gold-glass-item-active' : 'gold-glass-item'
                }`}
              >
                <span>
                  {bookmarked ? dict.reader.bookmarked : dict.reader.bookmarkPage}
                </span>
                <Bookmark className={`w-4 h-4 ${bookmarked ? 'fill-current text-primary-strong' : ''}`} />
              </button>

              {/* 7. Page Mode: Single Page vs Scrollable */}
              <div className="space-y-1.5">
                <span className="text-xs font-semibold opacity-80">
                  {locale === 'ar' ? 'عرض الصفحات' : 'Page Layout'}
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPageMode('single')}
                    className={`rounded-xl px-2.5 py-2 flex items-center justify-center gap-1.5 text-xs font-semibold ${
                      pageMode === 'single' ? 'gold-glass-item-active' : 'gold-glass-item'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>{locale === 'ar' ? 'تقليب أفقي' : 'Horizontal Flip'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPageMode('scrollable')}
                    className={`rounded-xl px-2.5 py-2 flex items-center justify-center gap-1.5 text-xs font-semibold ${
                      pageMode === 'scrollable' ? 'gold-glass-item-active' : 'gold-glass-item'
                    }`}
                  >
                    <ScrollText className="w-3.5 h-3.5" />
                    <span>{locale === 'ar' ? 'تمرير مستمر' : 'Scrollable'}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Bottom of Left Slide: About the Book & About the Author */}
            <div className="p-4 border-t border-[#C49A3A]/25 space-y-2">
              <button
                type="button"
                onClick={() => {
                  setLeftDrawerOpen(false);
                  setActiveModal('about_book');
                }}
                className="w-full rounded-xl gold-glass-item px-3.5 py-2.5 flex items-center gap-2.5 text-xs font-bold"
              >
                <Info className="w-4 h-4 text-primary-strong shrink-0" />
                <span>{locale === 'ar' ? 'عن الكتاب' : 'About the Book'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setLeftDrawerOpen(false);
                  setActiveModal('about_author');
                }}
                className="w-full rounded-xl gold-glass-item px-3.5 py-2.5 flex items-center gap-2.5 text-xs font-bold"
              >
                <User className="w-4 h-4 text-primary-strong shrink-0" />
                <span>{locale === 'ar' ? 'عن المؤلف' : 'About the Author'}</span>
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
                aria-label="Close"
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
                  {(() => {
                    const activeVol = volumes.find(
                      (v) => v.volume_number === selectedIndexVol
                    );
                    if (!activeVol) return null;
                    return (
                      <Link
                        href={`/read/${book.slug}/${activeVol.start_page}`}
                        onClick={() => setRightIndexOpen(false)}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#C49A3A]/15 hover:bg-[#C49A3A]/25 text-xs font-bold text-primary-strong transition-colors"
                      >
                        <span>
                          {locale === 'ar'
                            ? `الانتقال إلى بداية ${dict.reader.volume} ${activeVol.volume_label || activeVol.volume_number}`
                            : `Go to ${dict.reader.volume} ${activeVol.volume_label || activeVol.volume_number} Start`}
                        </span>
                        <span className="font-mono">ص {activeVol.start_page}</span>
                      </Link>
                    );
                  })()}
                </div>
              )}

              {(() => {
                const activeVol =
                  volumes.length > 1
                    ? volumes.find((v) => v.volume_number === selectedIndexVol)
                    : null;
                const visibleSections = activeVol
                  ? sections.filter((sec) =>
                      sec.volume_id
                        ? sec.volume_id === activeVol.id
                        : sec.start_page_number >= activeVol.start_page &&
                          sec.start_page_number <= activeVol.end_page
                    )
                  : sections;

                const currentPageNum =
                  pageMode === 'single' ? activeHorizPageNum : page.page_number;
                let activeSectionId: string | null = null;
                for (const sec of visibleSections) {
                  if (sec.start_page_number <= currentPageNum) {
                    activeSectionId = sec.id;
                  }
                }

                return visibleSections.length > 0 ? (
                  <div className="space-y-1">
                    {visibleSections.map((sec) => {
                      const isActiveSec = sec.id === activeSectionId;
                      return (
                        <Link
                          key={sec.id}
                          href={`/read/${book.slug}/${sec.start_page_number}`}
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
                    href={hit.readerUrl}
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
        title={locale === 'ar' ? 'البحث الذكي في هذا الكتاب' : 'AI Search in This Book'}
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
              locale === 'ar'
                ? `اسأل عن مسألة في ${book.title_ar}...`
                : `Ask a scholarly question about ${book.title_ar}...`
            }
            className="w-full rounded-xl border border-[#C49A3A]/35 bg-surface px-3.5 py-2.5 text-sm font-arabic text-foreground focus:outline-none focus:border-primary resize-none"
          />
          <button
            type="submit"
            className="w-full rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground py-2.5 text-xs font-semibold"
          >
            {locale === 'ar' ? 'إرسال إلى البحث الذكي' : 'Continue to AI Search'}
          </button>
        </form>
      </GoldGlassModal>

      <GoldGlassModal
        open={activeModal === 'note'}
        onClose={() => setActiveModal('none')}
        title={dict.reader.addNote}
        icon={<StickyNote className="w-4 h-4 text-primary-strong" />}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSaveNote} className="space-y-3">
          <input
            type="text"
            value={noteTitle}
            onChange={(e) => setNoteTitle(e.target.value)}
            placeholder={dict.reader.noteTitlePlaceholder}
            required
            className="w-full rounded-xl border border-[#C49A3A]/35 bg-surface px-3.5 py-2 text-sm text-foreground focus:outline-none focus:border-primary"
          />
          <textarea
            rows={4}
            value={noteContent}
            onChange={(e) => setNoteContent(e.target.value)}
            placeholder={dict.reader.noteBodyPlaceholder}
            required
            className="w-full rounded-xl border border-[#C49A3A]/35 bg-surface px-3.5 py-2 text-sm text-foreground focus:outline-none focus:border-primary"
          />
          <div className="flex items-center justify-between gap-3">
            {noteMessage ? (
              <span className="text-xs font-semibold text-primary-strong">{noteMessage}</span>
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
      </GoldGlassModal>

      <GoldGlassModal
        open={activeModal === 'about_book'}
        onClose={() => setActiveModal('none')}
        title={locale === 'ar' ? 'بطاقة الكتاب' : 'About the Book'}
        icon={<Info className="w-4 h-4 text-primary-strong" />}
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-3 text-xs max-h-[70vh] overflow-y-auto">
          <div className="rounded-xl gold-glass-item p-3.5 space-y-1">
            <span className="text-[11px] opacity-75">Title (Arabic &amp; English)</span>
            <p dir="rtl" lang="ar" className="font-classical text-lg font-bold">
              {book.title_ar}
            </p>
            {book.title_en && <p className="font-semibold">{book.title_en}</p>}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="rounded-xl gold-glass-item p-3 space-y-0.5">
              <span className="text-[11px] opacity-75">Author</span>
              <p dir="rtl" lang="ar" className="font-arabic font-bold">
                {book.author_name_ar || '—'}
              </p>
              {book.author_name_en && <p>{book.author_name_en}</p>}
            </div>

            <div className="rounded-xl gold-glass-item p-3 space-y-0.5">
              <span className="text-[11px] opacity-75">Publisher</span>
              <p dir="rtl" lang="ar" className="font-arabic font-bold">
                {book.publisher_ar || book.publisher_en || '—'}
              </p>
              {book.publisher_en && book.publisher_ar && <p>{book.publisher_en}</p>}
            </div>

            <div className="rounded-xl gold-glass-item p-3 space-y-0.5">
              <span className="text-[11px] opacity-75">Edition</span>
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
              <span className="text-[11px] opacity-75">Publication Year</span>
              <p className="font-bold">
                {book.publication_year_hijri || book.publication_year_gregorian
                  ? `${book.publication_year_hijri ? `${book.publication_year_hijri} هـ` : ''}${
                      book.publication_year_hijri && book.publication_year_gregorian ? ' • ' : ''
                    }${book.publication_year_gregorian ? `${book.publication_year_gregorian} م` : ''}`
                  : '—'}
              </p>
            </div>

            <div className="rounded-xl gold-glass-item p-3 space-y-0.5">
              <span className="text-[11px] opacity-75">Investigator (المحقق)</span>
              <p dir="rtl" lang="ar" className="font-arabic font-bold">
                {book.investigator_ar || '—'}
              </p>
            </div>

            <div className="rounded-xl gold-glass-item p-3 space-y-0.5">
              <span className="text-[11px] opacity-75">Discipline / Madhhab / Source</span>
              <p className="font-bold">
                {[
                  book.category_name_en || book.category_name_ar,
                  book.madhhab,
                  book.original_source?.toUpperCase(),
                ]
                  .filter(Boolean)
                  .join(' • ') || '—'}
              </p>
            </div>
          </div>

          {(book.description_ar || book.description_en) && (
            <div className="rounded-xl gold-glass-item p-3.5 space-y-1">
              <span className="text-[11px] opacity-75">Description</span>
              {book.description_ar && (
                <p dir="rtl" lang="ar" className="font-arabic leading-relaxed">
                  {book.description_ar}
                </p>
              )}
              {book.description_en && <p className="opacity-85">{book.description_en}</p>}
            </div>
          )}
        </div>
      </GoldGlassModal>

      <GoldGlassModal
        open={activeModal === 'about_author'}
        onClose={() => setActiveModal('none')}
        title={locale === 'ar' ? 'ترجمة المؤلف' : 'About the Author'}
        icon={<User className="w-4 h-4 text-primary-strong" />}
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-3 text-xs max-h-[70vh] overflow-y-auto">
          <div className="rounded-xl gold-glass-item p-3.5 space-y-1">
            <p dir="rtl" lang="ar" className="font-classical text-lg font-bold">
              {book.author_name_ar || '—'}
            </p>
            {book.author_name_en && <p className="font-semibold">{book.author_name_en}</p>}
            {(book.author_kunya_ar || book.author_laqab_ar) && (
              <p dir="rtl" lang="ar" className="font-arabic opacity-80">
                {[book.author_kunya_ar, book.author_laqab_ar].filter(Boolean).join(' • ')}
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl gold-glass-item p-3 space-y-0.5">
              <span className="text-[11px] opacity-75">Madhhab</span>
              <p className="font-bold">{book.author_madhhab || book.madhhab || '—'}</p>
            </div>
            <div className="rounded-xl gold-glass-item p-3 space-y-0.5">
              <span className="text-[11px] opacity-75">Death Year</span>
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
              <span className="text-[11px] opacity-75">Biography</span>
              {book.author_biography_ar && (
                <p dir="rtl" lang="ar" className="font-arabic leading-relaxed">
                  {book.author_biography_ar}
                </p>
              )}
              {book.author_biography_en && (
                <p className="opacity-85 leading-relaxed">{book.author_biography_en}</p>
              )}
            </div>
          )}
        </div>
      </GoldGlassModal>
    </div>
  );
}
