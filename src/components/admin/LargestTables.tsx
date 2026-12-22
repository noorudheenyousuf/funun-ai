'use client';

import { useState } from 'react';

const COLLAPSED = 4;
const EXPANDED = 8;

export function LargestTables({
  rows,
  total,
}: {
  /** Already sorted, largest first */
  rows: { name: string; bytes: number; size: string }[];
  total: number;
}) {
  const [open, setOpen] = useState(false);
  const max = Math.max(1, rows[0]?.bytes ?? 0);
  const hidden = Math.min(EXPANDED, rows.length) - COLLAPSED;

  return (
    <section className="rounded-[20px] border border-[#e8e2d2] bg-white p-4">
      <h2 className="flex items-center justify-between text-[15px] font-bold text-[#292929] mb-2.5">
        Largest tables
        <span className="text-xs font-semibold text-[#77736a]">{total} total</span>
      </h2>
      {rows.slice(0, open ? EXPANDED : COLLAPSED).map((row) => (
        <div key={row.name} className="py-2 text-[13.5px]">
          <div className="flex justify-between gap-2">
            <span className="truncate">{row.name}</span>
            <span className="text-[12.5px] text-[#77736a] shrink-0">{row.size}</span>
          </div>
          <div className="h-[5px] rounded-full bg-[#f1ecdd] mt-1.5">
            <div
              className="h-full min-w-[5px] rounded-full bg-[#bd9d4f]"
              style={{ width: `${(row.bytes / max) * 100}%` }}
            />
          </div>
        </div>
      ))}
      {hidden > 0 && (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="w-full mt-1.5 p-2.5 rounded-xl bg-[#f6f0df] text-[#7a5c14] text-[13px] font-bold"
        >
          {open ? 'Show less' : `Show ${hidden} more`}
        </button>
      )}
    </section>
  );
}
