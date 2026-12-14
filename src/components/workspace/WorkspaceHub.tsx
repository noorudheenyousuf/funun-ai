'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowUpRight,
  BookOpen,
  Bookmark,
  Check,
  Copy,
  Heart,
  Highlighter,
  Loader2,
  Pencil,
  StickyNote,
  Trash2,
} from 'lucide-react';
import { useUI } from '@/components/layout/UIProvider';
import { useTabState } from '@/components/layout/TabStateProvider';
import { cleanShamelaPlainText } from '@/lib/arabic/shamelaMarkup';
import {
  deleteAiNoteAction,
  deleteAnnotationAction,
  deleteBookmarkAction,
  removeFavoriteBookAction,
  updateAnnotationAction,
} from '@/lib/library/actions';
import { GoldGlassModal } from '@/components/ui/GoldGlassModal';
import { ContinueReadingSection } from '@/components/library/ContinueReadingSection';
import { BookRow } from '@/components/library/BookRow';
import type { LibraryBookWithMeta } from '@/components/library/LibraryBrowser';
import {
  RECENT_BOOKS_STORAGE_KEY,
  type RecentBookEntry,
} from '@/components/home/RecentBooksSection';
import type { BookmarkRecord, PersonalNoteRecord } from '@/types/database';

interface WorkspaceHubProps {
  bookmarks: BookmarkRecord[];
  annotationNotes: PersonalNoteRecord[];
  favoriteNotes: PersonalNoteRecord[];
  aiNotes: PersonalNoteRecord[];
  initialRecentBooks?: RecentBookEntry[];
  coverBySlug?: Record<string, { coverUrl?: string | null; disciplineKey?: string | null }>;
  catalogBooks?: LibraryBookWithMeta[];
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

interface AiNoteView {
  id: string;
  question: string;
  answer: string;
  model: string;
  createdAt: string;
}

function toAiNoteView(n: PersonalNoteRecord): AiNoteView {
  const tags = n.tags || [];
  return {
    id: n.id,
    question: n.title,
    answer: n.content,
    model: tags.find((t) => t.startsWith('model:'))?.slice(6) || '',
    createdAt: n.created_at,
  };
}

export function WorkspaceHub({
  bookmarks: initialBookmarks,
  annotationNotes,
  favoriteNotes,
  aiNotes: initialAiNotes,
  initialRecentBooks = [],
  coverBySlug = {},
  catalogBooks = [],
  isAuthenticated,
}: WorkspaceHubProps) {
  const router = useRouter();
  const { locale, dict } = useUI();
  const { workspaceTab, setWorkspaceTab } = useTabState();
  const tab =
    workspaceTab === 'bookmarks' ||
    workspaceTab === 'ai_notes' ||
    workspaceTab === 'annotations' ||
    workspaceTab === 'favorites'
      ? workspaceTab
      : 'favorites';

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

  const [bookmarks, setBookmarks] = useState<BookmarkRecord[]>(initialBookmarks);
  const [annotations, setAnnotations] = useState<AnnotationView[]>(() =>
    annotationNotes.map(toAnnotationView)
  );
  const [favorites, setFavorites] = useState<FavoriteView[]>(() =>
    favoriteNotes.map(toFavoriteView)
  );
  const [aiNotes, setAiNotes] = useState<AiNoteView[]>(() =>
    initialAiNotes.map(toAiNoteView)
  );

  // Active custom GoldGlassModal state for Annotation card
  const [activeAnn, setActiveAnn] = useState<AnnotationView | null>(null);
  const [annMode, setAnnMode] = useState<'actions' | 'edit' | 'confirm_delete'>('actions');
  const [editDraftText, setEditDraftText] = useState('');
  const [editDraftHex, setEditDraftHex] = useState('#FDE047');

  // Active custom GoldGlassModal state for Bookmark card
  const [activeBm, setActiveBm] = useState<BookmarkRecord | null>(null);
  const [bmConfirmDelete, setBmConfirmDelete] = useState(false);

  // Active custom GoldGlassModal state for Favorite card
  const [activeFav, setActiveFav] = useState<FavoriteView | null>(null);

  // Active custom GoldGlassModal state for AI Note card
  const [activeAiNote, setActiveAiNote] = useState<AiNoteView | null>(null);
  const [copiedAiNoteId, setCopiedAiNoteId] = useState<string | null>(null);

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

  const handleDeleteBookmark = async () => {
    if (!activeBm) return;
    setBusy(true);
    const res = await deleteBookmarkAction(activeBm.id);
    if (res.ok) {
      setBookmarks((prev) => prev.filter((b) => b.id !== activeBm.id));
      setActiveBm(null);
      setBmConfirmDelete(false);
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

  const handleDeleteAiNote = async () => {
    if (!activeAiNote) return;
    setBusy(true);
    const res = await deleteAiNoteAction(activeAiNote.id);
    if (res.ok) {
      setAiNotes((prev) => prev.filter((n) => n.id !== activeAiNote.id));
      setActiveAiNote(null);
    }
    setBusy(false);
  };

  const handleCopyAiNote = async (note: AiNoteView) => {
    try {
      await navigator.clipboard.writeText(`${note.question}\n\n${note.answer}`);
      setCopiedAiNoteId(note.id);
      setTimeout(() => setCopiedAiNoteId((curr) => (curr === note.id ? null : curr)), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <div className="space-y-0.5">
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-primary-strong">
          {locale === 'ar' ? 'مكتبك الدراسي' : 'Your Study Desk'}
        </h1>
        <p className="text-xs text-muted-foreground">
          {locale === 'ar'
            ? 'ارجع إلى كتبك وإشاراتك المرجعية وتأملاتك.'
            : 'Return to your books, bookmarks, and reflections.'}
        </p>
      </div>

      {/* Continue Reading (Moved from Library to Study Desk) */}
      <ContinueReadingSection
        recentBooks={recentBooks}
        onRemoveBook={handleRemoveRecent}
        onBrowseBooks={() => router.push('/library')}
        coverBySlug={coverBySlug}
      />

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

      {/* COMPACT SINGLE-ROW 4 TABS: Favorites | Bookmarks | AI Notes | Annotations */}
      <div
        role="tablist"
        aria-label="Saved Sections"
        className="grid grid-cols-4 gap-1 p-1 rounded-2xl border border-[#E8D5A5] dark:border-border bg-[#FAF4E4]/65 dark:bg-surface"
      >
        {(
          [
            {
              id: 'favorites' as const,
              label: locale === 'ar' ? 'المفضلة' : 'Favorites',
              count: favorites.length,
              icon: Heart,
            },
            {
              id: 'bookmarks' as const,
              label: locale === 'ar' ? 'الإشارات' : 'Bookmarks',
              count: bookmarks.length,
              icon: Bookmark,
            },
            {
              id: 'ai_notes' as const,
              label: locale === 'ar' ? 'ملاحظات AI' : 'AI Notes',
              count: aiNotes.length,
              icon: StickyNote,
            },
            {
              id: 'annotations' as const,
              label: locale === 'ar' ? 'التظليلات' : 'Annotations',
              count: annotations.length,
              icon: Highlighter,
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
                    active
                      ? 'bg-white/20 text-white'
                      : 'bg-[#C49A3A]/15 text-primary-strong'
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

      {/* TAB 1: BOOKMARKS (Tap card to open custom modal for Delete) */}
      {tab === 'bookmarks' && (
        <div className="space-y-3">
          {bookmarks.length > 0 ? (
            bookmarks.map((bm) => (
              <div
                key={bm.id}
                role="button"
                tabIndex={0}
                onClick={() => {
                  setActiveBm(bm);
                  setBmConfirmDelete(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setActiveBm(bm);
                    setBmConfirmDelete(false);
                  }
                }}
                className="rounded-2xl border border-[#E8D5A5]/85 dark:border-border bg-surface hover:border-primary/70 p-3.5 space-y-1.5 cursor-pointer transition-colors"
              >
                <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="px-1.5 py-0.5 rounded-md bg-[#C49A3A]/12 text-[10px] font-bold text-primary-strong uppercase shrink-0">
                      {bm.bookmark_type}
                    </span>
                    {bm.label && (
                      <span className="font-medium text-foreground truncate">{bm.label}</span>
                    )}
                  </div>
                  <span className="shrink-0">{new Date(bm.created_at).toLocaleDateString()}</span>
                </div>
                {bm.quoted_original_text && (
                  <blockquote
                    dir="rtl"
                    lang="ar"
                    className="arabic-classical text-base leading-relaxed text-foreground border-r-2 border-primary pr-2.5 line-clamp-2"
                  >
                    {cleanShamelaPlainText(bm.quoted_original_text)}
                  </blockquote>
                )}
              </div>
            ))
          ) : (
            <div className="rounded-2xl border border-border bg-surface p-10 text-center space-y-2">
              <Bookmark className="w-8 h-8 text-primary mx-auto" />
              <p className="text-sm font-bold text-foreground">{dict.bookmarksPage.emptyTitle}</p>
              <p className="text-xs text-muted-foreground">{dict.bookmarksPage.emptyDesc}</p>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: ANNOTATIONS (Tap card to open custom modal for Edit / Delete) */}
      {tab === 'annotations' && (
        <div className="space-y-3">
          {annotations.length > 0 ? (
            annotations.map((ann) => (
              <div
                key={ann.id}
                role="button"
                tabIndex={0}
                onClick={() => openAnnotationModal(ann)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openAnnotationModal(ann);
                  }
                }}
                className="rounded-2xl border border-[#E8D5A5]/85 dark:border-border bg-surface hover:border-primary/70 p-3 space-y-1.5 cursor-pointer transition-colors"
              >
                <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/10"
                      style={{ backgroundColor: ann.hex }}
                    />
                    <span className="font-semibold text-primary-strong truncate">{ann.title}</span>
                  </div>
                  <span className="shrink-0">{new Date(ann.updatedAt).toLocaleDateString()}</span>
                </div>
                <blockquote
                  dir="rtl"
                  lang="ar"
                  style={{ borderRightColor: ann.hex }}
                  className="arabic-classical text-sm sm:text-base leading-relaxed text-foreground border-r-3 pr-2.5 line-clamp-2"
                >
                  <mark
                    style={{ backgroundColor: `${ann.hex}55`, color: 'inherit' }}
                    className="rounded px-0.5"
                  >
                    {cleanShamelaPlainText(ann.text)}
                  </mark>
                </blockquote>
              </div>
            ))
          ) : (
            <div className="rounded-2xl border border-border bg-surface p-10 text-center space-y-2">
              <Highlighter className="w-8 h-8 text-primary mx-auto" />
              <p className="text-sm font-bold text-foreground">
                {locale === 'ar' ? 'لا توجد تظليلات بعد' : 'No Highlights Yet'}
              </p>
              <p className="text-xs text-muted-foreground">
                {locale === 'ar'
                  ? 'حدّد أي نص أثناء القراءة واختر لوناً لحفظه هنا.'
                  : 'Select any text while reading and pick a color to save it here.'}
              </p>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: AI NOTES (Saved from AI Search) */}
      {tab === 'ai_notes' && (
        <div className="space-y-3">
          {aiNotes.length > 0 ? (
            aiNotes.map((note) => (
              <div
                key={note.id}
                role="button"
                tabIndex={0}
                onClick={() => setActiveAiNote(note)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setActiveAiNote(note);
                  }
                }}
                className="rounded-2xl border border-border bg-surface hover:border-primary/70 p-4 space-y-2 cursor-pointer transition-colors"
              >
                <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                  <span className="font-semibold text-primary-strong truncate">
                    {note.model || 'AI Research'}
                  </span>
                  <span className="shrink-0">{new Date(note.createdAt).toLocaleDateString()}</span>
                </div>
                <h3 className="text-sm font-bold text-foreground line-clamp-2" dir="auto">
                  {note.question}
                </h3>
                <p className="text-xs text-muted-foreground line-clamp-3 whitespace-pre-wrap" dir="auto">
                  {note.answer}
                </p>
              </div>
            ))
          ) : (
            <div className="rounded-2xl border border-border bg-surface p-10 text-center space-y-2">
              <StickyNote className="w-8 h-8 text-primary mx-auto" />
              <p className="text-sm font-bold text-foreground">
                {locale === 'ar' ? 'لا توجد ملاحظات AI بعد' : 'No AI Notes Yet'}
              </p>
              <p className="text-xs text-muted-foreground">
                {locale === 'ar'
                  ? 'اضغط على أيقونة الحفظ أسفل أي إجابة في البحث الذكي لحفظها هنا.'
                  : 'Tap the Save button below any AI Research answer to store it here.'}
              </p>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: FAVORITE BOOKS (Library BookRow Cards) */}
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
                  authorAr={matched?.authorNameAr || matched?.authorNameEn || fav.authorAr || null}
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
                  href={`/read/${activeAnn.slug}/${activeAnn.page}`}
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
                ? 'سيتم حذف هذا التظليل من مساحة العمل ومن صفحة الكتاب أيضاً.'
                : 'This highlight will be deleted from Workspace and removed from the book page too.'}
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

      {/* Custom GoldGlassModal for Bookmark Card (Delete confirmation) */}
      <GoldGlassModal
        open={Boolean(activeBm)}
        onClose={() => {
          if (!busy) {
            setActiveBm(null);
            setBmConfirmDelete(false);
          }
        }}
        title={
          bmConfirmDelete
            ? locale === 'ar'
              ? 'حذف الإشارة المرجعية؟'
              : 'Delete Bookmark?'
            : activeBm?.label || (locale === 'ar' ? 'الإشارة المرجعية' : 'Bookmark')
        }
        icon={<Bookmark className="w-4 h-4 text-primary-strong" />}
        maxWidthClass="max-w-md"
      >
        {activeBm && !bmConfirmDelete && (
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
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setBmConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-red-500/40 text-red-600 dark:text-red-400 hover:bg-red-500/10 text-xs font-semibold"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{locale === 'ar' ? 'حذف' : 'Delete'}</span>
              </button>
            </div>
          </div>
        )}

        {activeBm && bmConfirmDelete && (
          <div className="space-y-4">
            <p className="text-xs text-muted-foreground">
              {locale === 'ar'
                ? 'هل تريد حذف هذه الإشارة المرجعية نهائياً؟'
                : 'Remove this bookmark permanently from your Workspace?'}
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setBmConfirmDelete(false)}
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

      {/* Custom GoldGlassModal for AI Note Card */}
      <GoldGlassModal
        open={Boolean(activeAiNote)}
        onClose={() => {
          if (!busy) setActiveAiNote(null);
        }}
        title={activeAiNote?.question || (locale === 'ar' ? 'ملاحظة AI' : 'AI Note')}
        icon={<StickyNote className="w-4 h-4 text-primary" />}
        maxWidthClass="max-w-lg"
      >
        {activeAiNote && (
          <div className="space-y-4">
            <div className="max-h-[50vh] overflow-y-auto rounded-xl border border-border bg-background/60 p-3.5 text-sm text-foreground whitespace-pre-wrap leading-relaxed" dir="auto">
              {activeAiNote.answer}
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => void handleCopyAiNote(activeAiNote)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-border hover:border-primary text-xs font-semibold text-foreground"
              >
                {copiedAiNoteId === activeAiNote.id ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>
                  {copiedAiNoteId === activeAiNote.id
                    ? locale === 'ar'
                      ? 'تم النسخ'
                      : 'Copied'
                    : locale === 'ar'
                      ? 'نسخ'
                      : 'Copy'}
                </span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDeleteAiNote()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-red-500/40 text-red-600 dark:text-red-400 hover:bg-red-500/10 text-xs font-semibold"
              >
                {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                <span>{locale === 'ar' ? 'حذف' : 'Delete'}</span>
              </button>
            </div>
          </div>
        )}
      </GoldGlassModal>
    </div>
  );
}
