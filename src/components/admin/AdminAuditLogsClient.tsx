'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ListFilter, Loader2 } from 'lucide-react';
import { AdminSheet } from '@/components/admin/AdminSheet';
import { normalizeArabicForSearch } from '@/lib/arabic/normalize';
import type { ActivityEvent, ActivityPage } from '@/lib/admin/activity';

export interface ActivityPerson {
  id: string;
  name: string;
  code: string;
}

type Cat = 'all' | 'admin' | 'user' | 'library';
type Filters = { user: string; from: string; to: string; searches: boolean };

const TABS: { key: Cat; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'admin', label: 'Admin' },
  { key: 'user', label: 'Readers' },
  { key: 'library', label: 'Imports' },
];
const NO_FILTERS: Filters = { user: '', from: '', to: '', searches: false };

/** Short action names for the second line of a row; anything else uses the event's own sentence. */
const ACT: Record<string, string> = {
  AI_RESEARCH_CHAT: 'AI chat',
  SEARCHED: 'Search',
  BOOK_STATUS_PUBLISHED: 'Published',
  BOOK_STATUS_DRAFT: 'Unpublished',
  BOOK_STATUS_ARCHIVED: 'Archived',
  DISPLAY_SETTING_CHANGED: 'Setting changed',
  UPDATE_DISPLAY_SETTINGS: 'Setting changed',
  ADDED_BOOKMARK: 'Bookmark',
  CREATED_NOTE: 'Note',
  ADDED_HIGHLIGHT: 'Highlight',
  FAVORITED_BOOK: 'Favourite',
  TEXT_REPORT_FILED: 'Text error reported',
  AI_RATED_UP: 'AI answer rated helpful',
  AI_RATED_DOWN: 'AI answer rated not helpful',
};

const norm = (s: string) => normalizeArabicForSearch(s.toLowerCase());
const pad = (n: number) => String(n).padStart(2, '0');
const hourOf = (e: ActivityEvent) => new Date(e.created_at).getHours();
const timeOf = (e: ActivityEvent) => {
  const d = new Date(e.created_at);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const mainText = (e: ActivityEvent) => e.subject || e.detail || e.title;
/** "Name (FN-10001)" -> "Name" */
const shortName = (actor: string) => actor.replace(/\s*\([^)]*\)$/, '');
/** True when the first letter is Arabic, so the line reads right to left */
const isArabic = (s: string) => /^[^A-Za-z\u0D00-\u0D7F\u0600-\u06FF]*[\u0600-\u06FF]/.test(s);

function dayLabel(iso: string): string {
  const d = new Date(iso);
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (dayKey(d) === dayKey(new Date())) return 'Today';
  if (dayKey(d) === dayKey(yesterday)) return 'Yesterday';
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

function secondLine(e: ActivityEvent): string {
  if (e.kind === 'USER_JOINED') return e.title;
  const act = ACT[e.kind] ?? (mainText(e) === e.title ? '' : e.title);
  return `${act ? `${act} by` : 'By'} ${shortName(e.actor)}`;
}

/** Green dot = reader, gold square = books, disciplines and imports, grey diamond = other admin work */
function markClass(e: ActivityEvent): string {
  if (e.category === 'user') return 'rounded-full bg-[#2f8a62]';
  if (e.category === 'library' || /^(BOOK|CATEGOR)/.test(e.kind)) return 'rounded-[2px] bg-[#C29D3D]';
  return 'rounded-[1px] rotate-45 bg-[#777777]';
}

/** Repeats of the same thing in a row become one line with a count */
function collapse(items: ActivityEvent[]): ActivityEvent[][] {
  const key = (e: ActivityEvent) => `${e.kind}|${e.actor}|${norm(e.title)}|${norm(e.detail)}`;
  const rows: ActivityEvent[][] = [];
  for (const e of items) {
    const last = rows[rows.length - 1];
    if (last && key(last[0]) === key(e)) last.push(e);
    else rows.push([e]);
  }
  return rows;
}

const field =
  'block w-full min-w-0 h-11 mt-1 rounded-xl border border-[#E8E3D6] bg-white px-3 text-sm text-[#292929] focus:outline-none focus:border-[#C29D3D] focus:ring-2 focus:ring-[#C29D3D]/20';
const sheetButton = 'flex-1 h-11 rounded-xl border text-sm font-semibold transition-colors';

export function AdminAuditLogsClient({ initial, people }: { initial: ActivityPage; people: ActivityPerson[] }) {
  const [events, setEvents] = useState<ActivityEvent[]>(initial.events);
  const [next, setNext] = useState<string | null>(initial.nextBefore);
  const [tab, setTab] = useState<Cat>('all');
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [draft, setDraft] = useState<Filters>(NO_FILTERS);
  const [text, setText] = useState('');
  const [hour, setHour] = useState<{ day: string; h: number } | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [detail, setDetail] = useState<ActivityEvent[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const request = useRef(0);

  // Days and hours are the viewer's own; the server runs in another timezone, so draw them in the browser only.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const load = useCallback(async (cat: Cat, f: Filters, before?: string) => {
    const id = ++request.current;
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    if (cat !== 'all') params.set('category', cat);
    if (f.user) params.set('user', f.user);
    if (f.from) params.set('from', f.from);
    if (f.to) params.set('to', f.to);
    if (f.from || f.to) params.set('tz', String(new Date(`${f.from || f.to}T00:00:00`).getTimezoneOffset()));
    if (f.searches) params.set('searches', '1');
    if (before) params.set('before', before);
    try {
      const res = await fetch(`/api/v1/admin/activity?${params}`, { cache: 'no-store' });
      if (!res.ok) throw new Error();
      const page = (await res.json()) as ActivityPage;
      if (id !== request.current) return;
      setEvents((prev) => (before ? [...prev, ...page.events] : page.events));
      setNext(page.nextBefore);
    } catch {
      if (id !== request.current) return;
      // Never leave the previous tab's entries under the new tab or filter
      if (!before) {
        setEvents([]);
        setNext(null);
      }
      setError('Could not load the log.');
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, []);

  const pickTab = (cat: Cat) => {
    setTab(cat);
    setHour(null);
    void load(cat, filters);
  };
  const applyFilters = (f: Filters) => {
    setFilters(f);
    setHour(null);
    setFilterOpen(false);
    void load(tab, f);
  };
  const closeFilters = useCallback(() => setFilterOpen(false), []);
  const closeDetail = useCallback(() => setDetailOpen(false), []);

  const activeFilters = [filters.user, filters.from, filters.to, filters.searches].filter(Boolean).length;

  const days = useMemo(() => {
    const q = norm(text.trim());
    const out: { key: string; items: ActivityEvent[] }[] = [];
    for (const e of events) {
      if (q && !norm(`${e.title} ${e.detail} ${e.subject ?? ''} ${secondLine(e)} ${e.actor}`).includes(q)) continue;
      const key = dayKey(new Date(e.created_at));
      const last = out[out.length - 1];
      if (last?.key === key) last.items.push(e);
      else out.push({ key, items: [e] });
    }
    return out;
  }, [events, text]);

  // The oldest loaded day may have more entries on the server
  const partialDay = next && events.length ? dayKey(new Date(events[events.length - 1].created_at)) : null;
  const shown = detail?.[0];

  return (
    <div className="max-w-2xl lg:max-w-none mx-auto">
      <div className="adm-headbar sticky z-20 top-[calc(3.5rem+env(safe-area-inset-top))] sm:top-[calc(4rem+env(safe-area-inset-top))] -mx-4 -mt-4 sm:-mt-6 lg:-mt-8 px-4 lg:-mx-8 lg:px-8 pt-3 lg:pt-5 bg-[#FCFBF7] border-b border-[#E8E3D6]">
        <div className="lg:flex lg:items-center lg:justify-between lg:gap-6">
        <h1 className="text-xl lg:text-2xl font-bold text-[#292929] mb-2 lg:mb-0">Activity log</h1>
        <div className="flex gap-2 lg:w-[26rem]">
          <input
            type="search"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setHour(null);
            }}
            placeholder="Search entries"
            aria-label="Search entries"
            className="flex-1 min-w-0 h-11 rounded-xl border border-[#E8E3D6] bg-white px-3 text-sm text-[#292929] focus:outline-none focus:border-[#C29D3D] focus:ring-2 focus:ring-[#C29D3D]/20"
          />
          <button
            type="button"
            onClick={() => {
              setDraft(filters);
              setFilterOpen(true);
            }}
            aria-label={activeFilters ? `Filters, ${activeFilters} active` : 'Filters'}
            className="relative w-11 h-11 shrink-0 rounded-xl border border-[#E8E3D6] bg-white hover:border-[#C29D3D] flex items-center justify-center text-[#292929] transition-colors"
          >
            <ListFilter className="w-5 h-5" />
            {activeFilters > 0 && (
              <span className="absolute -top-1.5 -end-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#292929] text-white text-[11px] leading-[18px] text-center">
                {activeFilters}
              </span>
            )}
          </button>
        </div>
        </div>
        <div className="grid grid-cols-4 lg:w-[26rem] mt-1.5">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              aria-pressed={tab === t.key}
              onClick={() => pickTab(t.key)}
              className={`py-2.5 text-[13px] border-b-[3px] transition-colors ${
                tab === t.key ? 'border-[#C29D3D] text-[#292929] font-bold' : 'border-transparent text-[#777777]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {!mounted ? (
        <div className="py-12 flex justify-center">
          <Loader2 className="w-5 h-5 animate-spin text-[#C29D3D]" />
        </div>
      ) : (
        <div aria-busy={loading} className={`transition-opacity ${loading ? 'opacity-50' : ''}`}>
          {days.map(({ key, items }) => {
            const perHour = Array<number>(24).fill(0);
            items.forEach((e) => perHour[hourOf(e)]++);
            const max = Math.max(...perHour);
            const sel = hour?.day === key ? hour.h : null;
            const rows = collapse(sel === null ? items : items.filter((e) => hourOf(e) === sel));
            return (
              <section key={key}>
                <div className="pt-3.5 pb-1">
                  <h2 className="flex justify-between items-baseline gap-3 text-[15px] font-bold text-[#292929]">
                    {dayLabel(items[0].created_at)}
                    <span className="text-xs font-normal text-[#777777] text-end">
                      {sel === null
                        ? `${items.length}${key === partialDay ? '+' : ''} ${items.length === 1 && key !== partialDay ? 'entry' : 'entries'}`
                        : `Showing ${pad(sel)}:00 hour. Select the bar again for all`}
                    </span>
                  </h2>
                  <div className="grid grid-cols-[repeat(24,minmax(0,1fr))] gap-0.5 h-[34px] mt-2">
                    {perHour.map((n, h) => (
                      <button
                        key={h}
                        type="button"
                        disabled={!n}
                        aria-pressed={sel === h}
                        aria-label={`${pad(h)}:00, ${n} ${n === 1 ? 'entry' : 'entries'}`}
                        onClick={() => setHour(sel === h ? null : { day: key, h })}
                        className={`flex items-end h-[34px] rounded-sm ${sel === h ? 'bg-[#F0E4C4]' : ''}`}
                      >
                        <span
                          className={`block w-full rounded-sm ${n ? 'bg-[#2f8a62]' : 'bg-[#E8E3D6]'}`}
                          style={{ height: n ? 8 + (n / max) * 26 : 3 }}
                        />
                      </button>
                    ))}
                  </div>
                  <div aria-hidden className="flex justify-between text-[10.5px] text-[#777777] mt-0.5">
                    {['00', '06', '12', '18', '24'].map((t) => (
                      <span key={t}>{t}</span>
                    ))}
                  </div>
                </div>

                {rows.map((group) => {
                  const e = group[0];
                  const main = mainText(e);
                  const arabic = isArabic(main);
                  return (
                    <button
                      key={e.id}
                      type="button"
                      onClick={() => {
                        setDetail(group);
                        setDetailOpen(true);
                      }}
                      className="grid grid-cols-[38px_14px_minmax(0,1fr)_auto] gap-2 items-center w-full min-h-[58px] lg:min-h-[46px] text-start hover:bg-[#F7F0DE]/40 transition-colors"
                    >
                      <time dateTime={e.created_at} className="text-xs text-[#777777] tabular-nums">
                        {timeOf(e)}
                      </time>
                      <span aria-hidden className="relative self-stretch flex items-center justify-center">
                        <span className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-0.5 bg-[#E8E3D6]" />
                        <span className="relative rounded-full p-[3px] bg-[#FCFBF7]">
                          <span className={`block w-2.5 h-2.5 ${markClass(e)}`} />
                        </span>
                      </span>
                      <span className="min-w-0 py-1.5 border-b border-[#F0EBDC] lg:self-stretch lg:grid lg:grid-cols-[minmax(0,1fr)_17rem] lg:gap-6 lg:items-center">
                        <span
                          dir={arabic ? 'rtl' : 'ltr'}
                          className={`block truncate text-[#292929] ${
                            arabic ? 'font-classical font-bold text-[17px] leading-[1.6] text-right lg:text-left' : 'text-[13px] leading-[1.8] text-left'
                          }`}
                        >
                          {main}
                        </span>
                        <span className="block truncate text-xs text-[#777777]">{secondLine(e)}</span>
                      </span>
                      <span className="min-w-[34px] text-center">
                        {group.length > 1 && (
                          <span className="inline-block rounded-[10px] px-[7px] py-[3px] text-xs font-bold text-[#22704d] bg-[#e5f5eb]">
                            ×{group.length}
                          </span>
                        )}
                      </span>
                    </button>
                  );
                })}
              </section>
            );
          })}

          {days.length === 0 && !loading && !error && (
            <p className="text-center text-sm text-[#777777] px-5 py-12">
              {text.trim() && next
                ? 'No match in the loaded entries. Load older ones to search further back.'
                : text.trim() || activeFilters
                  ? 'No entries match. Clear the search or filters.'
                  : tab === 'library'
                    ? 'No imports recorded.'
                    : 'Nothing recorded yet.'}
            </p>
          )}
        </div>
      )}

      {error && (
        <p role="alert" className="text-sm text-red-600 text-center pt-6">
          {error}{' '}
          {events.length === 0 && (
            <button type="button" onClick={() => void load(tab, filters)} className="font-semibold underline">
              Try again
            </button>
          )}
        </p>
      )}

      {next && (
        <button
          type="button"
          disabled={loading}
          onClick={() => void load(tab, filters, next)}
          className="flex items-center gap-2 mx-auto my-3.5 h-11 px-5 rounded-full border border-[#E8E3D6] bg-white hover:border-[#C29D3D] text-[13px] font-bold text-[#7a5c17] disabled:opacity-60 transition-colors"
        >
          {loading && <Loader2 className="w-4 h-4 animate-spin" />}
          Load older
        </button>
      )}

      <AdminSheet open={filterOpen} onClose={closeFilters} title="Filters">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            applyFilters(draft);
          }}
          className="space-y-3 text-xs text-[#777777]"
        >
          <label className="block">
            User
            <select value={draft.user} onChange={(e) => setDraft({ ...draft, user: e.target.value })} className={field}>
              <option value="">All</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.code && ` (${p.code})`}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="block min-w-0">
              From
              <input
                type="date"
                value={draft.from}
                max={draft.to || undefined}
                onChange={(e) => setDraft({ ...draft, from: e.target.value })}
                className={field}
              />
            </label>
            <label className="block min-w-0">
              To
              <input
                type="date"
                value={draft.to}
                min={draft.from || undefined}
                onChange={(e) => setDraft({ ...draft, to: e.target.value })}
                className={field}
              />
            </label>
          </div>
          <label className="flex items-center gap-2 py-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={draft.searches}
              onChange={(e) => setDraft({ ...draft, searches: e.target.checked })}
              className="w-4 h-4 accent-[#C29D3D]"
            />
            Include reader searches
          </label>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => applyFilters(NO_FILTERS)}
              className={`${sheetButton} border-[#E8E3D6] bg-white text-[#292929]`}
            >
              Reset
            </button>
            <button type="submit" className={`${sheetButton} border-[#292929] bg-[#292929] text-white`}>
              Apply
            </button>
          </div>
        </form>
      </AdminSheet>

      <AdminSheet open={detailOpen} onClose={closeDetail} title={shown?.title}>
        {shown && detail && (
          <>
            {(shown.subject || shown.detail) && (
              <p
                dir={isArabic(mainText(shown)) ? 'rtl' : 'ltr'}
                className={`break-words text-[#292929] ${
                  isArabic(mainText(shown)) ? 'font-classical font-bold text-[22px] leading-[1.7]' : 'text-sm'
                }`}
              >
                {mainText(shown)}
              </p>
            )}
            {shown.subject && shown.detail && shown.detail !== shown.subject && (
              <p dir="auto" className="text-xs text-[#777777] mt-1 break-words">
                {shown.detail}
              </p>
            )}
            <p className="text-sm text-[#292929] mt-1">{shown.actor}</p>
            <div className="flex flex-wrap gap-1.5 my-3">
              {detail.map((e) => (
                <span key={e.id} className="rounded-[10px] border border-[#E8E3D6] bg-white px-2.5 py-1 text-[13px] text-[#292929]">
                  {dayLabel(e.created_at)} {timeOf(e)}
                </span>
              ))}
            </div>
            <div className="flex">
              <button type="button" onClick={closeDetail} className={`${sheetButton} border-[#E8E3D6] bg-white text-[#292929]`}>
                Close
              </button>
            </div>
          </>
        )}
      </AdminSheet>
    </div>
  );
}
