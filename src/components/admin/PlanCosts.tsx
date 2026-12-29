'use client';

import React, { useEffect, useState } from 'react';
import { netLeft } from '@/lib/admin/money';
import type { PlanCost } from '@/lib/admin/planCosts';

export type PlanCosts = Record<string, PlanCost>;

const EVERY_MS = 10_000;
const ORANGE = '#c2710c';
const RED = '#c93a32';
const rupees = (n: number) => `₹${n.toFixed(2)}`;

/** Refreshed every 10 seconds while the page is on screen. */
export function usePlanCosts(enabled: boolean): PlanCosts | null {
  const [costs, setCosts] = useState<PlanCosts | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const load = async () => {
      if (document.hidden) return;
      try {
        const res = await fetch('/api/v1/admin/plan-costs', { cache: 'no-store' });
        const data = (await res.json()) as { users?: PlanCosts };
        if (alive && res.ok && data.users) setCosts(data.users);
      } catch {
        // Keep the last numbers
      }
    };
    void load();
    const timer = setInterval(load, EVERY_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [enabled]);
  return costs;
}

/** One reader: rupees spent and how much of the plan is gone. Orange from 60%, red when used up. */
export function PlanSpend({ cost }: { cost?: PlanCost }) {
  if (!cost) return null;
  const color = cost.out ? RED : cost.used >= 0.6 ? ORANGE : '#3f9369';
  const percent = cost.out ? 100 : Math.floor(cost.used * 100);
  return (
    <span className="mt-2 block text-[12px] text-[#77736a]">
      <span className="flex items-center justify-between gap-2">
        <span>Spent {rupees(cost.spent)}</span>
        <b className="tabular-nums" style={{ color: percent >= 60 ? color : '#292929' }}>
          {percent}% used
        </b>
      </span>
      <span className="mt-1.5 block h-2 overflow-hidden rounded-full bg-[#f5f0df]">
        <span className="block h-full rounded-full" style={{ width: `${percent}%`, background: color }} />
      </span>
    </span>
  );
}

/** The top of a plan's page: money in, money out, what stays. */
export function PlanTotals({ costs, ids }: { costs: PlanCosts | null; ids: string[] }) {
  const mine = ids.flatMap((id) => (costs?.[id] ? [costs[id]] : []));
  const received = mine.reduce((n, c) => n + c.received, 0);
  const spent = mine.reduce((n, c) => n + c.spent, 0);
  const tiles = [
    { label: 'Received', value: `₹${received}` },
    { label: 'AI cost', value: rupees(spent) },
    { label: 'Left', value: rupees(netLeft(received, spent)) },
  ];
  return (
    <section className="rounded-2xl border border-[#E8E3D6] bg-white p-3.5">
      <dl className="grid grid-cols-3 gap-2 text-center">
        {tiles.map((t) => (
          <div key={t.label} className="min-w-0">
            <dt className="text-[11.5px] text-[#77736a]">{t.label}</dt>
            <dd className="text-base font-extrabold tabular-nums text-[#292929]">{costs ? t.value : '…'}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-[11px] leading-snug text-[#77736a]">
        This 30-day period. Received counts real payments only, not test payments or plans you gave. Left is after the Razorpay
        fee, the AI cost (an estimate) and 18% GST on it.
      </p>
    </section>
  );
}
