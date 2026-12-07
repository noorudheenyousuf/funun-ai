'use client';

import React, { useMemo, useState } from 'react';
import { ShieldCheck, Search } from 'lucide-react';
import { AdminEmptyState } from '@/components/admin/AdminPrimitives';
import type { AuditLogRecord } from '@/types/database';

export function AdminAuditLogsClient({ logs }: { logs: AuditLogRecord[] }) {
  const [actionFilter, setActionFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<string>('');
  const [query, setQuery] = useState('');

  const uniqueActions = useMemo(() => {
    return Array.from(new Set(logs.map((l) => l.action))).sort();
  }, [logs]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return logs.filter((log) => {
      if (actionFilter !== 'all' && log.action !== actionFilter) return false;
      if (dateFilter && !log.created_at.startsWith(dateFilter)) return false;
      if (!q) return true;
      return (
        log.action.toLowerCase().includes(q) ||
        log.target_table.toLowerCase().includes(q) ||
        (log.actor_user_id || '').toLowerCase().includes(q)
      );
    });
  }, [logs, actionFilter, dateFilter, query]);

  if (logs.length === 0) {
    return (
      <AdminEmptyState
        icon={ShieldCheck}
        title="No Audit Events Recorded Yet"
        description="Role grants, account activations, and book publications are logged automatically via database triggers."
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[#E8E3D6] dark:border-border bg-white dark:bg-surface p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[#777777] absolute start-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter action, resource, user..."
            className="w-full rounded-xl border border-[#E8E3D6] dark:border-border bg-[#FCFBF7] dark:bg-background ps-9 pe-3 py-2 text-xs text-[#292929] dark:text-foreground focus:outline-none focus:border-[#C29D3D]"
          />
        </div>

        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          aria-label="Filter by action type"
          className="rounded-xl border border-[#E8E3D6] dark:border-border bg-[#FCFBF7] dark:bg-background px-3 py-2 text-xs text-[#292929] dark:text-foreground focus:outline-none focus:border-[#C29D3D]"
        >
          <option value="all">All Action Types ({logs.length})</option>
          {uniqueActions.map((act) => (
            <option key={act} value={act}>
              {act}
            </option>
          ))}
        </select>

        <input
          type="date"
          value={dateFilter}
          onChange={(e) => setDateFilter(e.target.value)}
          aria-label="Filter by date"
          className="rounded-xl border border-[#E8E3D6] dark:border-border bg-[#FCFBF7] dark:bg-background px-3 py-2 text-xs text-[#292929] dark:text-foreground focus:outline-none focus:border-[#C29D3D]"
        />
      </div>

      {/* Mobile Audit Cards (md:hidden) */}
      <div className="md:hidden space-y-2.5">
        {filtered.map((log) => (
          <div
            key={log.id}
            className="rounded-2xl border border-[#E8E3D6] bg-white p-3.5 space-y-1.5 shadow-2xs text-xs"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono font-bold text-[#967323]">{log.action}</span>
              <span className="text-[10px] text-[#777777]">
                {new Date(log.created_at).toLocaleDateString()}
              </span>
            </div>
            <p className="text-[#777777]">
              Resource: <strong className="text-[#292929]">{log.target_table}</strong>
            </p>
          </div>
        ))}
      </div>

      {/* Desktop Audit Table */}
      <div className="hidden md:block rounded-2xl border border-[#E8E3D6] bg-white overflow-x-auto shadow-2xs">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#FCFBF7] dark:bg-muted/60 border-b border-[#E8E3D6] dark:border-border text-[#777777] dark:text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-semibold">Action Type</th>
              <th className="px-4 py-3 font-semibold">Affected Resource</th>
              <th className="px-4 py-3 font-semibold">Actor ID</th>
              <th className="px-4 py-3 font-semibold">Timestamp</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E8E3D6] dark:divide-border">
            {filtered.map((log) => (
              <tr key={log.id} className="hover:bg-[#FCFBF7] dark:hover:bg-muted/30">
                <td className="px-4 py-3 font-mono font-bold text-[#967323] dark:text-primary">
                  {log.action}
                </td>
                <td className="px-4 py-3 text-[#292929] dark:text-foreground">
                  {log.target_table}
                  {log.target_record_id ? (
                    <span className="text-[10px] font-mono text-[#777777] ms-1.5">
                      ({log.target_record_id.slice(0, 8)}…)
                    </span>
                  ) : null}
                </td>
                <td className="px-4 py-3 font-mono text-[11px] text-[#777777]">
                  {log.actor_user_id ? `${log.actor_user_id.slice(0, 8)}…` : 'System'}
                </td>
                <td className="px-4 py-3 text-[#777777] whitespace-nowrap">
                  {new Date(log.created_at).toLocaleString()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
