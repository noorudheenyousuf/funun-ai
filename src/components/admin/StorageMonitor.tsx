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
  ChevronDown,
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
  heroOnly?: boolean;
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
  heroOnly = false,
}: StorageMonitorProps) {
  const [planQuotaMb, setPlanQuotaMb] = useState<number>(500); // 500 MB Free Tier default
  const [showTableGraph, setShowTableGraph] = useState(false);
  const [showAllTables, setShowAllTables] = useState(false);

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
          stroke: '#DC2626',
          bar: 'bg-red-600',
          badge: 'bg-red-500/15 text-red-700',
        }
      : usedPct >= 60
      ? {
          label: 'Moderate Usage',
          stroke: '#D97706',
          bar: 'bg-amber-500',
          badge: 'bg-amber-500/15 text-amber-800',
        }
      : {
          label: 'Healthy Space',
          stroke: '#16A34A',
          bar: 'bg-emerald-600',
          badge: 'bg-emerald-500/15 text-emerald-700',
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
                Supabase Storage Status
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
                Live PostgreSQL Disk Usage
              </h2>
              {!heroOnly && (
                <p className="text-[11px] text-muted-foreground">
                  Measured live via <code className="font-mono">pg_database_size()</code>
                </p>
              )}
            </div>
          </div>

          {heroOnly ? (
            <Link
              href="/admin/statistics"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#967323] hover:underline"
            >
              <span>Full Details</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          ) : (
            /* Plan Limit Switcher (500 MB Free vs 8 GB Pro) */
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
          )}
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
              <span>{health.label}</span>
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

      {!heroOnly && (
        <>
          {/* Collapsible Stacked Horizontal Bar Graph: Top Storage Consumers (Data vs Indexes) */}
      <div className="rounded-2xl border border-[#E8E3D6] bg-white overflow-hidden shadow-2xs">
        <button
          type="button"
          onClick={() => setShowTableGraph((v) => !v)}
          className="w-full px-5 py-4 flex items-center justify-between gap-3 hover:bg-[#FCFBF7] transition-colors text-start"
        >
          <div>
            <h3 className="text-sm font-bold text-[#292929]">
              Storage Breakdown by Table (Data vs. Indexes Graph)
            </h3>
            <p className="text-[11px] text-[#777777]">
              Click to {showTableGraph ? 'hide' : 'view'} top {topTables.length} tables visual comparison
            </p>
          </div>
          <ChevronDown
            className={`w-4 h-4 text-[#777777] transition-transform shrink-0 ${
              showTableGraph ? 'rotate-180' : ''
            }`}
          />
        </button>

        {showTableGraph && (
          <div className="px-5 pb-5 pt-2 border-t border-[#E8E3D6] space-y-4">
            <div className="flex items-center justify-end gap-4 text-[11px]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-primary" />
                <span>Table Data</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded-xs bg-amber-500/80" />
                <span>Indexes (FTS/GIN/HNSW)</span>
              </span>
            </div>

            <div className="space-y-3">
              {topTables.map((t) => {
                const dataPct = (t.data_bytes / maxTableBytes) * 100;
                const idxPct = (t.index_bytes / maxTableBytes) * 100;
                return (
                  <div key={t.table_name} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-bold text-[#292929]">{t.table_name}</span>
                      <span className="font-mono text-[#777777]">
                        <strong className="text-[#292929]">{formatBytes(t.total_bytes)}</strong> (
                        {t.row_estimate.toLocaleString()} rows)
                      </span>
                    </div>
                    <div className="w-full h-3 rounded-full bg-[#F7F0DE] overflow-hidden flex">
                      <div
                        className="h-full bg-[#C29D3D]"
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
        )}
      </div>

      {/* Collapsible Complete Table Details */}
      <div className="rounded-2xl border border-[#E8E3D6] bg-white overflow-hidden shadow-2xs">
        <button
          type="button"
          onClick={() => setShowAllTables((v) => !v)}
          className="w-full px-5 py-4 flex items-center justify-between gap-3 hover:bg-[#FCFBF7] transition-colors text-start"
        >
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-[#967323]" />
            <h3 className="text-sm font-bold text-[#292929]">
              All Public Schema Tables ({stats.tables.length})
            </h3>
          </div>
          <ChevronDown
            className={`w-4 h-4 text-[#777777] transition-transform shrink-0 ${
              showAllTables ? 'rotate-180' : ''
            }`}
          />
        </button>

        {showAllTables && (
          <div className="overflow-x-auto border-t border-[#E8E3D6]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FCFBF7] border-b border-[#E8E3D6] text-[#777777]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Table</th>
                  <th className="px-4 py-3 font-semibold">Rows (Est.)</th>
                  <th className="px-4 py-3 font-semibold">Data Size</th>
                  <th className="px-4 py-3 font-semibold">Index Size</th>
                  <th className="px-4 py-3 font-semibold">Total Size</th>
                  <th className="px-4 py-3 font-semibold">RLS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E3D6]">
                {stats.tables.map((t) => (
                  <tr key={t.table_name} className="hover:bg-[#FCFBF7]">
                    <td className="px-4 py-2.5 font-mono font-bold text-[#292929]">
                      {t.table_name}
                    </td>
                    <td className="px-4 py-2.5 font-mono">{t.row_estimate.toLocaleString()}</td>
                    <td className="px-4 py-2.5 font-mono">{formatBytes(t.data_bytes)}</td>
                    <td className="px-4 py-2.5 font-mono">{formatBytes(t.index_bytes)}</td>
                    <td className="px-4 py-2.5 font-mono font-bold text-[#967323]">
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
        )}
      </div>
        </>
      )}
    </div>
  );
}
