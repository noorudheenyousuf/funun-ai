import Link from 'next/link';
import { Database, Sparkles, Bookmark, StickyNote, MessageSquare, History, Heart, ArrowUpRight } from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { getAdminTelemetry } from '@/lib/admin/telemetry';
import { StorageMonitor, formatBytes } from '@/components/admin/StorageMonitor';
import { LargestTables } from '@/components/admin/LargestTables';
import { getHfStorageStats } from '@/lib/admin/hfStorage';
import { HfStorageCard } from '@/components/admin/HfStorageCard';
import { AdminPageHeader } from '@/components/admin/AdminPrimitives';

export default async function AdminStoragePage() {
  const ctx = await getAuthContext();
  const [telemetry, hf] = await Promise.all([getAdminTelemetry(ctx.isConfigured), getHfStorageStats()]);
  const { storage } = telemetry;
  const db = storage.database;
  const totalDbBytes = db?.total_db_bytes || 0;

  const sumTables = (names: string[]) => {
    const matched = (db?.tables || []).filter((t) => names.includes(t.table_name));
    return {
      rows: matched.reduce((acc, t) => acc + (t.row_estimate || 0), 0),
      totalBytes: matched.reduce((acc, t) => acc + (t.total_bytes || 0), 0),
    };
  };

  const userStorageRows = [
    { label: 'Bookmarks', icon: Bookmark, color: '#bd9d4f', ...sumTables(['bookmarks']) },
    { label: 'Notes', icon: StickyNote, color: '#4fb286', ...sumTables(['personal_notes']) },
    { label: 'AI chats', icon: MessageSquare, color: '#4f83e8', ...sumTables(['conversations', 'messages']) },
    { label: 'Search history', icon: History, color: '#9b5de5', ...sumTables(['search_history']) },
    { label: 'Favorites & progress', icon: Heart, color: '#dd5065', ...sumTables(['reading_progress', 'profiles']) },
  ].sort((a, b) => b.totalBytes - a.totalBytes);

  const userTotalBytes = userStorageRows.reduce((acc, r) => acc + r.totalBytes, 0);
  const userPct = totalDbBytes > 0 ? Math.round((userTotalBytes / totalDbBytes) * 100) : 0;

  const tables = [...(db?.tables || [])].sort((a, b) => b.total_bytes - a.total_bytes);

  const supabaseOk = ctx.isConfigured && !storage.databaseRpcMissing;
  const { qdrant } = storage;
  const qdrantOk = qdrant.reachable && qdrant.status?.toLowerCase() !== 'red';
  const tag = (ok: boolean) =>
    `rounded-full px-2.5 py-1 text-xs font-bold whitespace-nowrap capitalize ${
      ok ? 'bg-[#e5f5eb] text-[#146c3a]' : 'bg-red-50 text-red-700'
    }`;
  const card = 'rounded-[20px] border border-[#e8e2d2] bg-white p-4';
  const line = 'flex items-center justify-between gap-2 py-2.5 border-t border-[#f0ebdc] text-[13.5px]';

  return (
    <div className="max-w-xl lg:max-w-none mx-auto space-y-3 lg:space-y-5">
      <AdminPageHeader title="Storage" icon={Database} />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
      <StorageMonitor stats={db} />

      {db && tables.length > 0 && (
        <LargestTables
          total={tables.length}
          rows={tables.slice(0, 8).map((t) => ({
            name: t.table_name,
            bytes: t.total_bytes,
            size: formatBytes(t.total_bytes),
          }))}
        />
      )}

      {db && (
        <section className={card}>
          <h2 className="flex items-center justify-between text-[15px] font-bold text-[#292929] mb-2.5">
            User data
            <span className="text-xs font-semibold text-[#77736a]">
              {formatBytes(userTotalBytes)} · {userPct}%
            </span>
          </h2>
          {userStorageRows.map((row) => {
            const Icon = row.icon;
            return (
              <div key={row.label} className={line}>
                <span className="flex items-center gap-2 min-w-0">
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ background: row.color }} />
                  <Icon className="w-3.5 h-3.5 text-[#967323] shrink-0" />
                  <span className="truncate">{row.label}</span>
                </span>
                <span className="shrink-0">
                  <b>{formatBytes(row.totalBytes)}</b>
                  <span className="text-xs text-[#77736a]"> · {row.rows.toLocaleString('en-US')} rows</span>
                </span>
              </div>
            );
          })}
        </section>
      )}

      <HfStorageCard stats={hf} />

      <section className={`${card} ${db ? 'lg:col-span-2' : ''}`}>
        <h2 className="text-[15px] font-bold text-[#292929] mb-2.5">Services</h2>
        <div className={line}>
          <span className="flex items-center gap-2.5 min-w-0">
            <Database className="w-4 h-4 text-[#C29D3D] shrink-0" />
            <span className="min-w-0">
              Supabase
              <span className="block text-xs text-[#77736a]">
                {db ? `${db.pages_count.toLocaleString('en-US')} pages` : 'Run 0006_storage_stats.sql'}
              </span>
            </span>
          </span>
          <span className={tag(supabaseOk)}>● {ctx.isConfigured ? 'Connected' : 'Not configured'}</span>
        </div>
        <div className={line}>
          <span className="flex items-center gap-2.5 min-w-0">
            <Sparkles className="w-4 h-4 text-[#C29D3D] shrink-0" />
            <span className="min-w-0">
              Qdrant
              <span className="block text-xs text-[#77736a] truncate">
                {qdrant.pointsCount !== null
                  ? `${qdrant.pointsCount.toLocaleString('en-US')} vectors`
                  : qdrant.collection}
              </span>
            </span>
          </span>
          <span className="flex items-center gap-2 shrink-0">
            <Link
              href="/admin/qdrant"
              className="inline-flex items-center gap-0.5 py-1 text-xs font-semibold text-[#967323] hover:underline"
            >
              Inspect <ArrowUpRight className="w-3 h-3" />
            </Link>
            <span className={tag(qdrantOk)}>● {qdrant.reachable ? qdrant.status || 'Online' : 'Unreachable'}</span>
          </span>
        </div>
      </section>
      </div>
    </div>
  );
}
