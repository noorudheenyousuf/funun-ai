'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  MoreHorizontal,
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
import { BookRow } from '@/components/library/BookRow';
import { ContinueReadingSection } from '@/components/library/ContinueReadingSection';
import type { LibraryBookWithMeta } from '@/components/library/LibraryBrowser';
import {
  RECENT_BOOKS_STORAGE_KEY,
  type RecentBookEntry,
} from '@/components/home/RecentBooksSection';
import type { BookmarkRecord, PersonalNoteRecord } from '@/types/database';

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
  coverBySlug?: Record<string, { coverUrl?: string | null; disciplineKey?: string | null }>;
  catalogBooks?: LibraryBookWithMeta[];
  initialTab?: WorkspaceTabKey;
  isAuthenticated: boolean;
}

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

export function WorkspaceHub({
  bookmarks: initialBookmarks,
  annotationNotes,
  favoriteNotes,
  initialRecentBooks = [],
  coverBySlug = {},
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

  const catalogByBookId = useMemo(() => {
    const map = new Map<string, LibraryBookWithMeta>();
    for (const b of catalogBooks) map.set(b.id, b);
    return map;
  }, [catalogBooks]);

  const catalogBySlug = useMemo(() => {
    const map = new Map<string, LibraryBookWithMeta>();
    for (const b of catalogBooks) map.set(b.slug, b);
    return map;
  }, [catalogBooks]);

  const [recentBooks, setRecentBooks] = useState<RecentBookEntry[]>(initialRecentBooks);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(RECENT_BOOKS_STORAGE_KEY);
      const localList: RecentBookEntry[] = raw ? JSON.parse(raw) : [];
      const mergedMap = new Map<string, RecentBookEntry>();

      const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
      for (const item of [
        ...initialRecentBooks,
        ...(Array.isArray(localList) ? localList : []),
      ]) {
        if (!item?.slug) continue;
        if (typeof item.openedAt === 'number' && item.openedAt < cutoff) continue;
        const existing = mergedMap.get(item.slug);
        if (!existing || (item.openedAt || 0) > (existing.openedAt || 0)) {
          mergedMap.set(item.slug, item);
        }
      }

      const merged = Array.from(mergedMap.values()).sort(
        (a, b) => (b.openedAt || 0) - (a.openedAt || 0)
      );
      setRecentBooks(merged);
    } catch {
      setRecentBooks(initialRecentBooks);
    }
  }, [initialRecentBooks]);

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
    if (savedFilter !== 'highlights') {
      for (const b of bookmarks) {
        const book = catalogByBookId.get(b.book_id);
        add(
          book?.slug || `bm-${b.book_id}`,
          book?.title_ar || b.label || 'Bookmark',
          { kind: 'bookmark', id: b.id, sortAt: new Date(b.created_at).getTime(), item: b },
          `${b.label || ''} ${b.quoted_original_text || ''}`
        );
      }
    }
    if (savedFilter !== 'bookmarks') {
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
  }, [bookmarks, annotations, savedFilter, noteQuery, catalogByBookId, catalogBySlug]);

  const shelfName = locale === 'ar' ? 'رفّي' : 'My Shelf';

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <div className="space-y-0.5">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-primary-strong">
          {shelfName}
        </h1>
        <p className="text-xs text-muted-foreground">
          {locale === 'ar'
            ? 'تابع قراءتك، وكتبك المفضلة، وإشاراتك وتظليلاتك.'
            : 'Pick up your reading, favorite books, bookmarks and highlights.'}
        </p>
      </div>

      {!isAuthenticated && (
        <div className="rounded-2xl border border-[#E8D5A5] dark:border-primary/40 bg-[#FAF3E0]/70 dark:bg-primary-soft/60 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <span className="text-foreground font-medium">
            {locale === 'ar'
              ? 'سجّل الدخول لمزامنة محفوظاتك عبر أجهزتك.'
              : 'Sign in to sync your saved items privately across devices.'}
          </span>
          <Link
            href="/login"
            className="px-3.5 py-1.5 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground font-semibold"
          >
            {dict.nav.signIn}
          </Link>
        </div>
      )}

      {/* 3 TABS: Reading | Favorites | Notes */}
      <div
        role="tablist"
        aria-label={shelfName}
        className="grid grid-cols-3 gap-1 p-1 rounded-2xl border border-[#E8D5A5] dark:border-border bg-[#FAF4E4]/65 dark:bg-surface"
      >
        {(
          [
            {
              id: 'reading' as const,
              label: locale === 'ar' ? 'القراءة' : 'Reading',
              count: recentBooks.length,
              icon: Clock,
            },
            {
              id: 'favorites' as const,
              label: locale === 'ar' ? 'المفضلة' : 'Favorites',
              count: favorites.length,
              icon: Heart,
            },
            {
              id: 'notes' as const,
              label: locale === 'ar' ? 'الملاحظات' : 'Notes',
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
              className={`min-h-[50px] px-1 py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-all ${
                active
                  ? 'bg-[#C49A3A] text-white shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <div className="flex items-center gap-1">
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span
                  className={`text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded-full leading-none ${
                    active ? 'bg-white/20 text-white' : 'bg-[#C49A3A]/15 text-primary-strong'
                  }`}
                >
                  {item.count.toLocaleString()}
                </span>
              </div>
              <span className="text-[10.5px] sm:text-xs font-bold leading-tight whitespace-nowrap">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>

      {/* TAB: READING (continue card + earlier books, one list) */}
      {tab === 'reading' && (
        <div className="space-y-4">
          <ContinueReadingSection
            recentBooks={recentBooks}
            onRemoveBook={handleRemoveRecent}
            onBrowseBooks={() => router.push('/library')}
            coverBySlug={coverBySlug}
          />
          {recentBooks.length > 1 && (
            <section className="space-y-2.5">
              <h2 className="text-sm font-bold text-foreground">
                {locale === 'ar' ? 'فُتحت سابقاً' : 'Earlier'}
              </h2>
              <p className="text-[11px] text-muted-foreground -mt-1.5">
                {locale === 'ar'
                  ? 'يُحذف السجل تلقائياً بعد ٣٠ يوماً.'
                  : 'History is removed automatically after 30 days.'}
              </p>
            <div className="space-y-2.5">
            {recentBooks.slice(1).map((item) => {
              const matched = catalogBySlug.get(item.slug);
              const cover = coverBySlug[item.slug];
              const existingFav = favorites.find(
                (f) => (matched?.id && f.bookId === matched.id) || f.slug === item.slug
              );
              const isFav = Boolean(existingFav);
              return (
                <BookRow
                  key={item.slug}
                  href={`/read/${item.slug}/${item.page_number || 1}?from=saved`}
                  titleAr={matched?.title_ar || item.title_ar}
                  titleEn={matched?.title_en}
                  authorAr={
                    matched?.authorNameAr ||
                    matched?.authorNameEn ||
                    item.author_name_ar ||
                    null
                  }
                  authorEn={matched?.authorNameEn}
                  coverImageUrl={matched?.cover_image_url || cover?.coverUrl}
                  disciplineKey={matched?.categorySlug || matched?.madhhab || cover?.disciplineKey}
                  disciplineLabel={matched?.categoryNameEn || matched?.madhhab}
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
            })}
            </div>
            </section>
          )}
        </div>
      )}

      {/* TAB: NOTES (bookmarks + highlights, grouped by book) */}
      {tab === 'notes' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 p-1 rounded-xl border border-[#E8D5A5] dark:border-border bg-surface text-xs font-semibold">
              {(
                [
                  { id: 'all' as const, label: locale === 'ar' ? 'الكل' : 'All', count: bookmarks.length + annotations.length },
                  { id: 'bookmarks' as const, label: locale === 'ar' ? 'الإشارات' : 'Bookmarks', count: bookmarks.length },
                  { id: 'highlights' as const, label: locale === 'ar' ? 'التظليلات' : 'Highlights', count: annotations.length },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSavedFilter(opt.id)}
                  className={`px-3 py-1.5 rounded-lg transition-colors inline-flex items-center gap-1.5 ${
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

          <div className="flex items-center gap-2.5 rounded-2xl border border-[#E8D5A5] dark:border-border bg-surface px-3.5 h-11 focus-within:border-primary transition-colors">
            <Search className="w-4 h-4 text-primary shrink-0" />
            <input
              type="search"
              value={noteQuery}
              onChange={(e) => setNoteQuery(e.target.value)}
              placeholder={locale === 'ar' ? 'ابحث في الإشارات والتظليلات...' : 'Search bookmarks and highlights...'}
              aria-label={locale === 'ar' ? 'بحث في الملاحظات' : 'Search notes'}
              className="flex-1 min-w-0 bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
            />
            {noteQuery && (
              <button
                type="button"
                onClick={() => setNoteQuery('')}
                aria-label={locale === 'ar' ? 'مسح' : 'Clear'}
                className="p-1 rounded-lg text-muted-foreground hover:text-foreground"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {noteGroups.length === 0 ? (
            <div className="rounded-2xl border border-border bg-surface p-10 text-center space-y-2">
              <Bookmark className="w-8 h-8 text-primary mx-auto" />
              <p className="text-sm font-bold text-foreground">
                {noteQuery ? (locale === 'ar' ? 'لا توجد نتائج' : 'No matches') : dict.bookmarksPage.emptyTitle}
              </p>
              <p className="text-xs text-muted-foreground">
                {noteQuery
                  ? locale === 'ar'
                    ? 'جرّب كلمات أخرى.'
                    : 'Try different words.'
                  : dict.bookmarksPage.emptyDesc}
              </p>
            </div>
          ) : (
            noteGroups.map((group) => (
              <section key={group.key} className="space-y-2">
                <h3
                  dir="rtl"
                  lang="ar"
                  className="font-arabic text-sm font-bold text-primary-strong text-right truncate px-1"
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
                          <span className="truncate">{new Date(bm.created_at).toLocaleDateString()}</span>
                        </div>
                        {bm.label && <p className="text-xs font-semibold text-foreground truncate">{bm.label}</p>}
                        {bm.quoted_original_text && (
                          <blockquote
                            dir="rtl"
                            lang="ar"
                            className="arabic-classical text-base leading-relaxed text-foreground border-r-2 border-primary pr-2.5 line-clamp-2"
                          >
                            {cleanShamelaPlainText(bm.quoted_original_text)}
                          </blockquote>
                        )}
                      </>
                    );
                    return (
                      <div
                        key={`bm-${bm.id}`}
                        className="relative rounded-2xl border border-[#E8D5A5]/85 dark:border-border bg-surface hover:border-primary/70 transition-colors"
                      >
                        {href ? (
                          <Link href={href} className="block p-3.5 pe-12 space-y-1.5">
                            {body}
                          </Link>
                        ) : (
                          <div className="p-3.5 pe-12 space-y-1.5">{body}</div>
                        )}
                        <button
                          type="button"
                          onClick={() => openBookmarkModal(bm)}
                          aria-label={locale === 'ar' ? 'خيارات' : 'Options'}
                          className="absolute top-1.5 end-1.5 w-9 h-9 rounded-xl flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted"
                        >
                          <MoreHorizontal className="w-4 h-4" />
                        </button>
                      </div>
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
                        <span className="truncate">{new Date(ann.updatedAt).toLocaleDateString()}</span>
                      </div>
                      <blockquote
                        dir="rtl"
                        lang="ar"
                        style={{ borderRightColor: ann.hex }}
                        className="arabic-classical text-sm sm:text-base leading-relaxed text-foreground border-r-3 pr-2.5 line-clamp-2"
                      >
                        <mark style={{ backgroundColor: `${ann.hex}55`, color: 'inherit' }} className="rounded px-0.5">
                          {cleanShamelaPlainText(ann.text)}
                        </mark>
                      </blockquote>
                    </>
                  );
                  return (
                    <div
                      key={`ann-${ann.id}`}
                      className="relative rounded-2xl border border-[#E8D5A5]/85 dark:border-border bg-surface hover:border-primary/70 transition-colors"
                    >
                      {ann.slug ? (
                        <Link
                          href={`/read/${ann.slug}/${ann.page}?from=saved`}
                          className="block p-3.5 pe-12 space-y-1.5"
                        >
                          {annBody}
                        </Link>
                      ) : (
                        <div className="p-3.5 pe-12 space-y-1.5">{annBody}</div>
                      )}
                      <button
                        type="button"
                        onClick={() => openAnnotationModal(ann)}
                        aria-label={locale === 'ar' ? 'خيارات' : 'Options'}
                        className="absolute top-1.5 end-1.5 w-9 h-9 rounded-xl flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted"
                      >
                        <MoreHorizontal className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </section>
            ))
          )}
        </div>
      )}

      {/* TAB: FAVORITE BOOKS (Library BookRow Cards) */}
      {tab === 'favorites' && (
        <div className="space-y-2.5">
          {favorites.length > 0 ? (
            favorites.map((fav) => {
              const matched =
                (fav.bookId && catalogByBookId.get(fav.bookId)) ||
                (fav.slug && catalogBySlug.get(fav.slug)) ||
                undefined;
              const slug = matched?.slug || fav.slug;
              return (
                <BookRow
                  key={fav.id}
                  href={slug ? `/library/books/${slug}` : '/library'}
                  titleAr={matched?.title_ar || fav.titleAr}
                  titleEn={matched?.title_en}
                  authorAr={matched?.authorNameAr || matched?.authorNameEn || fav.authorAr || null}
                  authorEn={matched?.authorNameEn}
                  coverImageUrl={matched?.cover_image_url}
                  disciplineKey={matched?.categorySlug || matched?.madhhab}
                  disciplineLabel={matched?.categoryNameEn || matched?.madhhab}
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
            })
          ) : (
            <div className="rounded-2xl border border-border bg-surface p-10 text-center space-y-2">
              <Heart className="w-8 h-8 text-red-500 mx-auto" />
              <p className="text-sm font-bold text-foreground">
                {locale === 'ar' ? 'لا توجد كتب مفضلة بعد' : 'No Favorite Books Yet'}
              </p>
              <p className="text-xs text-muted-foreground">
                {locale === 'ar'
                  ? 'اضغط على أيقونة القلب في أي كتاب لإضافته إلى المفضلة.'
                  : 'Tap the heart icon on any book to add it to your Favorites.'}
              </p>
            </div>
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
            ? locale === 'ar'
              ? 'تعديل التظليل'
              : 'Edit Highlight'
            : annMode === 'confirm_delete'
              ? locale === 'ar'
                ? 'حذف التظليل؟'
                : 'Delete Highlight?'
              : activeAnn?.title || (locale === 'ar' ? 'التظليل' : 'Highlight')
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
                  <span>{locale === 'ar' ? 'فتح الصفحة' : 'Open Page'}</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
              )}
              <button
                type="button"
                onClick={() => setAnnMode('edit')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>{locale === 'ar' ? 'تعديل' : 'Edit'}</span>
              </button>
              <button
                type="button"
                onClick={() => setAnnMode('confirm_delete')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-red-500/40 text-red-600 dark:text-red-400 hover:bg-red-500/10 text-xs font-semibold"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{locale === 'ar' ? 'حذف' : 'Delete'}</span>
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
                    aria-label={`Select color ${c}`}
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
                  {locale === 'ar' ? 'إلغاء' : 'Cancel'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSaveEdit()}
                  className="px-4 py-1.5 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold"
                >
                  {busy ? '...' : locale === 'ar' ? 'حفظ' : 'Save'}
                </button>
              </div>
            </div>
          </div>
        )}

        {activeAnn && annMode === 'confirm_delete' && (
          <div className="space-y-4">
            <p className="text-xs text-muted-foreground">
              {locale === 'ar'
                ? 'سيتم حذف هذا التظليل من رفّي ومن صفحة الكتاب أيضاً.'
                : 'This highlight will be deleted from My Shelf and removed from the book page too.'}
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setAnnMode('actions')}
                className="px-3.5 py-2 rounded-xl border border-border text-xs font-semibold text-foreground"
              >
                {locale === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDeleteAnnotation()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
              >
                {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{locale === 'ar' ? 'تأكيد الحذف' : 'Delete'}</span>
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
            ? locale === 'ar'
              ? 'تعديل الإشارة المرجعية'
              : 'Edit Bookmark'
            : bmMode === 'confirm_delete'
              ? locale === 'ar'
                ? 'حذف الإشارة المرجعية؟'
                : 'Delete Bookmark?'
              : activeBm?.label || (locale === 'ar' ? 'الإشارة المرجعية' : 'Bookmark')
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
                    <span>{locale === 'ar' ? 'فتح الصفحة' : 'Open Page'}</span>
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
                <span>{locale === 'ar' ? 'تعديل' : 'Edit'}</span>
              </button>
              <button
                type="button"
                onClick={() => setBmMode('confirm_delete')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-red-500/40 text-red-600 dark:text-red-400 hover:bg-red-500/10 text-xs font-semibold"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{locale === 'ar' ? 'حذف' : 'Delete'}</span>
              </button>
            </div>
          </div>
        )}

        {activeBm && bmMode === 'edit' && (
          <div className="space-y-3">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground block">
                {locale === 'ar' ? 'العنوان / الملاحظة' : 'Label / Note'}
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
                {locale === 'ar' ? 'النص المحفوظ' : 'Saved Text'}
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
                {locale === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSaveBookmarkEdit()}
                className="px-4 py-1.5 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold"
              >
                {busy ? '...' : locale === 'ar' ? 'حفظ' : 'Save'}
              </button>
            </div>
          </div>
        )}

        {activeBm && bmMode === 'confirm_delete' && (
          <div className="space-y-4">
            <p className="text-xs text-muted-foreground">
              {locale === 'ar'
                ? 'هل تريد حذف هذه الإشارة المرجعية نهائياً؟'
                : 'Remove this bookmark permanently from My Shelf?'}
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setBmMode('actions')}
                className="px-3.5 py-2 rounded-xl border border-border text-xs font-semibold text-foreground"
              >
                {locale === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDeleteBookmark()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
              >
                {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{locale === 'ar' ? 'تأكيد الحذف' : 'Delete'}</span>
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
        title={activeFav?.titleAr || (locale === 'ar' ? 'المفضلة' : 'Favorite Book')}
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
                  <span>{locale === 'ar' ? 'فتح الكتاب' : 'Open Book'}</span>
                </Link>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRemoveFavorite()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-red-500/40 text-red-600 dark:text-red-400 hover:bg-red-500/10 text-xs font-semibold"
              >
                {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                <span>{locale === 'ar' ? 'إزالة من المفضلة' : 'Remove'}</span>
              </button>
            </div>
          </div>
        )}
      </GoldGlassModal>

    </div>
  );
}
