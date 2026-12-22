'use client';

import React, { useCallback, useMemo, useState } from 'react';
import {
  BookOpen,
  BookUp,
  Flag,
  Layers,
  Loader2,
  MessageSquare,
  Search,
  ShieldCheck,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  UserPlus,
  UserRoundCog,
  type LucideIcon,
} from 'lucide-react';
import { AdminEmptyState } from '@/components/admin/AdminPrimitives';
import type { ActivityEvent, ActivityPage } from '@/lib/admin/activity';

type Cat = 'all' | 'admin' | 'user' | 'library';

const CATS: { key: Cat; label: string }[] = [
  { key: 'all', label: 'Everything' },
  { key: 'admin', label: 'Admin changes' },
  { key: 'user', label: 'Readers' },
  { key: 'library', label: 'Imports' },
];

const TONE: Record<ActivityEvent['category'], string> = {
  admin: 'bg-[#F7F0DE] text-[#967323]',
  user: 'bg-emerald-50 text-emerald-700',
  library: 'bg-blue-50 text-blue-700',
};

function iconFor(kind: string): LucideIcon {
  if (kind.startsWith('BOOK_STATUS') || kind === 'BOOKS_MOVED_CATEGORY') return BookUp;
  if (kind.startsWith('CATEGOR')) return Layers;
  if (kind.startsWith('USER_ACTIVATED') || kind.startsWith('USER_DEACTIVATED')) return UserRoundCog;
  if (kind === 'USER_JOINED') return UserPlus;
  if (kind.includes('TEXT_REPORT')) return Flag;
  if (kind === 'AI_RATED_DOWN') return ThumbsDown;
  if (kind === 'AI_RATED_UP') return ThumbsUp;
  if (kind.startsWith('FEEDBACK')) return ThumbsDown;
  if (kind === 'AI_RESEARCH_CHAT') return MessageSquare;
  if (kind === 'SEARCHED') return Search;
  if (kind.startsWith('IMPORT')) return BookOpen;
  return Sparkles;
}

function dayLabel(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const y = new Date();
  y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === y.toDateString()) return 'Yesterday';
  return d.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
}

export function AdminAuditLogsClient({ initial }: { initial: ActivityPage }) {
  const [events, setEvents] = useState<ActivityEvent[]>(initial.events);
  const [next, setNext] = useState<string | null>(initial.nextBefore);
  const [category, setCategory] = useState<Cat>('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [searches, setSearches] = useState(false);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (opts: { cat: Cat; from: string; to: string; searches: boolean; before?: string | null }, append: boolean) => {
      setLoading(true);
      setError(null);
      const params = new URLSearchParams();
      if (opts.cat !== 'all') params.set('category', opts.cat);
      if (opts.from) params.set('from', opts.from);
      if (opts.to) params.set('to', opts.to);
      if (opts.searches) params.set('searches', '1');
      if (opts.before) params.set('before', opts.before);
      try {
        const res = await fetch(`/api/v1/admin/activity?${params}`, { cache: 'no-store' });
        if (!res.ok) throw new Error('Could not load the log.');
        const page = (await res.json()) as ActivityPage;
        setEvents((prev) => (append ? [...prev, ...page.events] : page.events));
        setNext(page.nextBefore);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not load the log.');
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const refilter = (patch: Partial<{ cat: Cat; from: string; to: string; searches: boolean }>) => {
    const f = { cat: category, from, to, searches, ...patch };
    if (patch.cat !== undefined) setCategory(patch.cat);
    if (patch.from !== undefined) setFrom(patch.from);
    if (patch.to !== undefined) setTo(patch.to);
    if (patch.searches !== undefined) setSearches(patch.searches);
    void load(f, false);
  };

  const visible = useMemo(() => {
    const q = text.trim().toLowerCase();
    if (!q) return events;
    return events.filter((e) => `${e.title} ${e.detail} ${e.actor}`.toLowerCase().includes(q));
  }, [events, text]);

  const groups = useMemo(() => {
    const out: { label: string; items: ActivityEvent[] }[] = [];
    for (const ev of visible) {
      const label = dayLabel(ev.created_at);
      const last = out[out.length - 1];
      if (last && last.label === label) last.items.push(ev);
      else out.push({ label, items: [ev] });
    }
    return out;
  }, [visible]);

  const tall = 'h-12 rounded-xl border border-[#E8E3D6] bg-white px-4 text-sm text-[#292929] focus:outline-none focus:border-[#C29D3D] focus:ring-2 focus:ring-[#C29D3D]/20';

  return (
    <div className="space-y-4">
      <div className="space-y-3">
        <div className="relative">
          <Search className="w-5 h-5 text-[#777777] absolute start-4 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Search the loaded entries"
            className={`${tall} w-full ps-12`}
          />
        </div>
        <div className="flex flex-wrap gap-2">
          {CATS.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => refilter({ cat: c.key })}
              className={`h-10 px-4 rounded-xl border text-sm font-semibold transition-all duration-200 ${
                category === c.key
                  ? 'bg-[#292929] text-white border-[#292929]'
                  : 'bg-white text-[#555555] border-[#E8E3D6] hover:border-[#C29D3D]'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#777777]">
          <label className="inline-flex items-center gap-2">
            From
            <input type="date" value={from} onChange={(e) => refilter({ from: e.target.value })} className={`${tall} h-10 text-xs`} />
          </label>
          <label className="inline-flex items-center gap-2">
            To
            <input type="date" value={to} onChange={(e) => refilter({ to: e.target.value })} className={`${tall} h-10 text-xs`} />
          </label>
          {(from || to) && (
            <button type="button" onClick={() => refilter({ from: '', to: '' })} className="font-semibold text-[#967323] hover:underline">
              Clear dates
            </button>
          )}
          <label className="inline-flex items-center gap-2 ms-auto cursor-pointer">
            <input
              type="checkbox"
              checked={searches}
              onChange={(e) => refilter({ searches: e.target.checked })}
              className="w-4 h-4 accent-[#C29D3D]"
            />
            Include reader searches
          </label>
        </div>
      </div>

      {groups.length === 0 && !loading ? (
        <AdminEmptyState
          icon={ShieldCheck}
          title="Nothing here yet"
          description="Changes and reader activity show up as they happen. Try a wider date range or another filter."
        />
      ) : (
        <div className="space-y-5">
          {groups.map((g) => (
            <section key={g.label}>
              <h2 className="text-xs font-bold text-[#777777] mb-2 px-1">{g.label}</h2>
              <ul className="rounded-2xl border border-[#E8E3D6] bg-white divide-y divide-[#E8E3D6] overflow-hidden">
                {g.items.map((ev) => {
                  const Icon = iconFor(ev.kind);
                  return (
                    <li key={ev.id} className="flex items-start gap-3 px-4 py-3 hover:bg-[#FCFBF7] transition-colors">
                      <span className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${TONE[ev.category]}`}>
                        <Icon className="w-4 h-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-[#292929]">{ev.title}</p>
                        {ev.detail && (
                          <p dir="auto" className="text-xs text-[#555555] mt-0.5 break-words">
                            {ev.detail}
                          </p>
                        )}
                        <p className="text-[11px] text-[#777777] mt-1">{ev.actor}</p>
                      </div>
                      <time className="text-[11px] text-[#777777] whitespace-nowrap shrink-0 pt-0.5" dateTime={ev.created_at}>
                        {new Date(ev.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </time>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}

      {error && <p className="text-xs text-red-600 text-center">{error}</p>}

      {next && (
        <div className="flex justify-center">
          <button
            type="button"
            disabled={loading}
            onClick={() => void load({ cat: category, from, to, searches, before: next }, true)}
            className="inline-flex items-center gap-2 h-11 px-6 rounded-xl border border-[#E8E3D6] bg-white hover:border-[#C29D3D] text-sm font-semibold text-[#292929] disabled:opacity-60 transition-colors"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            Load older entries
          </button>
        </div>
      )}
      {!next && events.length > 0 && (
        <p className="text-center text-[11px] text-[#777777]">That is everything recorded.</p>
      )}
    </div>
  );
}
