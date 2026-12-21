import Link from 'next/link';
import { Database, Sparkles, Bookmark, StickyNote, MessageSquare, History, Heart, ArrowUpRight } from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { getAdminTelemetry } from '@/lib/admin/telemetry';
import { StorageMonitor } from '@/components/admin/StorageMonitor';
import { AdminPageHeader, AdminStatusBadge } from '@/components/admin/AdminPrimitives';
import { BarList } from '@/components/admin/charts';

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const kb = 1024;
  const mb = kb * 1024;
  const gb = mb * 1024;
  if (bytes >= gb) return `${(bytes / gb).toFixed(2)} GB`;
  if (bytes >= mb) return `${(bytes / mb).toFixed(1)} MB`;
  return `${Math.round(bytes / kb)} KB`;
}

export default async function AdminStatisticsPage() {
  const ctx = await getAuthContext();
  const telemetry = await getAdminTelemetry(ctx.isConfigured);
  const { storage } = telemetry;
  const db = storage.database;
  const totalDbBytes = db?.total_db_bytes || 0;

  const sumTables = (names: string[]) => {
    const matched = (db?.tables || []).filter((t) => names.includes(t.table_name));
    return {
      rows: matched.reduce((acc, t) => acc + (t.row_estimate || 0), 0),
      dataBytes: matched.reduce((acc, t) => acc + (t.data_bytes || 0), 0),
      indexBytes: matched.reduce((acc, t) => acc + (t.index_bytes || 0), 0),
      totalBytes: matched.reduce((acc, t) => acc + (t.total_bytes || 0), 0),
    };
  };

  const userStorageRows = [
    {
      label: 'Bookmarks',
      icon: Bookmark,
      color: 'bg-[#C29D3D]',
      ...sumTables(['bookmarks']),
    },
    {
      label: 'Notes & Annotations',
      icon: StickyNote,
      color: 'bg-emerald-500',
      ...sumTables(['personal_notes']),
    },
    {
      label: 'AI Research Chats',
      icon: MessageSquare,
      color: 'bg-blue-500',
      ...sumTables(['conversations', 'messages']),
    },
    {
      label: 'Search History',
      icon: History,
      color: 'bg-purple-500',
      ...sumTables(['search_history']),
    },
    {
      label: 'Favorites & Reading Progress',
      icon: Heart,
      color: 'bg-rose-500',
      ...sumTables(['reading_progress', 'profiles']),
    },
  ];

  const userTotalBytes = userStorageRows.reduce((acc, r) => acc + r.totalBytes, 0);

  const bottomServices = [
    {
      name: 'Supabase Database',
      icon: Database,
      href: undefined as string | undefined,
      status: ctx.isConfigured && !storage.databaseRpcMissing ? 'active' : 'pending',
      badge: ctx.isConfigured ? 'Connected' : 'Not Configured',
      detail: db
        ? `${(db.total_db_bytes / (1024 * 1024)).toFixed(1)} MB used • ${db.pages_count.toLocaleString()} pages`
        : 'Run 0006_storage_stats.sql for telemetry',
    },
    {
      name: 'Qdrant Vector DB',
      icon: Sparkles,
      href: '/admin/qdrant',
      status: storage.qdrant.reachable ? 'active' : 'failed',
      badge: storage.qdrant.reachable ? storage.qdrant.status || 'Online' : 'Unreachable',
      detail:
        storage.qdrant.pointsCount !== null
          ? `${storage.qdrant.pointsCount.toLocaleString()} vectors (${storage.qdrant.vectorSize || '?'}d) in ${storage.qdrant.collection}`
          : `Collection: ${storage.qdrant.collection}`,
    },
  ];

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Storage & Service Status"
        subtitle="Live PostgreSQL disk consumption, user feature storage breakdown, and database/vector service health."
        icon={Database}
      />

      {/* 1. VERY TOP: Pie / Circular Gauge & Capacity Estimator */}
      <StorageMonitor stats={db} rpcMissing={storage.databaseRpcMissing} />

      {db && db.tables.length > 0 && (
        <section className="rounded-2xl border border-[#E8E3D6] bg-white shadow-2xs p-4 sm:p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#292929]">Largest tables</h2>
          <BarList
            rows={[...db.tables]
              .sort((a, b) => b.total_bytes - a.total_bytes)
              .slice(0, 8)
              .map((t) => ({
                label: t.table_name,
                value: t.total_bytes,
                display: formatBytes(t.total_bytes),
                hint: `${totalDbBytes > 0 ? ((t.total_bytes / totalDbBytes) * 100).toFixed(1) : '0'}%`,
              }))}
          />
        </section>
      )}

      {/* 2. User Feature Storage Table (Total Share from Database) */}
      {db && (
        <section className="rounded-2xl border border-[#E8E3D6] bg-white overflow-hidden shadow-2xs">
          <div className="px-5 py-4 border-b border-[#E8E3D6] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#292929]">
                User Feature Storage Consumption
              </h2>
              <p className="text-[11px] text-[#777777]">
                Combined space used by user data out of {formatBytes(totalDbBytes)} total database
              </p>
            </div>
            <span className="text-xs font-mono font-bold text-[#967323] bg-[#F7F0DE] px-3 py-1 rounded-full">
              {formatBytes(userTotalBytes)} ({totalDbBytes > 0 ? ((userTotalBytes / totalDbBytes) * 100).toFixed(2) : '0'}%)
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FCFBF7] border-b border-[#E8E3D6] text-[#777777]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Feature</th>
                  <th className="px-4 py-3 font-semibold">Rows (Est.)</th>
                  <th className="px-4 py-3 font-semibold">Data Size</th>
                  <th className="px-4 py-3 font-semibold">Index Size</th>
                  <th className="px-4 py-3 font-semibold">Total Used</th>
                  <th className="px-4 py-3 font-semibold text-right">% of Total DB</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E3D6]">
                {userStorageRows.map((row) => {
                  const Icon = row.icon;
                  const sharePct =
                    totalDbBytes > 0 ? ((row.totalBytes / totalDbBytes) * 100).toFixed(2) : '0.00';
                  return (
                    <tr key={row.label} className="hover:bg-[#FCFBF7]">
                      <td className="px-4 py-3 font-semibold text-[#292929]">
                        <span className="inline-flex items-center gap-2">
                          <span className={`w-2.5 h-2.5 rounded-full ${row.color} shrink-0`} />
                          <Icon className="w-3.5 h-3.5 text-[#967323] shrink-0" />
                          <span>{row.label}</span>
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-[#777777]">
                        {row.rows.toLocaleString()}
                      </td>
                      <td className="px-4 py-3 font-mono text-[#777777]">
                        {formatBytes(row.dataBytes)}
                      </td>
                      <td className="px-4 py-3 font-mono text-[#777777]">
                        {formatBytes(row.indexBytes)}
                      </td>
                      <td className="px-4 py-3 font-mono font-bold text-[#292929]">
                        {formatBytes(row.totalBytes)}
                      </td>
                      <td className="px-4 py-3 font-mono text-right text-[#967323] font-semibold">
                        {sharePct}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* 3. VERY BOTTOM: Supabase Database & Qdrant Vector DB Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {bottomServices.map((svc) => {
          const Icon = svc.icon;
          const card = (
            <div
              key={svc.name}
              className={`rounded-2xl border border-[#E8E3D6] bg-white p-4 space-y-2 shadow-2xs ${
                svc.href ? 'hover:border-[#C29D3D] transition-colors' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-sm font-bold text-[#292929]">
                  <Icon className="w-4 h-4 text-[#C29D3D]" />
                  <span>{svc.name}</span>
                </span>
                <AdminStatusBadge status={svc.status} label={svc.badge} />
              </div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-[#777777] leading-relaxed">{svc.detail}</p>
                {svc.href && (
                  <span className="text-[11px] font-semibold text-[#967323] inline-flex items-center gap-0.5 shrink-0">
                    Inspect <ArrowUpRight className="w-3 h-3" />
                  </span>
                )}
              </div>
            </div>
          );
          return svc.href ? (
            <Link key={svc.name} href={svc.href} className="block">
              {card}
            </Link>
          ) : (
            card
          );
        })}
      </div>
    </div>
  );
}
