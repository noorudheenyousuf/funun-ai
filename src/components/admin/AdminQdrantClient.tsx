'use client';

import React, { useCallback, useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertTriangle, Check, Copy, ExternalLink, Eye, Loader2, Search, Trash2 } from 'lucide-react';
import { AdminEmptyState } from '@/components/admin/AdminPrimitives';
import { AdminSheet } from '@/components/admin/AdminSheet';
import { adminRemoveBookFromIndexAction } from '@/lib/admin/qdrantActions';
import { normalizeArabicForSearch } from '@/lib/arabic/normalize';

export interface QdrantBookRow {
  id: string;
  slug: string;
  title_ar: string;
  title_en: string;
  status: string;
  categoryId: string | null;
  vectors: number;
  volumes: number;
  volumesIndexed: number;
  pages: number;
  /** Chunks the whole book should have; null until every volume has been counted. */
  expected: number | null;
  flagIndexed: boolean;
}

interface Props {
  books: QdrantBookRow[];
  countsKnown: boolean;
  collection: string;
  status: { reachable: boolean; state: string | null; points: number; vectorSize: number };
}

type Tab = 'in' | 'out' | 'all';
const PAGE = 48;
const COVERS = ['#6b3f2a', '#14503f', '#27476e', '#6d2e46', '#4a3b72', '#0f5663', '#7a5417', '#3f4a2a'];

const norm = (s: string) => normalizeArabicForSearch(s.toLowerCase());
const titleKey = (s: string) => norm(s).replace(/^ال(?=.{2})/, '');
const n = (x: number) => x.toLocaleString('en-US');

function coverColor(key: string | null): string {
  if (!key) return COVERS[1];
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return COVERS[h % COVERS.length];
}

function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  const mb = 1024 * 1024;
  if (bytes >= mb) return `${(bytes / mb).toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

export function AdminQdrantClient({ books: initial, countsKnown, collection, status }: Props) {
  const router = useRouter();
  const [books, setBooks] = useState(initial);
  React.useEffect(() => setBooks(initial), [initial]);

  const [tab, setTab] = useState<Tab>('in');
  const [query, setQuery] = useState('');
  const [visible, setVisible] = useState(PAGE);
  const [sheet, setSheet] = useState<null | 'book' | 'remove'>(null);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, startTransition] = useTransition();

  const showToast = useCallback((m: string) => {
    setToast(m);
    window.setTimeout(() => setToast((t) => (t === m ? null : t)), 2200);
  }, []);

  const total = books.length;
  const indexed = books.filter((b) => b.vectors > 0);
  const done = indexed.length;
  const pct = total ? (done / total) * 100 : 0;
  const totalVectors = status.points || indexed.reduce((s, b) => s + b.vectors, 0);
  const current = books.find((b) => b.id === currentId) || null;
  const flagMismatch = countsKnown ? books.filter((b) => (b.vectors > 0) !== b.flagIndexed).length : 0;

  const list = useMemo(() => {
    const q = norm(query.trim());
    return books
      .filter((b) => (tab === 'all' ? true : tab === 'in' ? b.vectors > 0 : b.vectors === 0))
      .filter((b) => !q || norm(`${b.title_ar} ${b.title_en} ${b.slug}`).includes(q))
      .sort((a, b) =>
        tab === 'out' || a.vectors === b.vectors
          ? titleKey(a.title_ar).localeCompare(titleKey(b.title_ar), 'ar')
          : b.vectors - a.vectors
      );
  }, [books, tab, query]);

  // Free every time: Paid is chosen for one copy and then forgotten
  const [paidIndex, setPaidIndex] = useState(false);

  const copyCommand = async (b: QdrantBookRow) => {
    try {
      await navigator.clipboard.writeText(`python workers/importer/add_book.py ${b.slug}${paidIndex ? ' --paid' : ''}`);
      setPaidIndex(false);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
      showToast('Command copied. Run it in a terminal.');
    } catch {
      showToast('Could not copy.');
    }
  };

  const remove = () => {
    if (!current) return;
    const id = current.id;
    setError(null);
    startTransition(async () => {
      const res = await adminRemoveBookFromIndexAction(id);
      if (!res.ok) {
        setError(res.error || 'Could not remove.');
        return;
      }
      setBooks((prev) => prev.map((b) => (b.id === id ? { ...b, vectors: 0, volumesIndexed: 0, flagIndexed: false } : b)));
      setSheet(null);
      showToast('Removed from the index');
      router.refresh();
    });
  };

  const stat = (value: React.ReactNode, label: string) => (
    <div className="rounded-xl bg-white p-3 shadow-[0_1px_6px_rgba(61,50,16,0.07)]">
      <b className="block text-lg font-bold tabular-nums text-[#211C10]">{value}</b>
      <span className="text-[11px] text-[#777777]">{label}</span>
    </div>
  );

  const health = !status.reachable ? 'Offline' : (status.state || 'unknown');
  const healthColor = !status.reachable || health === 'red' ? '#dc2626' : health === 'green' ? '#059669' : '#d97706';

  return (
    <div className="space-y-4 pb-10">
      {/* Coverage */}
      <section className="rounded-3xl bg-white p-4 shadow-[0_2px_14px_rgba(61,50,16,0.08)] space-y-4 lg:p-5">
        <div className="space-y-4 lg:space-y-0 lg:flex lg:items-center lg:gap-8">
        <div className="flex items-center gap-4 shrink-0">
          <div
            role="img"
            aria-label={`${pct.toFixed(1)} percent of books indexed`}
            className="w-24 h-24 shrink-0 rounded-full grid place-items-center"
            style={{ background: `conic-gradient(#C29D3D ${done ? Math.max(pct, 1.5) : 0}%, #F1EBDA 0)` }}
          >
            <div className="w-[4.75rem] h-[4.75rem] rounded-full bg-white grid place-content-center text-center">
              <b className="text-lg text-[#967323] leading-none">{countsKnown ? `${pct.toFixed(1)}%` : '—'}</b>
              <small className="text-[11px] text-[#777777]">indexed</small>
            </div>
          </div>
          <p className="text-sm text-[#555555] leading-relaxed min-w-0">
            <b className="text-2xl text-[#211C10] tabular-nums">{countsKnown ? done : '—'}</b>
            <span className="text-[#777777]"> / {n(total)} books</span>
            <br />
            {countsKnown ? `${n(total - done)} waiting for search` : 'Index counts are unavailable right now'}
          </p>
        </div>
        <div className="grid grid-cols-3 gap-2 lg:flex-1">
          {stat(n(totalVectors), 'Vectors')}
          {stat(formatBytes(totalVectors * status.vectorSize * 4), 'Est. raw size')}
          {stat(
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full" style={{ background: healthColor }} />
              <span className="capitalize">{health}</span>
            </span>,
            'Status'
          )}
        </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#777777]">
          <span className="font-mono">{collection}</span>
          <a
            href="https://aistudio.google.com/app/apikey"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-[#967323] hover:underline"
          >
            Gemini credits: check billing <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </section>

      {!countsKnown && (
        <div className="rounded-2xl bg-[#FDF0DC] px-4 py-3 text-xs text-[#7a5417] flex gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>Qdrant did not answer, so per-book counts are hidden instead of shown as zero. Refresh in a moment.</span>
        </div>
      )}
      {flagMismatch > 0 && (
        <p className="text-[11px] text-[#777777]">
          {flagMismatch} books have an index flag that differs from Qdrant. Run <code className="font-mono">sync_qdrant_volume_status.py</code> to align them. This page always shows Qdrant's real counts.
        </p>
      )}

      {/* Tabs and search */}
      <div className="adm-bar sticky top-[calc(3.5rem+env(safe-area-inset-top))] sm:top-[calc(4rem+env(safe-area-inset-top))] z-10 bg-[#FCFBF7] pt-1 pb-2 space-y-2 lg:space-y-0 lg:flex lg:items-center lg:gap-3">
        <div className="flex lg:w-[26rem] shrink-0 rounded-2xl bg-[#F1EBDA] p-1 gap-1">
          {(
            [
              ['in', 'Indexed', done],
              ['out', 'Not indexed', total - done],
              ['all', 'All', total],
            ] as [Tab, string, number][]
          ).map(([k, label, c]) => (
            <button
              key={k}
              type="button"
              aria-pressed={tab === k}
              onClick={() => {
                setTab(k);
                setVisible(PAGE);
              }}
              className={`flex-1 h-10 rounded-xl text-[13px] font-semibold whitespace-nowrap transition-colors ${
                tab === k ? 'bg-[#211C10] text-white' : 'text-[#555555]'
              }`}
            >
              {label} · {countsKnown || k === 'all' ? n(c) : '—'}
            </button>
          ))}
        </div>
        <div className="relative lg:flex-1">
          <Search className="w-5 h-5 text-[#777777] absolute start-4 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setVisible(PAGE);
            }}
            placeholder="Search book title"
            aria-label="Search book title"
            className="w-full h-12 rounded-xl border border-[#E8E3D6] bg-white ps-12 pe-4 text-sm focus:outline-none focus:border-[#C29D3D] focus:ring-2 focus:ring-[#C29D3D]/20"
          />
        </div>
      </div>

      {list.length === 0 ? (
        <AdminEmptyState
          icon={Search}
          title="No books match"
          description={tab === 'in' && !done ? 'Nothing is indexed yet. Run 2_Index_Books.bat to index the listed books.' : 'Try a different word or tab.'}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3">
          {list.slice(0, visible).map((b) => {
            const progress = b.expected ? Math.min(100, (b.vectors / b.expected) * 100) : null;
            const partly = b.vectors > 0 && b.volumes > 1 && b.volumesIndexed < b.volumes;
            return (
              <article
                key={b.id}
                dir="rtl"
                tabIndex={0}
                onClick={() => {
                  setCurrentId(b.id);
                  setPaidIndex(false);
                  setSheet('book');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    setCurrentId(b.id);
                    setPaidIndex(false);
                    setSheet('book');
                  }
                }}
                className="flex gap-3 rounded-2xl bg-white p-3 cursor-pointer shadow-[0_2px_12px_rgba(61,50,16,0.07)] hover:shadow-md active:scale-[0.99] transition-all motion-reduce:transition-none"
              >
                <div
                  aria-hidden
                  className="w-12 min-h-[4.75rem] shrink-0 rounded-md rounded-s-lg grid place-items-center text-[#e3c77c] font-classical text-xl font-bold shadow-[inset_-4px_0_0_rgba(0,0,0,0.2)]"
                  style={{ background: coverColor(b.categoryId) }}
                >
                  {b.title_ar.trim().charAt(0)}
                </div>
                <div className="min-w-0 flex-1 flex flex-col">
                  <h3 lang="ar" className="font-classical text-lg font-bold leading-snug text-[#211C10] line-clamp-2">
                    {b.title_ar}
                  </h3>
                  <div dir="ltr" className="mt-auto pt-2 flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                    {!countsKnown ? (
                      <span className="px-2.5 py-0.5 rounded-full bg-neutral-100 text-neutral-600">Unknown</span>
                    ) : b.vectors > 0 ? (
                      <>
                        {progress !== null && progress < 100 ? (
                          <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800">Partly indexed</span>
                        ) : (
                          <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700">Indexed</span>
                        )}
                        {partly && (
                          <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800">
                            {b.volumesIndexed}/{b.volumes} volumes
                          </span>
                        )}
                        <span className="ms-auto text-[#211C10] tabular-nums">
                          {b.expected ? `${n(b.vectors)} / ${n(b.expected)} · ${progress! < 10 && progress! > 0 ? progress!.toFixed(1) : Math.round(progress!)}%` : `${n(b.vectors)} vectors`}
                        </span>
                      </>
                    ) : (
                      <span className="px-2.5 py-0.5 rounded-full bg-red-50 text-red-700">Not indexed</span>
                    )}
                    {b.status !== 'published' && (
                      <span className="px-2.5 py-0.5 rounded-full bg-neutral-100 text-neutral-600 capitalize">{b.status}</span>
                    )}
                  </div>
                  {b.vectors > 0 && progress !== null && (
                    <div dir="ltr" className="h-1 rounded-full bg-[#F7F0DE] mt-2 overflow-hidden">
                      <div className="h-full rounded-full bg-[#C29D3D]" style={{ width: `${Math.max(1.5, progress)}%` }} />
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {list.length > visible && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => setVisible((v) => v + PAGE)}
            className="h-11 px-6 rounded-xl bg-white shadow-[0_1px_6px_rgba(61,50,16,0.1)] hover:bg-[#F7F0DE] text-sm font-semibold transition-colors"
          >
            Show more ({list.length - visible} left)
          </button>
        </div>
      )}

      {(toast || pending) && (
        <div
          role="status"
          className="fixed left-1/2 md:left-[calc(50%+44px)] lg:left-[calc(50%+7rem)] -translate-x-1/2 z-[1300] bottom-[calc(6rem+env(safe-area-inset-bottom))] md:bottom-8 bg-[#211C10] text-white text-sm px-4 py-2 rounded-full shadow-lg inline-flex items-center gap-2"
        >
          {pending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          {toast || 'Working'}
        </div>
      )}

      {/* Book actions */}
      <AdminSheet open={sheet === 'book' && !!current} onClose={() => setSheet(null)}>
        {current && (
          <div className="space-y-3">
            <h2 dir="rtl" lang="ar" className="font-classical text-xl font-bold leading-snug">
              {current.title_ar}
            </h2>
            <p className="text-xs text-[#777777]">
              {current.vectors > 0 ? `${n(current.vectors)} vectors` : 'Not in the search index'}
              {current.pages ? ` · ${n(current.pages)} pages` : ''}
              {current.volumes > 1 ? ` · ${current.volumes} volumes` : ''}
            </p>
            <div className="grid gap-2">
              <Link href={`/read/${current.slug}/1`} className="h-12 rounded-xl bg-[#C29D3D] text-white font-bold text-sm inline-flex items-center justify-center gap-2">
                <Eye className="w-4 h-4" /> Read
              </Link>
              <div role="group" aria-label="Which key indexes it" className="grid grid-cols-2 gap-1 rounded-xl border border-[#E8E3D6] bg-white p-1">
                {[false, true].map((value) => (
                  <button
                    key={String(value)}
                    type="button"
                    aria-pressed={paidIndex === value}
                    onClick={() => setPaidIndex(value)}
                    className={`h-10 rounded-lg text-sm font-bold ${paidIndex === value ? 'bg-[#967323] text-white' : 'text-[#777777]'}`}
                  >
                    {value ? 'Paid' : 'Free'}
                  </button>
                ))}
              </div>
              <button type="button" onClick={() => void copyCommand(current)} className="h-12 rounded-xl border border-[#E8E3D6] bg-white text-sm font-semibold inline-flex items-center justify-center gap-2">
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {current.vectors > 0 ? 'Copy command to index the missing parts' : 'Copy index command'}
              </button>
              {current.vectors > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setSheet('remove');
                  }}
                  className="h-12 rounded-xl border border-red-200 bg-white text-sm font-semibold text-red-700 inline-flex items-center justify-center gap-2"
                >
                  <Trash2 className="w-4 h-4" /> Remove from index
                </button>
              )}
            </div>
            <p className="text-[11px] text-[#777777]">
              Indexing runs on your computer, so this page copies the command. Run it in the project folder. Free does about 900 chunks a day; Paid does the whole book, shows the cost and asks first.
            </p>
          </div>
        )}
      </AdminSheet>

      {/* Confirm removal */}
      <AdminSheet open={sheet === 'remove' && !!current} onClose={() => setSheet(null)} title="Remove from the search index?">
        {current && (
          <div className="space-y-3">
            <p dir="rtl" lang="ar" className="font-classical text-lg font-bold">{current.title_ar}</p>
            <p className="text-sm text-[#555555]">
              Its {n(current.vectors)} vectors are deleted and readers can no longer find this book in search or AI answers. The book stays in the library.
              Putting it back means indexing it again, which uses Gemini quota.
            </p>
            {error && <p className="text-xs text-red-600">{error}</p>}
            <div className="flex gap-2">
              <button type="button" onClick={() => setSheet(null)} className="flex-1 h-12 rounded-xl border border-[#E8E3D6] bg-white text-sm font-semibold">
                Cancel
              </button>
              <button type="button" onClick={remove} disabled={pending} className="flex-1 h-12 rounded-xl bg-red-700 text-white text-sm font-bold disabled:opacity-60 inline-flex items-center justify-center gap-2">
                {pending && <Loader2 className="w-4 h-4 animate-spin" />} Remove
              </button>
            </div>
          </div>
        )}
      </AdminSheet>
    </div>
  );
}
