'use client';

import React, { useEffect, useMemo, useState } from 'react';
import type { ModelRole, ModelUsage } from '@/lib/admin/modelUsage';

const ROLES: { key: ModelRole; label: string; color: string }[] = [
  { key: 'main', label: 'Main', color: '#2f8a62' },
  { key: 'backup', label: 'Backup', color: '#d97706' },
  { key: 'other', label: 'Other', color: '#cfc9b8' },
];

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

/** Answers per day for the last 7 days, split by which model answered. Days are the admin's own. */
export function ModelWeekChart({ recent }: { recent: ModelUsage['recent'] }) {
  // The server runs in another timezone, so the days are worked out in the browser only
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => setNow(new Date()), []);
  const [picked, setPicked] = useState(6);

  const days = useMemo(() => {
    if (!now) return [];
    const list = Array.from({ length: 7 }, (_, i) => {
      const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6 + i);
      return { key: dayKey(date), date, total: 0, main: 0, backup: 0, other: 0 };
    });
    const byKey = new Map(list.map((d) => [d.key, d]));
    for (const r of recent) {
      const d = byKey.get(dayKey(new Date(r.at)));
      if (!d) continue;
      d[r.role] += 1;
      d.total += 1;
    }
    return list;
  }, [now, recent]);

  const max = Math.max(1, ...days.map((d) => d.total));
  const total = days.reduce((n, d) => n + d.total, 0);
  const day = days[picked];

  return (
    <section className="rounded-[20px] border border-[#E8E3D6] bg-white p-4">
      <h2 className="flex items-center justify-between text-[15px] font-bold text-[#292929] mb-2.5">
        Last 7 days
        {now && (
          <span className="text-xs font-semibold text-[#777777]">
            {total} {total === 1 ? 'answer' : 'answers'}
          </span>
        )}
      </h2>
      <div className="grid grid-cols-7 gap-2 h-[200px]">
        {days.map((d, i) => {
          const name = d.date.toLocaleDateString('en-GB', { weekday: 'short' });
          return (
            <button
              key={d.key}
              type="button"
              aria-pressed={i === picked}
              aria-label={`${name}, ${d.total} answers, ${d.backup} from a backup model`}
              onClick={() => setPicked(i)}
              className={`flex flex-col items-center gap-1 min-w-0 text-xs ${
                i === picked ? 'text-[#123d2c] font-bold' : 'text-[#777777]'
              }`}
            >
              <b className="text-sm text-[#292929]">{d.total}</b>
              <span
                className={`flex-1 w-full flex flex-col justify-end rounded-[9px] overflow-hidden bg-[#f6f2e6] ${
                  i === picked ? 'ring-2 ring-[#123d2c]' : ''
                }`}
              >
                {[...ROLES].reverse().map((r) =>
                  d[r.key] ? (
                    <span
                      key={r.key}
                      className="block w-full min-h-[3px]"
                      style={{ height: `${(d[r.key] / max) * 100}%`, background: r.color }}
                    />
                  ) : null
                )}
              </span>
              {name}
            </button>
          );
        })}
      </div>
      <p role="status" className="mt-2.5 min-h-[18px] text-center text-[12.5px] text-[#777777]">
        {day &&
          `${day.date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}: ${day.main} main, ${day.backup} backup, ${day.other} other`}
      </p>
      <div className="mt-2 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-[#777777]">
        {ROLES.map((r) => (
          <span key={r.key} className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full" style={{ background: r.color }} />
            {r.label}
          </span>
        ))}
      </div>
    </section>
  );
}
