'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';

interface AdminGreetingCardProps {
  adminName: string;
  usedBytes: number | null;
  quotaBytes?: number;
}

function formatBytes(bytes: number | null): string {
  if (bytes === null) return '—';
  if (bytes <= 0) return '0 B';
  const mb = 1024 * 1024;
  const gb = 1024 * mb;
  if (bytes >= gb) return `${(bytes / gb).toFixed(2)} GB`;
  if (bytes >= mb) return `${(bytes / mb).toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

function getGreetingForHour(hour: number): string {
  if (hour < 12) return 'Good Morning';
  if (hour < 17) return 'Good Afternoon';
  return 'Good Evening';
}

export function AdminGreetingCard({
  adminName,
  usedBytes,
  quotaBytes = 500 * 1024 * 1024,
}: AdminGreetingCardProps) {
  const [greeting, setGreeting] = useState<string>('Good Afternoon');
  const [todayLabel, setTodayLabel] = useState<string>('');

  useEffect(() => {
    const now = new Date();
    setGreeting(getGreetingForHour(now.getHours()));
    setTodayLabel(
      now.toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    );
  }, []);

  const pct =
    usedBytes !== null && quotaBytes > 0
      ? Math.min(100, Math.max(0, Math.round((usedBytes / quotaBytes) * 100)))
      : 0;

  // Pie / Circular Ring geometry
  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (pct / 100) * circumference;

  return (
    <section className="rounded-3xl bg-gradient-to-r from-[#C29D3D] via-[#CFA949] to-[#D6B45F] text-[#292929] p-5 sm:p-6 shadow-xs border border-[#967323]/20">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-[10px] sm:text-[11px] font-bold uppercase tracking-widest text-[#292929]/75">
            FUNUN AI · ADMIN OVERVIEW{todayLabel ? ` · ${todayLabel}` : ''}
          </p>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white drop-shadow-2xs leading-snug break-words">
            {greeting},{' '}
            <span className="inline-block break-words">{adminName}</span>
          </h1>
          <p className="text-xs text-white/90 font-medium">
            Your library at a glance
          </p>
        </div>

        {/* Clickable Pie / Circular Database Storage Indicator */}
        <Link
          href="/admin/statistics"
          title="View full database storage breakdown"
          className="group flex flex-col items-center justify-center rounded-2xl bg-white/92 hover:bg-white px-3.5 py-2.5 shadow-xs border border-white transition-all shrink-0"
        >
          <div className="relative w-16 h-16 flex items-center justify-center">
            <svg className="w-16 h-16 -rotate-90" viewBox="0 0 64 64" aria-hidden="true">
              <circle
                cx="32"
                cy="32"
                r={radius}
                fill="none"
                stroke="#F7F0DE"
                strokeWidth="7"
              />
              <circle
                cx="32"
                cy="32"
                r={radius}
                fill="none"
                stroke="#C29D3D"
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
              />
            </svg>
            <span className="absolute text-[11px] font-bold text-[#292929]">
              {usedBytes !== null ? `${pct}%` : '—'}
            </span>
          </div>
          <span className="text-[10px] font-bold text-[#967323] group-hover:underline mt-0.5">
            {formatBytes(usedBytes)} DB
          </span>
        </Link>
      </div>
    </section>
  );
}
