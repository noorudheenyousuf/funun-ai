'use client';

import React, { useMemo, useState } from 'react';
import { UsersRound, Search } from 'lucide-react';
import { AdminEmptyState } from '@/components/admin/AdminPrimitives';
import type { AuthorRecord } from '@/types/database';

export interface AdminAuthorRow extends AuthorRecord {
  bookCount: number;
}

export function AdminAuthorsClient({ authors }: { authors: AdminAuthorRow[] }) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return authors;
    return authors.filter(
      (a) =>
        a.name_ar.toLowerCase().includes(q) ||
        (a.name_en || '').toLowerCase().includes(q) ||
        (a.madhhab || '').toLowerCase().includes(q)
    );
  }, [authors, query]);

  if (authors.length === 0) {
    return (
      <AdminEmptyState
        icon={UsersRound}
        title="No Authors Imported Yet"
        description="Authors from Shamela master.db are automatically deduplicated and populated here during import."
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#777777] absolute start-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search scholar by Arabic/English name or madhhab..."
            className="w-full rounded-xl border border-[#E8E3D6] dark:border-border bg-white dark:bg-surface ps-9 pe-3 py-2 text-xs text-[#292929] dark:text-foreground focus:outline-none focus:border-[#C29D3D]"
          />
        </div>
        <span className="text-xs text-[#777777]">
          Showing <strong className="text-[#292929] dark:text-foreground">{filtered.length}</strong> of {authors.length} authors
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map((a) => (
          <div
            key={a.id}
            className="rounded-2xl border border-[#E8E3D6] dark:border-border bg-white dark:bg-surface p-4 space-y-2 hover:border-[#C29D3D] transition-colors shadow-2xs"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#C29D3D]/12 text-[#967323] dark:text-[#E9D49A] text-[10px] font-bold shrink-0">
                {a.bookCount} {a.bookCount === 1 ? 'Book' : 'Books'}
              </span>
              <h3
                dir="rtl"
                lang="ar"
                className="font-classical text-lg font-bold text-[#292929] dark:text-foreground text-right"
              >
                {a.name_ar}
              </h3>
            </div>
            {a.name_en && (
              <p className="text-xs font-medium text-[#292929] dark:text-foreground truncate">
                {a.name_en}
              </p>
            )}
            <p className="text-[11px] text-[#777777] dark:text-muted-foreground">
              {a.madhhab || 'Unspecified'}
              {a.death_year_hijri ? ` • ت ${a.death_year_hijri} هـ` : ''}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
