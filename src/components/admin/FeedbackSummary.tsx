import React from 'react';

function Bar({ label, value, share, color }: { label: string; value: string; share: number; color: string }) {
  return (
    <div>
      <div className="flex justify-between gap-2 text-[13px] text-[#292929] mb-1.5">
        <span className="truncate">{label}</span>
        <b className="shrink-0">{value}</b>
      </div>
      <div className="h-[11px] rounded-full bg-[#f1ecdd] overflow-hidden">
        <div className="h-full rounded-full" style={{ width: `${share * 100}%`, background: color }} />
      </div>
    </div>
  );
}

/** Helpful-answers ring, the most common complaint and how many text reports are resolved */
export function FeedbackSummary({
  rated,
  helpful,
  problem,
  reports,
  resolved,
}: {
  rated: number;
  helpful: number;
  problem: { label: string; count: number };
  reports: number;
  resolved: number;
}) {
  const pct = rated ? Math.round((helpful / rated) * 100) : 0;
  return (
    <section className="grid grid-cols-[116px_minmax(0,1fr)] gap-4 items-center rounded-[14px] border border-[#E8E3D6] bg-white px-3.5 py-4">
      <div
        className="w-[116px] h-[116px] rounded-full grid place-items-center"
        style={{ background: rated ? `conic-gradient(#2f8a62 ${pct}%, #c93a32 0)` : '#f1ecdd' }}
      >
        <div className="w-[84px] h-[84px] rounded-full bg-white grid place-content-center text-center text-[25px] leading-tight font-extrabold text-[#292929]">
          {rated ? `${pct}%` : '–'}
          <small className="text-[11.5px] font-normal text-[#777777]">{rated ? 'helpful' : 'no ratings'}</small>
        </div>
      </div>
      <div className="space-y-4 min-w-0">
        <Bar
          label={problem.label}
          value={`${problem.count} of ${rated}`}
          share={rated ? problem.count / rated : 0}
          color="#c93a32"
        />
        <Bar
          label="Reports resolved"
          value={`${resolved} of ${reports}`}
          share={reports ? resolved / reports : 0}
          color="#2f8a62"
        />
      </div>
    </section>
  );
}
