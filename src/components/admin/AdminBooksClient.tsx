'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BookOpen, Search, Filter, Copy, Check, Terminal, FolderInput, Loader2 } from 'lucide-react';
import { AdminEmptyState, AdminStatusBadge } from '@/components/admin/AdminPrimitives';
import { GoldGlassDropdown } from '@/components/ui/GoldGlassDropdown';
import { adminMoveBooksCategoryAction } from '@/lib/library/actions';
import type { BookRecord, CategoryRecord } from '@/types/database';

export interface AdminBookRow extends BookRecord {
  categoryName?: string | null;
  authorNames?: string[];
  authorIds?: string[];
}

interface AdminBooksClientProps {
  books: AdminBookRow[];
  categories: Pick<CategoryRecord, 'id' | 'name_en' | 'name_ar'>[];
  authors: { id: string; name_ar: string }[];
  initialStatus?: string;
  toggleStatusAction: (formData: FormData) => Promise<void>;
}

export function AdminBooksClient({
  books,
  categories,
  authors,
  initialStatus = 'all',
  toggleStatusAction,
}: AdminBooksClientProps) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>(initialStatus);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [authorFilter, setAuthorFilter] = useState<string>('all');
  const [selectedSlugs, setSelectedSlugs] = useState<string[]>([]);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [moveTargetCatId, setMoveTargetCatId] = useState<string>(categories[0]?.id || '');
  const [movingCategory, setMovingCategory] = useState(false);

  const toggleSelectSlug = (slug: string) => {
    setSelectedSlugs((prev) =>
      prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug]
    );
  };

  const qdrantCommand =
    selectedSlugs.length > 0
      ? `python workers/importer/index_qdrant_vectors.py --book ${selectedSlugs.join(' ')} --resume`
      : '';

  const handleMoveToCategory = async () => {
    if (!moveTargetCatId || selectedSlugs.length === 0 || movingCategory) return;
    const selectedIds = books.filter((b) => selectedSlugs.includes(b.slug)).map((b) => b.id);
    if (selectedIds.length === 0) return;
    setMovingCategory(true);
    const res = await adminMoveBooksCategoryAction({
      bookIds: selectedIds,
      categoryId: moveTargetCatId,
    });
    setMovingCategory(false);
    if (res.ok) {
      setSelectedSlugs([]);
      router.refresh();
    }
  };

  const handleCopyQdrantCmd = async () => {
    if (!qdrantCommand) return;
    try {
      await navigator.clipboard.writeText(qdrantCommand);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 2000);
    } catch {
      // Ignore clipboard errors
    }
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return books.filter((b) => {
      if (statusFilter !== 'all' && b.publication_status !== statusFilter) return false;
      if (categoryFilter !== 'all' && b.category_id !== categoryFilter) return false;
      if (authorFilter !== 'all' && !(b.authorIds || []).includes(authorFilter)) return false;
      if (!q) return true;
      return (
        b.title_ar.toLowerCase().includes(q) ||
        (b.title_en || '').toLowerCase().includes(q) ||
        b.slug.toLowerCase().includes(q) ||
        (b.authorNames || []).some((n) => n.toLowerCase().includes(q))
      );
    });
  }, [books, query, statusFilter, categoryFilter, authorFilter]);

  if (books.length === 0) {
    return (
      <AdminEmptyState
        icon={BookOpen}
        title="No Books in Database Yet"
        description="Add a book manually or run the Shamela importer. Imported books start as draft until reviewed and published."
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* Search & Filter Toolbar */}
      <div className="rounded-2xl border border-[#E8E3D6] dark:border-border bg-white dark:bg-surface p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[#777777] absolute start-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search title, slug, author..."
            className="w-full rounded-xl border border-[#E8E3D6] dark:border-border bg-[#FCFBF7] dark:bg-background ps-9 pe-3 py-2 text-xs text-[#292929] dark:text-foreground focus:outline-none focus:border-[#C29D3D]"
          />
        </div>

        <GoldGlassDropdown
          ariaLabel="Filter by status"
          modalTitle="Filter by Status"
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { value: 'all', label: `All Statuses (${books.length})` },
            { value: 'published', label: 'Published' },
            { value: 'draft', label: 'Draft' },
            { value: 'archived', label: 'Archived' },
          ]}
        />

        <GoldGlassDropdown
          ariaLabel="Filter by category"
          modalTitle="Filter by Category"
          value={categoryFilter}
          onChange={setCategoryFilter}
          options={[
            { value: 'all', label: 'All Categories' },
            ...categories.map((c) => ({
              value: c.id,
              label: `${c.name_en} (${c.name_ar})`,
            })),
          ]}
        />

        <GoldGlassDropdown
          ariaLabel="Filter by author"
          modalTitle="Filter by Author"
          value={authorFilter}
          onChange={setAuthorFilter}
          options={[
            { value: 'all', label: 'All Authors' },
            ...authors.map((a) => ({
              value: a.id,
              label: a.name_ar,
            })),
          ]}
        />
      </div>

      {/* Results Count + Qdrant Python Command Generator */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#777777] px-1">
        <span className="inline-flex items-center gap-1.5">
          <Filter className="w-3.5 h-3.5 text-[#C29D3D]" />
          Showing <strong className="text-[#292929] dark:text-foreground">{filtered.length}</strong> of {books.length} books
        </span>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const unindexed = filtered
                .filter((b) => !b.is_indexed_in_qdrant)
                .slice(0, 10)
                .map((b) => b.slug);
              setSelectedSlugs(unindexed);
            }}
            className="px-2.5 py-1.5 rounded-lg border border-[#E8E3D6] bg-white hover:border-[#C29D3D] text-[11px] font-semibold text-[#292929] transition-colors"
          >
            Select 10 Unindexed
          </button>

          {selectedSlugs.length > 0 && (
            <>
              <div className="inline-flex items-center gap-1.5 bg-white border border-[#E8E3D6] rounded-lg px-2 py-1">
                <FolderInput className="w-3.5 h-3.5 text-[#C29D3D]" />
                <select
                  value={moveTargetCatId}
                  onChange={(e) => setMoveTargetCatId(e.target.value)}
                  className="text-[11px] font-medium text-[#292929] bg-transparent outline-none max-w-[160px]"
                  aria-label="Target Category"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name_en} ({c.name_ar})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => void handleMoveToCategory()}
                  disabled={movingCategory || !moveTargetCatId}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#292929] text-white text-[10px] font-semibold hover:bg-[#404040] disabled:opacity-50"
                >
                  {movingCategory && <Loader2 className="w-3 h-3 animate-spin" />}
                  <span>Move</span>
                </button>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSlugs([])}
                className="px-2 py-1.5 text-[11px] font-semibold text-[#777777] hover:text-[#292929]"
              >
                Clear ({selectedSlugs.length})
              </button>
              <button
                type="button"
                onClick={() => void handleCopyQdrantCmd()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#C29D3D] hover:bg-[#A77D24] text-white text-[11px] font-bold shadow-xs transition-colors"
              >
                {copiedCmd ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>
                  {copiedCmd
                    ? 'Copied Command!'
                    : `Copy Qdrant Command (${selectedSlugs.length})`}
                </span>
              </button>
            </>
          )}
        </div>
      </div>

      {qdrantCommand && (
        <div className="rounded-xl border border-[#C29D3D]/35 bg-[#FAF4E4]/70 dark:bg-surface px-3.5 py-2.5 flex items-center gap-2 text-[11px] font-mono text-[#292929] dark:text-foreground overflow-x-auto">
          <Terminal className="w-3.5 h-3.5 text-[#C29D3D] shrink-0" />
          <span className="whitespace-nowrap">{qdrantCommand}</span>
        </div>
      )}

      {/* Mobile Book Cards (md:hidden) */}
      <div className="md:hidden space-y-3">
        {filtered.map((book) => (
          <div
            key={book.id}
            className="rounded-2xl border border-[#E8E3D6] bg-white p-4 space-y-3 shadow-2xs"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <input
                  type="checkbox"
                  checked={selectedSlugs.includes(book.slug)}
                  onChange={() => toggleSelectSlug(book.slug)}
                  aria-label={`Select ${book.title_ar}`}
                  className="w-4 h-4 accent-[#C29D3D] rounded cursor-pointer"
                />
                <AdminStatusBadge status={book.publication_status} />
                <span
                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                    book.is_indexed_in_qdrant
                      ? 'bg-emerald-500/12 text-emerald-700'
                      : 'bg-muted text-muted-foreground'
                  }`}
                >
                  {book.is_indexed_in_qdrant ? 'Qdrant ✓' : 'Not Indexed'}
                </span>
              </div>
              <Link
                href={`/library/books/${book.slug}`}
                dir="rtl"
                className="font-classical text-base font-bold text-[#292929] hover:text-[#C29D3D] text-right leading-snug"
              >
                {book.title_ar}
              </Link>
            </div>
            {book.authorNames && book.authorNames.length > 0 && (
              <p dir="rtl" className="text-xs font-arabic text-[#777777] text-right truncate">
                {book.authorNames.join('، ')}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#777777] pt-1 border-t border-[#E8E3D6]">
              <span>
                {book.categoryName || 'Uncategorized'} · {book.total_volumes} vols
              </span>
              <div className="flex items-center gap-2">
                <Link
                  href={`/read/${book.slug}/1`}
                  className="px-2.5 py-1 rounded-lg border border-[#E8E3D6] text-[#292929] font-semibold"
                >
                  Read
                </Link>
                <form action={toggleStatusAction}>
                  <input type="hidden" name="book_id" value={book.id} />
                  <input
                    type="hidden"
                    name="next_status"
                    value={book.publication_status === 'published' ? 'draft' : 'published'}
                  />
                  <button
                    type="submit"
                    className="px-2.5 py-1 rounded-lg bg-[#F7F0DE] text-[#967323] font-semibold"
                  >
                    {book.publication_status === 'published' ? 'Unpublish' : 'Publish'}
                  </button>
                </form>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Desktop Responsive Books Table */}
      <div className="hidden md:block rounded-2xl border border-[#E8E3D6] bg-white overflow-x-auto shadow-2xs">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#FCFBF7] dark:bg-muted/60 border-b border-[#E8E3D6] dark:border-border text-[#777777] dark:text-muted-foreground">
            <tr>
              <th className="px-3 py-3 font-semibold w-10">Qdrant</th>
              <th className="px-4 py-3 font-semibold">Arabic Title</th>
              <th className="px-4 py-3 font-semibold">Category / Madhhab</th>
              <th className="px-4 py-3 font-semibold">Source</th>
              <th className="px-4 py-3 font-semibold">Volumes</th>
              <th className="px-4 py-3 font-semibold">Status</th>
              <th className="px-4 py-3 font-semibold text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E8E3D6] dark:divide-border">
            {filtered.map((book) => (
              <tr key={book.id} className="hover:bg-[#FCFBF7] dark:hover:bg-muted/30 transition-colors">
                <td className="px-3 py-3 align-middle">
                  <div className="flex flex-col items-start gap-1">
                    <input
                      type="checkbox"
                      checked={selectedSlugs.includes(book.slug)}
                      onChange={() => toggleSelectSlug(book.slug)}
                      aria-label={`Select ${book.title_ar}`}
                      className="w-4 h-4 accent-[#C29D3D] rounded cursor-pointer"
                    />
                    <span
                      className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                        book.is_indexed_in_qdrant
                          ? 'bg-emerald-500/12 text-emerald-700'
                          : 'bg-muted text-muted-foreground'
                      }`}
                    >
                      {book.is_indexed_in_qdrant ? 'Qdrant ✓' : 'Pending'}
                    </span>
                  </div>
                </td>
                <td className="px-4 py-3">
                  <Link
                    href={`/library/books/${book.slug}`}
                    dir="rtl"
                    className="font-classical text-base font-bold text-[#292929] dark:text-foreground hover:text-[#C29D3D] hover:underline block text-right"
                  >
                    {book.title_ar}
                  </Link>
                  {book.authorNames && book.authorNames.length > 0 && (
                    <p dir="rtl" className="text-[11px] font-arabic text-[#777777] text-right truncate">
                      {book.authorNames.join('، ')}
                    </p>
                  )}
                </td>
                <td className="px-4 py-3 text-[#777777]">
                  <span className="font-medium text-[#292929] dark:text-foreground">
                    {book.categoryName || 'Uncategorized'}
                  </span>
                  {book.madhhab && (
                    <span className="block text-[10px] text-[#777777]">{book.madhhab}</span>
                  )}
                </td>
                <td className="px-4 py-3 uppercase font-mono text-[11px] text-[#777777]">
                  {book.original_source}
                </td>
                <td className="px-4 py-3 font-mono">{book.total_volumes}</td>
                <td className="px-4 py-3">
                  <AdminStatusBadge status={book.publication_status} />
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="inline-flex items-center gap-2">
                    <Link
                      href={`/read/${book.slug}/1`}
                      className="px-2.5 py-1 rounded-lg border border-[#E8E3D6] hover:border-[#C29D3D] text-[11px] font-semibold text-[#292929] dark:text-foreground"
                    >
                      Read
                    </Link>
                    <form action={toggleStatusAction}>
                      <input type="hidden" name="book_id" value={book.id} />
                      <input
                        type="hidden"
                        name="next_status"
                        value={book.publication_status === 'published' ? 'draft' : 'published'}
                      />
                      <button
                        type="submit"
                        className="px-2.5 py-1 rounded-lg bg-[#C29D3D]/12 hover:bg-[#C29D3D]/25 text-[#967323] dark:text-[#E9D49A] text-[11px] font-semibold transition-colors"
                      >
                        {book.publication_status === 'published' ? 'Unpublish' : 'Publish'}
                      </button>
                    </form>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
