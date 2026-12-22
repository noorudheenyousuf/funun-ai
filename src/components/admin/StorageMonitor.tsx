import React from 'react';
import { AlertTriangle } from 'lucide-react';

export interface TableStorageStat {
  table_name: string;
  row_estimate: number;
  data_bytes: number;
  index_bytes: number;
  total_bytes: number;
}

export interface DatabaseStorageStats {
  total_db_bytes: number;
  books_count: number;
  pages_count: number;
  blocks_count: number;
  tables: TableStorageStat[];
  measured_at: string;
}

const MB = 1024 * 1024;
/** Supabase free tier database limit */
const QUOTA_MB = 500;

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes >= 1024 * MB) return `${(bytes / (1024 * MB)).toFixed(2)} GB`;
  if (bytes >= MB) return `${(bytes / MB).toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

/** Green usage hero (ring + capacity estimate) and the data / index / other breakdown. */
export function StorageMonitor({ stats }: { stats: DatabaseStorageStats | null }) {
  if (!stats) {
    return (
      <div className="rounded-[20px] border border-amber-500/40 bg-amber-500/10 p-4 space-y-2 text-xs">
        <div className="flex items-center gap-2 font-bold text-amber-800">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>Storage Monitor SQL Function Pending</span>
        </div>
        <p className="text-[#777777] leading-relaxed">
          Run <code className="font-mono font-semibold text-[#292929] break-all">supabase/migrations/0006_storage_stats.sql</code> once
          inside Supabase SQL Editor to see live storage figures.
        </p>
      </div>
    );
  }

  const quotaBytes = QUOTA_MB * MB;
  const usedBytes = stats.total_db_bytes;
  const freeBytes = Math.max(0, quotaBytes - usedBytes);
  const usedPct = Math.min(100, (usedBytes / quotaBytes) * 100);
  const ringColor = usedPct >= 85 ? '#dc2626' : usedPct >= 60 ? '#d97706' : '#2f8a62';

  const libraryBytes = stats.tables
    .filter((t) =>
      ['books', 'volumes', 'pages', 'book_sections', 'text_blocks', 'embeddings'].includes(t.table_name)
    )
    .reduce((acc, t) => acc + (t.total_bytes || 0), 0);
  const perBook = stats.books_count > 0 ? libraryBytes / stats.books_count : 0;
  const perPage = stats.pages_count > 0 ? libraryBytes / stats.pages_count : 0;
  const fit = (avg: number) => (avg > 0 ? `~${Math.floor(freeBytes / avg).toLocaleString('en-US')}` : '—');

  const dataBytes = stats.tables.reduce((acc, t) => acc + (t.data_bytes || 0), 0);
  const indexBytes = stats.tables.reduce((acc, t) => acc + (t.index_bytes || 0), 0);
  const parts = [
    { label: 'Data', bytes: dataBytes, color: '#2f8a62' },
    { label: 'Indexes', bytes: indexBytes, color: '#bd9d4f' },
    { label: 'Other', bytes: Math.max(0, usedBytes - dataBytes - indexBytes), color: '#cfc9b8' },
  ];

  return (
    <>
      <section className="rounded-[20px] border border-[#c9e7d8] bg-gradient-to-br from-[#f2fbf6] to-[#dcf1e6] p-4 text-[#123d2c]">
        <div className="flex items-center gap-4">
          <div
            aria-hidden
            className="w-[108px] h-[108px] shrink-0 rounded-full grid place-items-center"
            style={{ background: `conic-gradient(${ringColor} ${usedPct}%, #fff 0)` }}
          >
            <div className="w-[86px] h-[86px] rounded-full bg-[#eaf7f0] grid place-items-center text-[21px] font-extrabold">
              {usedPct.toFixed(1)}%
            </div>
          </div>
          <div className="min-w-0">
            <p className="text-[28px] font-bold leading-tight">{formatBytes(usedBytes)}</p>
            <p className="text-[13px] text-[#56796a]">used of {QUOTA_MB} MB</p>
            <p className="text-[13px] text-[#56796a]">{formatBytes(freeBytes)} free</p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 mt-3.5">
          {[
            { value: fit(perBook), label: 'more books' },
            { value: fit(perPage), label: 'more pages' },
          ].map((item) => (
            <div key={item.label} className="rounded-[14px] bg-white px-3 py-2 text-xs text-[#56796a]">
              <b className="block text-[19px] text-[#123d2c]">{item.value}</b>
              {item.label}
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-[20px] border border-[#e8e2d2] bg-white p-4 flex flex-col">
        <h2 className="text-[15px] font-bold text-[#292929] mb-2.5">Breakdown</h2>
        <div aria-hidden className="lg:mt-auto flex gap-0.5 h-3 lg:h-5 rounded-full overflow-hidden mb-3">
          {parts.map((p) => (
            <span key={p.label} style={{ flex: `${p.bytes} 1 0%`, background: p.color }} />
          ))}
        </div>
        <div className="lg:mb-auto grid grid-cols-3 text-xs text-[#77736a]">
          {parts.map((p) => (
            <div key={p.label}>
              <span className="inline-block w-2 h-2 rounded-full me-1.5" style={{ background: p.color }} />
              {p.label}
              <b className="block text-sm text-[#292929]">{formatBytes(p.bytes)}</b>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
