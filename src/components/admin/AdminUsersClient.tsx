'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronRight, MessagesSquare, Search, Sparkles, Trash2 } from 'lucide-react';
import { AdminSheet } from '@/components/admin/AdminSheet';
import { UserQuestionList } from '@/components/admin/UserQuestions';
import { PlanSpend, PlanTotals, usePlanCosts, type PlanCosts } from '@/components/admin/PlanCosts';
import { PLANS, formatTokens, type PlanId } from '@/lib/ai/plans';
import type { ProfileRecord } from '@/types/database';
import type { UserStorageBreakdown } from '@/lib/admin/telemetry';

export interface AdminUserRow extends ProfileRecord {
  roles: string[];
  storage: UserStorageBreakdown;
  /** Bookmarks and notes, the part the space limit counts (chats are not counted) */
  savedBytes: number;
  /** 0 = no limit (admins) */
  savedLimitBytes: number;
  /** Deep research credits (gister_credits), null when the user has no row yet */
  credits: { tier: string; used: number; monthly: number } | null;
  /** This month's notebook usage */
  notebookMonth: { total: number; deep: number } | null;
  isBeta: boolean;
  /** An admin stopped this reader's AI */
  aiStopped: boolean;
  /** Questions a day: null = no limit (admin), 0 = a free user, who has no AI */
  aiLimit: number | null;
  /** Paid plan; null = none */
  plan: { id: PlanId; rupees: number; source: 'admin' | 'payment'; total: number; left: number } | null;
}

interface AdminUsersClientProps {
  profiles: AdminUserRow[];
  currentAdminId?: string;
  toggleUserStatusAction: (formData: FormData) => Promise<void>;
  deleteUserAction: (formData: FormData) => Promise<void>;
  /** On a plan's page: show the money totals for it */
  moneyFor?: 'p99' | 'p500';
}

interface Bucket {
  key: string;
  label: string;
  color: string;
  count: number;
  /** null = not measured */
  bytes: number | null;
}

const BUCKETS = [
  { key: 'bookmarks', label: 'Favorites and bookmarks', color: '#bd9d4f' },
  { key: 'notes', label: 'Notes and highlights', color: '#4fb286' },
  { key: 'chats', label: 'AI chats', color: '#4f7ff0' },
  { key: 'searches', label: 'Search history', color: '#8b5cf6' },
  { key: 'recent', label: 'Recent books', color: '#e0506a' },
] as const;

function buckets(s: UserStorageBreakdown): Bucket[] {
  const values = {
    bookmarks: [s.bookmarksCount, s.bookmarksBytes],
    notes: [s.annotationsCount, s.annotationsBytes],
    chats: [s.aiChatsCount, null],
    searches: [s.searchesCount, s.searchesBytes],
    recent: [s.favoritesCount, s.favoritesCount * 180],
  };
  return BUCKETS.map((b) => ({ ...b, count: values[b.key][0] as number, bytes: values[b.key][1] }));
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const kb = 1024;
  const mb = kb * 1024;
  if (bytes >= mb) return `${(bytes / mb).toFixed(2)} MB`;
  if (bytes >= kb) return `${(bytes / kb).toFixed(1)} KB`;
  return `${bytes} B`;
}

function ago(iso: string | null): string {
  if (!iso) return 'No activity yet';
  const mins = Math.floor((Date.now() - Date.parse(iso)) / 60000);
  if (mins < 2) return 'Active just now';
  if (mins < 60) return `Active ${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `Active ${hrs} h ago`;
  const days = Math.floor(hrs / 24);
  return days === 1 ? 'Active yesterday' : `Active ${days} days ago`;
}

const GREEN = '#3f9369';
const BLUE = '#4f7ff0';
const RED = '#c93a32';

type StatusFilter = 'all' | 'active' | 'suspended';
type SortKey = 'ai' | 'deep' | 'recent' | 'name' | 'storage' | 'newest';

const SORTS: { key: SortKey; label: string; compare: (a: AdminUserRow, b: AdminUserRow) => number }[] = [
  { key: 'ai', label: 'Most AI questions today', compare: (a, b) => b.storage.aiAnswersToday - a.storage.aiAnswersToday },
  {
    key: 'recent',
    label: 'Recently active',
    compare: (a, b) => (b.storage.lastActiveAt || '').localeCompare(a.storage.lastActiveAt || ''),
  },
  { key: 'deep', label: 'Most deep research used', compare: (a, b) => (b.credits?.used ?? -1) - (a.credits?.used ?? -1) },
  { key: 'name', label: 'Name', compare: (a, b) => a.full_name.localeCompare(b.full_name) },
  { key: 'storage', label: 'Most space used', compare: (a, b) => b.storage.totalBytes - a.storage.totalBytes },
  { key: 'newest', label: 'Newest accounts', compare: (a, b) => b.created_at.localeCompare(a.created_at) },
];

function Meter({
  label,
  value,
  ratio,
  color,
  valueColor = '#292929',
}: {
  label: React.ReactNode;
  value: string;
  ratio: number;
  color: string;
  valueColor?: string;
}) {
  return (
    <div className="mt-3.5 text-[12.5px] text-[#77736a]">
      <div className="flex items-center justify-between gap-2">
        <span>{label}</span>
        <b className="font-mono tabular-nums whitespace-nowrap" style={{ color: valueColor }}>
          {value}
        </b>
      </div>
      <div className="mt-1.5 h-2 rounded-full bg-[#f5f0df] overflow-hidden">
        {ratio > 0 && (
          <div
            className="h-full min-w-[5px] rounded-full admin-grow"
            style={{ width: `${Math.min(100, ratio * 100)}%`, background: color }}
          />
        )}
      </div>
    </div>
  );
}

const aiToday = (u: AdminUserRow) =>
  u.aiLimit === 0 ? 'No AI' : u.aiLimit === null ? `${u.storage.aiAnswersToday}` : `${u.storage.aiAnswersToday} / ${u.aiLimit}`;

function UsageMeters({
  user,
}: {
  user: AdminUserRow;
}) {
  const { storage, credits, savedBytes, savedLimitBytes } = user;
  const share = (used: number, max: number) => (max > 0 ? used / max : 0);
  return (
    <>
      <Meter
        label={
          <span className="inline-flex items-center gap-1.5">
            <Sparkles aria-hidden className="w-3.5 h-3.5" />
            AI questions today
          </span>
        }
        value={aiToday(user)}
        ratio={share(storage.aiAnswersToday, user.aiLimit ?? 0)}
        color={GREEN}
      />
      <Meter
        label="Deep research credits"
        value={credits ? `${credits.used} / ${credits.monthly}` : '–'}
        ratio={credits ? share(credits.used, credits.monthly) : 0}
        color={GREEN}
      />
      <Meter
        label="Saved space"
        value={`${formatBytes(savedBytes)} / ${savedLimitBytes ? formatBytes(savedLimitBytes) : 'no limit'}`}
        ratio={share(savedBytes, savedLimitBytes)}
        color={BLUE}
        valueColor={savedLimitBytes && savedBytes >= savedLimitBytes ? RED : '#2f8a62'}
      />
    </>
  );
}

function StatusPill({ active }: { active: boolean }) {
  return (
    <span
      className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${
        active ? 'border-[#bfe8d3] bg-[#eefbf4] text-[#2f7a58]' : 'border-red-200 bg-red-50 text-red-700'
      }`}
    >
      {active ? 'Active' : 'Suspended'}
    </span>
  );
}

const PlanPill = ({ user }: { user: AdminUserRow }) => (
  <span
    className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase ${
      user.plan || user.isBeta ? 'border-[#e5d29c] bg-[#f7f0de] text-[#7a601c]' : 'border-[#E8E3D6] text-[#77736a]'
    }`}
  >
    {user.plan ? `Pro ₹${user.plan.rupees}` : user.isBeta ? 'Beta' : 'Free'}
  </span>
);

function PlanBox({ user }: { user: AdminUserRow }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { plan } = user;

  const save = async (next: PlanId | 'beta' | null) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/v1/admin/ai-plans', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: user.id, plan: next }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not save.');
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-[20px] border border-[#E8E3D6] bg-white p-3.5">
      <h3 className="text-sm font-bold text-[#292929]">Plan</h3>
      <p className="mt-1">
        {plan
          ? `${formatTokens(plan.left)} of ${formatTokens(plan.total)} tokens left · ${plan.source === 'payment' ? 'paid' : 'given by admin'}`
          : user.isBeta
            ? 'No paid plan. In Beta 20: free, with a daily limit.'
            : 'Free: reads and searches, no AI.'}
      </p>
      <div className="mt-2 grid grid-cols-4 gap-1">
        {[
          { id: null, label: 'Free' },
          { id: 'beta' as const, label: 'Beta' },
          ...PLANS.map((p) => ({ id: p.id, label: `₹${p.rupees}` })),
        ].map(({ id, label }) => {
          const current = (plan?.id ?? (user.isBeta ? 'beta' : null)) === id;
          return (
            <button
              key={label}
              type="button"
              aria-pressed={current}
              disabled={busy || current}
              onClick={() => void save(id)}
              className={`min-h-10 rounded-lg border text-[13px] font-bold ${
                current ? 'border-[#967323] bg-[#967323] text-white' : 'border-[#E8E3D6] text-[#292929] disabled:opacity-50'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>
      {error && <p role="alert" className="mt-2 font-semibold text-red-700">{error}</p>}
    </section>
  );
}

function AiStopButton({ user }: { user: AdminUserRow }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggle = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/v1/admin/ai-block', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: user.id, stopped: !user.aiStopped }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Could not save.');
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <button
        type="button"
        disabled={busy}
        onClick={() => void toggle()}
        className={`w-full rounded-xl border p-3 text-sm font-bold disabled:opacity-60 ${
          user.aiStopped ? 'border-[#123d2c] bg-[#123d2c] text-white' : 'border-orange-200 bg-orange-50 text-orange-800'
        }`}
      >
        {user.aiStopped ? 'Start AI again' : 'Stop AI (reading stays)'}
      </button>
      {error && <p role="alert" className="mt-2 font-semibold text-red-700">{error}</p>}
    </div>
  );
}

const Dot = ({ color }: { color: string }) => (
  <span aria-hidden className="inline-block w-[9px] h-[9px] shrink-0 rounded-full" style={{ background: color }} />
);

function MiniMeter({ value, ratio, color }: { value: React.ReactNode; ratio: number; color: string }) {
  return (
    <>
      <span className="block font-semibold tabular-nums whitespace-nowrap text-[#292929]">{value}</span>
      <span className="mt-1.5 block h-1.5 rounded-full bg-[#f5f0df] overflow-hidden">
        {ratio > 0 && (
          <span className="block h-full min-w-[5px] rounded-full" style={{ width: `${Math.min(100, ratio * 100)}%`, background: color }} />
        )}
      </span>
    </>
  );
}

const COLUMNS: { label: string; width: string; sort?: SortKey }[] = [
  { label: 'User', width: '', sort: 'name' },
  { label: 'AI today', width: 'w-[12%]', sort: 'ai' },
  { label: 'Deep research', width: 'w-[14%]', sort: 'deep' },
  { label: 'Space used', width: 'w-[17%]', sort: 'storage' },
  { label: 'Last active', width: 'w-[14%]', sort: 'recent' },
  { label: 'Status', width: 'w-[13%]' },
];

/** Desktop list: the same numbers as the phone cards, one reader per row */
function UsersTable({
  users,
  sortBy,
  reversed,
  onSort,
  onOpen,
  costs,
}: {
  costs: PlanCosts | null;
  users: AdminUserRow[];
  sortBy: SortKey;
  reversed: boolean;
  onSort: (key: SortKey) => void;
  onOpen: (id: string) => void;
}) {
  const share = (used: number, max: number) => (max > 0 ? used / max : 0);
  const cell = 'px-3 xl:px-4 py-3 align-middle';
  return (
    <div className="hidden lg:block rounded-2xl border border-[#E8E3D6] bg-white overflow-hidden">
      <table className="w-full table-fixed text-start text-[12.5px] text-[#77736a]">
        <thead className="bg-[#FCFBF7] border-b border-[#E8E3D6] text-xs">
          <tr>
            {COLUMNS.map(({ label, width, sort }) => {
              const active = sort === sortBy;
              // Names start A to Z, every other column starts with the highest or latest
              const ascending = (sort === 'name') !== reversed;
              const Icon = !active ? ArrowUpDown : ascending ? ArrowUp : ArrowDown;
              return (
                <th
                  key={label}
                  scope="col"
                  aria-sort={active ? (ascending ? 'ascending' : 'descending') : undefined}
                  className={`${cell} ${width} text-start font-semibold`}
                >
                  {sort ? (
                    <button
                      type="button"
                      onClick={() => onSort(sort)}
                      className={`inline-flex items-center gap-1 text-start hover:text-[#292929] ${active ? 'font-bold text-[#292929]' : ''}`}
                    >
                      {label}
                      <Icon aria-hidden className={`w-3 h-3 shrink-0 ${active ? 'text-[#967323]' : 'opacity-40'}`} />
                    </button>
                  ) : (
                    label
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#F0EBDC]">
          {users.map((p) => {
            const { storage: s, credits: c } = p;
            const full = p.savedLimitBytes > 0 && p.savedBytes >= p.savedLimitBytes;
            return (
              <tr key={p.id} onClick={() => onOpen(p.id)} className="cursor-pointer hover:bg-[#F7F0DE]/40 transition-colors">
                <td className={cell}>
                  <button type="button" className="flex w-full min-w-0 items-center gap-2.5 text-start">
                    <span
                      aria-hidden
                      className="w-9 h-9 shrink-0 rounded-full bg-gradient-to-br from-[#bd9d4f] to-[#d2b465] text-white font-bold flex items-center justify-center"
                    >
                      {(p.full_name || p.email || '?').trim().charAt(0).toUpperCase()}
                    </span>
                    <span className="min-w-0">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate text-[13.5px] font-bold text-[#292929]">{p.full_name}</span>
                        {!p.roles.includes('admin') && <PlanPill user={p} />}
                      </span>
                      <span className="block truncate text-[11px]" title={p.email}>
                        <span className="font-mono font-bold text-[#8a6a1f]">{p.user_code}</span> {p.email}
                      </span>
                      <PlanSpend cost={costs?.[p.id]} />
                    </span>
                  </button>
                </td>
                <td className={cell}>
                  <MiniMeter value={aiToday(p)} ratio={share(s.aiAnswersToday, p.aiLimit ?? 0)} color={GREEN} />
                </td>
                <td className={cell}>
                  <MiniMeter value={c ? `${c.used} / ${c.monthly}` : '–'} ratio={c ? share(c.used, c.monthly) : 0} color={GREEN} />
                </td>
                <td className={cell}>
                  <MiniMeter
                    value={
                      <>
                        {formatBytes(p.savedBytes)}
                        <span className="hidden xl:inline"> / {p.savedLimitBytes ? formatBytes(p.savedLimitBytes) : 'no limit'}</span>
                      </>
                    }
                    ratio={share(p.savedBytes, p.savedLimitBytes)}
                    color={full ? RED : BLUE}
                  />
                </td>
                <td className={cell} suppressHydrationWarning>
                  {ago(s.lastActiveAt).replace(/^Active /, '')}
                </td>
                <td className={cell}>
                  <StatusPill active={p.is_active} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function AdminUsersClient({
  profiles,
  currentAdminId,
  toggleUserStatusAction,
  deleteUserAction,
  moneyFor,
}: AdminUsersClientProps) {
  const costs = usePlanCosts(Boolean(moneyFor) || profiles.some((p) => p.plan));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [sortBy, setSortBy] = useState<SortKey>('ai');
  const [reversed, setReversed] = useState(false);
  const [sheet, setSheet] = useState<'sort' | 'user' | 'questions' | null>(null);
  // Kept while the sheet slides away, and looked up by id so it always shows fresh data
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = profiles.find((p) => p.id === selectedId);

  const activeCount = profiles.filter((p) => p.is_active).length;
  const tabs: { key: StatusFilter; label: string; n: number }[] = [
    { key: 'all', label: 'All', n: profiles.length },
    { key: 'active', label: 'Active', n: activeCount },
    { key: 'suspended', label: 'Suspended', n: profiles.length - activeCount },
  ];

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const { compare } = SORTS.find((s) => s.key === sortBy)!;
    return profiles
      .filter(
        (p) =>
          (status === 'all' || p.is_active === (status === 'active')) &&
          [p.full_name, p.user_code, p.email].some((v) => (v || '').toLowerCase().includes(q))
      )
      .sort((a, b) => (reversed ? compare(b, a) : compare(a, b)));
  }, [profiles, query, status, sortBy, reversed]);

  return (
    <>
      {moneyFor && <PlanTotals costs={costs} ids={profiles.map((p) => p.id)} />}

      <div className="space-y-2.5 lg:space-y-0 lg:flex lg:items-center lg:gap-3">
      <div className="lg:flex-1 flex items-center gap-1.5 rounded-full border border-[#E8E3D6] bg-white py-1 pe-1 ps-3.5 shadow-[0_4px_14px_#5a47100f] focus-within:border-[#bd9d4f]">
        <Search aria-hidden className="w-[18px] h-[18px] shrink-0 text-[#77736a]" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Name, ID or email"
          aria-label="Search users"
          className="flex-1 min-w-0 h-[38px] border-0 bg-transparent text-sm text-[#292929] placeholder:text-[#77736a] outline-none focus:outline-none focus:ring-0"
        />
        <button
          type="button"
          onClick={() => setSheet('sort')}
          aria-label="Sort users"
          className="w-[38px] h-[38px] shrink-0 rounded-full bg-[#f6f0df] text-[#7a601c] flex items-center justify-center"
        >
          <ArrowUpDown className="w-[18px] h-[18px]" />
        </button>
      </div>

      <div className="lg:w-[24rem] shrink-0 grid grid-cols-3 gap-[3px] rounded-full bg-[#f1ecdd] p-[3px]">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            aria-pressed={status === t.key}
            onClick={() => setStatus(t.key)}
            className={`h-[34px] rounded-full text-[12.5px] text-[#292929] whitespace-nowrap ${
              status === t.key ? 'bg-white font-bold shadow-sm' : ''
            }`}
          >
            {t.label} {t.n}
          </button>
        ))}
      </div>
      </div>

      {filtered.length > 0 && (
        <UsersTable
          users={filtered}
          costs={costs}
         
          sortBy={sortBy}
          reversed={reversed}
          onSort={(key) => {
            setReversed(key === sortBy && !reversed);
            setSortBy(key);
          }}
          onOpen={(id) => {
            setSelectedId(id);
            setSheet('user');
          }}
        />
      )}

      <div className="lg:hidden grid grid-cols-1 md:grid-cols-2 gap-3 items-start">
      {filtered.map((p) => (
        <div key={p.id} className="min-w-0 rounded-[22px] border border-[#E8E3D6] bg-white p-3.5">
          <button
            type="button"
            onClick={() => {
              setSelectedId(p.id);
              setSheet('user');
            }}
            className="block w-full text-start"
          >
            <span className="flex items-center gap-3">
              <span
                aria-hidden
                className="w-10 h-10 shrink-0 rounded-[13px] bg-[#F6EFDD] text-[#8C6B1F] font-bold flex items-center justify-center"
              >
                {(p.full_name || p.email || '?').trim().charAt(0).toUpperCase()}
              </span>
              <span className="flex-1 min-w-0">
                <b className="block text-[14.5px] leading-snug text-[#292929] [overflow-wrap:anywhere]">{p.full_name}</b>
                <span className="block text-[12px] text-[#77736a]" suppressHydrationWarning>
                  <span className="font-bold text-[#8a6a1f]">{p.user_code}</span>, {ago(p.storage.lastActiveAt).replace(/^Active /, 'active ')}
                </span>
              </span>
              {!p.roles.includes('admin') && <PlanPill user={p} />}
              {!p.is_active && <StatusPill active={false} />}
            </span>
            <span className="mt-2 block truncate text-[12px] text-[#77736a]">{p.email}</span>
            <span className="mt-2 grid grid-cols-3 divide-x divide-[#EEEEEA] text-center">
              {[
                [aiToday(p), 'AI today'],
                [p.credits ? `${p.credits.used} / ${p.credits.monthly}` : '–', 'Deep credits'],
                [formatBytes(p.savedBytes), p.savedLimitBytes ? `of ${formatBytes(p.savedLimitBytes)} saved` : 'saved'],
              ].map(([value, label]) => (
                <span key={label} className="min-w-0">
                  <b className="block text-[17px] leading-snug text-[#292929] tabular-nums">{value}</b>
                  <span className="block text-[11.5px] text-[#77736a]">{label}</span>
                </span>
              ))}
            </span>
            <PlanSpend cost={costs?.[p.id]} />
            <span className="mt-2.5 flex flex-wrap justify-center gap-[11px] text-[12px] text-[#77736a]">
              {buckets(p.storage).map((b) => (
                <span key={b.key} title={b.label} className="inline-flex items-center gap-[5px] tabular-nums">
                  <Dot color={b.color} />
                  <span className="sr-only">{b.label}: </span>
                  {b.count}
                </span>
              ))}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSelectedId(p.id);
              setSheet('questions');
            }}
            className="mt-3 flex w-full min-h-[42px] items-center justify-center gap-2 rounded-[14px] bg-[#F6EFDD] text-[13.5px] font-bold text-[#7a5c17]"
          >
            <MessagesSquare aria-hidden className="w-4 h-4" /> AI questions and cost
            <ChevronRight aria-hidden className="w-4 h-4" />
          </button>
        </div>
      ))}
      </div>

      {filtered.length === 0 && (
        <p className="py-8 text-center text-sm text-[#77736a]">
          {profiles.length === 0 ? 'No users yet.' : 'No users match.'}
        </p>
      )}

      <div className="lg:hidden flex flex-wrap gap-x-3.5 gap-y-1.5 text-xs text-[#77736a]">
        {BUCKETS.map((b) => (
          <span key={b.key} className="inline-flex items-center gap-[5px]">
            <Dot color={b.color} />
            {b.label}
          </span>
        ))}
      </div>

      <AdminSheet open={sheet === 'sort'} onClose={() => setSheet(null)} title="Sort by">
        <div className="space-y-2">
          {SORTS.map((s) => (
            <button
              key={s.key}
              type="button"
              aria-pressed={sortBy === s.key}
              onClick={() => {
                setSortBy(s.key);
                setReversed(false);
                setSheet(null);
              }}
              className={`w-full rounded-xl border bg-white p-3 text-start text-sm text-[#292929] ${
                sortBy === s.key ? 'border-[#292929] font-bold' : 'border-[#E8E3D6]'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </AdminSheet>

      <AdminSheet open={sheet === 'user' && Boolean(selected)} onClose={() => setSheet(null)} title={selected?.full_name}>
        {selected && (
          <div className="space-y-2.5 text-[12.5px] text-[#77736a]">
            <section className="flex items-start justify-between gap-2 rounded-[20px] border border-[#E8E3D6] bg-white p-3.5">
              <div className="min-w-0 space-y-0.5">
                <p className="font-semibold text-[#292929] [overflow-wrap:anywhere]">{selected.email}</p>
                <p>
                  <span className="font-mono font-bold text-[#8a6a1f]">{selected.user_code}</span>
                  {selected.roles.includes('admin') && ', admin'}
                </p>
                <p>
                  Signed up with <span className="capitalize">{selected.auth_provider}</span> on{' '}
                  {new Date(selected.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                </p>
                <p>{ago(selected.storage.lastActiveAt)}</p>
              </div>
              <StatusPill active={selected.is_active} />
            </section>

            <button
              type="button"
              onClick={() => setSheet('questions')}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#F6EFDD] p-3 text-sm font-bold text-[#7a5c17]"
            >
              <MessagesSquare aria-hidden className="w-4 h-4" /> AI questions and cost
            </button>
            {!selected.roles.includes('admin') && <PlanBox key={selected.id} user={selected} />}
            {!selected.roles.some((r) => r.toUpperCase() === 'ADMIN') && (selected.plan || selected.isBeta || selected.aiStopped) && (
              <AiStopButton key={`ai-${selected.id}`} user={selected} />
            )}

            <section className="rounded-[20px] border border-[#E8E3D6] bg-white p-3.5">
              <h3 className="text-sm font-bold text-[#292929]">Usage</h3>
              <UsageMeters user={selected} />
              <PlanSpend cost={costs?.[selected.id]} />
              <p className="mt-3">AI answers in the last 7 days: {selected.storage.aiAnswers7d}</p>
              {selected.notebookMonth && (
                <p>
                  Workspace requests this month: {selected.notebookMonth.total} ({selected.notebookMonth.deep} deep)
                </p>
              )}
            </section>

            <section className="rounded-[20px] border border-[#E8E3D6] bg-white p-3.5">
              <h3 className="mb-1.5 text-sm font-bold text-[#292929]">What they store</h3>
              {buckets(selected.storage).map((b) => (
                <div key={b.key} className="flex items-center justify-between gap-2 border-t border-[#F0EBDC] py-2">
                  <span className="inline-flex items-center gap-2 text-[#292929]">
                    <Dot color={b.color} />
                    {b.label}
                  </span>
                  <span className="whitespace-nowrap tabular-nums">
                    <b className="text-[#292929]">{b.count}</b>
                    {b.bytes !== null && `, ${formatBytes(b.bytes)}`}
                  </span>
                </div>
              ))}
            </section>

            {selected.id !== currentAdminId && (
              <div className="flex gap-2">
                <form
                  className="flex-1"
                  action={(formData) => {
                    setSheet(null);
                    return toggleUserStatusAction(formData);
                  }}
                >
                  <input type="hidden" name="target_user_id" value={selected.id} />
                  <input type="hidden" name="next_active" value={selected.is_active ? 'false' : 'true'} />
                  <button
                    type="submit"
                    className={`w-full rounded-xl border p-3 text-sm font-bold ${
                      selected.is_active ? 'border-red-200 bg-red-50 text-red-700' : 'border-[#123d2c] bg-[#123d2c] text-white'
                    }`}
                  >
                    {selected.is_active ? 'Suspend account' : 'Reactivate account'}
                  </button>
                </form>
                {!selected.roles.includes('admin') && (
                  <button
                    type="button"
                    aria-label="Delete account"
                    title="Delete account"
                    onClick={() => setConfirmDelete(true)}
                    className="grid w-12 shrink-0 place-items-center rounded-xl border border-red-200 bg-white text-red-700"
                  >
                    <Trash2 className="h-5 w-5" />
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </AdminSheet>

      <AdminSheet
        open={sheet === 'questions' && Boolean(selected)}
        onClose={() => setSheet(null)}
        title={selected ? `${selected.full_name}: AI questions` : undefined}
        wide
      >
        {sheet === 'questions' && selected && <UserQuestionList key={selected.id} userId={selected.id} />}
      </AdminSheet>

      {confirmDelete && selected && (
        <div role="alertdialog" aria-modal="true" aria-label="Delete account" className="fixed inset-0 z-[1300] flex items-center justify-center p-6">
          <div className="absolute inset-0 bg-black/40" onClick={() => setConfirmDelete(false)} />
          <form
            action={(formData) => {
              setConfirmDelete(false);
              setSheet(null);
              return deleteUserAction(formData);
            }}
            className="relative w-full max-w-xs space-y-3 rounded-3xl bg-[#FCFBF7] p-5 text-center shadow-2xl"
          >
            <input type="hidden" name="target_user_id" value={selected.id} />
            <h2 className="text-base font-bold text-[#292929]">Delete {selected.full_name}?</h2>
            <p className="text-[12.5px] text-[#77736a]">
              The account and everything in it, including any paid plan, is deleted for good. They can sign up again as a new user.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setConfirmDelete(false)} className="rounded-xl border border-[#E8E3D6] bg-white p-2.5 text-sm font-bold text-[#292929]">
                Cancel
              </button>
              <button type="submit" className="rounded-xl bg-red-700 p-2.5 text-sm font-bold text-white">
                Confirm delete
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
