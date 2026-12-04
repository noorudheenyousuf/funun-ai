'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Database,
  HardDrive,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  BookOpen,
  FileText,
  ArrowUpRight,
} from 'lucide-react';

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

interface StorageMonitorProps {
  stats: DatabaseStorageStats | null;
  rpcMissing?: boolean;
  compact?: boolean;
}

const MB = 1024 * 1024;
const KB = 1024;

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes >= 1024 * MB) return `${(bytes / (1024 * MB)).toFixed(2)} GB`;
  if (bytes >= MB) return `${(bytes / MB).toFixed(1)} MB`;
  return `${Math.round(bytes / KB)} KB`;
}

export function StorageMonitor({
  stats,
  rpcMissing = false,
  compact = false,
}: StorageMonitorProps) {
  const [planQuotaMb, setPlanQuotaMb] = useState<number>(500); // 500 MB Free Tier default

  if (rpcMissing || !stats) {
    return (
      <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-5 space-y-2 text-xs">
        <div className="flex items-center gap-2 font-bold text-amber-800 dark:text-amber-300">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>Storage Monitor SQL Function Pending</span>
        </div>
        <p className="text-muted-foreground leading-relaxed">
          Run <code className="font-mono font-semibold text-foreground">supabase/migrations/0006_storage_stats.sql</code> once inside Supabase SQL Editor to activate live MB graphs and table-level storage telemetry.
        </p>
      </div>
    );
  }

  const quotaBytes = planQuotaMb * MB;
  const usedBytes = stats.total_db_bytes;
  const remainingBytes = Math.max(0, quotaBytes - usedBytes);
  const usedPct = Math.min(100, (usedBytes / quotaBytes) * 100);

  const health =
    usedPct >= 85
      ? {
          label: 'Critical — Near Limit',
          labelAr: 'ممتلئ تقريباً',
          stroke: '#DC2626',
          bar: 'bg-red-600',
          badge: 'bg-red-500/15 text-red-700 dark:text-red-400',
        }
      : usedPct >= 60
      ? {
          label: 'Moderate Usage',
          labelAr: 'استخدام متوسط',
          stroke: '#D97706',
          bar: 'bg-amber-500',
          badge: 'bg-amber-500/15 text-amber-800 dark:text-amber-300',
        }
      : {
          label: 'Healthy Space',
          labelAr: 'مساحة جيدة',
          stroke: '#16A34A',
          bar: 'bg-emerald-600',
          badge: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
        };

  // Sum public table data vs indexes
  const totalDataBytes = stats.tables.reduce((acc, t) => acc + (t.data_bytes || 0), 0);
  const totalIndexBytes = stats.tables.reduce((acc, t) => acc + (t.index_bytes || 0), 0);
  const libraryBytes = stats.tables
    .filter((t) =>
      ['books', 'volumes', 'pages', 'book_sections', 'text_blocks', 'embeddings'].includes(
        t.table_name
      )
    )
    .reduce((acc, t) => acc + (t.total_bytes || 0), 0);

  const avgBytesPerBook = stats.books_count > 0 ? libraryBytes / stats.books_count : 0;
  const avgBytesPerPage = stats.pages_count > 0 ? libraryBytes / stats.pages_count : 0;
  const estMoreBooks = avgBytesPerBook > 0 ? Math.floor(remainingBytes / avgBytesPerBook) : null;
  const estMorePages = avgBytesPerPage > 0 ? Math.floor(remainingBytes / avgBytesPerPage) : null;

  // Radial gauge geometry
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (usedPct / 100) * circumference;

  // Compact strip for /admin Overview
  if (compact) {
    return (
      <div className="rounded-2xl border border-border bg-surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-primary-soft text-primary-strong flex items-center justify-center">
              <HardDrive className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-foreground">
                Supabase Storage Status • مساحة قاعدة البيانات
              </h2>
              <p className="text-[11px] text-muted-foreground">
                {formatBytes(usedBytes)} used of {planQuotaMb} MB Free Tier ({formatBytes(remainingBytes)} free)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${health.badge}`}>
              {usedPct.toFixed(1)}% • {health.label}
            </span>
            <Link
              href="/admin/statistics"
              className="inline-flex items-center gap-1 text-xs font-semibold text-primary-strong hover:underline"
            >
              <span>Full Graph</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        <div className="w-full h-3 rounded-full bg-muted overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-500 ${health.bar}`}
            style={{ width: `${Math.max(2, usedPct)}%` }}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
          <span>
            Library: <strong className="text-foreground">{stats.books_count} books</strong> •{' '}
            <strong className="text-foreground">{stats.pages_count.toLocaleString()} pages</strong>
          </span>
          {estMoreBooks !== null && (
            <span>
              Est. remaining capacity:{' '}
              <strong className="text-foreground">~{estMoreBooks} more books</strong> (~
              {estMorePages?.toLocaleString()} pages)
            </span>
          )}
        </div>
      </div>
    );
  }

  const topTables = stats.tables.slice(0, 8);
  const maxTableBytes = Math.max(1, ...topTables.map((t) => t.total_bytes));

  return (
    <div className="space-y-6">
      {/* Top Visual Hero Card: Radial Donut Gauge + Capacity Estimator */}
      <div className="rounded-2xl border border-border bg-surface p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
          <div className="flex items-center gap-2">
            <HardDrive className="w-5 h-5 text-primary" />
            <div>
              <h2 className="text-base font-bold text-foreground">
                Live PostgreSQL Disk Usage • استهلاك مساحة قاعدة البيانات
              </h2>
              <p className="text-[11px] text-muted-foreground">
                Measured live via <code className="font-mono">pg_database_size()</code>
              </p>
            </div>
          </div>

          {/* Plan Limit Switcher (500 MB Free vs 8 GB Pro) */}
          <div className="inline-flex rounded-xl border border-border bg-background p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setPlanQuotaMb(500)}
              className={`px-3 py-1 rounded-lg transition-colors ${
                planQuotaMb === 500
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Free (500 MB)
            </button>
            <button
              type="button"
              onClick={() => setPlanQuotaMb(8192)}
              className={`px-3 py-1 rounded-lg transition-colors ${
                planQuotaMb === 8192
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Pro (8 GB)
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
          {/* Radial Donut Gauge */}
          <div className="md:col-span-4 flex flex-col items-center justify-center space-y-2">
            <div className="relative w-32 h-32">
              <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
                <circle
                  cx="50"
                  cy="50"
                  r={radius}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="10"
                  className="text-muted"
                />
                <circle
                  cx="50"
                  cy="50"
                  r={radius}
                  fill="none"
                  stroke={health.stroke}
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-2xl font-extrabold text-foreground">
                  {usedPct.toFixed(1)}%
                </span>
                <span className="text-[10px] font-semibold text-muted-foreground">USED</span>
              </div>
            </div>
            <span className={`inline-flex items-center gap-1 text-xs font-bold px-3 py-1 rounded-full ${health.badge}`}>
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>
                {health.label} • {health.labelAr}
              </span>
            </span>
          </div>

          {/* Key Metric Cards */}
          <div className="md:col-span-8 grid grid-cols-2 gap-3.5">
            <div className="rounded-xl border border-border bg-background p-4 space-y-1">
              <span className="text-[11px] text-muted-foreground">Total Space Used</span>
              <p className="text-xl font-extrabold text-foreground">{formatBytes(usedBytes)}</p>
              <p className="text-[11px] text-muted-foreground">
                of {planQuotaMb >= 1024 ? `${planQuotaMb / 1024} GB` : `${planQuotaMb} MB`} limit
              </p>
            </div>

            <div className="rounded-xl border border-border bg-background p-4 space-y-1">
              <span className="text-[11px] text-muted-foreground">Remaining Free Space</span>
              <p className="text-xl font-extrabold text-emerald-600 dark:text-emerald-400">
                {formatBytes(remainingBytes)}
              </p>
              <p className="text-[11px] text-muted-foreground">
                {(100 - usedPct).toFixed(1)}% available
              </p>
            </div>

            <div className="rounded-xl border border-border bg-background p-4 space-y-1">
              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                <span>Est. More Books Fit</span>
                <BookOpen className="w-3.5 h-3.5 text-primary" />
              </div>
              <p className="text-xl font-extrabold text-foreground">
                {estMoreBooks !== null ? `~${estMoreBooks}` : '—'}
              </p>
              <p className="text-[11px] text-muted-foreground">
                Avg {avgBytesPerBook > 0 ? formatBytes(avgBytesPerBook) : '—'} / book
              </p>
            </div>

            <div className="rounded-xl border border-border bg-background p-4 space-y-1">
              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                <span>Est. More Pages Fit</span>
                <FileText className="w-3.5 h-3.5 text-primary" />
              </div>
              <p className="text-xl font-extrabold text-foreground">
                {estMorePages !== null ? `~${estMorePages.toLocaleString()}` : '—'}
              </p>
              <p className="text-[11px] text-muted-foreground">
                Avg {avgBytesPerPage > 0 ? `${(avgBytesPerPage / KB).toFixed(1)} KB` : '—'} / page
              </p>
            </div>
          </div>
        </div>

        {/* Full-Width Progress Bar */}
        <div className="space-y-1.5">
          <div className="w-full h-3.5 rounded-full bg-muted overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${health.bar}`}
              style={{ width: `${Math.max(2, usedPct)}%` }}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between text-[11px] text-muted-foreground">
            <span>
              Table Data: <strong className="text-foreground">{formatBytes(totalDataBytes)}</strong>
            </span>
            <span>
              Search &amp; Vector Indexes:{' '}
              <strong className="text-foreground">{formatBytes(totalIndexBytes)}</strong>
            </span>
          </div>
        </div>
      </div>

      {/* Stacked Horizontal Bar Graph: Top Storage Consumers (Data vs Indexes) */}
      <div className="rounded-2xl border border-border bg-surface p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-foreground">
              Storage Breakdown by Table (Data vs. Indexes Graph)
            </h3>
            <p className="text-[11px] text-muted-foreground">
              Visual comparison of raw text data vs. PostgreSQL FTS/Trigram/pgvector indexes
            </p>
          </div>
          <div className="flex items-center gap-4 text-[11px]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-xs bg-primary" />
              <span>Table Data</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-xs bg-amber-500/80" />
              <span>Indexes (FTS/GIN/HNSW)</span>
            </span>
          </div>
        </div>

        <div className="space-y-3">
          {topTables.map((t) => {
            const dataPct = (t.data_bytes / maxTableBytes) * 100;
            const idxPct = (t.index_bytes / maxTableBytes) * 100;
            return (
              <div key={t.table_name} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono font-bold text-foreground">{t.table_name}</span>
                  <span className="font-mono text-muted-foreground">
                    <strong className="text-foreground">{formatBytes(t.total_bytes)}</strong> (
                    {t.row_estimate.toLocaleString()} rows)
                  </span>
                </div>
                <div className="w-full h-3 rounded-full bg-muted overflow-hidden flex">
                  <div
                    className="h-full bg-primary"
                    style={{ width: `${Math.max(t.data_bytes > 0 ? 1 : 0, dataPct)}%` }}
                    title={`Data: ${formatBytes(t.data_bytes)}`}
                  />
                  <div
                    className="h-full bg-amber-500/80"
                    style={{ width: `${Math.max(t.index_bytes > 0 ? 1 : 0, idxPct)}%` }}
                    title={`Indexes: ${formatBytes(t.index_bytes)}`}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Complete Table Details */}
      <div className="rounded-2xl border border-border bg-surface overflow-x-auto">
        <div className="px-5 py-3.5 border-b border-border flex items-center gap-2">
          <Database className="w-4 h-4 text-primary" />
          <h3 className="text-sm font-bold text-foreground">
            All Public Schema Tables ({stats.tables.length})
          </h3>
        </div>
        <table className="w-full text-left text-xs">
          <thead className="bg-muted/60 border-b border-border text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-semibold">Table</th>
              <th className="px-4 py-3 font-semibold">Rows (Est.)</th>
              <th className="px-4 py-3 font-semibold">Data Size</th>
              <th className="px-4 py-3 font-semibold">Index Size</th>
              <th className="px-4 py-3 font-semibold">Total Size</th>
              <th className="px-4 py-3 font-semibold">RLS</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {stats.tables.map((t) => (
              <tr key={t.table_name} className="hover:bg-muted/30">
                <td className="px-4 py-2.5 font-mono font-bold text-foreground">{t.table_name}</td>
                <td className="px-4 py-2.5 font-mono">{t.row_estimate.toLocaleString()}</td>
                <td className="px-4 py-2.5 font-mono">{formatBytes(t.data_bytes)}</td>
                <td className="px-4 py-2.5 font-mono">{formatBytes(t.index_bytes)}</td>
                <td className="px-4 py-2.5 font-mono font-bold text-primary-strong">
                  {formatBytes(t.total_bytes)}
                </td>
                <td className="px-4 py-2.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
