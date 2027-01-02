'use client';

import React, { useEffect, useState } from 'react';
import { Activity } from 'lucide-react';
import { AreaChart, CHART_COLORS } from '@/components/admin/charts';

/** "Good morning, Name" and the date, worked out in the admin's own time zone (the server runs in Singapore). */
export function AdminGreeting({ name, children }: { name: string; children?: React.ReactNode }) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => setNow(new Date()), []);

  const h = now ? now.getHours() : 12;
  const hello = h >= 5 && h < 12 ? 'Good morning' : h >= 12 && h < 17 ? 'Good afternoon' : 'Good evening';
  return (
    <section className="adm-hello relative overflow-hidden rounded-[22px] border border-[#c9e7d8] bg-gradient-to-br from-[#f2fbf6] to-[#dcf1e6] p-[18px]">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-7 -end-7 w-24 h-24 rounded-[14px] rotate-45 border-2 border-[#3f9369]/15 shadow-[0_0_0_14px_rgba(63,147,105,0.05)]"
      />
      <div className="lg:flex lg:items-center lg:justify-between lg:gap-8">
        <div className="min-w-0">
      <p className="adm-date text-[13px] text-[#56796a] min-h-4">
        {now ? now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }) : ''}
      </p>
      <p className="adm-hi text-base text-[#2f6b51] mt-2.5">{now ? hello : 'Welcome'}{name ? ',' : ''}</p>
      {name && <h1 className="text-[26px] leading-tight font-bold text-[#123d2c] [overflow-wrap:anywhere]">{name}</h1>}
        </div>
        {children && <div className="relative lg:shrink-0 lg:max-w-md lg:me-12">{children}</div>}
      </div>
    </section>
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
        <h2 className="text-sm font-bold text-[#211C10] flex items-center gap-2">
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
                range === r ? 'bg-[#211C10] text-white border-[#211C10]' : 'bg-white text-[#555555] border-[#E8E3D6] hover:border-[#C29D3D]'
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
          <b className="text-[#211C10] tabular-nums">{sum(a)}</b>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full" style={{ background: CHART_COLORS.blue }} /> Searches{' '}
          <b className="text-[#211C10] tabular-nums">{sum(s)}</b>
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
