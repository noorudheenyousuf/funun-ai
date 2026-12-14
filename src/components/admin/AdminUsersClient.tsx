'use client';

import React, { useMemo, useState } from 'react';
import {
  Search,
  UserRoundCog,
  Bookmark,
  StickyNote,
  Highlighter,
  MessageSquare,
  History,
  Heart,
  Database,
  ChevronRight,
} from 'lucide-react';
import { AdminEmptyState, AdminStatusBadge } from '@/components/admin/AdminPrimitives';
import { GoldGlassModal } from '@/components/ui/GoldGlassModal';
import type { ProfileRecord } from '@/types/database';
import type { UserStorageBreakdown } from '@/lib/admin/telemetry';

export interface AdminUserRow extends ProfileRecord {
  roles: string[];
  storage: UserStorageBreakdown;
}

interface AdminUsersClientProps {
  profiles: AdminUserRow[];
  currentAdminId?: string;
  toggleUserStatusAction: (formData: FormData) => Promise<void>;
}

const STORAGE_COLORS = [
  { key: 'bookmarks', label: 'Bookmarks', color: '#C29D3D' },
  { key: 'notes', label: 'Notes', color: '#10B981' },
  { key: 'annotations', label: 'Annotations', color: '#F59E0B' },
  { key: 'aiChats', label: 'AI Chats', color: '#3B82F6' },
  { key: 'searches', label: 'Searches', color: '#8B5CF6' },
  { key: 'favorites', label: 'Favorites', color: '#F43F5E' },
] as const;

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const kb = 1024;
  const mb = kb * 1024;
  if (bytes >= mb) return `${(bytes / mb).toFixed(2)} MB`;
  if (bytes >= kb) return `${(bytes / kb).toFixed(1)} KB`;
  return `${bytes} B`;
}

export function AdminUsersClient({
  profiles,
  currentAdminId,
  toggleUserStatusAction,
}: AdminUsersClientProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [selectedUser, setSelectedUser] = useState<AdminUserRow | null>(null);

  // Filter AND sort descending by total storage used (highest usage at the top)
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return profiles
      .filter((p) => {
        if (statusFilter === 'active' && !p.is_active) return false;
        if (statusFilter === 'inactive' && p.is_active) return false;
        if (!q) return true;
        return (
          p.user_code.toLowerCase().includes(q) ||
          p.full_name.toLowerCase().includes(q) ||
          p.email.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.storage.totalBytes || 0) - (a.storage.totalBytes || 0));
  }, [profiles, query, statusFilter]);

  const maxUserBytes = useMemo(
    () => Math.max(1024, ...profiles.map((p) => p.storage.totalBytes || 0)),
    [profiles]
  );

  if (profiles.length === 0) {
    return (
      <AdminEmptyState
        icon={UserRoundCog}
        title="No User Profiles Loaded"
        description="Connect Supabase to view and manage registered scholar and administrator accounts."
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#E8E3D6] bg-white p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#777777] absolute start-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by Funun ID, name, or email..."
            className="w-full rounded-xl border border-[#E8E3D6] bg-[#FCFBF7] ps-9 pe-3 py-2 text-xs text-[#292929] focus:outline-none focus:border-[#C29D3D]"
          />
        </div>

        <div className="flex items-center gap-2">
          {(['all', 'active', 'inactive'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold capitalize border transition-colors ${
                statusFilter === st
                  ? 'bg-[#C29D3D] text-white border-[#C29D3D]'
                  : 'bg-[#FCFBF7] text-[#777777] border-[#E8E3D6] hover:border-[#C29D3D]'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Multi-Color Legend */}
      <div className="rounded-2xl border border-[#E8E3D6] bg-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#777777] shadow-2xs">
        <span className="font-semibold text-[#292929]">
          Sorted by highest storage usage ({filtered.length} users)
        </span>
        <div className="flex flex-wrap items-center gap-3">
          {STORAGE_COLORS.map((item) => (
            <span key={item.key} className="inline-flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: item.color }}
              />
              <span>{item.label}</span>
            </span>
          ))}
        </div>
      </div>

      {/* Stacked User Cards Ordered Highest Usage -> Lowest Usage */}
      <div className="space-y-3">
        {filtered.map((p, idx) => {
          const favBytes = p.storage.favoritesCount * 180;
          const segments = [
            { key: 'bookmarks', label: 'Bookmarks', bytes: p.storage.bookmarksBytes, color: '#C29D3D' },
            { key: 'notes', label: 'Notes', bytes: p.storage.notesBytes, color: '#10B981' },
            { key: 'annotations', label: 'Annotations', bytes: p.storage.annotationsBytes, color: '#F59E0B' },
            { key: 'aiChats', label: 'AI Chats', bytes: p.storage.aiChatsBytes, color: '#3B82F6' },
            { key: 'searches', label: 'Searches', bytes: p.storage.searchesBytes, color: '#8B5CF6' },
            { key: 'favorites', label: 'Favorites', bytes: favBytes, color: '#F43F5E' },
          ];

          const barWidthPct = Math.min(
            100,
            p.storage.totalBytes > 0
              ? Math.max(4, Math.round((p.storage.totalBytes / maxUserBytes) * 100))
              : 0
          );

          return (
            <button
              key={p.id}
              type="button"
              onClick={() => setSelectedUser(p)}
              className="w-full text-start rounded-2xl border border-[#E8E3D6] bg-white hover:border-[#C29D3D] hover:shadow-xs p-4 space-y-3 transition-all"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-7 h-7 rounded-lg bg-[#F7F0DE] text-[#967323] text-xs font-mono font-bold flex items-center justify-center shrink-0">
                    #{idx + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-bold text-[#292929] truncate">{p.full_name}</p>
                      <span className="text-[11px] font-mono font-bold text-[#967323]">
                        {p.user_code}
                      </span>
                      {p.roles.includes('admin') && (
                        <AdminStatusBadge status="gold" label="admin" />
                      )}
                    </div>
                    <p className="text-[11px] text-[#777777] truncate">{p.email}</p>
                  </div>
                </div>

                <AdminStatusBadge
                  status={p.is_active ? 'active' : 'inactive'}
                  label={p.is_active ? 'Active' : 'Inactive'}
                />
              </div>

              {/* Multi-Color Segmented Storage Flow Bar */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-medium text-[#777777] inline-flex items-center gap-1">
                    <Database className="w-3 h-3 text-[#C29D3D]" />
                    <span>Total Space Used</span>
                  </span>
                  <span className="font-mono font-bold text-[#292929]">
                    {formatBytes(p.storage.totalBytes)}
                  </span>
                </div>

                <div className="w-full h-2.5 rounded-full bg-[#F7F0DE] overflow-hidden">
                  {p.storage.totalBytes > 0 && (
                    <div
                      className="h-full flex overflow-hidden rounded-full"
                      style={{ width: `${barWidthPct}%` }}
                    >
                      {segments.map((seg) => {
                        if (seg.bytes <= 0) return null;
                        const segPct = (seg.bytes / p.storage.totalBytes) * 100;
                        return (
                          <div
                            key={seg.key}
                            style={{
                              width: `${Math.max(4, segPct)}%`,
                              backgroundColor: seg.color,
                            }}
                            title={`${seg.label}: ${formatBytes(seg.bytes)}`}
                          />
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              <div className="pt-2 border-t border-[#E8E3D6] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#777777]">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-[#C29D3D]" />
                    {p.storage.bookmarksCount} bm
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-[#10B981]" />
                    {p.storage.notesCount} notes
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-[#F59E0B]" />
                    {p.storage.annotationsCount} ann
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-[#3B82F6]" />
                    {p.storage.aiChatsCount} AI
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-[#8B5CF6]" />
                    {p.storage.searchesCount} search
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-[#F43F5E]" />
                    {p.storage.favoritesCount} fav
                  </span>
                </div>
                <span className="font-semibold text-[#967323] inline-flex items-center gap-0.5 shrink-0">
                  Details <ChevronRight className="w-3.5 h-3.5" />
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Per-User Storage & Activity Breakdown Modal */}
      <GoldGlassModal
        open={Boolean(selectedUser)}
        onClose={() => setSelectedUser(null)}
        title={selectedUser ? `${selectedUser.full_name} (${selectedUser.user_code})` : 'User Details'}
        icon={<UserRoundCog className="w-4 h-4 text-primary" />}
        maxWidthClass="max-w-md"
      >
        {selectedUser && (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl border border-[#E8E3D6] bg-[#FCFBF7] p-3 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold text-[#292929] truncate">{selectedUser.email}</p>
                <p className="text-[11px] text-[#777777]">
                  Provider: <span className="uppercase font-mono">{selectedUser.auth_provider}</span> · Joined{' '}
                  {new Date(selectedUser.created_at).toLocaleDateString()}
                </p>
              </div>
              <AdminStatusBadge
                status={selectedUser.is_active ? 'active' : 'inactive'}
                label={selectedUser.is_active ? 'Active' : 'Inactive'}
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#292929]">Database Storage Breakdown</span>
                <span className="font-mono font-bold text-[#967323]">
                  Total: {formatBytes(selectedUser.storage.totalBytes)}
                </span>
              </div>

              <div className="rounded-xl border border-[#E8E3D6] bg-white divide-y divide-[#E8E3D6]">
                {[
                  {
                    label: 'Bookmarks',
                    count: selectedUser.storage.bookmarksCount,
                    bytes: selectedUser.storage.bookmarksBytes,
                    color: '#C29D3D',
                    icon: Bookmark,
                  },
                  {
                    label: 'My Notes',
                    count: selectedUser.storage.notesCount,
                    bytes: selectedUser.storage.notesBytes,
                    color: '#10B981',
                    icon: StickyNote,
                  },
                  {
                    label: 'Annotations',
                    count: selectedUser.storage.annotationsCount,
                    bytes: selectedUser.storage.annotationsBytes,
                    color: '#F59E0B',
                    icon: Highlighter,
                  },
                  {
                    label: 'AI Research Chats',
                    count: selectedUser.storage.aiChatsCount,
                    bytes: selectedUser.storage.aiChatsBytes,
                    color: '#3B82F6',
                    icon: MessageSquare,
                  },
                  {
                    label: 'Search History',
                    count: selectedUser.storage.searchesCount,
                    bytes: selectedUser.storage.searchesBytes,
                    color: '#8B5CF6',
                    icon: History,
                  },
                  {
                    label: 'Favorites / Recent Books',
                    count: selectedUser.storage.favoritesCount,
                    bytes: selectedUser.storage.favoritesCount * 180,
                    color: '#F43F5E',
                    icon: Heart,
                  },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.label}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-2"
                    >
                      <span className="flex items-center gap-2 text-[#292929] font-medium">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: item.color }}
                        />
                        <Icon className="w-3.5 h-3.5 text-[#967323]" />
                        <span>{item.label}</span>
                      </span>
                      <span className="font-mono text-[#777777]">
                        <strong className="text-[#292929]">{item.count}</strong> items ·{' '}
                        {formatBytes(item.bytes)}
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
                  <input
                    type="hidden"
                    name="next_active"
                    value={selectedUser.is_active ? 'false' : 'true'}
                  />
                  <button
                    type="submit"
                    className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors ${
                      selectedUser.is_active
                        ? 'border border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                        : 'bg-[#C29D3D] text-white hover:bg-[#967323]'
                    }`}
                  >
                    {selectedUser.is_active ? 'Deactivate Account' : 'Activate Account'}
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
