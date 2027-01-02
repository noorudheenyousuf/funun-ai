'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Loader2, NotebookPen, Plus } from 'lucide-react';
import { GoldGlassDropdown } from '@/components/ui/GoldGlassDropdown';
import { PAGE_WIDTH, PageBand } from '@/components/ui/PageBand';

export const bandChipClass =
  'text-xs font-semibold px-3 py-2 rounded-xl border border-[#FFFFFF]/40 bg-[#FFFFFF]/15 text-[#FFFFFF] whitespace-nowrap transition-colors';

type View = 'xl' | 'medium' | 'small' | 'list';

const VIEWS: Array<{ value: View; label: string }> = [
  { value: 'xl', label: 'Extra large icons' },
  { value: 'medium', label: 'Medium icons' },
  { value: 'small', label: 'Small icons' },
  { value: 'list', label: 'List' },
];

const VIEW_KEY = 'funun_notebook_view';

/** Class names are written out in full so Tailwind can see them. */
const LAYOUT: Record<View, { grid: string; card: string; icon: string; glyph: string; title: string }> = {
  xl: {
    grid: 'grid gap-4 grid-cols-[repeat(auto-fill,minmax(min(100%,280px),1fr))]',
    card: 'flex-col items-center text-center p-5 min-h-[220px] justify-center gap-3',
    icon: 'w-24 h-24 rounded-3xl',
    glyph: 'w-12 h-12',
    title: 'text-lg line-clamp-2',
  },
  medium: {
    grid: 'grid gap-3 grid-cols-[repeat(auto-fill,minmax(150px,1fr))]',
    card: 'flex-col items-center text-center p-4 min-h-[160px] justify-center gap-2.5',
    icon: 'w-14 h-14 rounded-2xl',
    glyph: 'w-7 h-7',
    title: 'text-sm line-clamp-2',
  },
  small: {
    grid: 'grid gap-2 grid-cols-[repeat(auto-fill,minmax(100px,1fr))]',
    card: 'flex-col items-center text-center p-2.5 gap-1.5',
    icon: 'w-9 h-9 rounded-xl',
    glyph: 'w-4 h-4',
    title: 'text-xs line-clamp-2',
  },
  list: {
    grid: 'flex flex-col gap-2',
    card: 'flex-row items-center text-start px-4 py-3 gap-3',
    icon: 'w-10 h-10 rounded-xl',
    glyph: 'w-5 h-5',
    title: 'text-sm line-clamp-1',
  },
};

interface HomeNotebook {
  id: string;
  title: string;
  bookIds: string[];
  updated_at?: string;
}

function details(nb: HomeNotebook): string {
  const books = nb.bookIds?.length ? `${nb.bookIds.length} ${nb.bookIds.length === 1 ? 'book' : 'books'}` : '';
  const date = nb.updated_at
    ? new Date(nb.updated_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
    : '';
  return [books, date].filter(Boolean).join(' • ');
}

/** The first screen of the notebook: every saved notebook, as icons or a list. */
export function NotebookHome({
  notebooks,
  loading,
  subtitle,
  usageLabel,
  error,
  onOpen,
  onNew,
}: {
  notebooks: HomeNotebook[];
  loading: boolean;
  subtitle: string;
  usageLabel: string | null;
  error: string | null;
  onOpen: (id: string) => void;
  onNew: () => void;
}) {
  const [view, setView] = useState<View>('medium');

  useEffect(() => {
    try {
      const saved = localStorage.getItem(VIEW_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read once, after the server render
      if (VIEWS.some((v) => v.value === saved)) setView(saved as View);
    } catch {
      // Storage can be blocked; the default view is fine
    }
  }, []);

  const chooseView = (next: View) => {
    setView(next);
    try {
      localStorage.setItem(VIEW_KEY, next);
    } catch {
      // Not remembered next time
    }
  };

  const layout = LAYOUT[view];
  const card = `flex w-full min-w-0 rounded-2xl border border-border bg-surface hover:border-primary/60 hover:bg-primary/5 transition-colors ${layout.card}`;
  const icon = `shrink-0 flex items-center justify-center ${layout.icon}`;

  return (
    <div className="pb-8">
      <PageBand
        title="Funoon Notebook"
        subtitle={subtitle}
        actions={
          <>
            {usageLabel && <span className={bandChipClass}>{usageLabel}</span>}
            <Link href="/" className={`${bandChipClass} hover:bg-[#FFFFFF]/30`}>
              Free Fast Search
            </Link>
          </>
        }
      />

      <div className={PAGE_WIDTH}>
        <div className="relative z-10 -mt-7 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-surface px-4 py-2.5 shadow-xs">
          <h2 className="text-sm font-bold text-foreground">My notebooks ({notebooks.length})</h2>
          <GoldGlassDropdown
            variant="popover"
            menuAlign="end"
            ariaLabel="View"
            options={VIEWS}
            value={view}
            onChange={chooseView}
            className="w-44"
            buttonClassName="h-10"
          />
        </div>

        {error && (
          <p role="alert" className="mt-3 rounded-xl bg-red-500/10 px-3 py-2.5 text-xs text-red-700 dark:text-red-300">
            {error}
          </p>
        )}

        {loading ? (
          <div className="py-16 flex justify-center" role="status" aria-label="Loading notebooks">
            <Loader2 className="w-6 h-6 animate-spin text-primary" />
          </div>
        ) : (
          <div className={`mt-4 ${layout.grid}`}>
            <button type="button" onClick={onNew} className={`${card} border-dashed border-primary/50`}>
              <span className={`${icon} bg-primary text-primary-foreground`}>
                <Plus className={layout.glyph} />
              </span>
              <span className={`font-bold text-primary-strong ${layout.title}`}>New notebook</span>
            </button>
            {notebooks.map((nb) => (
              <button key={nb.id} type="button" onClick={() => onOpen(nb.id)} title={nb.title} className={card}>
                <span className={`${icon} bg-primary/15 text-primary`}>
                  <NotebookPen className={layout.glyph} />
                </span>
                <span className="min-w-0 max-w-full flex-none">
                  <span className={`block font-semibold font-arabic text-foreground break-words ${layout.title}`}>
                    <bdi>{nb.title}</bdi>
                  </span>
                  {view !== 'small' && <span className="block text-[11px] text-muted-foreground mt-0.5">{details(nb)}</span>}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
