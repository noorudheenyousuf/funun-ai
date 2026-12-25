'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Info, Layers, Loader2, Plus, Search, Trash2 } from 'lucide-react';
import type { CategoryRecord } from '@/types/database';
import { useHoldToReorder } from '@/components/admin/useHoldToReorder';
import { AdminSheet } from '@/components/admin/AdminSheet';
import { AdminEmptyState } from '@/components/admin/AdminPrimitives';
import {
  adminCreateCategoryAction,
  adminDeleteCategoryAction,
  adminReorderCategoriesAction,
  adminUpdateCategoryAction,
} from '@/lib/library/actions';
import { useUI } from '@/components/layout/UIProvider';
import { DISCIPLINE_PALETTE, disciplineColour } from '@/lib/library/disciplineColours';
import { normalizeArabicForSearch } from '@/lib/arabic/normalize';

const REVIEW_SLUG = 'needs-review';
type Chip = 'all' | 'empty' | 'review' | 'big';

const norm = (s: string) => normalizeArabicForSearch(s.toLowerCase());
const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);

/** `colour` null = automatic */
type Draft = { id: string | null; ar: string; en: string; slug: string; slugTouched: boolean; colour: string | null };
const EMPTY_DRAFT: Draft = { id: null, ar: '', en: '', slug: '', slugTouched: false, colour: null };

export function AdminCategoriesClient({
  categories: initialCategories,
  bookCounts,
}: {
  categories: CategoryRecord[];
  bookCounts: Record<string, number>;
}) {
  const router = useRouter();
  const { disciplineColours } = useUI();
  const [cats, setCats] = useState(initialCategories);
  React.useEffect(() => setCats(initialCategories), [initialCategories]);

  const [query, setQuery] = useState('');
  const [chip, setChip] = useState<Chip>('all');
  const [sheet, setSheet] = useState(false);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [confirming, setConfirming] = useState(false);
  const confirmRef = useRef<HTMLDivElement>(null);
  const [moveTo, setMoveTo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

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
  const editing = cats.find((c) => c.id === draft.id) || null;
  const editingCount = editing ? count(editing.id) : 0;
  const previewColour = draft.colour ?? disciplineColour(editing?.slug || draft.slug || 'new', disciplineColours);

  useEffect(() => {
    if (confirming) confirmRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [confirming]);

  /* ---------- add / edit ---------- */
  const openAdd = () => {
    setError(null);
    setConfirming(false);
    setDraft(EMPTY_DRAFT);
    setSheet(true);
  };
  const openEdit = (c: CategoryRecord) => {
    setError(null);
    setConfirming(false);
    setDraft({
      id: c.id,
      ar: c.name_ar,
      en: c.name_en,
      slug: c.slug,
      slugTouched: true,
      colour: disciplineColours[c.slug] ?? null,
    });
    setSheet(true);
  };

  const save = () => {
    if (!draft.ar.trim() || !draft.en.trim()) {
      setError('Enter both the Arabic and the English name.');
      return;
    }
    setError(null);
    startTransition(async () => {
      const res = draft.id
        ? await adminUpdateCategoryAction({ id: draft.id, name_ar: draft.ar, name_en: draft.en, slug: draft.slug, colour: draft.colour })
        : await adminCreateCategoryAction({
            name_ar: draft.ar,
            name_en: draft.en,
            slug: draft.slug || undefined,
            colour: draft.colour,
            sort_order: Math.max(0, ...cats.map((c) => c.sort_order)) + 10,
          });
      if (!res.ok) {
        setError(res.error || 'Could not save.');
        return;
      }
      setSheet(false);
      showToast(draft.id ? 'Saved' : 'Discipline added');
      router.refresh();
    });
  };

  /* ---------- delete ---------- */
  const askDelete = (c: CategoryRecord) => {
    setError(null);
    const fallback = cats.find((x) => x.id !== c.id && x.slug === REVIEW_SLUG) || cats.find((x) => x.id !== c.id);
    setMoveTo(fallback?.id || '');
    setConfirming(true);
  };
  const confirmDelete = () => {
    if (!editing) return;
    startTransition(async () => {
      const res = await adminDeleteCategoryAction(editing.id, editingCount > 0 ? moveTo : undefined);
      if (!res.ok) {
        setError(res.error || 'Could not delete.');
        return;
      }
      setSheet(false);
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
  const hold = useHoldToReorder(
    list.map((c) => c.id),
    canReorder,
    (ids) => persistOrder(ids.map((id) => cats.find((c) => c.id === id)!)),
  );

  const field =
    'w-full h-12 rounded-xl border border-[#E8E3D6] bg-white px-3 text-sm text-[#292929] focus:outline-none focus:border-[#C29D3D] focus:ring-2 focus:ring-[#C29D3D]/20';
  const sheetField =
    'w-full h-[52px] rounded-[15px] border-[1.5px] border-[#EADFC6] bg-white px-4 text-[#1E1A10] focus:outline-none focus:border-[#B8922E] focus:ring-4 focus:ring-[#B8922E]/15';
  const labelClass = 'mb-1.5 flex items-center justify-between gap-2 px-0.5 text-xs font-bold text-[#7A5C14]';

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
                data-hold-id={c.id}
                onPointerDown={(e) => hold.onPointerDown(e, c.id)}
                style={hold.styleFor(c.id)}
                className={`min-w-0 rounded-2xl bg-white ${canReorder ? 'select-none [-webkit-touch-callout:none]' : ''} ${
                  hold.draggingId === c.id
                    ? 'shadow-[0_14px_30px_rgba(61,50,16,0.22)] ring-2 ring-[#C29D3D] cursor-grabbing'
                    : 'shadow-[0_2px_10px_rgba(61,50,16,0.07)]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    if (hold.wasDragged()) return;
                    openEdit(c);
                  }}
                  className="flex items-center gap-3 w-full min-w-0 p-2.5 text-start rounded-2xl"
                >
                  <span
                    aria-hidden
                    className="w-11 h-11 rounded-xl grid place-items-center text-white font-bold text-lg shrink-0"
                    style={{ background: disciplineColour(c.slug, disciplineColours) }}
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
          Tap a discipline to edit or delete it. Press and hold to drag it; the library follows this order.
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

      {/* ---------- add / edit / delete ---------- */}
      <AdminSheet
        open={sheet}
        onClose={() => setSheet(false)}
        title={draft.id ? 'Edit discipline' : 'Add discipline'}
        subtitle="Changes show in the library right away"
      >
        <div className="flex items-center gap-3.5 rounded-[20px] border border-[#EADFC6] bg-white px-3.5 py-3 shadow-[0_10px_24px_rgba(60,42,8,0.12)]">
          <span
            aria-hidden
            className="w-[52px] h-[52px] rounded-2xl grid place-items-center text-white font-extrabold text-[22px] shrink-0 transition-colors duration-200 bg-[linear-gradient(160deg,transparent,rgba(0,0,0,0.3))]"
            style={{ backgroundColor: previewColour }}
          >
            {draft.en.trim().charAt(0).toUpperCase() || '?'}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-bold text-[#1E1A10] truncate">{draft.en.trim() || 'English name'}</p>
            <p className="text-xs text-[#777777] mt-0.5">
              {draft.id ? `${editingCount} ${editingCount === 1 ? 'book' : 'books'} filed here` : 'Goes to the end of the list'}
            </p>
          </div>
          <span className="shrink-0 rounded-full bg-[#F4EBD3] px-2.5 py-1 text-[11px] font-bold text-[#7A5C14]">Preview</span>
        </div>

        <div className="mt-[18px]">
          <label htmlFor="disc-ar" className={labelClass}>Arabic name</label>
          <input
            id="disc-ar"
            dir="rtl"
            lang="ar"
            value={draft.ar}
            onChange={(e) => setDraft({ ...draft, ar: e.target.value })}
            placeholder="الفقه الشافعي"
            className={`${sheetField} font-classical text-[19px]`}
          />
        </div>

        <div className="mt-[18px]">
          <label htmlFor="disc-en" className={labelClass}>English name</label>
          <input
            id="disc-en"
            value={draft.en}
            onChange={(e) =>
              setDraft({ ...draft, en: e.target.value, slug: draft.slugTouched ? draft.slug : slugify(e.target.value) })
            }
            placeholder="Shafi'i fiqh"
            className={`${sheetField} text-[15px]`}
          />
        </div>

        <div className="mt-[18px]">
          <p id="disc-colour" className={labelClass}>
            Cover colour
            <span className="text-[11px] font-medium text-[#777777]">
              {DISCIPLINE_PALETTE.find((p) => p.colour === draft.colour)?.name ?? 'Automatic'}
            </span>
          </p>
          <div role="group" aria-labelledby="disc-colour" className="grid grid-cols-8 gap-2">
            {DISCIPLINE_PALETTE.map((p) => {
              const on = p.colour === draft.colour;
              return (
                <button
                  key={p.colour}
                  type="button"
                  aria-label={p.name}
                  aria-pressed={on}
                  onClick={() => setDraft({ ...draft, colour: p.colour })}
                  className="aspect-square w-full max-w-11 mx-auto rounded-full grid place-items-center text-white transition-transform hover:scale-105"
                  style={{ backgroundColor: p.colour, boxShadow: on ? `0 0 0 2px #fff, 0 0 0 4px ${p.colour}` : undefined }}
                >
                  {on && <Check className="w-4 h-4" strokeWidth={3} />}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-[18px]">
          <label htmlFor="disc-link" className={labelClass}>
            Link name <span className="text-[11px] font-medium text-[#777777]">used in URLs</span>
          </label>
          <input
            id="disc-link"
            value={draft.slug}
            disabled={editing?.slug === REVIEW_SLUG}
            onChange={(e) => setDraft({ ...draft, slug: e.target.value.toLowerCase(), slugTouched: true })}
            placeholder="made from the English name"
            className={`${sheetField} text-[15px] disabled:text-[#777777]`}
          />
          <p className="mt-2 flex items-start gap-2 rounded-xl border border-[#F0E3BE] bg-[#FBF6E8] px-3 py-2.5 text-xs leading-snug text-[#7A5C14]">
            <Info className="w-4 h-4 shrink-0" />
            {editing?.slug === REVIEW_SLUG
              ? 'The importer uses this link name, so it cannot change.'
              : draft.id
                ? 'Changing this later breaks saved links to this discipline.'
                : 'Leave it as it is unless you need a specific one.'}
          </p>
        </div>

        {error && !confirming && <p role="alert" className="mt-3 text-xs text-red-700">{error}</p>}

        <div className="mt-6 flex gap-2.5">
          <button
            type="button"
            onClick={save}
            disabled={pending}
            className="flex-1 h-14 rounded-[18px] bg-[linear-gradient(135deg,#C9A24A,#B8922E_55%,#8A6A1C)] text-white text-base font-extrabold shadow-[0_12px_24px_rgba(138,106,28,0.35)] active:scale-[0.98] disabled:opacity-60 inline-flex items-center justify-center gap-2 transition-transform"
          >
            {pending && <Loader2 className="w-4 h-4 animate-spin" />} {draft.id ? 'Save changes' : 'Add discipline'}
          </button>
          {editing && editing.slug !== REVIEW_SLUG && (
            <button
              type="button"
              onClick={() => askDelete(editing)}
              aria-label="Delete discipline"
              aria-expanded={confirming}
              className="w-14 h-14 shrink-0 rounded-[18px] border-[1.5px] border-[#F0C4BE] bg-white hover:bg-[#FDECEA] text-[#B42318] grid place-items-center transition-colors"
            >
              <Trash2 className="w-5 h-5" />
            </button>
          )}
        </div>

        {confirming && editing && (
          <div ref={confirmRef} className="mt-3.5 scroll-mb-5 rounded-[18px] border border-[#F0C4BE] bg-[#FDECEA] px-4 py-3.5">
            <p className="text-[13px] leading-relaxed text-[#7A1D15]">
              Delete <b>{editing.name_en}</b>?{' '}
              {editingCount > 0 ? (
                <>
                  Choose where its <b>{editingCount} {editingCount === 1 ? 'book' : 'books'}</b> will go.
                </>
              ) : (
                'No books are filed here.'
              )}{' '}
              This cannot be undone.
            </p>
            {editingCount > 0 && (
              <select
                value={moveTo}
                onChange={(e) => setMoveTo(e.target.value)}
                aria-label="Move the books to"
                className={`${field} mt-3 min-w-0 max-w-full truncate`}
              >
                {cats
                  .filter((c) => c.id !== editing.id)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name_en}
                    </option>
                  ))}
              </select>
            )}
            {error && <p role="alert" className="mt-2 text-xs text-red-700">{error}</p>}
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={() => setConfirming(false)}
                className="flex-1 h-11 rounded-xl border border-[#EADFC6] bg-white text-sm font-bold text-[#1E1A10]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                disabled={pending || (editingCount > 0 && !moveTo)}
                className="flex-1 h-11 rounded-xl bg-[#B42318] text-white text-sm font-bold disabled:opacity-60 inline-flex items-center justify-center gap-2"
              >
                {pending && <Loader2 className="w-4 h-4 animate-spin" />}
                {editingCount > 0 ? 'Move and delete' : 'Delete'}
              </button>
            </div>
          </div>
        )}
      </AdminSheet>
    </div>
  );
}
