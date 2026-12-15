'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { Search, Sparkles } from 'lucide-react';
import { AdminEmptyState, AdminStatusBadge } from '@/components/admin/AdminPrimitives';

export interface QdrantBookRow {
  id: string;
  slug: string;
  title_ar: string;
  title_en: string;
  publication_status: string;
  dbPages: number;
  qdrantVectors: number;
}

const SLICE_COLORS = [
  '#C29D3D',
  '#10B981',
  '#3B82F6',
  '#8B5CF6',
  '#F59E0B',
  '#F43F5E',
  '#64748B',
];

export function AdminQdrantClient({
  books,
  totalQdrantPoints,
}: {
  books: QdrantBookRow[];
  totalQdrantPoints: number;
}) {
  const [tab, setTab] = useState<'indexed' | 'not_indexed' | 'all'>('indexed');
  const [query, setQuery] = useState('');

  const indexedBooks = useMemo(
    () =>
      books
        .filter((b) => b.qdrantVectors > 0)
        .sort((a, b) => b.qdrantVectors - a.qdrantVectors),
    [books]
  );

  const notIndexedBooks = useMemo(
    () => books.filter((b) => b.qdrantVectors === 0),
    [books]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base =
      tab === 'indexed' ? indexedBooks : tab === 'not_indexed' ? notIndexedBooks : books;
    if (!q) return base;
    return base.filter(
      (b) =>
        b.title_ar.toLowerCase().includes(q) ||
        (b.title_en || '').toLowerCase().includes(q) ||
        b.slug.toLowerCase().includes(q)
    );
  }, [tab, indexedBooks, notIndexedBooks, books, query]);

  // Build Donut Chart slices (top 6 indexed books + "Other Books")
  const donutSlices = useMemo(() => {
    const total = Math.max(
      1,
      indexedBooks.reduce((sum, b) => sum + b.qdrantVectors, 0)
    );
    const top = indexedBooks.slice(0, 6);
    const restSum = indexedBooks.slice(6).reduce((sum, b) => sum + b.qdrantVectors, 0);

    const items = top.map((b, i) => ({
      id: b.id,
      label: b.title_ar,
      count: b.qdrantVectors,
      pct: (b.qdrantVectors / total) * 100,
      color: SLICE_COLORS[i % SLICE_COLORS.length],
    }));

    if (restSum > 0) {
      items.push({
        id: 'other',
        label: `Other (${indexedBooks.length - 6} books)`,
        count: restSum,
        pct: (restSum / total) * 100,
        color: SLICE_COLORS[6],
      });
    }

    // Compute SVG stroke-dasharray offsets
    const radius = 38;
    const circumference = 2 * Math.PI * radius;
    let cumulative = 0;
    return items.map((item) => {
      const length = (item.pct / 100) * circumference;
      const offset = -cumulative;
      cumulative += length;
      return { ...item, radius, circumference, length, offset };
    });
  }, [indexedBooks]);

  return (
    <div className="space-y-6">
      {/* Multi-Color Pie / Donut Distribution Card */}
      <section className="rounded-2xl border border-[#E8E3D6] bg-white p-5 sm:p-6 shadow-2xs">
        <div className="flex flex-col md:flex-row md:items-center gap-6">
          <div className="flex flex-col items-center justify-center shrink-0">
            <div className="relative w-36 h-36">
              <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
                <circle
                  cx="50"
                  cy="50"
                  r="38"
                  fill="none"
                  stroke="#F7F0DE"
                  strokeWidth="14"
                />
                {donutSlices.map((s) => (
                  <circle
                    key={s.id}
                    cx="50"
                    cy="50"
                    r={s.radius}
                    fill="none"
                    stroke={s.color}
                    strokeWidth="14"
                    strokeDasharray={`${s.length} ${s.circumference}`}
                    strokeDashoffset={s.offset}
                  />
                ))}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-lg font-extrabold text-[#292929]">
                  {indexedBooks.length}
                </span>
                <span className="text-[10px] font-semibold text-[#777777]">BOOKS</span>
              </div>
            </div>
          </div>

          <div className="flex-1 min-w-0 space-y-3">
            <div>
              <h2 className="text-sm font-bold text-[#292929]">
                Qdrant Vector Distribution by Book
              </h2>
              <p className="text-xs text-[#777777]">
                {indexedBooks.length} of {books.length} library books indexed ·{' '}
                {totalQdrantPoints.toLocaleString()} total vectors in Qdrant
              </p>
            </div>

            {donutSlices.length === 0 ? (
              <p className="text-xs text-[#777777]">No indexed books found in Qdrant yet.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {donutSlices.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between gap-2 rounded-xl bg-[#FCFBF7] border border-[#E8E3D6] px-3 py-2"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: s.color }}
                      />
                      <span dir="rtl" className="font-arabic font-semibold text-[#292929] truncate">
                        {s.label}
                      </span>
                    </span>
                    <span className="font-mono text-[11px] text-[#777777] shrink-0">
                      {s.count.toLocaleString()} ({s.pct.toFixed(1)}%)
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Filter Tabs & Search */}
      <div className="rounded-2xl border border-[#E8E3D6] bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'indexed' as const, label: `Indexed in Qdrant (${indexedBooks.length})` },
            { id: 'not_indexed' as const, label: `Not Indexed (${notIndexedBooks.length})` },
            { id: 'all' as const, label: `All Books (${books.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                tab === t.id
                  ? 'bg-[#C29D3D] text-white border-[#C29D3D]'
                  : 'bg-[#FCFBF7] text-[#777777] border-[#E8E3D6] hover:border-[#C29D3D]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="relative flex-1 max-w-xs">
          <Search className="w-4 h-4 text-[#777777] absolute start-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search book title..."
            className="w-full rounded-xl border border-[#E8E3D6] bg-[#FCFBF7] ps-9 pe-3 py-2 text-xs text-[#292929] focus:outline-none focus:border-[#C29D3D]"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <AdminEmptyState
          icon={Sparkles}
          title="No Matching Books"
          description="No books match the selected Qdrant index filter or search query."
        />
      ) : (
        <>
          {/* Mobile Cards */}
          <div className="md:hidden space-y-3">
            {filtered.map((b) => {
              const covPct =
                b.dbPages > 0 ? Math.min(100, Math.round((b.qdrantVectors / b.dbPages) * 100)) : 0;
              return (
                <div
                  key={b.id}
                  className="rounded-2xl border border-[#E8E3D6] bg-white p-4 space-y-2.5 shadow-2xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <AdminStatusBadge
                      status={b.qdrantVectors > 0 ? 'active' : 'neutral'}
                      label={b.qdrantVectors > 0 ? 'Indexed' : 'Not Indexed'}
                    />
                    <Link
                      href={`/library/books/${b.slug}`}
                      dir="rtl"
                      className="font-classical text-base font-bold text-[#292929] hover:text-[#C29D3D] text-right"
                    >
                      {b.title_ar}
                    </Link>
                  </div>
                  <div className="flex items-center justify-between text-xs text-[#777777]">
                    <span>DB Pages: {b.dbPages.toLocaleString()}</span>
                    <span className="font-mono font-bold text-[#967323]">
                      Qdrant: {b.qdrantVectors.toLocaleString()} vectors
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-[#F7F0DE] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#C29D3D]"
                      style={{ width: `${covPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block rounded-2xl border border-[#E8E3D6] bg-white overflow-x-auto shadow-2xs">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FCFBF7] border-b border-[#E8E3D6] text-[#777777]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Arabic Title</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">DB Pages</th>
                  <th className="px-4 py-3 font-semibold">Qdrant Vectors</th>
                  <th className="px-4 py-3 font-semibold">Coverage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E3D6]">
                {filtered.map((b) => {
                  const covPct =
                    b.dbPages > 0
                      ? Math.min(100, Math.round((b.qdrantVectors / b.dbPages) * 100))
                      : 0;
                  return (
                    <tr key={b.id} className="hover:bg-[#FCFBF7]">
                      <td className="px-4 py-3">
                        <Link
                          href={`/library/books/${b.slug}`}
                          dir="rtl"
                          className="font-classical text-base font-bold text-[#292929] hover:text-[#C29D3D] block text-right"
                        >
                          {b.title_ar}
                        </Link>
                      </td>
                      <td className="px-4 py-3">
                        <AdminStatusBadge
                          status={b.qdrantVectors > 0 ? 'active' : 'neutral'}
                          label={b.qdrantVectors > 0 ? 'Indexed' : 'Not Indexed'}
                        />
                      </td>
                      <td className="px-4 py-3 font-mono text-[#777777]">
                        {b.dbPages.toLocaleString()}
                      </td>
                      <td className="px-4 py-3 font-mono font-bold text-[#967323]">
                        {b.qdrantVectors.toLocaleString()}
                      </td>
                      <td className="px-4 py-3 min-w-[140px]">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-1.5 rounded-full bg-[#F7F0DE] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#C29D3D]"
                              style={{ width: `${covPct}%` }}
                            />
                          </div>
                          <span className="font-mono text-[11px] text-[#777777]">{covPct}%</span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
