'use client';

import React, { useMemo, useState } from 'react';
import {
  Search,
  UserRoundCog,
  Bookmark,
  StickyNote,
  MessageSquare,
  History,
  BookOpen,
  Sparkles,
  Telescope,
  Database,
  ArrowUpDown,
  type LucideIcon,
} from 'lucide-react';
import { AdminEmptyState, AdminStatusBadge } from '@/components/admin/AdminPrimitives';
import { GoldGlassModal } from '@/components/ui/GoldGlassModal';
import { GoldGlassDropdown } from '@/components/ui/GoldGlassDropdown';
import type { ProfileRecord } from '@/types/database';
import type { UserStorageBreakdown } from '@/lib/admin/telemetry';

export interface AdminUserRow extends ProfileRecord {
  roles: string[];
  storage: UserStorageBreakdown;
  /** Deep research credits (gister_credits), null when the user has no row yet */
  credits: { tier: string; used: number; monthly: number } | null;
  /** This month's notebook usage */
  notebookMonth: { total: number; deep: number } | null;
}

interface AdminUsersClientProps {
  profiles: AdminUserRow[];
  dailyAiLimit: number;
  /** Space each reader may use for saved items (bytes) */
  storageLimitBytes: number;
  currentAdminId?: string;
  toggleUserStatusAction: (formData: FormData) => Promise<void>;
}

interface Bucket {
  key: string;
  label: string;
  color: string;
  icon: LucideIcon;
  count: number;
  bytes: number;
}

function buckets(s: UserStorageBreakdown): Bucket[] {
  return [
    { key: 'bookmarks', label: 'Favorites and bookmarks', color: '#C29D3D', icon: Bookmark, count: s.bookmarksCount, bytes: s.bookmarksBytes },
    { key: 'notes', label: 'Notes and highlights', color: '#10B981', icon: StickyNote, count: s.annotationsCount, bytes: s.annotationsBytes },
    { key: 'chats', label: 'AI chats', color: '#3B82F6', icon: MessageSquare, count: s.aiChatsCount, bytes: s.aiChatsBytes },
    { key: 'searches', label: 'Search history', color: '#8B5CF6', icon: History, count: s.searchesCount, bytes: s.searchesBytes },
    { key: 'recent', label: 'Recent books', color: '#F43F5E', icon: BookOpen, count: s.favoritesCount, bytes: s.favoritesCount * 180 },
  ];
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

/** Green while there is room, amber when close, red at the limit. */
function meterColor(ratio: number): string {
  if (ratio >= 1) return '#dc2626';
  if (ratio >= 0.75) return '#d97706';
  return '#059669';
}

function Meter({
  icon: Icon,
  label,
  used,
  max,
  suffix = '',
}: {
  icon: LucideIcon;
  label: string;
  used: number;
  max: number | null;
  suffix?: string;
}) {
  const ratio = max && max > 0 ? Math.min(1, used / max) : 0;
  const color = max ? meterColor(max > 0 ? used / max : 0) : '#bdb8a8';
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-[11px]">
        <span className="inline-flex items-center gap-1.5 text-[#777777] font-medium">
          <Icon className="w-3.5 h-3.5" style={{ color }} />
          {label}
        </span>
        <span className="font-mono font-bold text-[#292929] tabular-nums">
          {max === null ? '—' : `${used} / ${max}`}
          {suffix}
        </span>
      </div>
      <div className="h-2 rounded-full bg-[#F7F0DE] overflow-hidden">
        <div
          className="h-full rounded-full admin-grow"
          style={{ width: `${Math.max(used > 0 ? 4 : 0, ratio * 100)}%`, background: color }}
        />
      </div>
    </div>
  );
}

export function AdminUsersClient({
  profiles,
  dailyAiLimit,
  storageLimitBytes,
  currentAdminId,
  toggleUserStatusAction,
}: AdminUsersClientProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [sortBy, setSortBy] = useState('ai');
  const [selectedUser, setSelectedUser] = useState<AdminUserRow | null>(null);

  const activeCount = profiles.filter((p) => p.is_active).length;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = profiles.filter((p) => {
      if (statusFilter === 'active' && !p.is_active) return false;
      if (statusFilter === 'inactive' && p.is_active) return false;
      if (!q) return true;
      return (
        p.user_code.toLowerCase().includes(q) ||
        p.full_name.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q)
      );
    });
    const by: Record<string, (a: AdminUserRow, b: AdminUserRow) => number> = {
      ai: (a, b) => b.storage.aiAnswersToday - a.storage.aiAnswersToday,
      storage: (a, b) => b.storage.totalBytes - a.storage.totalBytes,
      recent: (a, b) => (b.storage.lastActiveAt || '').localeCompare(a.storage.lastActiveAt || ''),
      newest: (a, b) => b.created_at.localeCompare(a.created_at),
    };
    return list.sort(by[sortBy] || by.ai);
  }, [profiles, query, statusFilter, sortBy]);

  if (profiles.length === 0) {
    return (
      <AdminEmptyState
        icon={UserRoundCog}
        title="No users yet"
        description="Registered readers and administrators appear here once Supabase is connected."
      />
    );
  }

  const pills: { key: 'all' | 'active' | 'inactive'; label: string; n: number; dot: string }[] = [
    { key: 'all', label: 'All', n: profiles.length, dot: 'bg-[#C29D3D]' },
    { key: 'active', label: 'Active', n: activeCount, dot: 'bg-emerald-500' },
    { key: 'inactive', label: 'Suspended', n: profiles.length - activeCount, dot: 'bg-red-500' },
  ];

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#E8E3D6] bg-white p-4 space-y-3 shadow-2xs">
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_14rem] gap-3">
          <div className="relative">
            <Search className="w-5 h-5 text-[#777777] absolute start-4 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by name, Funun ID or email"
              className="w-full h-12 rounded-xl border border-[#E8E3D6] bg-[#FCFBF7] ps-12 pe-4 text-sm text-[#292929] placeholder:text-[#999999] focus:outline-none focus:border-[#C29D3D] focus:ring-2 focus:ring-[#C29D3D]/20 transition"
            />
          </div>
          <GoldGlassDropdown
            ariaLabel="Sort users"
            modalTitle="Sort by"
            value={sortBy}
            onChange={setSortBy}
            buttonClassName="min-h-[48px] !text-sm"
            icon={<ArrowUpDown className="w-4 h-4 text-[#C29D3D]" />}
            options={[
              { value: 'ai', label: 'Most AI questions today' },
              { value: 'storage', label: 'Most storage used' },
              { value: 'recent', label: 'Recently active' },
              { value: 'newest', label: 'Newest accounts' },
            ]}
          />
        </div>
        <div className="flex flex-wrap gap-2">
          {pills.map((t) => {
            const active = statusFilter === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setStatusFilter(t.key)}
                className={`inline-flex items-center gap-2 h-10 px-4 rounded-xl border text-sm font-semibold transition-all duration-200 ${
                  active
                    ? 'bg-[#292929] text-white border-[#292929] shadow-sm'
                    : 'bg-white text-[#555555] border-[#E8E3D6] hover:border-[#C29D3D]'
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${t.dot}`} />
                {t.label}
                <span className={`text-xs tabular-nums ${active ? 'text-white/70' : 'text-[#999999]'}`}>{t.n}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
        {filtered.map((p) => {
          const parts = buckets(p.storage);
          const spaceRatio = p.storage.totalBytes / storageLimitBytes;
          const barPct = p.storage.totalBytes > 0 ? Math.min(100, Math.max(4, Math.round(spaceRatio * 100))) : 0;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => setSelectedUser(p)}
              className={`w-full text-start rounded-2xl border bg-white p-4 space-y-4 transition-all duration-200 motion-reduce:transition-none hover:-translate-y-0.5 hover:shadow-md motion-reduce:hover:translate-y-0 ${
                p.is_active ? 'border-[#E8E3D6] hover:border-[#C29D3D]' : 'border-red-200 bg-red-50/30'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-10 h-10 rounded-full bg-gradient-to-br from-[#C29D3D] to-[#D6B45F] text-white text-sm font-bold flex items-center justify-center shrink-0">
                    {(p.full_name || p.email || '?').trim().charAt(0).toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <p className="text-sm font-bold text-[#292929] truncate">{p.full_name}</p>
                      <span className="text-[11px] font-mono font-bold text-[#967323]">{p.user_code}</span>
                    </div>
                    <p className="text-[11px] text-[#777777] truncate">{p.email}</p>
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1 shrink-0">
                  <AdminStatusBadge status={p.is_active ? 'active' : 'inactive'} label={p.is_active ? 'Active' : 'Suspended'} />
                  <div className="flex gap-1">
                    {p.roles.includes('admin') && <AdminStatusBadge status="gold" label="admin" />}
                    {p.subscription_tier === 'premium' && <AdminStatusBadge status="gold" label="premium" />}
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <Meter icon={Sparkles} label="AI questions today" used={p.storage.aiAnswersToday} max={dailyAiLimit} />
                <Meter
                  icon={Telescope}
                  label="Deep research credits"
                  used={p.credits?.used ?? 0}
                  max={p.credits ? p.credits.monthly : null}
                />
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="inline-flex items-center gap-1.5 text-[#777777] font-medium">
                      <Database className="w-3.5 h-3.5 text-[#C29D3D]" /> Space used
                    </span>
                    <span className="font-mono font-bold tabular-nums" style={{ color: meterColor(spaceRatio) }}>
                      {formatBytes(p.storage.totalBytes)} / {formatBytes(storageLimitBytes)}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-[#F7F0DE] overflow-hidden">
                    {p.storage.totalBytes > 0 && (
                      <div className="h-full flex rounded-full overflow-hidden admin-grow" style={{ width: `${barPct}%` }}>
                        {parts.map((b) =>
                          b.bytes > 0 ? (
                            <div
                              key={b.key}
                              title={`${b.label}: ${formatBytes(b.bytes)}`}
                              style={{ width: `${(b.bytes / p.storage.totalBytes) * 100}%`, backgroundColor: b.color }}
                            />
                          ) : null
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-[#E8E3D6] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#777777]">
                <span>{ago(p.storage.lastActiveAt)}</span>
                <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
                  {parts.map((b) => (
                    <span key={b.key} className="inline-flex items-center gap-1" title={b.label}>
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: b.color }} />
                      <span className="tabular-nums">{b.count}</span>
                    </span>
                  ))}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {filtered.length === 0 && (
        <AdminEmptyState
          icon={Search}
          title="No users match"
          description="Check the spelling, or switch the filter back to All."
        />
      )}

      {/* Colour key for the dots and the space bar */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#777777] px-1">
        {buckets(profiles[0].storage).map((b) => (
          <span key={b.key} className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: b.color }} />
            {b.label}
          </span>
        ))}
      </div>

      <GoldGlassModal
        open={Boolean(selectedUser)}
        onClose={() => setSelectedUser(null)}
        title={selectedUser ? `${selectedUser.full_name} (${selectedUser.user_code})` : 'User details'}
        icon={<UserRoundCog className="w-4 h-4 text-primary" />}
        maxWidthClass="max-w-md"
      >
        {selectedUser && (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl border border-[#E8E3D6] bg-[#FCFBF7] p-3 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold text-[#292929] truncate">{selectedUser.email}</p>
                <p className="text-[11px] text-[#777777]">
                  Signed up with <span className="uppercase font-mono">{selectedUser.auth_provider}</span> on{' '}
                  {new Date(selectedUser.created_at).toLocaleDateString()}
                </p>
                <p className="text-[11px] text-[#777777]">{ago(selectedUser.storage.lastActiveAt)}</p>
              </div>
              <AdminStatusBadge
                status={selectedUser.is_active ? 'active' : 'inactive'}
                label={selectedUser.is_active ? 'Active' : 'Suspended'}
              />
            </div>

            <div className="space-y-3 rounded-xl border border-[#E8E3D6] bg-white p-3.5">
              <p className="font-bold text-[#292929]">Usage</p>
              <Meter icon={Sparkles} label="AI questions today" used={selectedUser.storage.aiAnswersToday} max={dailyAiLimit} />
              <p className="text-[11px] text-[#777777]">
                {selectedUser.storage.aiAnswers7d} AI answers in the last 7 days
              </p>
              <Meter
                icon={Telescope}
                label="Deep research credits (this month)"
                used={selectedUser.credits?.used ?? 0}
                max={selectedUser.credits ? selectedUser.credits.monthly : null}
              />
              {selectedUser.notebookMonth && (
                <p className="text-[11px] text-[#777777]">
                  Workspace this month: {selectedUser.notebookMonth.total} requests, {selectedUser.notebookMonth.deep} deep
                </p>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#292929]">What they store</span>
                <span className="font-mono font-bold text-[#967323]">
                  {formatBytes(selectedUser.storage.totalBytes)} / {formatBytes(storageLimitBytes)}
                  <span className="text-[#777777] font-medium"> ({Math.round((selectedUser.storage.totalBytes / storageLimitBytes) * 100)}%)</span>
                </span>
              </div>
              <div className="rounded-xl border border-[#E8E3D6] bg-white divide-y divide-[#E8E3D6]">
                {buckets(selectedUser.storage).map((item) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.key} className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 text-[#292929] font-medium">
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                        <Icon className="w-3.5 h-3.5 text-[#967323]" />
                        {item.label}
                      </span>
                      <span className="font-mono text-[#777777]">
                        <strong className="text-[#292929]">{item.count}</strong> · {formatBytes(item.bytes)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {selectedUser.id !== currentAdminId && (
              <div className="pt-2 border-t border-[#E8E3D6] flex justify-end gap-2">
                <form action={toggleUserStatusAction}>
                  <input type="hidden" name="target_user_id" value={selectedUser.id} />
                  <input type="hidden" name="next_active" value={selectedUser.is_active ? 'false' : 'true'} />
                  <button
                    type="submit"
                    className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors ${
                      selectedUser.is_active
                        ? 'border border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                        : 'bg-[#C29D3D] text-white hover:bg-[#967323]'
                    }`}
                  >
                    {selectedUser.is_active ? 'Suspend account' : 'Reactivate account'}
                  </button>
                </form>
              </div>
            )}
          </div>
        )}
      </GoldGlassModal>
    </div>
  );
}
