'use client';

import React, { useState } from 'react';
import { Cpu, Search, ChevronDown } from 'lucide-react';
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
}: AdminAIUsageChartProps) {
  const [expanded, setExpanded] = useState(false);
  const maxAi = Math.max(1, ...dailySeries.map((d) => d.aiRequests));

  return (
    <section className="rounded-2xl border border-[#E8E3D6] bg-white overflow-hidden shadow-2xs">
      {/* Compact Header (Click to expand/collapse 7-day chart) */}
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full p-4 sm:p-5 flex items-center justify-between gap-3 hover:bg-[#FCFBF7] transition-colors text-start"
      >
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-9 h-9 rounded-xl bg-[#F7F0DE] flex items-center justify-center shrink-0">
            <Cpu className="w-4 h-4 text-[#967323]" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm font-bold text-[#292929]">AI Activity</h2>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                  providerConfigured
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                {activeModel}
              </span>
            </div>
            <p className="text-xs text-[#777777] mt-0.5">
              {requestsToday} today · {requestsLast7Days} (7d) · {requestsLast30Days} (30d)
            </p>
          </div>
        </div>

        <ChevronDown
          className={`w-4 h-4 text-[#777777] transition-transform shrink-0 ${
            expanded ? 'rotate-180' : ''
          }`}
        />
      </button>

      {expanded && (
        <div className="px-4 sm:px-5 pb-5 pt-2 border-t border-[#E8E3D6] space-y-4">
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
        </div>
      )}
    </section>
  );
}
