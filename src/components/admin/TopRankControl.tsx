'use client';

import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { TOP_LIMIT } from '@/lib/library/topRank';

/** A book's place in its discipline's Top 10: type a number, or step it up and down. */
export function TopRankControl({
  categoryName,
  rank,
  total,
  disabled,
  onSet,
}: {
  categoryName: string;
  rank: number | null;
  /** Books already in this discipline's Top 10 */
  total: number;
  disabled: boolean;
  onSet: (rank: number | null) => void;
}) {
  const [value, setValue] = useState(rank ? String(rank) : '');
  useEffect(() => setValue(rank ? String(rank) : ''), [rank]);

  const typed = Number(value);
  const valid = Number.isInteger(typed) && typed >= 1 && typed <= TOP_LIMIT;
  const arrow =
    'w-12 h-12 shrink-0 rounded-xl border border-[#E8E3D6] bg-white grid place-items-center disabled:opacity-40';

  return (
    <div className="rounded-xl bg-[#FBF7EB] p-3 space-y-2">
      <p className="text-xs font-semibold text-[#7a5417]">
        Top {TOP_LIMIT} in {categoryName} · {rank ? `now #${rank}` : 'not in it'}
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (valid && typed !== rank) onSet(typed);
        }}
        className="flex gap-2"
      >
        <button
          type="button"
          aria-label="Move up"
          disabled={disabled || rank === 1}
          // A book not yet in the list joins at the end of it
          onClick={() => onSet(rank ? rank - 1 : Math.min(total + 1, TOP_LIMIT))}
          className={arrow}
        >
          <ChevronUp className="w-5 h-5" />
        </button>
        <button
          type="button"
          aria-label="Move down"
          disabled={disabled || !rank || rank >= total}
          onClick={() => rank && onSet(rank + 1)}
          className={arrow}
        >
          <ChevronDown className="w-5 h-5" />
        </button>
        <input
          inputMode="numeric"
          enterKeyHint="done"
          maxLength={2}
          value={value}
          onChange={(e) => setValue(e.target.value.replace(/\D/g, ''))}
          placeholder={`1–${TOP_LIMIT}`}
          aria-label="Place number"
          className="flex-1 min-w-0 h-12 rounded-xl border border-[#E8E3D6] bg-white text-center text-base font-bold focus:outline-none focus:border-[#C29D3D]"
        />
        <button
          type="submit"
          disabled={disabled || !valid || typed === rank}
          className="h-12 px-4 shrink-0 rounded-xl bg-[#292929] text-white text-sm font-semibold disabled:opacity-40"
        >
          Set
        </button>
      </form>
      {rank && (
        <button type="button" disabled={disabled} onClick={() => onSet(null)} className="min-h-[36px] text-xs font-semibold text-red-700">
          Remove from Top {TOP_LIMIT}
        </button>
      )}
    </div>
  );
}
