'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Bookmark, Check, Highlighter, Loader2, Pencil, Trash2, X } from 'lucide-react';
import { useUI } from '@/components/layout/UIProvider';
import { useTabState } from '@/components/layout/TabStateProvider';
import { cleanShamelaPlainText } from '@/lib/arabic/shamelaMarkup';
import { deleteAnnotationAction, updateAnnotationAction } from '@/lib/library/actions';
import type { BookmarkRecord, PersonalNoteRecord } from '@/types/database';

interface WorkspaceHubProps {
  bookmarks: BookmarkRecord[];
  annotationNotes: PersonalNoteRecord[];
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

export function WorkspaceHub({
  bookmarks,
  annotationNotes,
  isAuthenticated,
}: WorkspaceHubProps) {
  const { locale, dict } = useUI();
  const { workspaceTab, setWorkspaceTab } = useTabState();
  const tab = workspaceTab === 'annotations' ? 'annotations' : 'bookmarks';

  const [annotations, setAnnotations] = useState<AnnotationView[]>(() =>
    annotationNotes.map(toAnnotationView)
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraftText, setEditDraftText] = useState('');
  const [editDraftHex, setEditDraftHex] = useState('#FDE047');
  const [busyId, setBusyId] = useState<string | null>(null);

  const startEdit = (ann: AnnotationView) => {
    if (editingId === ann.id) {
      setEditingId(null);
      return;
    }
    setEditingId(ann.id);
    setEditDraftText(ann.text);
    setEditDraftHex(ann.hex);
  };

  const handleSaveEdit = async (id: string) => {
    setBusyId(id);
    const res = await updateAnnotationAction({
      id,
      hex: editDraftHex,
      text: editDraftText,
    });
    if (res.ok) {
      setAnnotations((prev) =>
        prev.map((a) =>
          a.id === id
            ? { ...a, hex: editDraftHex, text: editDraftText.trim() || a.text }
            : a
        )
      );
      setEditingId(null);
    }
    setBusyId(null);
  };

  const handleDelete = async (id: string) => {
    const ok = window.confirm(
      locale === 'ar'
        ? 'حذف هذا التظليل؟ سيُزال أيضاً من الكتاب.'
        : 'Delete this highlight? It will also be removed from the book.'
    );
    if (!ok) return;
    setBusyId(id);
    const res = await deleteAnnotationAction(id);
    if (res.ok) {
      setAnnotations((prev) => prev.filter((a) => a.id !== id));
    }
    setBusyId(null);
  };

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <h1 className="text-2xl font-bold tracking-tight text-foreground">
        {locale === 'ar' ? 'مساحة العمل' : 'Workspace'}
      </h1>

      {!isAuthenticated && (
        <div className="rounded-2xl border border-[#E8D5A5] dark:border-primary/40 bg-[#FAF3E0]/70 dark:bg-primary-soft/60 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <span className="text-foreground font-medium">
            {locale === 'ar'
              ? 'سجّل الدخول لمزامنة إشاراتك المرجعية وتظليلاتك عبر أجهزتك.'
              : 'Sign in to sync your bookmarks and highlights privately.'}
          </span>
          <Link
            href="/login"
            className="px-3.5 py-1.5 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground font-semibold"
          >
            {dict.nav.signIn}
          </Link>
        </div>
      )}

      {/* ONLY 2 CARDS: Bookmarks & Annotations */}
      <div role="tablist" aria-label="Workspace Sections" className="grid grid-cols-2 gap-3">
        {(
          [
            {
              id: 'bookmarks' as const,
              label: locale === 'ar' ? 'الإشارات المرجعية' : 'Bookmarks',
              count: bookmarks.length,
              icon: Bookmark,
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
              className={`text-start rounded-2xl border p-4 flex flex-col justify-between gap-3 shadow-xs transition-colors ${
                active
                  ? 'border-[#C49A3A] bg-[#FAF3E0]/75 dark:bg-[#2E2616]'
                  : 'border-[#E8D5A5] dark:border-border bg-surface hover:border-[#C49A3A]'
              }`}
            >
              <div className="flex items-center justify-between gap-2 w-full">
                <Icon className="w-4 h-4 text-[#C49A3A]" />
                <span className="text-base font-mono font-semibold text-muted-foreground">
                  {item.count}
                </span>
              </div>
              <span className="text-sm font-bold text-foreground">{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: BOOKMARKS */}
      {tab === 'bookmarks' && (
        <div className="space-y-3">
          {bookmarks.length > 0 ? (
            bookmarks.map((bm) => (
              <div key={bm.id} className="rounded-2xl border border-border bg-surface p-5 space-y-2">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span className="font-semibold text-primary-strong uppercase">
                    {bm.bookmark_type}
                  </span>
                  <span>{new Date(bm.created_at).toLocaleDateString()}</span>
                </div>
                {bm.quoted_original_text && (
                  <blockquote
                    dir="rtl"
                    lang="ar"
                    className="arabic-classical text-lg text-foreground border-r-2 border-primary pr-3"
                  >
                    {cleanShamelaPlainText(bm.quoted_original_text)}
                  </blockquote>
                )}
                {bm.label && <p className="text-xs font-medium text-foreground">{bm.label}</p>}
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

      {/* TAB 2: ANNOTATIONS (Library highlights with Edit & Delete) */}
      {tab === 'annotations' && (
        <div className="space-y-3">
          {annotations.length > 0 ? (
            annotations.map((ann) => {
              const busy = busyId === ann.id;
              const isEditing = editingId === ann.id;
              return (
                <div
                  key={ann.id}
                  className="rounded-2xl border border-border bg-surface p-4 flex items-start gap-3"
                >
                  <div className="flex-1 min-w-0 space-y-2">
                    <blockquote
                      dir="rtl"
                      lang="ar"
                      style={{ borderRightColor: ann.hex }}
                      className="arabic-classical text-lg text-foreground border-r-4 pr-3"
                    >
                      <mark
                        style={{ backgroundColor: ann.hex, color: '#171717' }}
                        className="rounded px-0.5"
                      >
                        {cleanShamelaPlainText(ann.text)}
                      </mark>
                    </blockquote>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                      {ann.slug ? (
                        <Link
                          href={`/read/${ann.slug}/${ann.page}`}
                          className="font-semibold text-primary-strong hover:underline truncate"
                        >
                          {ann.title}
                        </Link>
                      ) : (
                        <span className="truncate">{ann.title}</span>
                      )}
                      <span>{new Date(ann.updatedAt).toLocaleDateString()}</span>
                    </div>

                    {isEditing && (
                      <div className="space-y-2 pt-2 border-t border-border/60">
                        <textarea
                          rows={2}
                          dir="rtl"
                          value={editDraftText}
                          onChange={(e) => setEditDraftText(e.target.value)}
                          className="w-full rounded-xl border border-[#C49A3A]/40 bg-background px-3 py-2 text-sm font-arabic text-foreground focus:outline-none focus:border-primary"
                        />
                        <div className="flex items-center justify-between gap-2">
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
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="p-1.5 rounded-lg border border-border text-muted-foreground hover:text-foreground"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleSaveEdit(ann.id)}
                              className="px-3 py-1 rounded-lg bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold"
                            >
                              {busy ? '...' : locale === 'ar' ? 'حفظ' : 'Save'}
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => startEdit(ann)}
                      aria-label="Edit annotation"
                      title="Edit"
                      className="p-1.5 rounded-lg border border-border text-muted-foreground hover:text-primary-strong hover:border-primary/60"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDelete(ann.id)}
                      aria-label="Delete annotation"
                      title="Delete"
                      className="p-1.5 rounded-lg border border-border text-muted-foreground hover:text-red-600 hover:border-red-400"
                    >
                      {busy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              );
            })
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
    </div>
  );
}
