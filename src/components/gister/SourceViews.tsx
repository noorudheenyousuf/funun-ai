'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle, BookOpen, ExternalLink, FileAudio, FileText, Globe, Image as ImageIcon, Loader2, MoreVertical,
  Pencil, Play, Podcast, Presentation, RefreshCw, Trash2, Youtube,
} from 'lucide-react';
import { NotebookSheet } from '@/components/gister/NotebookSheet';
import { unitLabel, type NotebookUpload, type UploadKind } from '@/lib/notebooks/sourceTypes';

const BADGES: Partial<Record<UploadKind, [string, string]>> = {
  pdf: ['PDF', 'text-red-600 border-red-500/60 dark:text-red-400'],
  docx: ['DOC', 'text-blue-600 border-blue-500/60 dark:text-blue-400'],
  epub: ['EPUB', 'text-violet-600 border-violet-500/60 dark:text-violet-400'],
  mobi: ['MOBI', 'text-violet-600 border-violet-500/60 dark:text-violet-400'],
  md: ['MD', 'text-teal-600 border-teal-500/60 dark:text-teal-400'],
};

export function SourceIcon({ kind }: { kind: UploadKind | 'book' }) {
  const badge = kind !== 'book' ? BADGES[kind] : undefined;
  if (badge) {
    return (
      <span className={`w-7 h-6 rounded-md border-2 flex items-center justify-center text-[8px] font-extrabold shrink-0 ${badge[1]}`}>
        {badge[0]}
      </span>
    );
  }
  const [Icon, color] = (
    {
      book: [BookOpen, 'text-primary'],
      pptx: [Presentation, 'text-orange-600'],
      image: [ImageIcon, 'text-emerald-600'],
      audio: [FileAudio, 'text-pink-600'],
      web: [Globe, 'text-sky-600'],
      youtube: [Youtube, 'text-red-600'],
      podcast: [Podcast, 'text-purple-600'],
    } as Record<string, [typeof FileText, string]>
  )[kind] || [FileText, 'text-muted-foreground'];
  return (
    <span className="w-7 flex items-center justify-center shrink-0">
      <Icon className={`w-5 h-5 ${color}`} />
    </span>
  );
}

function statusLine(s: NotebookUpload, uploading: boolean, stalled: boolean): string {
  if (uploading) return 'Uploading…';
  if (s.status === 'failed' || s.status === 'paused') return s.error || 'Could not be read.';
  if (s.status === 'pending' || s.status === 'processing') {
    return stalled ? 'Stopped. Tap to continue.' : s.progress > 0 ? `Reading… ${s.progress}%` : 'Reading…';
  }
  return unitLabel(s.kind, s.unit_count);
}

export function UploadRow({
  source,
  uploading,
  stalled,
  onOpen,
  onMenu,
}: {
  source: NotebookUpload;
  uploading: boolean;
  stalled: boolean;
  onOpen: () => void;
  onMenu: () => void;
}) {
  const busy = uploading || ((source.status === 'pending' || source.status === 'processing') && !stalled);
  const line = statusLine(source, uploading, stalled);
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={source.status === 'ready' ? onOpen : onMenu}
        className="flex-1 min-w-0 flex items-center gap-3 px-2 py-3 lg:py-2 rounded-xl hover:bg-muted text-start"
      >
        {busy ? (
          <span className="w-7 flex justify-center shrink-0">
            <Loader2 className="w-5 h-5 animate-spin text-primary" />
          </span>
        ) : (
          <SourceIcon kind={source.kind} />
        )}
        <span className="min-w-0 flex-1">
          <span dir="auto" className="block truncate text-[15px] lg:text-xs text-foreground font-arabic">{source.title}</span>
          {line && (
            <span
              className={`block text-xs lg:text-[11px] line-clamp-2 ${
                source.status === 'failed' || source.status === 'paused' ? 'text-red-600 dark:text-red-400' : 'text-muted-foreground'
              }`}
            >
              {line}
            </span>
          )}
        </span>
        {source.warning && source.status === 'ready' && (
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" aria-label={source.warning} />
        )}
      </button>
      <button type="button" onClick={onMenu} aria-label={`Options for ${source.title}`} className="w-10 h-10 lg:w-8 lg:h-8 rounded-full flex items-center justify-center text-muted-foreground hover:bg-muted shrink-0">
        <MoreVertical className="w-4 h-4" />
      </button>
    </div>
  );
}

export const menuItemClass =
  'w-full flex items-center gap-3 px-3 py-3 rounded-xl text-sm font-medium hover:bg-muted text-start disabled:opacity-45';

export function SourceMenuSheet({
  source,
  stalled,
  onClose,
  onOpen,
  onRename,
  onRemove,
  onResume,
}: {
  source: NotebookUpload;
  stalled: boolean;
  onClose: () => void;
  onOpen: () => void;
  onRename: (title: string) => Promise<void>;
  onRemove: () => Promise<void>;
  onResume: () => void;
}) {
  const [mode, setMode] = useState<'menu' | 'rename' | 'remove'>('menu');
  const [title, setTitle] = useState(source.title);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (job: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await job();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
      setBusy(false);
    }
  };
  const canResume = source.status === 'paused' || (stalled && source.status !== 'ready' && source.status !== 'failed');

  return (
    <NotebookSheet title={source.title} onClose={onClose}>
      {(source.error || source.warning) && (
        <p className="mb-2 rounded-xl bg-muted px-3 py-2.5 text-xs text-foreground">{source.error || source.warning}</p>
      )}
      {error && <p className="mb-2 text-xs text-red-600 dark:text-red-400">{error}</p>}
      {mode === 'menu' && (
        <div>
          {canResume && (
            <button type="button" className={menuItemClass} onClick={() => { onResume(); onClose(); }}>
              <RefreshCw className="w-5 h-5 text-primary" /> Continue reading this source
            </button>
          )}
          <button type="button" className={menuItemClass} disabled={source.status !== 'ready'} onClick={onOpen}>
            <FileText className="w-5 h-5 text-primary" /> View text
          </button>
          {source.source_url && (
            <a href={source.source_url} target="_blank" rel="noopener noreferrer" className={menuItemClass}>
              <ExternalLink className="w-5 h-5 text-primary" /> Open original link
            </a>
          )}
          <button type="button" className={menuItemClass} onClick={() => setMode('rename')}>
            <Pencil className="w-5 h-5 text-primary" /> Rename
          </button>
          <button type="button" className={`${menuItemClass} text-red-600 dark:text-red-400`} onClick={() => setMode('remove')}>
            <Trash2 className="w-5 h-5" /> Remove source
          </button>
        </div>
      )}
      {mode === 'rename' && (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void run(() => onRename(title)); }}>
          <input autoFocus dir="auto" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} aria-label="Name" className="w-full rounded-xl border border-border bg-surface px-3 py-3 text-base" />
          <button type="submit" disabled={busy || !title.trim()} className="w-full rounded-xl bg-primary text-primary-foreground py-3 text-sm font-bold disabled:opacity-50">Save</button>
        </form>
      )}
      {mode === 'remove' && (
        <div className="space-y-3">
          <p className="text-sm">Remove this source and its text from the notebook? This cannot be undone.</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setMode('menu')} className="rounded-xl border border-border py-3 text-sm font-semibold">Cancel</button>
            <button type="button" disabled={busy} onClick={() => void run(onRemove)} className="rounded-xl bg-red-600 text-white py-3 text-sm font-bold disabled:opacity-50">Remove</button>
          </div>
        </div>
      )}
    </NotebookSheet>
  );
}

interface PreviewChunk {
  chunk_index: number;
  locator_label: string;
  content: string;
}

export interface PreviewTarget {
  notebookId: string;
  sourceId: string;
  title: string;
  /** Set when opened from a citation: this passage comes first and is highlighted */
  chunkIndex?: number;
  url?: string;
}

export function SourcePreviewSheet({ target, onClose }: { target: PreviewTarget; onClose: () => void }) {
  const [chunks, setChunks] = useState<PreviewChunk[]>([]);
  const [next, setNext] = useState<number | null>(target.chunkIndex ?? 0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = async (from: number) => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/v1/notebooks/${target.notebookId}/sources/${target.sourceId}?from=${from}`);
      const d = await res.json();
      if (!res.ok) throw new Error(d.error);
      setChunks((prev) => [...prev.filter((c) => c.chunk_index < from), ...d.chunks]);
      setNext(d.next);
    } catch (err) {
      setError((err instanceof Error && err.message) || 'Could not load the text.');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    void load(target.chunkIndex ?? 0);
    // The sheet is remounted for every target
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <NotebookSheet title={target.title} onClose={onClose} tall>
      {target.url && (
        <a href={target.url} target="_blank" rel="noopener noreferrer" className="mb-3 inline-flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-xs font-semibold">
          <Play className="w-3.5 h-3.5 text-red-600" /> Play from here
        </a>
      )}
      <div className="space-y-3">
        {chunks.map((c) => (
          <div key={c.chunk_index} className={`rounded-xl px-3 py-2.5 ${c.chunk_index === target.chunkIndex ? 'bg-primary-soft border border-primary' : ''}`}>
            <p className="text-[11px] font-semibold text-primary-strong">{c.locator_label}</p>
            <p dir="auto" className="whitespace-pre-line text-[15px] leading-8 font-arabic">{c.content}</p>
          </div>
        ))}
      </div>
      {error && <p className="py-3 text-sm text-red-600 dark:text-red-400">{error}</p>}
      {loading && <Loader2 className="w-5 h-5 animate-spin text-primary mx-auto my-4" />}
      {!loading && next !== null && (
        <button type="button" onClick={() => void load(next)} className="my-3 w-full rounded-xl border border-border py-2.5 text-xs font-semibold">
          {error ? 'Try again' : 'Load more'}
        </button>
      )}
    </NotebookSheet>
  );
}
