'use client';

import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowUpRight,
  BookOpen,
  Bookmark,
  Check,
  Clock,
  Copy,
  Heart,
  Highlighter,
  Loader2,
  MoreVertical,
  Pencil,
  Search,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import { useUI } from '@/components/layout/UIProvider';
import { useTabState, type WorkspaceTabKey } from '@/components/layout/TabStateProvider';
import { cleanShamelaPlainText } from '@/lib/arabic/shamelaMarkup';
import {
  deleteAnnotationAction,
  deleteBookmarkAction,
  removeFavoriteBookAction,
  toggleFavoriteBookAction,
  updateAnnotationAction,
  updateBookmarkAction,
} from '@/lib/library/actions';
import { GoldGlassModal } from '@/components/ui/GoldGlassModal';
import { PAGE_WIDTH, PageBand, SectionTitle } from '@/components/ui/PageBand';
import { LibraryBookCard } from '@/components/library/LibraryBookCard';
import { ContinueReadingSection } from '@/components/library/ContinueReadingSection';
import type { LibraryCardBook } from '@/lib/library/libraryTypes';
import {
  RECENT_BOOKS_STORAGE_KEY,
  type RecentBookEntry,
} from '@/components/home/RecentBooksSection';
import type { BookmarkRecord, PersonalNoteRecord } from '@/types/database';
import { formatDate, pick } from '@/lib/i18n/locale';

const DESKTOP = '(min-width: 1024px)';
function subscribeDesktop(onChange: () => void) {
  const media = window.matchMedia(DESKTOP);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

interface BookmarkWithPage extends BookmarkRecord {
  pages?:
    | { page_number?: number | null; volume_number?: number | null }
    | Array<{ page_number?: number | null; volume_number?: number | null }>
    | null;
}

interface WorkspaceHubProps {
  bookmarks: BookmarkWithPage[];
  annotationNotes: PersonalNoteRecord[];
  favoriteNotes: PersonalNoteRecord[];
  initialRecentBooks?: RecentBookEntry[];
  /** The catalog entries of the books on this shelf, not the whole catalog */
  catalogBooks?: LibraryCardBook[];
  initialTab?: WorkspaceTabKey;
  isAuthenticated: boolean;
}

const MAX_RECENT_BOOKS = 10;

const ANNOTATION_COLORS = ['#FDE047', '#FDA4AF', '#93C5FD', '#86EFAC', '#FDBA74'] as const;

interface AnnotationView {
  id: string;
  title: string;
  text: string;
  hex: string;
  slug: string;
  page: number;
  updatedAt: string;
}

function toAnnotationView(n: PersonalNoteRecord): AnnotationView {
  const tags = n.tags || [];
  return {
    id: n.id,
    title: n.title,
    text: n.content,
    hex: tags.find((t) => t.startsWith('color:'))?.slice(6) || '#FDE047',
    slug: tags.find((t) => t.startsWith('slug:'))?.slice(5) || '',
    page: Number(tags.find((t) => t.startsWith('page:'))?.slice(5) || 1),
    updatedAt: n.updated_at,
  };
}

interface FavoriteView {
  id: string;
  bookId: string;
  slug: string;
  titleAr: string;
  authorAr: string;
  createdAt: string;
}

function toFavoriteView(n: PersonalNoteRecord): FavoriteView {
  const tags = n.tags || [];
  return {
    id: n.id,
    bookId: n.book_id || '',
    slug: tags.find((t) => t.startsWith('slug:'))?.slice(5) || '',
    titleAr: n.title,
    authorAr: tags.find((t) => t.startsWith('author:'))?.slice(7) || '',
    createdAt: n.created_at,
  };
}

/** Note card with a coloured edge on the right: content reads right-to-left, the options button sits in the left column. */
function NoteCard({
  href,
  accent,
  menuLabel,
  onMenu,
  children,
}: {
  href: string | null;
  accent: string;
  menuLabel: string;
  onMenu: () => void;
  children: React.ReactNode;
}) {
  const bodyClass = 'block flex-1 min-w-0 py-3.5 pr-3.5 pl-1 space-y-1.5 text-right';
  return (
    <div
      dir="ltr"
      style={{ borderRightColor: accent }}
      className="flex items-stretch rounded-[18px] border border-r-[5px] border-[#e8dfc4] dark:border-border bg-surface shadow-[0_6px_20px_rgba(90,70,20,0.08)] dark:shadow-none"
    >
      <button
        type="button"
        onClick={onMenu}
        aria-label={menuLabel}
        className="shrink-0 w-10 flex items-center justify-center rounded-l-[18px] text-muted-foreground hover:text-foreground hover:bg-muted"
      >
        <MoreVertical className="w-4 h-4" />
      </button>
      {href ? (
        <Link dir="rtl" href={href} className={bodyClass}>
          {children}
        </Link>
      ) : (
        <div dir="rtl" className={bodyClass}>
          {children}
        </div>
      )}
    </div>
  );
}

function EmptyIcon({ children }: { children: React.ReactNode }) {
  return (
    <div className="w-14 h-14 shrink-0 rounded-[18px] bg-[#F5EEDB] dark:bg-[#2E2616] text-primary-strong flex items-center justify-center">
      {children}
    </div>
  );
}

function EmptyCard({ icon, title, description }: { icon: React.ReactNode; title: string; description: string }) {
  return (
    <div className="flex flex-col items-center rounded-3xl border border-[#e8dfc4] dark:border-border bg-surface px-6 py-10 text-center">
      <EmptyIcon>{icon}</EmptyIcon>
      <p className="mt-4 text-lg font-bold text-foreground">{title}</p>
      <p className="mt-1.5 max-w-xs text-sm text-muted-foreground">{description}</p>
    </div>
  );
}

export function WorkspaceHub({
  bookmarks: initialBookmarks,
  annotationNotes,
  favoriteNotes,
  initialRecentBooks = [],
  catalogBooks = [],
  initialTab,
  isAuthenticated,
}: WorkspaceHubProps) {
  const router = useRouter();
  const { locale, dict } = useUI();
  const { workspaceTab, setWorkspaceTab } = useTabState();
  const hasResetTabOnMount = useRef(false);
  useEffect(() => {
    if (!hasResetTabOnMount.current) {
      hasResetTabOnMount.current = true;
      setWorkspaceTab(initialTab ?? 'reading');
    }
  }, [setWorkspaceTab, initialTab]);
  const tab =
    workspaceTab === 'reading' || workspaceTab === 'favorites' || workspaceTab === 'notes'
      ? workspaceTab
      : 'reading';

  const [savedFilter, setSavedFilter] = useState<'all' | 'bookmarks' | 'highlights'>('all');
  const [noteQuery, setNoteQuery] = useState('');
  // Desktop shows bookmarks and highlights side by side, so there is nothing to filter there
  const isDesktop = useSyncExternalStore(subscribeDesktop, () => window.matchMedia(DESKTOP).matches, () => false);
  const noteFilter = isDesktop ? 'all' : savedFilter;

  // Books read on this device but not yet in the profile: the server did not send them
  const [extraBooks, setExtraBooks] = useState<LibraryCardBook[]>([]);

  const catalogByBookId = useMemo(() => {
    const map = new Map<string, LibraryCardBook>();
    for (const b of catalogBooks) map.set(b.id, b);
    return map;
  }, [catalogBooks]);

  const catalogBySlug = useMemo(() => {
    const map = new Map<string, LibraryCardBook>();
    for (const b of [...extraBooks, ...catalogBooks]) map.set(b.slug, b);
    return map;
  }, [catalogBooks, extraBooks]);

  const [recentBooks, setRecentBooks] = useState<RecentBookEntry[]>(initialRecentBooks);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(RECENT_BOOKS_STORAGE_KEY);
      const localList: RecentBookEntry[] = raw ? JSON.parse(raw) : [];
      const mergedMap = new Map<string, RecentBookEntry>();

      for (const item of [
        ...initialRecentBooks,
        ...(Array.isArray(localList) ? localList : []),
      ]) {
        if (!item?.slug) continue;
        const existing = mergedMap.get(item.slug);
        if (!existing || (item.openedAt || 0) > (existing.openedAt || 0)) {
          mergedMap.set(item.slug, item);
        }
      }

      const merged = Array.from(mergedMap.values())
        .sort((a, b) => (b.openedAt || 0) - (a.openedAt || 0))
        .slice(0, MAX_RECENT_BOOKS);
      setRecentBooks(merged);

      const sent = new Set(catalogBooks.map((b) => b.slug));
      const missing = merged.map((b) => b.slug).filter((slug) => !sent.has(slug));
      if (missing.length) {
        void fetch(`/api/v1/library/books?${new URLSearchParams({ slugs: missing.join(',') })}`)
          .then((res) => (res.ok ? res.json() : null))
          .then((data: { books: LibraryCardBook[] } | null) => {
            if (data) setExtraBooks(data.books);
          })
          .catch(() => {});
      }
    } catch {
      setRecentBooks(initialRecentBooks);
    }
  }, [initialRecentBooks, catalogBooks]);

  const handleRemoveRecent = (slug: string) => {
    const next = recentBooks.filter((b) => b.slug !== slug);
    setRecentBooks(next);
    try {
      localStorage.setItem(RECENT_BOOKS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
    void fetch('/api/v1/auth/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ recentBooks: next }),
    }).catch(() => {});
  };

  const [bookmarks, setBookmarks] = useState<BookmarkWithPage[]>(initialBookmarks);
  const [annotations, setAnnotations] = useState<AnnotationView[]>(() =>
    annotationNotes.map(toAnnotationView)
  );
  const [favorites, setFavorites] = useState<FavoriteView[]>(() =>
    favoriteNotes.map(toFavoriteView)
  );

  // Active custom GoldGlassModal state for Annotation card
  const [activeAnn, setActiveAnn] = useState<AnnotationView | null>(null);
  const [annMode, setAnnMode] = useState<'actions' | 'edit' | 'confirm_delete'>('actions');
  const [editDraftText, setEditDraftText] = useState('');
  const [editDraftHex, setEditDraftHex] = useState('#FDE047');

  // Active custom GoldGlassModal state for Bookmark card
  const [activeBm, setActiveBm] = useState<BookmarkWithPage | null>(null);
  const [bmMode, setBmMode] = useState<'actions' | 'edit' | 'confirm_delete'>('actions');
  const [bmDraftLabel, setBmDraftLabel] = useState('');
  const [bmDraftText, setBmDraftText] = useState('');

  // Active custom GoldGlassModal state for Favorite card
  const [activeFav, setActiveFav] = useState<FavoriteView | null>(null);


  const [busy, setBusy] = useState(false);

  const openAnnotationModal = (ann: AnnotationView) => {
    setActiveAnn(ann);
    setAnnMode('actions');
    setEditDraftText(ann.text);
    setEditDraftHex(ann.hex);
  };

  const handleSaveEdit = async () => {
    if (!activeAnn) return;
    setBusy(true);
    const res = await updateAnnotationAction({
      id: activeAnn.id,
      hex: editDraftHex,
      text: editDraftText,
    });
    if (res.ok) {
      const updatedText = editDraftText.trim() || activeAnn.text;
      setAnnotations((prev) =>
        prev.map((a) =>
          a.id === activeAnn.id ? { ...a, hex: editDraftHex, text: updatedText } : a
        )
      );
      setActiveAnn(null);
    }
    setBusy(false);
  };

  const handleDeleteAnnotation = async () => {
    if (!activeAnn) return;
    setBusy(true);
    const res = await deleteAnnotationAction(activeAnn.id);
    if (res.ok) {
      setAnnotations((prev) => prev.filter((a) => a.id !== activeAnn.id));
      setActiveAnn(null);
    }
    setBusy(false);
  };

  const openBookmarkModal = (bm: BookmarkWithPage) => {
    setActiveBm(bm);
    setBmMode('actions');
    setBmDraftLabel(bm.label || '');
    setBmDraftText(bm.quoted_original_text || '');
  };

  const resolveBookmarkHref = (bm: BookmarkWithPage): string | null => {
    const book = catalogByBookId.get(bm.book_id);
    if (!book?.slug) return null;
    const pageObj = Array.isArray(bm.pages) ? bm.pages[0] : bm.pages;
    const labelMatch = bm.label?.match(/(?:p\.?|ص)\s*(\d+)/i);
    const pageNum = pageObj?.page_number || (labelMatch ? Number(labelMatch[1]) : 1);
    return `/read/${book.slug}/${Math.max(1, pageNum)}?from=saved`;
  };

  const handleSaveBookmarkEdit = async () => {
    if (!activeBm) return;
    setBusy(true);
    const res = await updateBookmarkAction({
      id: activeBm.id,
      label: bmDraftLabel,
      quotedOriginalText: bmDraftText,
    });
    if (res.ok) {
      setBookmarks((prev) =>
        prev.map((b) =>
          b.id === activeBm.id
            ? {
                ...b,
                label: bmDraftLabel.trim(),
                quoted_original_text: bmDraftText.trim() || b.quoted_original_text,
              }
            : b
        )
      );
      setActiveBm(null);
    }
    setBusy(false);
  };

  const handleDeleteBookmark = async () => {
    if (!activeBm) return;
    setBusy(true);
    const res = await deleteBookmarkAction(activeBm.id);
    if (res.ok) {
      setBookmarks((prev) => prev.filter((b) => b.id !== activeBm.id));
      setActiveBm(null);
      setBmMode('actions');
    }
    setBusy(false);
  };

  const handleRemoveFavorite = async () => {
    if (!activeFav) return;
    setBusy(true);
    const res = await removeFavoriteBookAction(activeFav.id);
    if (res.ok) {
      setFavorites((prev) => prev.filter((f) => f.id !== activeFav.id));
      setActiveFav(null);
    }
    setBusy(false);
  };

  type NoteEntry =
    | { kind: 'bookmark'; id: string; sortAt: number; item: BookmarkWithPage }
    | { kind: 'highlight'; id: string; sortAt: number; item: AnnotationView };

  const noteGroups = useMemo(() => {
    const q = noteQuery.trim().toLowerCase();
    const groups = new Map<string, { key: string; title: string; entries: NoteEntry[] }>();
    const add = (key: string, title: string, entry: NoteEntry, haystack: string) => {
      if (q && !`${title} ${haystack}`.toLowerCase().includes(q)) return;
      const g = groups.get(key) || { key, title, entries: [] };
      g.entries.push(entry);
      groups.set(key, g);
    };
    if (noteFilter !== 'highlights') {
      for (const b of bookmarks) {
        const book = catalogByBookId.get(b.book_id);
        add(
          book?.slug || `bm-${b.book_id}`,
          book?.title_ar || b.label || pick(locale, 'Bookmark', 'ബുക്ക്മാർക്ക്', 'الإشارة المرجعية'),
          { kind: 'bookmark', id: b.id, sortAt: new Date(b.created_at).getTime(), item: b },
          `${b.label || ''} ${b.quoted_original_text || ''}`
        );
      }
    }
    if (noteFilter !== 'bookmarks') {
      for (const a of annotations) {
        const book = a.slug ? catalogBySlug.get(a.slug) : undefined;
        add(
          a.slug || `ann-${a.title}`,
          book?.title_ar || a.title,
          { kind: 'highlight', id: a.id, sortAt: new Date(a.updatedAt).getTime(), item: a },
          a.text
        );
      }
    }
    const list = Array.from(groups.values());
    for (const g of list) g.entries.sort((x, y) => y.sortAt - x.sortAt);
    return list.sort((x, y) => y.entries[0].sortAt - x.entries[0].sortAt);
  }, [bookmarks, annotations, noteFilter, noteQuery, catalogByBookId, catalogBySlug, locale]);

  const renderNoteGroup = (group: (typeof noteGroups)[number]) => (
              <section key={group.key} className="space-y-2">
                <h3
                  dir="rtl"
                  lang="ar"
                  className="font-card text-base font-bold leading-[1.8] text-primary-strong text-right truncate px-1"
                >
                  {group.title}
                  <span className="text-[11px] font-sans font-semibold text-muted-foreground">
                    {' '}
                    · {group.entries.length}
                  </span>
                </h3>
                {group.entries.map((entry) => {
                  if (entry.kind === 'bookmark') {
                    const bm = entry.item;
                    const pageObj = Array.isArray(bm.pages) ? bm.pages[0] : bm.pages;
                    const href = resolveBookmarkHref(bm);
                    const body = (
                      <>
                        <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground min-w-0">
                          <Bookmark className="w-3.5 h-3.5 text-primary shrink-0" />
                          {pageObj?.page_number && (
                            <span className="px-1.5 py-0.5 rounded-md bg-primary/12 text-[10px] font-bold text-primary-strong shrink-0">
                              ص {pageObj.page_number}
                            </span>
                          )}
                          <bdi className="truncate">{formatDate(bm.created_at, locale)}</bdi>
                        </div>
                        {bm.label && <p dir="auto" className="text-xs font-semibold text-foreground truncate text-right">{bm.label}</p>}
                        {bm.quoted_original_text && (
                          <blockquote
                            dir="rtl"
                            lang="ar"
                            className="arabic-classical text-right text-[17px] !leading-[1.9] text-foreground line-clamp-2"
                          >
                            {cleanShamelaPlainText(bm.quoted_original_text)}
                          </blockquote>
                        )}
                      </>
                    );
                    return (
                      <NoteCard
                        key={`bm-${bm.id}`}
                        href={href}
                        accent="#C49A3A"
                        menuLabel={pick(locale, 'Options', 'ഓപ്ഷനുകൾ', 'خيارات')}
                        onMenu={() => openBookmarkModal(bm)}
                      >
                        {body}
                      </NoteCard>
                    );
                  }

                  const ann = entry.item;
                  const annBody = (
                    <>
                      <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/10"
                          style={{ backgroundColor: ann.hex }}
                        />
                        {ann.page > 0 && (
                          <span className="px-1.5 py-0.5 rounded-md bg-primary/12 text-[10px] font-bold text-primary-strong shrink-0">
                            ص {ann.page}
                          </span>
                        )}
                        <bdi className="truncate">{formatDate(ann.updatedAt, locale)}</bdi>
                      </div>
                      <blockquote
                        dir="rtl"
                        lang="ar"
                        className="arabic-classical text-right text-[17px] !leading-[1.9] text-foreground line-clamp-2"
                      >
                        <mark style={{ backgroundColor: `${ann.hex}55`, color: 'inherit' }} className="rounded px-0.5">
                          {cleanShamelaPlainText(ann.text)}
                        </mark>
                      </blockquote>
                    </>
                  );
                  return (
                    <NoteCard
                      key={`ann-${ann.id}`}
                      href={ann.slug ? `/read/${ann.slug}/${ann.page}?from=saved` : null}
                      accent={ann.hex}
                      menuLabel={pick(locale, 'Options', 'ഓപ്ഷനുകൾ', 'خيارات')}
                      onMenu={() => openAnnotationModal(ann)}
                    >
                      {annBody}
                    </NoteCard>
                  );
                })}
              </section>
  );

  // Desktop: three fit beside the Continue reading card
  const sideEnd = isDesktop ? 4 : recentBooks.length;

  const renderRecentCard = (item: RecentBookEntry) => {
              const matched = catalogBySlug.get(item.slug);
              const existingFav = favorites.find(
                (f) => (matched?.id && f.bookId === matched.id) || f.slug === item.slug
              );
              const isFav = Boolean(existingFav);
              return (
                <LibraryBookCard
                  key={item.slug}
                  href={`/read/${item.slug}/${item.page_number || 1}?from=saved`}
                  titleAr={matched?.title_ar || item.title_ar}
                  titleEn={matched?.title_en}
                  authorEn={matched?.authorNameEn}
                  authorAr={
                    matched?.authorNameAr ||
                    item.author_name_ar ||
                    null
                  }
                  coverImageUrl={matched?.cover_image_url}
                  disciplineKey={matched?.categorySlug || matched?.madhhab}
                  disciplineLabel={matched?.categoryNameAr}
                  volumeCount={matched?.total_volumes}
                  deathYearHijri={matched?.authorDeathHijri}
                  volumeLabel={item.volume_label}
                  pageNumber={item.page_number}
                  isFavorited={isFav}
                  onToggleFavorite={() => {
                    if (!isAuthenticated) {
                      router.push('/login');
                      return;
                    }
                    if (existingFav) {
                      setFavorites((prev) => prev.filter((f) => f.id !== existingFav.id));
                      void removeFavoriteBookAction(existingFav.id).then((res) => {
                        if (!res.ok) {
                          setFavorites((prev) => [existingFav, ...prev]);
                        }
                      });
                      return;
                    }
                    if (!matched?.id) return;
                    const optimisticFav = {
                      id: `temp-${matched.id}`,
                      bookId: matched.id,
                      slug: item.slug,
                      titleAr: matched.title_ar || item.title_ar,
                      authorAr: matched.authorNameAr || item.author_name_ar || '',
                      createdAt: new Date().toISOString(),
                    };
                    setFavorites((prev) => [optimisticFav, ...prev]);
                    void toggleFavoriteBookAction({
                      bookId: matched.id,
                      slug: item.slug,
                      titleAr: matched.title_ar || item.title_ar,
                      authorAr: matched.authorNameAr || item.author_name_ar,
                    }).then((res) => {
                      if (!res.ok || !res.favorited) {
                        setFavorites((prev) => prev.filter((f) => f.id !== optimisticFav.id));
                      } else {
                        router.refresh();
                      }
                    });
                  }}
                />
              );
  };

  const shelfName = pick(locale, 'My Shelf', 'എന്റെ ഷെൽഫ്', 'رفّي');

  return (
    <div className="w-full pb-24 md:pb-12">
      <PageBand
        title={shelfName}
        subtitle={pick(locale, 'Pick up your reading, favorite books, bookmarks and highlights.', 'വായന, ഇഷ്ടപ്പെട്ട കിതാബുകൾ, ബുക്ക്മാർക്കുകൾ, ഹൈലൈറ്റുകൾ.', 'تابع قراءتك، وكتبك المفضلة، وإشاراتك وتظليلاتك.')}
      />

      <div className={`${PAGE_WIDTH} space-y-6`}>

      {/* 3 TABS: Reading | Favorites | Notes */}
      <div
        role="tablist"
        aria-label={shelfName}
        className="folio m-tabs3 relative -mt-7 grid grid-cols-3 gap-1.5 p-1.5 rounded-[22px] border border-[#e8dfc4] dark:border-border bg-surface shadow-[0_6px_20px_rgba(90,70,20,0.12)]"
      >
        {(
          [
            {
              id: 'reading' as const,
              label: pick(locale, 'Reading', 'വായന', 'القراءة'),
              count: recentBooks.length,
              icon: Clock,
            },
            {
              id: 'favorites' as const,
              label: pick(locale, 'Favorites', 'ഇഷ്ടപ്പെട്ടവ', 'المفضلة'),
              count: favorites.length,
              icon: Heart,
            },
            {
              id: 'notes' as const,
              label: pick(locale, 'Notes', 'കുറിപ്പുകൾ', 'الملاحظات'),
              count: bookmarks.length + annotations.length,
              icon: Bookmark,
            },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setWorkspaceTab(item.id)}
              className={`px-1 py-2.5 rounded-[17px] text-center transition-colors ${
                active
                  ? 'bg-gradient-to-br from-[#B58B2E] to-[#84611B] text-white'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <span
                className={`flex items-center justify-center gap-1.5 text-[22px] font-extrabold leading-tight tabular-nums ${
                  active ? 'text-white' : 'text-[#84611B] dark:text-primary-strong'
                }`}
              >
                <Icon aria-hidden="true" className="w-[18px] h-[18px] shrink-0" />
                {item.count.toLocaleString('en')}
              </span>
              <span className="block text-[13px] sm:text-sm font-semibold leading-snug whitespace-nowrap">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>

      {!isAuthenticated && (
        <div className="rounded-2xl border border-[#E8D5A5] dark:border-primary/40 bg-[#FAF3E0]/70 dark:bg-primary-soft p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <span className="text-foreground font-medium">
            {pick(locale, 'Sign in to sync your saved items privately across devices.', 'സേവ് ചെയ്തവ എല്ലാ ഫോണിലും കിട്ടാൻ ലോഗിൻ ചെയ്യുക.', 'سجّل الدخول لمزامنة محفوظاتك عبر أجهزتك.')}
          </span>
          <Link
            href="/login"
            className="px-3.5 py-1.5 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground font-semibold"
          >
            {dict.nav.signIn}
          </Link>
        </div>
      )}

      {/* TAB: READING (continue card + earlier books, one list) */}
      {tab === 'reading' && (
        // Desktop: one grid of equal cards (three columns from xl). Continue reading is one column wide
        // and two cards tall in the start corner; the earlier books fill the rest
        <div className={`space-y-6 ${recentBooks.length > 0 ? 'lg:grid lg:grid-cols-2 xl:grid-cols-3 lg:gap-3 lg:space-y-0' : ''}`}>
          <div className="lg:row-span-3 lg:[&_.max-w-2xl]:max-w-none">
          <ContinueReadingSection
            book={recentBooks[0] ?? null}
            catalogBook={recentBooks[0] && catalogBySlug.get(recentBooks[0].slug)}
            onRemoveBook={handleRemoveRecent}
            onBrowseBooks={() => router.push('/library')}
          />
          </div>
          {recentBooks.length > 0 && (
            <section className="space-y-3 lg:contents">
              <div className="lg:col-span-1 xl:col-span-2 lg:self-end">
                <SectionTitle>{pick(locale, 'Recent', 'ഈയിടെ വായിച്ചവ', 'الأخيرة')}</SectionTitle>
              </div>
            {recentBooks.length === 1 ? (
              <div className="flex items-center gap-4 rounded-3xl border border-[#e8dfc4] dark:border-border bg-surface p-5 lg:row-span-2 xl:col-span-2">
                <EmptyIcon>
                  <Clock className="w-6 h-6" />
                </EmptyIcon>
                <div className="min-w-0">
                  <p className="text-base font-bold text-foreground">
                    {pick(locale, 'No other books yet', 'വേറെ കിതാബുകളില്ല', 'لا توجد كتب أخرى بعد')}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {pick(locale, 'Other books you open will appear here.', 'നിങ്ങൾ തുറക്കുന്ന മറ്റു കിതാബുകൾ ഇവിടെ കാണാം.', 'ستظهر هنا الكتب الأخرى التي تفتحها.')}
                  </p>
                  <Link href="/library" className="inline-flex items-center min-h-[44px] -mb-3 text-sm font-semibold text-primary-strong">
                    {pick(locale, 'Browse Library', 'ലൈബ്രറി നോക്കൂ', 'تصفح المكتبة')}
                  </Link>
                </div>
              </div>
            ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 lg:contents">
            {recentBooks.slice(1, sideEnd).map(renderRecentCard)}
            </div>
            )}
            </section>
          )}
          {recentBooks.length > sideEnd && (
            <div className="col-span-full grid grid-cols-3 gap-3 lg:contents">
              {recentBooks.slice(sideEnd).map(renderRecentCard)}
            </div>
          )}
        </div>
      )}

      {/* TAB: NOTES (bookmarks + highlights, grouped by book) */}
      {tab === 'notes' && (
        <div className="space-y-4 pb-20 lg:pb-0">
          <SectionTitle>{pick(locale, 'Notes', 'കുറിപ്പുകൾ', 'الملاحظات')}</SectionTitle>
          <div className="fixed inset-x-0 bottom-[calc(78px+env(safe-area-inset-bottom))] md:bottom-6 md:start-[88px] lg:start-0 z-30 flex lg:hidden justify-center pointer-events-none">
            <div className="pointer-events-auto inline-flex items-center gap-0.5 sm:gap-1 p-1 rounded-full border border-[#E8D5A5] dark:border-border bg-surface shadow-lg text-xs font-semibold">
              {(
                [
                  { id: 'all' as const, label: pick(locale, 'All', 'എല്ലാം', 'الكل'), count: bookmarks.length + annotations.length },
                  { id: 'bookmarks' as const, label: pick(locale, 'Bookmarks', 'ബുക്ക്മാർക്ക്', 'الإشارات'), count: bookmarks.length },
                  { id: 'highlights' as const, label: pick(locale, 'Highlights', 'ഹൈലൈറ്റ്', 'التظليلات'), count: annotations.length },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSavedFilter(opt.id)}
                  className={`px-2.5 sm:px-3.5 py-2 rounded-full whitespace-nowrap transition-colors inline-flex items-center gap-1 sm:gap-1.5 ${
                    savedFilter === opt.id
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <span>{opt.label}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                      savedFilter === opt.id ? 'bg-white/20 text-white' : 'bg-primary/15 text-primary-strong'
                    }`}
                  >
                    {opt.count}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-[20px] border border-[#ece7da] dark:border-border bg-surface px-[18px] h-14 focus-within:border-primary transition-colors">
            <Search className="w-5 h-5 text-muted-foreground shrink-0" />
            <input
              type="search"
              value={noteQuery}
              onChange={(e) => setNoteQuery(e.target.value)}
              placeholder={pick(locale, 'Search bookmarks and highlights', 'ബുക്ക്മാർക്കും ഹൈലൈറ്റും തിരയൂ', 'ابحث في الإشارات والتظليلات')}
              aria-label={pick(locale, 'Search notes', 'കുറിപ്പുകൾ തിരയുക', 'بحث في الملاحظات')}
              className="flex-1 min-w-0 bg-transparent text-base text-foreground placeholder:text-muted-foreground focus:outline-none"
            />
            {noteQuery && (
              <button
                type="button"
                onClick={() => setNoteQuery('')}
                aria-label={pick(locale, 'Clear', 'മായ്ക്കുക', 'مسح')}
                className="p-1 rounded-lg text-muted-foreground hover:text-foreground"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {noteGroups.length === 0 && !isDesktop ? (
            noteQuery ? (
              <EmptyCard
                icon={<Search className="w-7 h-7" />}
                title={pick(locale, 'No matches', 'ഒന്നും കണ്ടെത്തിയില്ല', 'لا توجد نتائج')}
                description={pick(locale, 'Try different words.', 'മറ്റു വാക്കുകൾ നോക്കൂ.', 'جرّب كلمات أخرى.')}
              />
            ) : noteFilter === 'highlights' ? (
              <EmptyCard
                icon={<Highlighter className="w-7 h-7" />}
                title={pick(locale, 'No highlights yet', 'ഹൈലൈറ്റുകളൊന്നും ഇല്ല', 'لا توجد تظليلات بعد')}
                description={pick(locale, 'Text you highlight while reading will show up here.', 'വായിക്കുമ്പോൾ ഹൈലൈറ്റ് ചെയ്യുന്ന വാചകങ്ങൾ ഇവിടെ കാണാം.', 'ستظهر هنا النصوص التي تظللها أثناء القراءة.')}
              />
            ) : (
              <EmptyCard
                icon={<Bookmark className="w-7 h-7" />}
                title={dict.bookmarksPage.emptyTitle}
                description={dict.bookmarksPage.emptyDesc}
              />
            )
          ) : (
            isDesktop ? (
              <div className="grid grid-cols-2 gap-6 items-start">
                {(['bookmark', 'highlight'] as const).map((kind) => {
                  const groups = noteGroups
                    .map((g) => ({ ...g, entries: g.entries.filter((e) => e.kind === kind) }))
                    .filter((g) => g.entries.length > 0);
                  return (
                    <div key={kind} className="min-w-0 space-y-4">
                      <SectionTitle>
                        {kind === 'bookmark'
                          ? pick(locale, 'Bookmarks', 'ബുക്ക്മാർക്ക്', 'الإشارات')
                          : pick(locale, 'Highlights', 'ഹൈലൈറ്റ്', 'التظليلات')}
                      </SectionTitle>
                      {groups.length > 0 ? (
                        groups.map(renderNoteGroup)
                      ) : (
                        <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                          {noteQuery
                            ? pick(locale, 'No matches', 'ഒന്നും കണ്ടെത്തിയില്ല', 'لا توجد نتائج')
                            : kind === 'bookmark'
                              ? dict.bookmarksPage.emptyTitle
                              : pick(locale, 'No highlights yet', 'ഹൈലൈറ്റുകളൊന്നും ഇല്ല', 'لا توجد تظليلات بعد')}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              noteGroups.map(renderNoteGroup)
            )
          )}
        </div>
      )}

      {/* TAB: FAVORITE BOOKS (Library cards) */}
      {tab === 'favorites' && (
        <div className="space-y-3">
          <SectionTitle>{pick(locale, 'Favorites', 'ഇഷ്ടപ്പെട്ടവ', 'المفضلة')}</SectionTitle>
          {favorites.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {favorites.map((fav) => {
              const matched =
                (fav.bookId && catalogByBookId.get(fav.bookId)) ||
                (fav.slug && catalogBySlug.get(fav.slug)) ||
                undefined;
              const slug = matched?.slug || fav.slug;
              return (
                <LibraryBookCard
                  key={fav.id}
                  href={slug ? `/library/books/${slug}` : '/library'}
                  titleAr={matched?.title_ar || fav.titleAr}
                  authorAr={matched?.authorNameAr || fav.authorAr || null}
                  titleEn={matched?.title_en}
                  authorEn={matched?.authorNameEn}
                  coverImageUrl={matched?.cover_image_url}
                  disciplineKey={matched?.categorySlug || matched?.madhhab}
                  disciplineLabel={matched?.categoryNameAr}
                  volumeCount={matched?.total_volumes}
                  deathYearHijri={matched?.authorDeathHijri}
                  isFavorited={true}
                  onToggleFavorite={() => {
                    setFavorites((prev) => prev.filter((f) => f.id !== fav.id));
                    void removeFavoriteBookAction(fav.id).then((res) => {
                      if (!res.ok) {
                        setFavorites((prev) => [fav, ...prev]);
                      }
                    });
                  }}
                />
              );
            })}
            </div>
          ) : (
            <EmptyCard
              icon={<Heart className="w-7 h-7" />}
              title={pick(locale, 'No favorite books yet', 'ഇഷ്ടപ്പെട്ട കിതാബുകളൊന്നും ഇല്ല', 'لا توجد كتب مفضلة بعد')}
              description={pick(locale, 'Tap the heart icon on any book to add it to your Favorites.', 'കിതാബിലെ ഹൃദയ ചിഹ്നം തൊട്ടാൽ ഇവിടെ ചേരും.', 'اضغط على أيقونة القلب في أي كتاب لإضافته إلى المفضلة.')}
            />
          )}
        </div>
      )}

      {/* Custom GoldGlassModal for Annotation Actions (Edit / Delete / Open Page) */}
      <GoldGlassModal
        open={Boolean(activeAnn)}
        onClose={() => {
          if (!busy) setActiveAnn(null);
        }}
        title={
          annMode === 'edit'
            ? pick(locale, 'Edit Highlight', 'ഹൈലൈറ്റ് തിരുത്തുക', 'تعديل التظليل')
            : annMode === 'confirm_delete'
              ? pick(locale, 'Delete Highlight?', 'ഹൈലൈറ്റ് ഡിലീറ്റ് ചെയ്യണോ?', 'حذف التظليل؟')
              : activeAnn?.title || (pick(locale, 'Highlight', 'ഹൈലൈറ്റ്', 'التظليل'))
        }
        icon={<Highlighter className="w-4 h-4 text-primary-strong" />}
        maxWidthClass="max-w-md"
      >
        {activeAnn && annMode === 'actions' && (
          <div className="space-y-4">
            <blockquote
              dir="rtl"
              lang="ar"
              style={{ borderRightColor: activeAnn.hex }}
              className="arabic-classical text-base text-foreground border-r-4 pr-3 max-h-40 overflow-y-auto"
            >
              <mark
                style={{ backgroundColor: activeAnn.hex, color: '#171717' }}
                className="rounded px-0.5"
              >
                {cleanShamelaPlainText(activeAnn.text)}
              </mark>
            </blockquote>

            <div className="flex flex-wrap items-center justify-end gap-2">
              {activeAnn.slug && (
                <Link
                  href={`/read/${activeAnn.slug}/${activeAnn.page}?from=saved`}
                  onClick={() => setActiveAnn(null)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-border bg-surface hover:border-primary text-xs font-semibold text-foreground"
                >
                  <span>{pick(locale, 'Open Page', 'പേജ് തുറക്കുക', 'فتح الصفحة')}</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
              )}
              <button
                type="button"
                onClick={() => setAnnMode('edit')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>{pick(locale, 'Edit', 'തിരുത്തുക', 'تعديل')}</span>
              </button>
              <button
                type="button"
                onClick={() => setAnnMode('confirm_delete')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-red-500/40 text-red-600 dark:text-red-400 hover:bg-red-500/10 text-xs font-semibold"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{pick(locale, 'Delete', 'ഡിലീറ്റ്', 'حذف')}</span>
              </button>
            </div>
          </div>
        )}

        {activeAnn && annMode === 'edit' && (
          <div className="space-y-3">
            <textarea
              rows={3}
              dir="rtl"
              value={editDraftText}
              onChange={(e) => setEditDraftText(e.target.value)}
              className="w-full rounded-xl border border-[#C49A3A]/40 bg-surface px-3 py-2 text-sm font-arabic text-foreground focus:outline-none focus:border-primary"
            />
            <div className="flex items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2">
                {ANNOTATION_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    disabled={busy}
                    onClick={() => setEditDraftHex(c)}
                    style={{ backgroundColor: c }}
                    aria-label={pick(locale, `Select color ${c}`, `നിറം ${c}`, `اللون ${c}`)}
                    className={`w-6 h-6 rounded-full border border-black/15 transition-transform flex items-center justify-center ${
                      editDraftHex === c ? 'scale-110 ring-2 ring-foreground/60' : ''
                    }`}
                  >
                    {editDraftHex === c && <Check className="w-3.5 h-3.5 text-black/70" />}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setAnnMode('actions')}
                  className="px-3 py-1.5 rounded-xl border border-border text-xs font-semibold text-foreground"
                >
                  {pick(locale, 'Cancel', 'വേണ്ട', 'إلغاء')}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSaveEdit()}
                  className="px-4 py-1.5 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold"
                >
                  {busy ? '...' : pick(locale, 'Save', 'സേവ്', 'حفظ')}
                </button>
              </div>
            </div>
          </div>
        )}

        {activeAnn && annMode === 'confirm_delete' && (
          <div className="space-y-4">
            <p className="text-xs text-muted-foreground">
              {pick(locale, 'This highlight will be deleted from My Shelf and removed from the book page too.', 'ഈ ഹൈലൈറ്റ് ഷെൽഫിൽനിന്നും കിതാബിലെ പേജിൽനിന്നും മാഞ്ഞുപോകും.', 'سيتم حذف هذا التظليل من رفّي ومن صفحة الكتاب أيضاً.')}
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setAnnMode('actions')}
                className="px-3.5 py-2 rounded-xl border border-border text-xs font-semibold text-foreground"
              >
                {pick(locale, 'Cancel', 'വേണ്ട', 'إلغاء')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDeleteAnnotation()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
              >
                {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{pick(locale, 'Delete', 'ഡിലീറ്റ്', 'تأكيد الحذف')}</span>
              </button>
            </div>
          </div>
        )}
      </GoldGlassModal>

      {/* Custom GoldGlassModal for Bookmark Card (Open Page / Edit / Delete) */}
      <GoldGlassModal
        open={Boolean(activeBm)}
        onClose={() => {
          if (!busy) {
            setActiveBm(null);
            setBmMode('actions');
          }
        }}
        title={
          bmMode === 'edit'
            ? pick(locale, 'Edit Bookmark', 'ബുക്ക്മാർക്ക് തിരുത്തുക', 'تعديل الإشارة المرجعية')
            : bmMode === 'confirm_delete'
              ? pick(locale, 'Delete Bookmark?', 'ബുക്ക്മാർക്ക് ഡിലീറ്റ് ചെയ്യണോ?', 'حذف الإشارة المرجعية؟')
              : activeBm?.label || (pick(locale, 'Bookmark', 'ബുക്ക്മാർക്ക്', 'الإشارة المرجعية'))
        }
        icon={<Bookmark className="w-4 h-4 text-primary-strong" />}
        maxWidthClass="max-w-md"
      >
        {activeBm && bmMode === 'actions' && (
          <div className="space-y-4">
            {activeBm.quoted_original_text && (
              <blockquote
                dir="rtl"
                lang="ar"
                className="arabic-classical text-base text-foreground border-r-2 border-primary pr-3 max-h-40 overflow-y-auto"
              >
                {cleanShamelaPlainText(activeBm.quoted_original_text)}
              </blockquote>
            )}
            <div className="flex flex-wrap items-center justify-end gap-2">
              {(() => {
                const href = resolveBookmarkHref(activeBm);
                return href ? (
                  <Link
                    href={href}
                    onClick={() => setActiveBm(null)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-border bg-surface hover:border-primary text-xs font-semibold text-foreground"
                  >
                    <span>{pick(locale, 'Open Page', 'പേജ് തുറക്കുക', 'فتح الصفحة')}</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </Link>
                ) : null;
              })()}
              <button
                type="button"
                onClick={() => setBmMode('edit')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>{pick(locale, 'Edit', 'തിരുത്തുക', 'تعديل')}</span>
              </button>
              <button
                type="button"
                onClick={() => setBmMode('confirm_delete')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-red-500/40 text-red-600 dark:text-red-400 hover:bg-red-500/10 text-xs font-semibold"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{pick(locale, 'Delete', 'ഡിലീറ്റ്', 'حذف')}</span>
              </button>
            </div>
          </div>
        )}

        {activeBm && bmMode === 'edit' && (
          <div className="space-y-3">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground block">
                {pick(locale, 'Label / Note', 'പേര് / കുറിപ്പ്', 'العنوان / الملاحظة')}
              </label>
              <input
                type="text"
                dir="auto"
                value={bmDraftLabel}
                onChange={(e) => setBmDraftLabel(e.target.value)}
                className="w-full rounded-xl border border-[#C49A3A]/40 bg-surface px-3 py-2 text-sm text-foreground focus:outline-none focus:border-primary"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground block">
                {pick(locale, 'Saved Text', 'സേവ് ചെയ്ത ഭാഗം', 'النص المحفوظ')}
              </label>
              <textarea
                rows={3}
                dir="rtl"
                value={bmDraftText}
                onChange={(e) => setBmDraftText(e.target.value)}
                className="w-full rounded-xl border border-[#C49A3A]/40 bg-surface px-3 py-2 text-sm font-arabic text-foreground focus:outline-none focus:border-primary"
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={busy}
                onClick={() => setBmMode('actions')}
                className="px-3 py-1.5 rounded-xl border border-border text-xs font-semibold text-foreground"
              >
                {pick(locale, 'Cancel', 'വേണ്ട', 'إلغاء')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSaveBookmarkEdit()}
                className="px-4 py-1.5 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold"
              >
                {busy ? '...' : pick(locale, 'Save', 'സേവ്', 'حفظ')}
              </button>
            </div>
          </div>
        )}

        {activeBm && bmMode === 'confirm_delete' && (
          <div className="space-y-4">
            <p className="text-xs text-muted-foreground">
              {pick(locale, 'Remove this bookmark permanently from My Shelf?', 'ഈ ബുക്ക്മാർക്ക് ഷെൽഫിൽനിന്ന് മാഞ്ഞുപോകും. ഡിലീറ്റ് ചെയ്യണോ?', 'هل تريد حذف هذه الإشارة المرجعية نهائياً؟')}
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setBmMode('actions')}
                className="px-3.5 py-2 rounded-xl border border-border text-xs font-semibold text-foreground"
              >
                {pick(locale, 'Cancel', 'വേണ്ട', 'إلغاء')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDeleteBookmark()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
              >
                {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{pick(locale, 'Delete', 'ഡിലീറ്റ്', 'تأكيد الحذف')}</span>
              </button>
            </div>
          </div>
        )}
      </GoldGlassModal>

      {/* Custom GoldGlassModal for Favorite Book Card */}
      <GoldGlassModal
        open={Boolean(activeFav)}
        onClose={() => {
          if (!busy) setActiveFav(null);
        }}
        title={activeFav?.titleAr || (pick(locale, 'Favorite Book', 'ഇഷ്ടപ്പെട്ട കിതാബ്', 'المفضلة'))}
        icon={<Heart className="w-4 h-4 text-red-500 fill-red-500" />}
        maxWidthClass="max-w-md"
      >
        {activeFav && (
          <div className="space-y-4">
            {activeFav.authorAr && (
              <p dir="rtl" lang="ar" className="font-arabic text-sm text-muted-foreground text-right">
                {activeFav.authorAr}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-end gap-2">
              {activeFav.slug && (
                <Link
                  href={`/library/books/${activeFav.slug}`}
                  onClick={() => setActiveFav(null)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>{pick(locale, 'Open Book', 'കിതാബ് തുറക്കുക', 'فتح الكتاب')}</span>
                </Link>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRemoveFavorite()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-red-500/40 text-red-600 dark:text-red-400 hover:bg-red-500/10 text-xs font-semibold"
              >
                {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                <span>{pick(locale, 'Remove', 'മാറ്റുക', 'إزالة من المفضلة')}</span>
              </button>
            </div>
          </div>
        )}
      </GoldGlassModal>

      </div>
    </div>
  );
}
