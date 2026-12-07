'use client';

import React, { useMemo, useState } from 'react';
import { Search, UserRoundCog } from 'lucide-react';
import { AdminEmptyState, AdminStatusBadge } from '@/components/admin/AdminPrimitives';
import type { ProfileRecord } from '@/types/database';

export interface AdminUserRow extends ProfileRecord {
  roles: string[];
}

interface AdminUsersClientProps {
  profiles: AdminUserRow[];
  currentAdminId?: string;
  initialStatusFilter?: 'all' | 'active' | 'inactive';
  toggleUserStatusAction: (formData: FormData) => Promise<void>;
}

export function AdminUsersClient({
  profiles,
  currentAdminId,
  initialStatusFilter = 'all',
  toggleUserStatusAction,
}: AdminUsersClientProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>(
    initialStatusFilter
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return profiles.filter((p) => {
      if (statusFilter === 'active' && !p.is_active) return false;
      if (statusFilter === 'inactive' && p.is_active) return false;
      if (!q) return true;
      return (
        p.user_code.toLowerCase().includes(q) ||
        p.full_name.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q)
      );
    });
  }, [profiles, query, statusFilter]);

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
      <div className="rounded-2xl border border-[#E8E3D6] dark:border-border bg-white dark:bg-surface p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#777777] absolute start-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by Funun ID, name, or email..."
            className="w-full rounded-xl border border-[#E8E3D6] dark:border-border bg-[#FCFBF7] dark:bg-background ps-9 pe-3 py-2 text-xs text-[#292929] dark:text-foreground focus:outline-none focus:border-[#C29D3D]"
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
                  : 'bg-[#FCFBF7] dark:bg-background text-[#777777] border-[#E8E3D6] dark:border-border hover:border-[#C29D3D]'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Mobile User Cards (md:hidden) */}
      <div className="md:hidden space-y-3">
        {filtered.map((p) => (
          <div
            key={p.id}
            className="rounded-2xl border border-[#E8E3D6] bg-white p-4 space-y-2.5 shadow-2xs"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <span className="text-[11px] font-mono font-bold text-[#967323]">
                  {p.user_code}
                </span>
                <p className="text-sm font-bold text-[#292929] truncate">{p.full_name}</p>
                <p className="text-[11px] text-[#777777] truncate">{p.email}</p>
              </div>
              <AdminStatusBadge
                status={p.is_active ? 'active' : 'inactive'}
                label={p.is_active ? 'Active' : 'Inactive'}
              />
            </div>
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E8E3D6]">
              <div className="flex flex-wrap gap-1">
                {(p.roles.length > 0 ? p.roles : ['user']).map((r) => (
                  <AdminStatusBadge
                    key={r}
                    status={r === 'admin' ? 'gold' : 'neutral'}
                    label={r}
                  />
                ))}
              </div>
              {p.id !== currentAdminId && (
                <form action={toggleUserStatusAction}>
                  <input type="hidden" name="target_user_id" value={p.id} />
                  <input type="hidden" name="next_active" value={p.is_active ? 'false' : 'true'} />
                  <button
                    type="submit"
                    className="px-3 py-1 rounded-lg border border-[#E8E3D6] text-xs font-semibold text-[#292929]"
                  >
                    {p.is_active ? 'Deactivate' : 'Activate'}
                  </button>
                </form>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Desktop Users Table */}
      <div className="hidden md:block rounded-2xl border border-[#E8E3D6] bg-white overflow-x-auto shadow-2xs">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#FCFBF7] dark:bg-muted/60 border-b border-[#E8E3D6] dark:border-border text-[#777777] dark:text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-semibold">Funun ID</th>
              <th className="px-4 py-3 font-semibold">Full Name</th>
              <th className="px-4 py-3 font-semibold">Email</th>
              <th className="px-4 py-3 font-semibold">Provider</th>
              <th className="px-4 py-3 font-semibold">Role</th>
              <th className="px-4 py-3 font-semibold">Status</th>
              <th className="px-4 py-3 font-semibold">Registered</th>
              <th className="px-4 py-3 font-semibold text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E8E3D6] dark:divide-border">
            {filtered.map((p) => (
              <tr key={p.id} className="hover:bg-[#FCFBF7] dark:hover:bg-muted/30">
                <td className="px-4 py-3 font-mono font-bold text-[#967323] dark:text-primary">
                  {p.user_code}
                </td>
                <td className="px-4 py-3 font-semibold text-[#292929] dark:text-foreground">
                  {p.full_name}
                </td>
                <td className="px-4 py-3 text-[#777777]">{p.email}</td>
                <td className="px-4 py-3 uppercase font-mono text-[11px]">{p.auth_provider}</td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap gap-1">
                    {(p.roles.length > 0 ? p.roles : ['user']).map((r) => (
                      <AdminStatusBadge
                        key={r}
                        status={r === 'admin' ? 'gold' : 'neutral'}
                        label={r}
                      />
                    ))}
                  </div>
                </td>
                <td className="px-4 py-3">
                  <AdminStatusBadge
                    status={p.is_active ? 'active' : 'inactive'}
                    label={p.is_active ? 'Active' : 'Inactive'}
                  />
                </td>
                <td className="px-4 py-3 text-[#777777] whitespace-nowrap">
                  {new Date(p.created_at).toLocaleDateString()}
                </td>
                <td className="px-4 py-3 text-right">
                  {p.id !== currentAdminId && (
                    <form action={toggleUserStatusAction}>
                      <input type="hidden" name="target_user_id" value={p.id} />
                      <input type="hidden" name="next_active" value={p.is_active ? 'false' : 'true'} />
                      <button
                        type="submit"
                        className="px-3 py-1 rounded-lg border border-[#E8E3D6] hover:border-[#C29D3D] text-xs font-semibold text-[#292929] dark:text-foreground transition-colors"
                      >
                        {p.is_active ? 'Deactivate' : 'Activate'}
                      </button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
