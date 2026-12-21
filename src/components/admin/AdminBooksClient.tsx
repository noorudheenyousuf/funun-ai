'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  BookOpen,
  Search,
  Copy,
  Check,
  Terminal,
  FolderInput,
  Loader2,
  X,
  ArrowUpDown,
  Layers,
  Eye,
} from 'lucide-react';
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
  const [indexFilter, setIndexFilter] = useState<'all' | 'indexed' | 'pending'>('all');
  const [sortBy, setSortBy] = useState<string>('newest');
  const [visible, setVisible] = useState(48);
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

  const counts = useMemo(() => {
    const c = { all: books.length, published: 0, draft: 0, archived: 0, indexed: 0 };
    for (const b of books) {
      if (b.publication_status === 'published') c.published++;
      else if (b.publication_status === 'draft') c.draft++;
      else if (b.publication_status === 'archived') c.archived++;
      if (b.is_indexed_in_qdrant) c.indexed++;
    }
    return c;
  }, [books]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = books.filter((b) => {
      if (statusFilter !== 'all' && b.publication_status !== statusFilter) return false;
      if (categoryFilter !== 'all' && b.category_id !== categoryFilter) return false;
      if (authorFilter !== 'all' && !(b.authorIds || []).includes(authorFilter)) return false;
      if (indexFilter === 'indexed' && !b.is_indexed_in_qdrant) return false;
      if (indexFilter === 'pending' && b.is_indexed_in_qdrant) return false;
      if (!q) return true;
      return (
        b.title_ar.toLowerCase().includes(q) ||
        (b.title_en || '').toLowerCase().includes(q) ||
        b.slug.toLowerCase().includes(q) ||
        (b.authorNames || []).some((n) => n.toLowerCase().includes(q))
      );
    });
    if (sortBy === 'title') list.sort((x, y) => x.title_ar.localeCompare(y.title_ar, 'ar'));
    else if (sortBy === 'volumes') list.sort((x, y) => y.total_volumes - x.total_volumes);
    else if (sortBy === 'oldest') list.sort((x, y) => (x.created_at < y.created_at ? -1 : 1));
    else list.sort((x, y) => (x.created_at < y.created_at ? 1 : -1));
    return list;
  }, [books, query, statusFilter, categoryFilter, authorFilter, indexFilter, sortBy]);

  const hasFilters =
    query.trim() !== '' ||
    statusFilter !== 'all' ||
    categoryFilter !== 'all' ||
    authorFilter !== 'all' ||
    indexFilter !== 'all';

  const clearFilters = () => {
    setQuery('');
    setStatusFilter('all');
    setCategoryFilter('all');
    setAuthorFilter('all');
    setIndexFilter('all');
    setVisible(48);
  };

  if (books.length === 0) {
    return (
      <AdminEmptyState
        icon={BookOpen}
        title="No Books in Database Yet"
        description="Add a book manually or run the Shamela importer. Imported books start as draft until reviewed and published."
      />
    );
  }

  const statusTabs: { key: string; label: string; n: number; dot: string }[] = [
    { key: 'all', label: 'All', n: counts.all, dot: 'bg-[#C29D3D]' },
    { key: 'published', label: 'Published', n: counts.published, dot: 'bg-emerald-500' },
    { key: 'draft', label: 'Draft', n: counts.draft, dot: 'bg-amber-500' },
    { key: 'archived', label: 'Archived', n: counts.archived, dot: 'bg-neutral-400' },
  ];
  const stripe: Record<string, string> = {
    published: 'bg-emerald-500',
    draft: 'bg-amber-500',
    archived: 'bg-neutral-400',
  };
  const tall = 'min-h-[48px] !text-sm';
  const shown = filtered.slice(0, visible);

  return (
    <div className="space-y-4">
      {/* Search and filters */}
      <div className="rounded-2xl border border-[#E8E3D6] bg-white p-4 space-y-3 shadow-2xs">
        <div className="relative">
          <Search className="w-5 h-5 text-[#777777] absolute start-4 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setVisible(48);
            }}
            placeholder="Search by title, author or slug"
            className="w-full h-12 rounded-xl border border-[#E8E3D6] bg-[#FCFBF7] ps-12 pe-4 text-sm text-[#292929] placeholder:text-[#999999] focus:outline-none focus:border-[#C29D3D] focus:ring-2 focus:ring-[#C29D3D]/20 transition"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          {statusTabs.map((t) => {
            const active = statusFilter === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => {
                  setStatusFilter(t.key);
                  setVisible(48);
                }}
                className={`inline-flex items-center gap-2 h-10 px-4 rounded-xl border text-sm font-semibold transition-all duration-200 ${
                  active
                    ? 'bg-[#292929] text-white border-[#292929] shadow-sm'
                    : 'bg-white text-[#555555] border-[#E8E3D6] hover:border-[#C29D3D]'
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${t.dot}`} />
                {t.label}
                <span className={`text-xs tabular-nums ${active ? 'text-white/70' : 'text-[#999999]'}`}>
                  {t.n}
                </span>
              </button>
            );
          })}
          <span className="w-px bg-[#E8E3D6] mx-1 hidden sm:block" />
          {([
            ['all', 'Any index'],
            ['indexed', 'Searchable'],
            ['pending', 'Not indexed'],
          ] as const).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => {
                setIndexFilter(k);
                setVisible(48);
              }}
              className={`h-10 px-4 rounded-xl border text-sm font-semibold transition-all duration-200 ${
                indexFilter === k
                  ? 'bg-[#F7F0DE] text-[#7a5c17] border-[#C29D3D]'
                  : 'bg-white text-[#555555] border-[#E8E3D6] hover:border-[#C29D3D]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <GoldGlassDropdown
            ariaLabel="Filter by discipline"
            modalTitle="Discipline"
            value={categoryFilter}
            onChange={(v) => {
              setCategoryFilter(v);
              setVisible(48);
            }}
            buttonClassName={tall}
            searchable
            options={[
              { value: 'all', label: 'All disciplines' },
              ...categories.map((c) => ({ value: c.id, label: `${c.name_en} (${c.name_ar})` })),
            ]}
          />
          <GoldGlassDropdown
            ariaLabel="Filter by author"
            modalTitle="Author"
            value={authorFilter}
            onChange={(v) => {
              setAuthorFilter(v);
              setVisible(48);
            }}
            buttonClassName={tall}
            searchable
            options={[
              { value: 'all', label: 'All authors' },
              ...authors.map((a) => ({ value: a.id, label: a.name_ar })),
            ]}
          />
          <GoldGlassDropdown
            ariaLabel="Sort books"
            modalTitle="Sort by"
            value={sortBy}
            onChange={setSortBy}
            buttonClassName={tall}
            icon={<ArrowUpDown className="w-4 h-4 text-[#C29D3D]" />}
            options={[
              { value: 'newest', label: 'Newest first' },
              { value: 'oldest', label: 'Oldest first' },
              { value: 'title', label: 'Title A to Z' },
              { value: 'volumes', label: 'Most volumes' },
            ]}
          />
        </div>
      </div>

      {/* Result line and bulk tools */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-[#777777] px-1">
        <span className="inline-flex items-center gap-2">
          <strong className="text-[#292929] tabular-nums">{filtered.length}</strong> of {books.length} books
          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F7F0DE] text-[#7a5c17] text-xs font-semibold hover:bg-[#efe3bd] transition-colors"
            >
              <X className="w-3 h-3" /> Clear filters
            </button>
          )}
        </span>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              setSelectedSlugs(
                filtered
                  .filter((b) => !b.is_indexed_in_qdrant)
                  .slice(0, 10)
                  .map((b) => b.slug)
              )
            }
            className="px-3 py-2 rounded-xl border border-[#E8E3D6] bg-white hover:border-[#C29D3D] text-xs font-semibold text-[#292929] transition-colors"
          >
            Select 10 not indexed
          </button>

          {selectedSlugs.length > 0 && (
            <>
              <div className="inline-flex items-center gap-1.5 bg-white border border-[#E8E3D6] rounded-xl px-2.5 py-1.5">
                <FolderInput className="w-3.5 h-3.5 text-[#C29D3D]" />
                <select
                  value={moveTargetCatId}
                  onChange={(e) => setMoveTargetCatId(e.target.value)}
                  className="text-xs font-medium text-[#292929] bg-transparent outline-none max-w-[160px]"
                  aria-label="Move to discipline"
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
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#292929] text-white text-xs font-semibold hover:bg-[#404040] disabled:opacity-50"
                >
                  {movingCategory && <Loader2 className="w-3 h-3 animate-spin" />}
                  Move
                </button>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSlugs([])}
                className="px-2 py-2 text-xs font-semibold text-[#777777] hover:text-[#292929]"
              >
                Clear ({selectedSlugs.length})
              </button>
              <button
                type="button"
                onClick={() => void handleCopyQdrantCmd()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#C29D3D] hover:bg-[#A77D24] text-white text-xs font-bold shadow-xs transition-colors"
              >
                {copiedCmd ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedCmd ? 'Copied' : `Copy index command (${selectedSlugs.length})`}
              </button>
            </>
          )}
        </div>
      </div>

      {qdrantCommand && (
        <div className="rounded-xl border border-[#C29D3D]/35 bg-[#FAF4E4]/70 px-3.5 py-2.5 flex items-center gap-2 text-[11px] font-mono text-[#292929] overflow-x-auto">
          <Terminal className="w-3.5 h-3.5 text-[#C29D3D] shrink-0" />
          <span className="whitespace-nowrap">{qdrantCommand}</span>
        </div>
      )}

      {filtered.length === 0 ? (
        <AdminEmptyState
          icon={Search}
          title="No books match"
          description="Try a different word, or clear the filters to see every book."
          action={
            <button
              type="button"
              onClick={clearFilters}
              className="px-4 py-2 rounded-xl bg-[#C29D3D] text-white text-xs font-semibold"
            >
              Clear filters
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {shown.map((book) => {
            const selected = selectedSlugs.includes(book.slug);
            return (
              <article
                key={book.id}
                className={`relative overflow-hidden rounded-2xl border bg-white p-4 ps-5 flex flex-col gap-3 transition-all duration-200 motion-reduce:transition-none hover:-translate-y-0.5 hover:shadow-md motion-reduce:hover:translate-y-0 ${
                  selected ? 'border-[#C29D3D] ring-2 ring-[#C29D3D]/25' : 'border-[#E8E3D6]'
                }`}
              >
                <span
                  aria-hidden
                  className={`absolute inset-y-0 start-0 w-1.5 ${stripe[book.publication_status] || 'bg-neutral-300'}`}
                />
                <div className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    checked={selected}
                    onChange={() => toggleSelectSlug(book.slug)}
                    aria-label={`Select ${book.title_ar}`}
                    className="mt-1.5 w-4 h-4 accent-[#C29D3D] rounded cursor-pointer shrink-0"
                  />
                  <div className="min-w-0 flex-1 text-right" dir="rtl">
                    <Link
                      href={`/library/books/${book.slug}`}
                      className="font-classical text-lg font-bold text-[#292929] hover:text-[#C29D3D] leading-snug block line-clamp-2"
                    >
                      {book.title_ar}
                    </Link>
                    {book.authorNames && book.authorNames.length > 0 && (
                      <p className="text-xs font-arabic text-[#777777] mt-1 truncate">
                        {book.authorNames.join('، ')}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <AdminStatusBadge status={book.publication_status} />
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border font-bold ${
                      book.is_indexed_in_qdrant
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-neutral-100 text-neutral-600 border-neutral-200'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        book.is_indexed_in_qdrant ? 'bg-emerald-500' : 'bg-neutral-400'
                      }`}
                    />
                    {book.is_indexed_in_qdrant ? 'Searchable' : 'Not indexed'}
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#F7F0DE] text-[#7a5c17] font-semibold">
                    <Layers className="w-3 h-3" />
                    {book.total_volumes} {book.total_volumes === 1 ? 'volume' : 'volumes'}
                  </span>
                </div>

                <p className="text-xs text-[#777777] truncate">
                  <span className="font-semibold text-[#292929]">{book.categoryName || 'No discipline'}</span>
                  {book.madhhab ? ` · ${book.madhhab}` : ''}
                </p>

                <div className="flex items-center gap-2 pt-3 mt-auto border-t border-[#E8E3D6]">
                  <Link
                    href={`/read/${book.slug}/1`}
                    className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl border border-[#E8E3D6] hover:border-[#C29D3D] text-xs font-semibold text-[#292929] transition-colors"
                  >
                    <Eye className="w-3.5 h-3.5 text-[#967323]" /> Read
                  </Link>
                  <form action={toggleStatusAction} className="ms-auto">
                    <input type="hidden" name="book_id" value={book.id} />
                    <input
                      type="hidden"
                      name="next_status"
                      value={book.publication_status === 'published' ? 'draft' : 'published'}
                    />
                    <button
                      type="submit"
                      className={`h-9 px-4 rounded-xl text-xs font-semibold transition-colors ${
                        book.publication_status === 'published'
                          ? 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
                          : 'bg-[#C29D3D] text-white hover:bg-[#967323]'
                      }`}
                    >
                      {book.publication_status === 'published' ? 'Unpublish' : 'Publish'}
                    </button>
                  </form>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {filtered.length > visible && (
        <div className="flex justify-center pt-1">
          <button
            type="button"
            onClick={() => setVisible((v) => v + 48)}
            className="px-6 h-11 rounded-xl border border-[#E8E3D6] bg-white hover:border-[#C29D3D] text-sm font-semibold text-[#292929] transition-colors"
          >
            Show more ({filtered.length - visible} left)
          </button>
        </div>
      )}
    </div>
  );
}
