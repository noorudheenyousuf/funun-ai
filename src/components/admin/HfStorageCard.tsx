import { CloudUpload } from 'lucide-react';
import type { HfStorageStats } from '@/lib/admin/hfStorage';
import { Donut } from '@/components/admin/charts';
import { formatBytes } from '@/components/admin/StorageMonitor';

/** Book files on Hugging Face: used vs limit, how many books, how many more fit. */
export function HfStorageCard({ stats }: { stats: HfStorageStats | null }) {
  const card = 'rounded-[20px] border border-[#e8e2d2] bg-white p-4';
  if (!stats) {
    return (
      <section className={card}>
        <h2 className="text-[15px] font-bold text-[#292929] mb-2 flex items-center gap-2">
          <CloudUpload className="w-4 h-4 text-[#C29D3D]" /> Book files (Hugging Face)
        </h2>
        <p className="text-xs text-[#777777]">Could not read Hugging Face right now. Check HF_TOKEN and try again in a minute.</p>
      </section>
    );
  }
  const free = Math.max(0, stats.limitBytes - stats.usedBytes);
  const pct = Math.min(100, (stats.usedBytes / stats.limitBytes) * 100);
  const stat = (label: string, value: string) => (
    <div className="rounded-xl bg-[#FCFBF7] border border-[#f0ebdc] px-3 py-2.5">
      <p className="text-[11px] text-[#77736a]">{label}</p>
      <p className="text-base font-bold text-[#292929] tabular-nums">{value}</p>
    </div>
  );
  return (
    <section className={`${card} lg:col-span-2`}>
      <h2 className="flex items-center justify-between gap-2 text-[15px] font-bold text-[#292929] mb-3">
        <span className="flex items-center gap-2">
          <CloudUpload className="w-4 h-4 text-[#C29D3D]" /> Book files (Hugging Face)
        </span>
        <span className="text-xs font-semibold text-[#77736a]">{pct < 1 ? pct.toFixed(1) : Math.round(pct)}% used</span>
      </h2>
      <div className="grid grid-cols-1 sm:grid-cols-[auto_1fr] gap-4 items-center">
        <div className="justify-self-center">
          <Donut
            centerValue={formatBytes(stats.usedBytes)}
            centerLabel={`of ${formatBytes(stats.limitBytes)}`}
            segments={[
              { label: 'Used', value: stats.usedBytes, color: '#C29D3D' },
              { label: 'Free', value: free, color: '#F1EBDA' },
            ]}
          />
        </div>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            {stat('Books stored', stats.books.toLocaleString('en-US'))}
            {stat('Files (volumes)', stats.files.toLocaleString('en-US'))}
            {stat('Space left', formatBytes(free))}
            {stat('More books that fit', `~${stats.booksCanAdd.toLocaleString('en-US')}`)}
            {stat('Average book', formatBytes(stats.avgBookBytes))}
            {stat('Limit', formatBytes(stats.limitBytes))}
          </div>
          {stats.largest.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-[#77736a] mb-1">Largest books</p>
              {stats.largest.map((b) => (
                <div key={b.slug} className="flex items-center justify-between gap-2 py-1.5 border-t border-[#f0ebdc] text-[13px]">
                  <span className="truncate font-mono text-xs">{b.slug}</span>
                  <span className="shrink-0">
                    <b>{formatBytes(b.bytes)}</b>
                    <span className="text-xs text-[#77736a]"> · {b.files} files</span>
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      <p className="text-[11px] text-[#777777] mt-3">
        The limit ({formatBytes(stats.limitBytes)}) is set by HF_STORAGE_LIMIT_GB (default 100 GB, the free private-storage limit; a public dataset has no fixed cap) and is not read from Hugging Face. The book count is an estimate from average size.
      </p>
    </section>
  );
}
