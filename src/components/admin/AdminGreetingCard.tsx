'use client';

import React, { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';

interface AdminGreetingCardProps {
  adminName: string;
}

function getGreetingForHour(hour: number): string {
  if (hour < 12) return 'Good Morning';
  if (hour < 17) return 'Good Afternoon';
  return 'Good Evening';
}

export function AdminGreetingCard({ adminName }: AdminGreetingCardProps) {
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

        <div className="w-12 h-12 rounded-full bg-white/85 border border-white flex items-center justify-center shrink-0 shadow-xs">
          <ShieldCheck className="w-6 h-6 text-[#967323]" strokeWidth={2} />
        </div>
      </div>
    </section>
  );
}
