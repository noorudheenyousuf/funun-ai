'use client';

import React, { useCallback, useMemo, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowUp, Layers, Loader2, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import type { CategoryRecord } from '@/types/database';
import { AdminSheet } from '@/components/admin/AdminSheet';
import { AdminEmptyState } from '@/components/admin/AdminPrimitives';
import {
  adminCreateCategoryAction,
  adminDeleteCategoryAction,
  adminReorderCategoriesAction,
  adminUpdateCategoryAction,
} from '@/lib/library/actions';
import { normalizeArabicForSearch } from '@/lib/arabic/normalize';

const COVERS = ['#6b3f2a', '#14503f', '#27476e', '#6d2e46', '#4a3b72', '#0f5663', '#7a5417', '#3f4a2a'];
const REVIEW_SLUG = 'needs-review';
type Chip = 'all' | 'empty' | 'review' | 'big';

const norm = (s: string) => normalizeArabicForSearch(s.toLowerCase());
const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);

function coverColor(key: string): string {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return COVERS[h % COVERS.length];
}

type Draft = { id: string | null; ar: string; en: string; slug: string; slugTouched: boolean };

export function AdminCategoriesClient({
  categories: initialCategories,
  bookCounts,
}: {
  categories: CategoryRecord[];
  bookCounts: Record<string, number>;
}) {
  const router = useRouter();
  const [cats, setCats] = useState(initialCategories);
  React.useEffect(() => setCats(initialCategories), [initialCategories]);

  const [query, setQuery] = useState('');
  const [chip, setChip] = useState<Chip>('all');
  const [sheet, setSheet] = useState<null | 'edit' | 'menu' | 'delete'>(null);
  const [draft, setDraft] = useState<Draft>({ id: null, ar: '', en: '', slug: '', slugTouched: false });
  const [menuId, setMenuId] = useState<string | null>(null);
  const [moveTo, setMoveTo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const dragId = useRef<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);

  const showToast = useCallback((m: string) => {
    setToast(m);
    window.setTimeout(() => setToast((t) => (t === m ? null : t)), 2200);
  }, []);

  const count = (id: string) => bookCounts[id] || 0;
  const totalBooks = useMemo(() => Object.values(bookCounts).reduce((a, b) => a + b, 0), [bookCounts]);
  const review = cats.find((c) => c.slug === REVIEW_SLUG);
  const emptyN = cats.filter((c) => count(c.id) === 0).length;
  const maxCount = Math.max(1, ...cats.map((c) => count(c.id)));

  const list = useMemo(() => {
    const q = norm(query.trim());
    let out = cats.filter((c) => !q || norm(c.name_ar).includes(q) || norm(c.name_en).includes(q) || c.slug.includes(q));
    if (chip === 'empty') out = out.filter((c) => count(c.id) === 0);
    if (chip === 'review') out = out.filter((c) => c.slug === REVIEW_SLUG);
    if (chip === 'big') out = [...out].sort((a, b) => count(b.id) - count(a.id)).slice(0, 5);
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cats, query, chip, bookCounts]);

  const canReorder = chip === 'all' && !query.trim();
  const menuCat = cats.find((c) => c.id === menuId) || null;

  /* ---------- add / edit ---------- */
  const openAdd = () => {
    setError(null);
    setDraft({ id: null, ar: '', en: '', slug: '', slugTouched: false });
    setSheet('edit');
  };
  const openEdit = (c: CategoryRecord) => {
    setError(null);
    setDraft({ id: c.id, ar: c.name_ar, en: c.name_en, slug: c.slug, slugTouched: true });
    setSheet('edit');
  };

  const save = () => {
    if (!draft.ar.trim() || !draft.en.trim()) {
      setError('Enter both the Arabic and the English name.');
      return;
    }
    setError(null);
    startTransition(async () => {
      const res = draft.id
        ? await adminUpdateCategoryAction({ id: draft.id, name_ar: draft.ar, name_en: draft.en, slug: draft.slug })
        : await adminCreateCategoryAction({
            name_ar: draft.ar,
            name_en: draft.en,
            slug: draft.slug || undefined,
            sort_order: Math.max(0, ...cats.map((c) => c.sort_order)) + 10,
          });
      if (!res.ok) {
        setError(res.error || 'Could not save.');
        return;
      }
      setSheet(null);
      showToast(draft.id ? 'Saved' : 'Discipline added');
      router.refresh();
    });
  };

  /* ---------- delete ---------- */
  const openDelete = (c: CategoryRecord) => {
    setError(null);
    setMenuId(c.id);
    const fallback = cats.find((x) => x.id !== c.id && x.slug === REVIEW_SLUG) || cats.find((x) => x.id !== c.id);
    setMoveTo(fallback?.id || '');
    setSheet('delete');
  };
  const confirmDelete = () => {
    if (!menuCat) return;
    startTransition(async () => {
      const n = count(menuCat.id);
      const res = await adminDeleteCategoryAction(menuCat.id, n > 0 ? moveTo : undefined);
      if (!res.ok) {
        setError(res.error || 'Could not delete.');
        return;
      }
      setSheet(null);
      showToast('Deleted');
      router.refresh();
    });
  };

  /* ---------- order ---------- */
  const persistOrder = (next: CategoryRecord[]) => {
    const before = cats;
    setCats(next);
    startTransition(async () => {
      const res = await adminReorderCategoriesAction(next.map((c) => c.id));
      if (!res.ok) {
        setCats(before);
        showToast(res.error || 'Could not save the order.');
      } else {
        showToast('Order saved');
        router.refresh();
      }
    });
  };
  const moveBy = (id: string, delta: number) => {
    const i = cats.findIndex((c) => c.id === id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= cats.length) return;
    const next = [...cats];
    [next[i], next[j]] = [next[j], next[i]];
    setSheet(null);
    persistOrder(next);
  };
  const drop = (targetId: string) => {
    const from = dragId.current;
    dragId.current = null;
    setOverId(null);
    if (!from || from === targetId) return;
    const next = [...cats];
    const i = next.findIndex((c) => c.id === from);
    const j = next.findIndex((c) => c.id === targetId);
    if (i < 0 || j < 0) return;
    const [moved] = next.splice(i, 1);
    next.splice(j, 0, moved);
    persistOrder(next);
  };

  const field =
    'w-full h-12 rounded-xl border border-[#E8E3D6] bg-white px-3 text-sm text-[#292929] focus:outline-none focus:border-[#C29D3D] focus:ring-2 focus:ring-[#C29D3D]/20';

  return (
    <div className="space-y-4 pb-10">
      <div className="space-y-4 xl:space-y-0 xl:flex xl:items-center xl:gap-3">
      <div className="flex gap-2 xl:flex-1">
        <div className="relative flex-1 min-w-0">
          <Search className="w-5 h-5 text-[#777777] absolute start-4 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search in Arabic or English"
            aria-label="Search disciplines"
            className={`${field} ps-12 h-12`}
          />
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="h-12 px-4 shrink-0 rounded-xl bg-[#C29D3D] hover:bg-[#967323] text-white text-sm font-semibold inline-flex items-center gap-1.5 transition-colors"
        >
          <Plus className="w-4 h-4" /> Add
        </button>
      </div>

      <div className="grid grid-cols-3 gap-2 xl:w-[27rem] shrink-0">
        <div className="rounded-xl bg-white p-3 shadow-[0_1px_6px_rgba(61,50,16,0.07)]">
          <b className="block text-xl font-bold tabular-nums">{cats.length}</b>
          <span className="text-[11px] text-[#777777]">Disciplines</span>
        </div>
        <div className="rounded-xl bg-white p-3 shadow-[0_1px_6px_rgba(61,50,16,0.07)]">
          <b className="block text-xl font-bold tabular-nums">{totalBooks.toLocaleString()}</b>
          <span className="text-[11px] text-[#777777]">Books filed</span>
        </div>
        <button
          type="button"
          onClick={() => setChip('review')}
          className="rounded-xl bg-[#FDF0DC] p-3 text-start shadow-[0_1px_6px_rgba(61,50,16,0.07)]"
        >
          <b className="block text-xl font-bold tabular-nums text-[#7a5417]">{review ? count(review.id) : 0}</b>
          <span className="text-[11px] text-[#7a5417]">Need review</span>
        </button>
      </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {(
          [
            ['all', 'All'],
            ['empty', `Empty (${emptyN})`],
            ['review', 'Needs review'],
            ['big', 'Most books'],
          ] as [Chip, string][]
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setChip(k)}
            className={`shrink-0 h-8 px-3 rounded-full border text-xs font-semibold transition-colors ${
              chip === k ? 'bg-[#292929] text-white border-[#292929]' : 'bg-white text-[#555555] border-[#E8E3D6] hover:border-[#C29D3D]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {list.length === 0 ? (
        <AdminEmptyState
          icon={Layers}
          title={cats.length === 0 ? 'No disciplines yet' : 'No discipline matches'}
          description={cats.length === 0 ? 'Add the first one to start filing books.' : 'Try another word or clear the filter.'}
        />
      ) : (
        // grid-cols-1 = minmax(0,1fr): without it a long name widens the list past the screen
        <ul className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-2 lg:gap-3">
          {list.map((c) => {
            const n = count(c.id);
            return (
              <li
                key={c.id}
                draggable={canReorder}
                onDragStart={() => (dragId.current = c.id)}
                onDragOver={(e) => {
                  if (canReorder) {
                    e.preventDefault();
                    setOverId(c.id);
                  }
                }}
                onDragLeave={() => setOverId((o) => (o === c.id ? null : o))}
                onDrop={() => drop(c.id)}
                onDragEnd={() => setOverId(null)}
                className={`min-w-0 rounded-2xl bg-white shadow-[0_2px_10px_rgba(61,50,16,0.07)] transition-all motion-reduce:transition-none ${
                  overId === c.id ? 'ring-2 ring-[#C29D3D]' : ''
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setMenuId(c.id);
                    setSheet('menu');
                  }}
                  className="flex items-center gap-3 w-full min-w-0 p-2.5 text-start rounded-2xl"
                >
                  <span
                    aria-hidden
                    className="w-11 h-11 rounded-xl grid place-items-center text-[#e3c77c] font-bold text-lg shrink-0"
                    style={{ background: coverColor(c.slug) }}
                  >
                    {c.name_en.trim().charAt(0).toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="min-w-0 font-semibold text-sm text-[#292929] truncate">{c.name_en}</span>
                      {/* Arabic name only where there is room; on phones it pushed the row out of line */}
                      <span lang="ar" dir="rtl" className="hidden sm:block min-w-0 font-classical text-base text-[#967323] truncate">
                        {c.name_ar}
                      </span>
                    </span>
                    <span className="block h-1 rounded-full bg-[#F7F0DE] mt-1.5 overflow-hidden">
                      <span className="block h-full rounded-full bg-[#C29D3D]" style={{ width: `${Math.round((n / maxCount) * 100)}%` }} />
                    </span>
                  </span>
                  <span className="shrink-0 text-end min-w-11 tabular-nums">
                    <b className="block text-sm">{n}</b>
                    <small className="text-[11px] text-[#777777]">books</small>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {canReorder && list.length > 1 && (
        <p className="text-xs text-[#777777]">
          Tap a discipline to see its full name, edit, move or delete it. The library follows this order.
        </p>
      )}

      {(toast || pending) && (
        <div
          role="status"
          className="fixed left-1/2 md:left-[calc(50%+44px)] lg:left-[calc(50%+8rem)] -translate-x-1/2 z-[1300] bottom-[calc(6rem+env(safe-area-inset-bottom))] md:bottom-8 bg-[#292929] text-white text-sm px-4 py-2 rounded-full shadow-lg inline-flex items-center gap-2"
        >
          {pending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          {toast || 'Saving'}
        </div>
      )}

      {/* ---------- add / edit ---------- */}
      <AdminSheet open={sheet === 'edit'} onClose={() => setSheet(null)} title={draft.id ? 'Edit discipline' : 'Add discipline'}>
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-[#777777] mb-1">Arabic name</label>
            <input
              dir="rtl"
              lang="ar"
              value={draft.ar}
              onChange={(e) => setDraft({ ...draft, ar: e.target.value })}
              placeholder="الفقه الشافعي"
              className={`${field} font-classical text-lg`}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#777777] mb-1">English name</label>
            <input
              value={draft.en}
              onChange={(e) =>
                setDraft({ ...draft, en: e.target.value, slug: draft.slugTouched ? draft.slug : slugify(e.target.value) })
              }
              placeholder="Shafi'i fiqh"
              className={field}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#777777] mb-1">Link name</label>
            <input
              value={draft.slug}
              disabled={draft.slug === REVIEW_SLUG}
              onChange={(e) => setDraft({ ...draft, slug: e.target.value.toLowerCase(), slugTouched: true })}
              placeholder="made from the English name"
              className={`${field} text-[#555555]`}
            />
            <p className="text-[11px] text-[#777777] mt-1">
              {draft.id ? 'Changing it later breaks saved links to this discipline.' : 'Used in the address. Leave it as it is unless you need a specific one.'}
            </p>
          </div>
          <div className="flex items-center gap-3 rounded-xl bg-white p-2.5">
            <span
              aria-hidden
              className="w-9 h-9 rounded-lg grid place-items-center text-[#e3c77c] font-bold text-base shrink-0"
              style={{ background: coverColor(draft.slug || draft.en || 'x') }}
            >
              {draft.en.trim().charAt(0).toUpperCase() || '?'}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold truncate">{draft.en || 'English name'}</p>
              <p className="text-xs text-[#777777]">
                {draft.id ? `${count(draft.id)} books are filed here` : 'New discipline goes to the end of the list'}
              </p>
            </div>
            <span className="text-xs text-[#777777]">Preview</span>
          </div>
          {error && <p className="text-xs text-red-600">{error}</p>}
          <button
            type="button"
            onClick={save}
            disabled={pending}
            className="w-full h-12 rounded-xl bg-[#C29D3D] hover:bg-[#967323] text-white text-sm font-bold disabled:opacity-60 inline-flex items-center justify-center gap-2 transition-colors"
          >
            {pending && <Loader2 className="w-4 h-4 animate-spin" />} {draft.id ? 'Save changes' : 'Add discipline'}
          </button>
        </div>
      </AdminSheet>

      {/* ---------- row menu ---------- */}
      <AdminSheet open={sheet === 'menu' && !!menuCat} onClose={() => setSheet(null)} title={menuCat?.name_en}>
        {menuCat && (
          <div className="grid grid-cols-1 gap-2">
            <p className="-mt-2 mb-1 flex items-baseline justify-between gap-3 text-xs text-[#777777]">
              <span className="shrink-0">{count(menuCat.id)} books</span>
              <span lang="ar" dir="rtl" className="min-w-0 break-words font-classical text-lg text-[#967323]">
                {menuCat.name_ar}
              </span>
            </p>
            <button type="button" onClick={() => openEdit(menuCat)} className="h-12 rounded-xl border border-[#E8E3D6] bg-white text-sm font-semibold inline-flex items-center justify-center gap-2">
              <Pencil className="w-4 h-4" /> Edit
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => moveBy(menuCat.id, -1)} className="h-12 rounded-xl border border-[#E8E3D6] bg-white text-sm font-semibold inline-flex items-center justify-center gap-2">
                <ArrowUp className="w-4 h-4" /> Move up
              </button>
              <button type="button" onClick={() => moveBy(menuCat.id, 1)} className="h-12 rounded-xl border border-[#E8E3D6] bg-white text-sm font-semibold inline-flex items-center justify-center gap-2">
                <ArrowDown className="w-4 h-4" /> Move down
              </button>
            </div>
            {menuCat.slug !== REVIEW_SLUG && (
              <button type="button" onClick={() => openDelete(menuCat)} className="h-12 rounded-xl border border-red-200 bg-white text-sm font-semibold text-red-700 inline-flex items-center justify-center gap-2">
                <Trash2 className="w-4 h-4" /> Delete
              </button>
            )}
          </div>
        )}
      </AdminSheet>

      {/* ---------- delete ---------- */}
      <AdminSheet open={sheet === 'delete' && !!menuCat} onClose={() => setSheet(null)} title={menuCat ? `Delete ${menuCat.name_en}?` : ''}>
        {menuCat && (
          <div className="space-y-3">
            {count(menuCat.id) > 0 ? (
              <>
                <p className="text-sm text-[#555555]">
                  {count(menuCat.id)} books are filed here. Choose where they go. They are never left without a discipline.
                </p>
                <select value={moveTo} onChange={(e) => setMoveTo(e.target.value)} className={`${field} min-w-0 max-w-full truncate`}>
                  {cats
                    .filter((c) => c.id !== menuCat.id)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name_en}
                      </option>
                    ))}
                </select>
              </>
            ) : (
              <p className="text-sm text-[#555555]">No books are filed here. This can't be undone.</p>
            )}
            {error && <p className="text-xs text-red-600">{error}</p>}
            <div className="flex gap-2">
              <button type="button" onClick={() => setSheet(null)} className="flex-1 h-12 rounded-xl border border-[#E8E3D6] bg-white text-sm font-semibold">
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                disabled={pending || (count(menuCat.id) > 0 && !moveTo)}
                className="flex-1 h-12 rounded-xl bg-red-700 text-white text-sm font-bold disabled:opacity-60 inline-flex items-center justify-center gap-2"
              >
                {pending && <Loader2 className="w-4 h-4 animate-spin" />}
                {count(menuCat.id) > 0 ? `Move and delete` : 'Delete'}
              </button>
            </div>
          </div>
        )}
      </AdminSheet>
    </div>
  );
}
