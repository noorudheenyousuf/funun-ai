'use client';

import React, { useMemo, useState } from 'react';
import { ShieldCheck, Search } from 'lucide-react';
import { AdminEmptyState, AdminStatusBadge } from '@/components/admin/AdminPrimitives';
import { GoldGlassDropdown } from '@/components/ui/GoldGlassDropdown';
import type { UnifiedActivityEvent } from '@/lib/admin/telemetry';

export function AdminAuditLogsClient({ events }: { events: UnifiedActivityEvent[] }) {
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'admin' | 'user' | 'library'>('all');
  const [dateFilter, setDateFilter] = useState<string>('');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return events.filter((ev) => {
      if (categoryFilter !== 'all' && ev.category !== categoryFilter) return false;
      if (dateFilter && !ev.created_at.startsWith(dateFilter)) return false;
      if (!q) return true;
      return (
        ev.action.toLowerCase().includes(q) ||
        ev.actor.toLowerCase().includes(q) ||
        ev.resource.toLowerCase().includes(q) ||
        ev.details.toLowerCase().includes(q)
      );
    });
  }, [events, categoryFilter, dateFilter, query]);

  if (events.length === 0) {
    return (
      <AdminEmptyState
        icon={ShieldCheck}
        title="No Activity Events Recorded Yet"
        description="Admin mutations, user bookmarks, notes, AI research chats, and import jobs will appear here chronologically."
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#E8E3D6] bg-white p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 shadow-2xs">
        <div className="relative">
          <Search className="w-4 h-4 text-[#777777] absolute start-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search actor, action, details..."
            className="w-full rounded-xl border border-[#E8E3D6] bg-[#FCFBF7] ps-9 pe-3 py-2 text-xs text-[#292929] focus:outline-none focus:border-[#C29D3D]"
          />
        </div>

        <GoldGlassDropdown
          ariaLabel="Filter by activity category"
          modalTitle="Filter by Activity Category"
          value={categoryFilter}
          onChange={(val) =>
            setCategoryFilter(val as 'all' | 'admin' | 'user' | 'library')
          }
          options={[
            { value: 'all', label: `All Activities (${events.length})` },
            { value: 'admin', label: 'Admin Actions' },
            { value: 'user', label: 'User Activities' },
            { value: 'library', label: 'Library Imports' },
          ]}
        />

        <input
          type="date"
          value={dateFilter}
          onChange={(e) => setDateFilter(e.target.value)}
          aria-label="Filter by date"
          className="rounded-xl border border-[#E8E3D6] bg-[#FCFBF7] px-3 py-2 text-xs text-[#292929] focus:outline-none focus:border-[#C29D3D]"
        />
      </div>

      {/* Mobile Activity Cards (md:hidden) */}
      <div className="md:hidden space-y-2.5">
        {filtered.map((ev) => (
          <div
            key={ev.id}
            className="rounded-2xl border border-[#E8E3D6] bg-white p-3.5 space-y-1.5 shadow-2xs text-xs"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono font-bold text-[#967323]">{ev.action}</span>
              <AdminStatusBadge
                status={ev.category === 'admin' ? 'gold' : ev.category === 'user' ? 'active' : 'processing'}
                label={ev.category}
              />
            </div>
            <p className="font-semibold text-[#292929]">{ev.actor}</p>
            <p className="text-[#777777] truncate">{ev.details}</p>
            <p className="text-[10px] text-[#777777]">
              {new Date(ev.created_at).toLocaleString()}
            </p>
          </div>
        ))}
      </div>

      {/* Desktop Activity Table */}
      <div className="hidden md:block rounded-2xl border border-[#E8E3D6] bg-white overflow-x-auto shadow-2xs">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#FCFBF7] border-b border-[#E8E3D6] text-[#777777]">
            <tr>
              <th className="px-4 py-3 font-semibold">Category</th>
              <th className="px-4 py-3 font-semibold">Action</th>
              <th className="px-4 py-3 font-semibold">Actor</th>
              <th className="px-4 py-3 font-semibold">Details</th>
              <th className="px-4 py-3 font-semibold">Date &amp; Time</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E8E3D6]">
            {filtered.map((ev) => (
              <tr key={ev.id} className="hover:bg-[#FCFBF7]">
                <td className="px-4 py-3">
                  <AdminStatusBadge
                    status={ev.category === 'admin' ? 'gold' : ev.category === 'user' ? 'active' : 'processing'}
                    label={ev.category}
                  />
                </td>
                <td className="px-4 py-3 font-mono font-bold text-[#967323]">
                  {ev.action}
                </td>
                <td className="px-4 py-3 font-semibold text-[#292929]">{ev.actor}</td>
                <td className="px-4 py-3 text-[#777777] max-w-xs truncate">{ev.details}</td>
                <td className="px-4 py-3 text-[#777777] whitespace-nowrap">
                  {new Date(ev.created_at).toLocaleString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
