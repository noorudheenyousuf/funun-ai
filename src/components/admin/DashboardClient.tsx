'use client';

import React, { useEffect, useState } from 'react';
import { Activity } from 'lucide-react';
import { AreaChart, CHART_COLORS } from '@/components/admin/charts';

/** "Good morning, Name" and the date, worked out in the admin's own time zone (the server runs in Singapore). */
export function AdminGreeting({ name }: { name: string }) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => setNow(new Date()), []);

  const h = now ? now.getHours() : 12;
  const hello = h >= 5 && h < 12 ? 'Good morning' : h >= 12 && h < 17 ? 'Good afternoon' : 'Good evening';
  return (
    <div className="flex items-center justify-between gap-3">
      <h1 className="text-2xl font-bold tracking-tight text-[#292929] min-w-0 truncate">
        {now ? hello : 'Welcome'}
        {name ? `, ${name}` : ''}
      </h1>
      <p className="text-xs text-[#777777] shrink-0 min-h-4">
        {now ? now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }) : ''}
      </p>
    </div>
  );
}

/** Time of an event in the admin's local time: "Today 1:10 AM", "Yesterday 7:45 PM", "21 Dec 3:02 PM". */
export function LocalTime({ iso }: { iso: string }) {
  const [text, setText] = useState<[string, string] | null>(null);
  useEffect(() => {
    const d = new Date(iso);
    const t = new Date();
    const y = new Date();
    y.setDate(t.getDate() - 1);
    const day =
      d.toDateString() === t.toDateString()
        ? 'Today'
        : d.toDateString() === y.toDateString()
          ? 'Yesterday'
          : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    setText([day, d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })]);
  }, [iso]);
  return (
    <time dateTime={iso} className="text-[11px] text-[#777777] text-end whitespace-nowrap shrink-0 leading-tight min-w-14">
      {text ? (
        <>
          {text[0]}
          <br />
          {text[1]}
        </>
      ) : null}
    </time>
  );
}

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

/** The usage trend with a 7 / 30 day switch (both ranges come from the same 30 days of data). */
export function UsageTrend({ labels, ai, searches }: { labels: string[]; ai: number[]; searches: number[] }) {
  const [range, setRange] = useState<7 | 30>(30);
  const from = Math.max(0, labels.length - range);
  const l = labels.slice(from);
  const a = ai.slice(from);
  const s = searches.slice(from);

  return (
    <section className="rounded-2xl border border-[#E8E3D6] bg-white shadow-2xs p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h2 className="text-sm font-bold text-[#292929] flex items-center gap-2">
          <Activity className="w-4 h-4 text-[#C29D3D]" /> Usage, last {range} days
        </h2>
        <div className="flex items-center gap-1.5" role="group" aria-label="Date range">
          {([7, 30] as const).map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={range === r}
              onClick={() => setRange(r)}
              className={`h-8 px-3 rounded-full border text-xs font-semibold transition-colors ${
                range === r ? 'bg-[#292929] text-white border-[#292929]' : 'bg-white text-[#555555] border-[#E8E3D6] hover:border-[#C29D3D]'
              }`}
            >
              {r} days
            </button>
          ))}
        </div>
      </div>
      <div className="flex items-center gap-4 text-xs text-[#777777] mb-3">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full" style={{ background: CHART_COLORS.gold }} /> AI questions{' '}
          <b className="text-[#292929] tabular-nums">{sum(a)}</b>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full" style={{ background: CHART_COLORS.blue }} /> Searches{' '}
          <b className="text-[#292929] tabular-nums">{sum(s)}</b>
        </span>
      </div>
      {l.length > 0 ? (
        <AreaChart
          key={range}
          labels={l}
          series={[
            { name: 'AI questions', color: CHART_COLORS.gold, values: a },
            { name: 'Searches', color: CHART_COLORS.blue, values: s },
          ]}
        />
      ) : (
        <p className="text-xs text-[#777777] py-8 text-center">Connect Supabase to see usage trends.</p>
      )}
    </section>
  );
}
