'use client';

import React from 'react';
import Link from 'next/link';
import { Cpu, Sparkles, Search, AlertCircle } from 'lucide-react';
import type { DailyMetricPoint } from '@/lib/admin/telemetry';

interface AdminAIUsageChartProps {
  activeModel: string;
  providerConfigured: boolean;
  requestsToday: number;
  requestsLast7Days: number;
  requestsLast30Days: number;
  textSearchesToday: number;
  textSearchesLast7Days: number;
  textSearchesLast30Days: number;
  dailySeries: DailyMetricPoint[];
  tokensUsed: number | null;
  estimatedCostUsd: number | null;
  failedRequests: number | null;
}

export function AdminAIUsageChart({
  activeModel,
  providerConfigured,
  requestsToday,
  requestsLast7Days,
  requestsLast30Days,
  textSearchesToday,
  textSearchesLast7Days,
  textSearchesLast30Days,
  dailySeries,
  tokensUsed,
  estimatedCostUsd,
  failedRequests,
}: AdminAIUsageChartProps) {
  const maxAi = Math.max(1, ...dailySeries.map((d) => d.aiRequests));

  return (
    <div className="space-y-4">
      {/* AI Usage Today (2-Card Summary matching Photo 2) */}
      <div className="grid grid-cols-2 gap-3.5">
        <div className="rounded-2xl border border-[#E8E3D6] bg-white p-4 sm:p-5 space-y-1.5 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#777777]">
              AI Requests Today
            </span>
            <span className="w-7 h-7 rounded-lg bg-[#F7F0DE] flex items-center justify-center">
              <Cpu className="w-3.5 h-3.5 text-[#967323]" />
            </span>
          </div>
          <p className="text-2xl sm:text-3xl font-bold text-[#292929]">{requestsToday}</p>
          <p className="text-[11px] text-[#777777]">
            {requestsLast7Days} (7d) · {requestsLast30Days} (30d)
          </p>
        </div>

        <div className="rounded-2xl border border-[#E8E3D6] bg-white p-4 sm:p-5 space-y-1.5 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#777777]">
              Tokens Used
            </span>
            <span className="w-7 h-7 rounded-lg bg-[#F7F0DE] flex items-center justify-center">
              <Sparkles className="w-3.5 h-3.5 text-[#967323]" />
            </span>
          </div>
          <p className="text-lg sm:text-2xl font-bold text-[#777777] pt-0.5">
            {tokensUsed !== null ? tokensUsed.toLocaleString() : 'Not Available'}
          </p>
          <p className="text-[11px] text-[#777777] truncate">
            {estimatedCostUsd !== null ? `$${estimatedCostUsd.toFixed(2)}` : 'Cost: Not Available'}
            {failedRequests !== null ? ` · ${failedRequests} failed` : ''}
          </p>
        </div>
      </div>

      {/* AI Activity Horizontal 7-Day Card (Matches Photo 3) */}
      <section className="rounded-2xl border border-[#E8E3D6] bg-white p-5 sm:p-6 space-y-5 shadow-2xs">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#292929]">AI Activity</h2>
            <p className="text-2xl sm:text-3xl font-bold text-[#292929] mt-1">
              {requestsToday}
            </p>
            <p className="text-xs text-[#777777]">Today&apos;s AI Requests</p>
          </div>

          <div className="flex flex-col items-end gap-1.5">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                providerConfigured
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}
            >
              Today · {activeModel}
            </span>
            <Link
              href="/admin/ai-config"
              className="text-[11px] font-semibold text-[#967323] hover:underline"
            >
              AI Config →
            </Link>
          </div>
        </div>

        {/* Horizontal 7-Day Progress Rows (Mon-Sun) */}
        <div className="space-y-3">
          {dailySeries.map((day) => {
            const pct =
              day.aiRequests > 0
                ? Math.max(6, Math.round((day.aiRequests / maxAi) * 100))
                : 0;
            return (
              <div key={day.dateKey} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#292929]">{day.label}</span>
                  <span className="font-mono font-semibold text-[#777777]">
                    {day.aiRequests}
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-[#F7F0DE] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#C29D3D] transition-all duration-300"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        <div className="pt-3 border-t border-[#E8E3D6] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#777777]">
          <span>
            Last 7 Days · Populated from server-side <code className="font-mono">messages</code> logs.
          </span>
          <span className="inline-flex items-center gap-1 font-medium text-[#292929]">
            <Search className="w-3 h-3 text-[#C29D3D]" />
            Text Searches: {textSearchesToday} today · {textSearchesLast7Days} (7d) · {textSearchesLast30Days} (30d)
          </span>
        </div>

        {tokensUsed === null && (
          <div className="rounded-xl border border-[#E8E3D6] bg-[#FCFBF7] px-3.5 py-2.5 text-[11px] text-[#777777] flex items-center gap-2">
            <AlertCircle className="w-3.5 h-3.5 text-[#C29D3D] shrink-0" />
            <span>
              Token counts, API cost, and failed AI requests show <strong>Not Available</strong> because <code className="font-mono">public.messages</code> does not currently log token/cost telemetry.
            </span>
          </div>
        )}
      </section>
    </div>
  );
}
