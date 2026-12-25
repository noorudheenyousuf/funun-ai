'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  BookOpen,
  Check,
  CheckCircle2,
  CircleCheck,
  Copy,
  Eye,
  FolderInput,
  Library,
  Loader2,
  MousePointerClick,
  Search,
  SlidersHorizontal,
  Terminal,
  X,
} from 'lucide-react';
import { AdminEmptyState } from '@/components/admin/AdminPrimitives';
import { AdminSheet } from '@/components/admin/AdminSheet';
import { TopRankControl } from '@/components/admin/TopRankControl';
import { topOfCategory, withTopRank } from '@/lib/library/topRank';
import { adminMoveBooksCategoryAction, adminSetBookTopRankAction, adminSetBooksStatusAction } from '@/lib/library/actions';
import { normalizeArabicForSearch } from '@/lib/arabic/normalize';

export interface AdminBookRow {
  id: string;
  slug: string;
  title_ar: string;
  title_en: string;
  status: string;
  categoryId: string | null;
  madhhab: string;
  volumes: number;
  topRank: number | null;
  indexed: boolean;
  createdAt: string;
  authorIds: string[];
  authorNames: string[];
}

interface Filters {
  q: string;
  status: string;
  index: string;
  cat: string;
  author: string;
  sort: string;
}

interface Props {
  books: AdminBookRow[];
  categories: { id: string; name_en: string; name_ar: string }[];
  authors: { id: string; name_ar: string }[];
  initial: Filters;
  /** false until migration 0031 is run */
  topReady: boolean;
}

const DEFAULTS: Filters = { q: '', status: 'all', index: 'all', cat: 'all', author: 'all', sort: 'discipline' };
const PAGE = 48;
const COVERS = ['#6b3f2a', '#14503f', '#27476e', '#6d2e46', '#4a3b72', '#0f5663', '#7a5417', '#3f4a2a'];

const STATUS_LABEL: Record<string, string> = { published: 'Published', draft: 'Draft', archived: 'Archived' };
const STATUS_TONE: Record<string, string> = {
  published: 'bg-emerald-50 text-emerald-700',
  draft: 'bg-amber-50 text-amber-800',
  archived: 'bg-neutral-100 text-neutral-600',
};

function coverColor(key: string | null): string {
  if (!key) return COVERS[1];
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return COVERS[h % COVERS.length];
}

const normalize = (s: string) => normalizeArabicForSearch(s.toLowerCase());
/** A-Z key: ignores harakat, alif variants and a leading "ال", so «الأم» files under ا with «أحكام». */
const titleKey = (s: string) => normalize(s).replace(/^ال(?=.{2})/, '');

function Seg({
  value,
  onChange,
  options,
}: {
  value: string;
  onChange: (v: string) => void;
  options: [string, string][];
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map(([v, label]) => (
        <button
          key={v}
          type="button"
          onClick={() => onChange(v)}
          className={`h-10 px-4 rounded-xl border text-sm font-semibold transition-colors ${
            value === v ? 'bg-[#292929] text-white border-[#292929]' : 'bg-white text-[#555555] border-[#E8E3D6] hover:border-[#C29D3D]'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function AdminBooksClient({ books: initialBooks, categories, authors, initial, topReady }: Props) {
  const router = useRouter();
  const [books, setBooks] = useState(initialBooks);
  const [f, setF] = useState<Filters>(initial);
  const [draft, setDraft] = useState<Filters>(initial);
  const [authorQuery, setAuthorQuery] = useState('');
  const [sheet, setSheet] = useState<null | 'filter' | 'book' | 'discipline' | 'confirm'>(null);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [visible, setVisible] = useState(PAGE);
  const [toast, setToast] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [confirmIds, setConfirmIds] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);

  useEffect(() => setBooks(initialBooks), [initialBooks]);

  // Keep filters in the address so a trip to the reader and back does not lose them
  useEffect(() => {
    const p = new URLSearchParams();
    (Object.keys(DEFAULTS) as (keyof Filters)[]).forEach((k) => {
      if (f[k] !== DEFAULTS[k]) p.set(k, f[k]);
    });
    const qs = p.toString();
    window.history.replaceState(null, '', qs ? `?${qs}` : window.location.pathname);
  }, [f]);

  const showToast = useCallback((m: string) => {
    setToast(m);
    window.setTimeout(() => setToast((t) => (t === m ? null : t)), 2200);
  }, []);

  const catName = useMemo(() => new Map(categories.map((c) => [c.id, c.name_en])), [categories]);
  const authorName = useMemo(() => new Map(authors.map((a) => [a.id, a.name_ar])), [authors]);
  const haystack = useMemo(
    () => new Map(books.map((b) => [b.id, normalize(`${b.title_ar} ${b.title_en} ${b.slug} ${b.authorNames.join(' ')}`)])),
    [books]
  );

  const match = useCallback(
    (o: Filters) => {
      const q = normalize(o.q.trim());
      const list = books.filter(
        (b) =>
          (o.status === 'all' || b.status === o.status) &&
          (o.index === 'all' || (o.index === 'indexed') === b.indexed) &&
          (o.cat === 'all' || b.categoryId === o.cat) &&
          (o.author === 'all' || b.authorIds.includes(o.author)) &&
          (!q || (haystack.get(b.id) || '').includes(q))
      );
      const by: Record<string, (a: AdminBookRow, b: AdminBookRow) => number> = {
        newest: (a, b) => (a.createdAt < b.createdAt ? 1 : -1),
        oldest: (a, b) => (a.createdAt < b.createdAt ? -1 : 1),
        title: (a, b) => titleKey(a.title_ar).localeCompare(titleKey(b.title_ar), 'ar'),
        volumes: (a, b) => b.volumes - a.volumes,
      };
      // Disciplines in library order, each with its Top 10 first
      const order = new Map(categories.map((c, i) => [c.id, i]));
      by.discipline = (a, b) =>
        (order.get(a.categoryId || '') ?? 999) - (order.get(b.categoryId || '') ?? 999) ||
        (a.topRank ?? 99) - (b.topRank ?? 99) ||
        by.title(a, b);
      return list.sort(by[o.sort] || by.discipline);
    },
    [books, haystack, categories]
  );

  const result = useMemo(() => match(f), [match, f]);
  const shown = result.slice(0, visible);
  const draftCount = useMemo(() => (sheet === 'filter' ? match(draft).length : 0), [sheet, match, draft]);

  const counts = useMemo(
    () => ({
      all: books.length,
      published: books.filter((b) => b.status === 'published').length,
      indexed: books.filter((b) => b.indexed).length,
    }),
    [books]
  );

  const active = (Object.keys(DEFAULTS) as (keyof Filters)[]).filter((k) => k !== 'q' && f[k] !== DEFAULTS[k]);
  const current = books.find((b) => b.id === currentId) || null;

  const apply = (patch: Partial<Filters>) => {
    setF((prev) => ({ ...prev, ...patch }));
    setSelected(new Set());
    setVisible(PAGE);
  };

  const chipLabel = (k: keyof Filters) => {
    if (k === 'status') return STATUS_LABEL[f.status] || f.status;
    if (k === 'index') return f.index === 'indexed' ? 'Indexed' : 'Not indexed';
    if (k === 'cat') return catName.get(f.cat) || 'Discipline';
    if (k === 'author') return authorName.get(f.author) || 'Author';
    return { discipline: 'By discipline', newest: 'Newest', oldest: 'Oldest', title: 'Title A to Z', volumes: 'Most volumes' }[f.sort] || f.sort;
  };

  /* ---------- actions ---------- */

  const setStatus = (ids: string[], status: 'published' | 'draft') => {
    const before = books;
    setBooks((prev) => prev.map((b) => (ids.includes(b.id) ? { ...b, status } : b)));
    setSheet(null);
    startTransition(async () => {
      const res = await adminSetBooksStatusAction({ bookIds: ids, status });
      if (!res.ok) {
        setBooks(before);
        showToast(res.error || 'Could not update.');
      } else {
        showToast(status === 'published' ? 'Published' : 'Unpublished');
        setSelected(new Set());
        router.refresh();
      }
    });
  };

  const moveTo = (ids: string[], categoryId: string) => {
    const before = books;
    setBooks((prev) => prev.map((b) => (ids.includes(b.id) && b.categoryId !== categoryId ? { ...b, categoryId, topRank: null } : b)));
    setSheet(null);
    startTransition(async () => {
      const res = await adminMoveBooksCategoryAction({ bookIds: ids, categoryId });
      if (!res.ok) {
        setBooks(before);
        showToast(res.error || 'Could not move.');
      } else {
        showToast(`Moved ${ids.length} book${ids.length > 1 ? 's' : ''}`);
        setSelected(new Set());
        router.refresh();
      }
    });
  };

  const setTopRank = (id: string, rank: number | null) => {
    const before = books;
    const next = withTopRank(books, id, rank);
    const placed = next.find((b) => b.id === id)?.topRank;
    setBooks(next);
    startTransition(async () => {
      const res = await adminSetBookTopRankAction({ bookId: id, rank });
      if (!res.ok) {
        setBooks(before);
        showToast(res.error || 'Could not save.');
      } else {
        showToast(placed ? `Now #${placed} in the Top 10` : 'Removed from the Top 10');
        router.refresh();
      }
    });
  };

  const copyIndexCommand = async (ids: string[]) => {
    const slugs = books.filter((b) => ids.includes(b.id)).map((b) => b.slug);
    if (!slugs.length) return;
    try {
      await navigator.clipboard.writeText(`python workers/importer/index_qdrant_vectors.py --book ${slugs.join(' ')} --resume`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
      showToast('Index command copied. Run it in a terminal.');
    } catch {
      showToast('Could not copy.');
    }
  };

  const toggle = (id: string) =>
    setSelected((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  /* ---------- long press selects (phones); the sheet also has a Select button ---------- */
  const timer = useRef<number | null>(null);
  const held = useRef(false);
  const start = useRef({ x: 0, y: 0 });
  const down = (e: React.PointerEvent, id: string) => {
    held.current = false;
    start.current = { x: e.clientX, y: e.clientY };
    timer.current = window.setTimeout(() => {
      held.current = true;
      toggle(id);
    }, 500);
  };
  const cancel = () => {
    if (timer.current) window.clearTimeout(timer.current);
  };
  const move = (e: React.PointerEvent) => {
    if (Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 10) cancel();
  };
  const tap = (id: string) => {
    if (held.current) {
      held.current = false;
      return;
    }
    if (selected.size > 0) return toggle(id);
    setCurrentId(id);
    setSheet('book');
  };

  if (books.length === 0) {
    return (
      <AdminEmptyState
        icon={BookOpen}
        title="No books yet"
        description="Add books with the Shamela importer (add_book.bat). Imported books start as drafts until you publish them."
      />
    );
  }

  const stat = (key: string, n: number, label: string, on: boolean, Icon: typeof Library, run: () => void) => (
    <button
      key={key}
      type="button"
      aria-pressed={on}
      onClick={run}
      className={`flex items-center gap-2.5 h-14 px-3 rounded-xl text-start transition-colors ${
        on ? 'bg-[#292929] text-white' : 'bg-white text-[#292929] hover:bg-[#F7F0DE]'
      } shadow-[0_1px_6px_rgba(61,50,16,0.07)]`}
    >
      <Icon className={`w-3.5 h-3.5 shrink-0 ${on ? 'text-[#D6B45F]' : 'text-[#967323]'}`} />
      <span className="min-w-0">
        <b className="block text-base leading-none tabular-nums">{n}</b>
        <small className={`text-[11px] ${on ? 'text-white/70' : 'text-[#777777]'}`}>{label}</small>
      </span>
    </button>
  );

  const bulk = selected.size > 0;

  return (
    <div className="space-y-4 pb-16">
      <h1 className="text-2xl font-bold tracking-tight text-[#292929]">
        All books{' '}
        <span className="text-sm font-normal text-[#777777]">
          ({result.length} of {books.length})
        </span>
      </h1>

      <div className="space-y-4 xl:space-y-0 xl:flex xl:items-center xl:gap-3">
      <div className="flex gap-2 xl:flex-1">
        <div className="relative flex-1 min-w-0">
          <Search className="w-5 h-5 text-[#777777] absolute start-4 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={f.q}
            onChange={(e) => apply({ q: e.target.value })}
            placeholder="Search title or author"
            aria-label="Search books"
            className="w-full h-12 rounded-xl border border-[#E8E3D6] bg-white ps-12 pe-4 text-sm text-[#292929] placeholder:text-[#999999] focus:outline-none focus:border-[#C29D3D] focus:ring-2 focus:ring-[#C29D3D]/20"
          />
        </div>
        <button
          type="button"
          aria-label="Filters"
          onClick={() => {
            setDraft(f);
            setAuthorQuery('');
            setSheet('filter');
          }}
          className="relative w-12 lg:w-auto lg:px-4 h-12 shrink-0 rounded-xl bg-[#C29D3D] hover:bg-[#967323] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
        >
          <SlidersHorizontal className="w-5 h-5" />
          <span className="hidden lg:inline">Filters</span>
          {active.length > 0 && (
            <span className="absolute -top-1.5 -end-1.5 min-w-5 h-5 px-1 rounded-full bg-[#292929] text-white text-[11px] font-bold flex items-center justify-center">
              {active.length}
            </span>
          )}
        </button>
      </div>

      <div className="grid grid-cols-3 gap-2 xl:w-[27rem] shrink-0">
        {stat('all', counts.all, 'All books', f.status === 'all' && f.index === 'all', Library, () => apply({ status: 'all', index: 'all' }))}
        {stat('pub', counts.published, 'Published', f.status === 'published', CheckCircle2, () => apply({ status: 'published', index: 'all' }))}
        {stat('idx', counts.indexed, 'Indexed', f.index === 'indexed', CircleCheck, () => apply({ index: 'indexed', status: 'all' }))}
      </div>
      </div>

      {active.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
          {active.map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => apply({ [k]: DEFAULTS[k] } as Partial<Filters>)}
              className="shrink-0 inline-flex items-center gap-1.5 h-8 px-3 rounded-full bg-[#F7F0DE] text-[#7a5c17] text-xs font-semibold"
            >
              {chipLabel(k)} <X className="w-3 h-3" />
            </button>
          ))}
        </div>
      )}

      {result.length === 0 ? (
        <AdminEmptyState
          icon={Search}
          title="No books match"
          description="Try a different word, or clear a filter."
          action={
            <button type="button" onClick={() => apply({ ...DEFAULTS })} className="px-4 py-2 rounded-xl bg-[#C29D3D] text-white text-xs font-semibold">
              Clear filters
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3">
          {shown.map((b, i) => {
            const isSel = selected.has(b.id);
            const heading = f.sort === 'discipline' && (i === 0 || shown[i - 1].categoryId !== b.categoryId);
            return (
              <React.Fragment key={b.id}>
              {heading && (
                <h2 className="col-span-full pt-1 text-xs font-bold text-[#967323]">
                  {catName.get(b.categoryId || '') || 'No discipline'}
                </h2>
              )}
              <article
                dir="rtl"
                tabIndex={0}
                onPointerDown={(e) => down(e, b.id)}
                onPointerUp={cancel}
                onPointerCancel={cancel}
                onPointerMove={move}
                onContextMenu={(e) => e.preventDefault()}
                onClick={() => tap(b.id)}
                onKeyDown={(e) => e.key === 'Enter' && tap(b.id)}
                className={`group relative flex gap-3 rounded-2xl p-3 cursor-pointer select-none transition-all duration-150 motion-reduce:transition-none active:scale-[0.99] ${
                  isSel ? 'bg-[#F7F0DE] ring-2 ring-[#C29D3D]' : 'bg-white hover:shadow-md'
                } shadow-[0_2px_12px_rgba(61,50,16,0.07)]`}
              >
                {/* Mouse users tick the cover; phones long-press the card */}
                <input
                  type="checkbox"
                  checked={isSel}
                  onChange={() => toggle(b.id)}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => e.stopPropagation()}
                  aria-label={`Select ${b.title_ar}`}
                  className="hidden lg:block absolute z-10 top-3.5 start-3.5 w-5 h-5 cursor-pointer accent-[#C29D3D]"
                />
                <div
                  aria-hidden
                  className="w-14 min-h-[5.25rem] shrink-0 rounded-md rounded-s-lg grid place-items-center shadow-[inset_-4px_0_0_rgba(0,0,0,0.2)]"
                  style={{ background: coverColor(b.categoryId) }}
                >
                  <span
                    className="w-9 h-9 rounded-full grid place-items-center border border-[#e3c77c] text-[#e3c77c] font-classical text-lg font-bold"
                    style={{ background: coverColor(b.categoryId) }}
                  >
                    {isSel ? <Check className="w-4 h-4" /> : b.title_ar.trim().charAt(0)}
                  </span>
                </div>
                <div className="min-w-0 flex-1 flex flex-col">
                  <h3 lang="ar" className="font-classical text-lg font-bold leading-snug text-[#292929] line-clamp-2">
                    {b.title_ar}
                  </h3>
                  {b.authorNames.length > 0 && (
                    <p lang="ar" className="text-xs text-[#777777] truncate mt-0.5">
                      {b.authorNames.join('، ')}
                    </p>
                  )}
                  <div dir="ltr" className="mt-auto pt-2 flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                    <span className={`px-2.5 py-0.5 rounded-full ${STATUS_TONE[b.status] || STATUS_TONE.archived}`}>
                      {STATUS_LABEL[b.status] || b.status}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full ${
                        b.indexed ? 'bg-emerald-50 text-emerald-700' : 'bg-neutral-100 text-neutral-600'
                      }`}
                    >
                      {b.indexed ? 'Indexed' : 'Not indexed'}
                    </span>
                    {b.topRank != null && (
                      <span className="px-2.5 py-0.5 rounded-full bg-[#C29D3D] text-white">Top #{b.topRank}</span>
                    )}
                    {b.volumes > 1 && <span className="text-[#777777] font-medium">{b.volumes} vols</span>}
                  </div>
                </div>
              </article>
              </React.Fragment>
            );
          })}
        </div>
      )}

      {result.length > visible && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => setVisible((v) => v + PAGE)}
            className="h-11 px-6 rounded-xl bg-white shadow-[0_1px_6px_rgba(61,50,16,0.1)] hover:bg-[#F7F0DE] text-sm font-semibold text-[#292929] transition-colors"
          >
            Show more ({result.length - visible} left)
          </button>
        </div>
      )}

      {/* Selection bar, above the phone tab bar */}
      <div
        className={`fixed inset-x-0 z-[1050] bottom-[calc(4.5rem+env(safe-area-inset-bottom))] md:bottom-0 md:start-[88px] lg:start-64 transition-all duration-200 motion-reduce:transition-none ${
          bulk ? 'translate-y-0 opacity-100' : 'translate-y-full opacity-0 pointer-events-none'
        }`}
      >
        <div className="mx-auto max-w-3xl bg-[#292929] text-white px-3 py-2.5 flex flex-wrap items-center gap-2 lg:rounded-t-2xl shadow-lg">
          <span className="text-sm font-semibold me-auto ps-1">{selected.size} selected</span>
          <button type="button" className="h-9 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold" onClick={() => setSelected(new Set(result.map((b) => b.id)))}>
            All {result.length}
          </button>
          <button type="button" className="h-9 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold" onClick={() => setStatus([...selected], 'published')}>
            Publish
          </button>
          <button
            type="button"
            className="h-9 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold"
            onClick={() => {
              setConfirmIds([...selected]);
              setSheet('confirm');
            }}
          >
            Unpublish
          </button>
          <button
            type="button"
            className="h-9 px-3 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold"
            onClick={() => {
              setCurrentId(null);
              setSheet('discipline');
            }}
          >
            Move
          </button>
          <button type="button" className="h-9 px-3 rounded-lg bg-[#C29D3D] text-xs font-bold inline-flex items-center gap-1.5" onClick={() => void copyIndexCommand([...selected])}>
            {copied ? <Check className="w-3.5 h-3.5" /> : <Terminal className="w-3.5 h-3.5" />} Index
          </button>
          <button type="button" aria-label="Clear selection" className="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 grid place-items-center" onClick={() => setSelected(new Set())}>
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {(toast || pending) && (
        <div
          role="status"
          className="fixed left-1/2 md:left-[calc(50%+44px)] lg:left-[calc(50%+8rem)] -translate-x-1/2 z-[1300] bottom-[calc(9rem+env(safe-area-inset-bottom))] md:bottom-16 bg-[#292929] text-white text-sm px-4 py-2 rounded-full shadow-lg inline-flex items-center gap-2"
        >
          {pending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          {toast || 'Saving'}
        </div>
      )}

      {/* ---------- Filters ---------- */}
      <AdminSheet open={sheet === 'filter'} onClose={() => setSheet(null)} title="Filters">
        <div className="space-y-5">
          <div className="space-y-2">
            <p className="text-xs font-bold text-[#777777]">Status</p>
            <Seg value={draft.status} onChange={(v) => setDraft({ ...draft, status: v })} options={[['all', 'All'], ['published', 'Published'], ['draft', 'Draft'], ['archived', 'Archived']]} />
          </div>
          <div className="space-y-2">
            <p className="text-xs font-bold text-[#777777]">Search index</p>
            <Seg value={draft.index} onChange={(v) => setDraft({ ...draft, index: v })} options={[['all', 'Any'], ['indexed', 'Indexed'], ['pending', 'Not indexed']]} />
          </div>
          <div className="space-y-2">
            <p className="text-xs font-bold text-[#777777]">Discipline</p>
            <select
              value={draft.cat}
              onChange={(e) => setDraft({ ...draft, cat: e.target.value })}
              className="w-full h-12 rounded-xl border border-[#E8E3D6] bg-white px-3 text-sm"
            >
              <option value="all">All disciplines</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name_en} ({c.name_ar})
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <p className="text-xs font-bold text-[#777777]">
              Author{draft.author !== 'all' ? `: ${authorName.get(draft.author) || ''}` : ''}
            </p>
            <input
              type="search"
              value={authorQuery}
              onChange={(e) => setAuthorQuery(e.target.value)}
              placeholder="Type to find an author"
              className="w-full h-12 rounded-xl border border-[#E8E3D6] bg-white px-4 text-sm focus:outline-none focus:border-[#C29D3D]"
            />
            {(authorQuery.trim() || draft.author !== 'all') && (
              <div className="max-h-40 overflow-y-auto rounded-xl border border-[#E8E3D6] bg-white divide-y divide-[#E8E3D6]">
                <button type="button" onClick={() => { setDraft({ ...draft, author: 'all' }); setAuthorQuery(''); }} className="w-full text-start px-3 py-2.5 text-sm text-[#777777] hover:bg-[#FCFBF7]">
                  All authors
                </button>
                {authors
                  .filter((a) => !authorQuery.trim() || normalize(a.name_ar).includes(normalize(authorQuery.trim())))
                  .slice(0, 30)
                  .map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      lang="ar"
                      dir="rtl"
                      onClick={() => { setDraft({ ...draft, author: a.id }); setAuthorQuery(''); }}
                      className={`w-full text-start px-3 py-2.5 text-sm hover:bg-[#FCFBF7] ${draft.author === a.id ? 'bg-[#F7F0DE] font-semibold' : ''}`}
                    >
                      {a.name_ar}
                    </button>
                  ))}
              </div>
            )}
          </div>
          <div className="space-y-2">
            <p className="text-xs font-bold text-[#777777]">Sort</p>
            <select value={draft.sort} onChange={(e) => setDraft({ ...draft, sort: e.target.value })} className="w-full h-12 rounded-xl border border-[#E8E3D6] bg-white px-3 text-sm">
              <option value="discipline">By discipline (Top 10 first)</option>
              <option value="title">Title A to Z</option>
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="volumes">Most volumes</option>
            </select>
          </div>
          <div className="flex gap-2 pt-1">
            <button type="button" onClick={() => setDraft({ ...DEFAULTS, q: f.q })} className="flex-1 h-12 rounded-xl border border-[#E8E3D6] bg-white text-sm font-semibold">
              Reset
            </button>
            <button
              type="button"
              onClick={() => {
                apply({ status: draft.status, index: draft.index, cat: draft.cat, author: draft.author, sort: draft.sort });
                setSheet(null);
              }}
              className="flex-[2] h-12 rounded-xl bg-[#C29D3D] hover:bg-[#967323] text-white text-sm font-bold transition-colors"
            >
              Show {draftCount} book{draftCount === 1 ? '' : 's'}
            </button>
          </div>
        </div>
      </AdminSheet>

      {/* ---------- One book ---------- */}
      <AdminSheet open={sheet === 'book' && !!current} onClose={() => setSheet(null)}>
        {current && (
          <div className="space-y-3">
            <div dir="rtl">
              <h2 lang="ar" className="font-classical text-xl font-bold text-[#292929] leading-snug">{current.title_ar}</h2>
              {current.authorNames.length > 0 && <p lang="ar" className="text-sm text-[#777777]">{current.authorNames.join('، ')}</p>}
            </div>
            <p className="text-xs text-[#777777]">
              {catName.get(current.categoryId || '') || 'No discipline'}
              {current.volumes > 1 ? ` · ${current.volumes} volumes` : ''}
            </p>
            {current.categoryId &&
              (topReady ? (
                <TopRankControl
                  key={current.id}
                  categoryName={catName.get(current.categoryId) || ''}
                  rank={current.topRank}
                  total={topOfCategory(books, current.categoryId).length}
                  disabled={pending}
                  onSet={(rank) => setTopRank(current.id, rank)}
                />
              ) : (
                <p className="rounded-xl bg-[#FDF0DC] p-3 text-xs text-[#7a5417]">
                  To choose a Top 10, run migration 0031 in Supabase.
                </p>
              ))}
            <div className="grid gap-2">
              <Link href={`/read/${current.slug}/1`} className="h-12 rounded-xl bg-[#C29D3D] text-white font-bold text-sm inline-flex items-center justify-center gap-2">
                <Eye className="w-4 h-4" /> Read
              </Link>
              {current.status === 'published' ? (
                <button type="button" onClick={() => { setConfirmIds([current.id]); setSheet('confirm'); }} className="h-12 rounded-xl border border-[#E8E3D6] bg-white text-sm font-semibold">
                  Unpublish
                </button>
              ) : (
                <button type="button" onClick={() => setStatus([current.id], 'published')} className="h-12 rounded-xl border border-[#E8E3D6] bg-white text-sm font-semibold">
                  Publish
                </button>
              )}
              {!current.indexed && (
                <button type="button" onClick={() => void copyIndexCommand([current.id])} className="h-12 rounded-xl border border-[#E8E3D6] bg-white text-sm font-semibold inline-flex items-center justify-center gap-2">
                  <Copy className="w-4 h-4" /> Copy index command
                </button>
              )}
              <button type="button" onClick={() => setSheet('discipline')} className="h-12 rounded-xl border border-[#E8E3D6] bg-white text-sm font-semibold inline-flex items-center justify-center gap-2">
                <FolderInput className="w-4 h-4" /> Change discipline
              </button>
              <button type="button" onClick={() => { toggle(current.id); setSheet(null); }} className="h-12 rounded-xl border border-[#E8E3D6] bg-white text-sm font-semibold inline-flex items-center justify-center gap-2">
                <MousePointerClick className="w-4 h-4" /> Select
              </button>
            </div>
          </div>
        )}
      </AdminSheet>

      {/* ---------- Discipline picker (one book, or the selection) ---------- */}
      <AdminSheet wide open={sheet === 'discipline'} onClose={() => setSheet(null)} title="Move to discipline">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-1.5">
          {categories.map((c) => {
            const ids = currentId ? [currentId] : [...selected];
            const here = currentId ? current?.categoryId === c.id : false;
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => moveTo(ids, c.id)}
                className={`h-12 px-4 rounded-xl text-start text-sm font-semibold flex items-center justify-between ${here ? 'bg-[#F7F0DE] text-[#7a5c17]' : 'bg-white border border-[#E8E3D6] hover:border-[#C29D3D]'}`}
              >
                <span>{c.name_en}</span>
                <span lang="ar" className="text-xs text-[#777777]">{c.name_ar}</span>
              </button>
            );
          })}
        </div>
      </AdminSheet>

      {/* ---------- Confirm unpublish ---------- */}
      <AdminSheet open={sheet === 'confirm'} onClose={() => setSheet(null)} title={`Unpublish ${confirmIds.length} book${confirmIds.length === 1 ? '' : 's'}?`}>
        <p className="text-sm text-[#555555] mb-4">
          Readers will no longer see {confirmIds.length === 1 ? 'it' : 'them'} in the library. You can publish again at any time.
        </p>
        <div className="flex gap-2">
          <button type="button" onClick={() => setSheet(null)} className="flex-1 h-12 rounded-xl border border-[#E8E3D6] bg-white text-sm font-semibold">
            Cancel
          </button>
          <button type="button" onClick={() => setStatus(confirmIds, 'draft')} className="flex-1 h-12 rounded-xl bg-[#292929] text-white text-sm font-bold">
            Unpublish
          </button>
        </div>
      </AdminSheet>
    </div>
  );
}
