import React from 'react';
import { Cpu } from 'lucide-react';
import { ModelWeekChart } from '@/components/admin/ModelWeekChart';
import type { ModelUsage } from '@/lib/admin/modelUsage';

const card = 'rounded-[20px] border border-[#E8E3D6] bg-white p-4';
const heading = 'text-[15px] font-bold text-[#292929] mb-2.5';
const answersText = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'answer' : 'answers'}`;

function KeyTag({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span
      className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold whitespace-nowrap ${
        ok ? 'bg-[#e5f5eb] text-[#146c3a]' : 'bg-red-50 text-red-700'
      }`}
    >
      {label}
    </span>
  );
}

export function ModelUsageView({ usage, dailyLimit }: { usage: ModelUsage; dailyLimit: number }) {
  const main = usage.models[0];
  const { totals } = usage;
  const inChain = totals.main + totals.backup;
  // Never round a real backup away to "100% main"
  const mainPct = inChain ? Math[totals.backup ? 'floor' : 'round']((totals.main / inChain) * 100) : null;
  const numbers = [
    { value: mainPct === null ? '–' : `${mainPct}%`, label: 'main model' },
    { value: totals.backup.toLocaleString('en-US'), label: 'from backups' },
    { value: totals.other.toLocaleString('en-US'), label: 'deep or earlier' },
  ];

  return (
    <div className="max-w-xl md:max-w-none mx-auto space-y-2.5 lg:space-y-3">
      <h1 className="text-xl lg:text-2xl font-bold text-[#292929]">AI models</h1>

      <section className="flex items-center gap-3 rounded-[20px] border border-[#c9e7d8] bg-gradient-to-br from-[#f2fbf6] to-[#dcf1e6] p-3.5">
        <span className="w-[42px] h-[42px] shrink-0 rounded-[13px] bg-[#123d2c] text-white flex items-center justify-center">
          <Cpu className="w-6 h-6" strokeWidth={1.8} />
        </span>
        <div className="flex-1 min-w-0">
          <p className="text-[15px] font-bold text-[#123d2c] [overflow-wrap:anywhere]">{main.id}</p>
          <p className="text-xs text-[#56796a]">Main model, {main.vendor}</p>
        </div>
        <KeyTag ok={main.configured} label={main.configured ? '● Active' : 'Key missing'} />
      </section>

      {usage.failed && (
        <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
          Some usage data could not be loaded, so the numbers below may be too low.
        </p>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 lg:gap-3 items-start">
      <div className="min-w-0 space-y-2.5 lg:space-y-3">
      <section className={card}>
        <h2 className={heading}>Who answered, last 30 days</h2>
        <div className="grid grid-cols-3 text-center divide-x divide-[#E8E3D6]">
          {numbers.map((n) => (
            <div key={n.label} className="px-1">
              <b className="block text-[28px] leading-tight text-[#123d2c]">{n.value}</b>
              <span className="text-xs text-[#777777]">{n.label}</span>
            </div>
          ))}
        </div>
      </section>

      <ModelWeekChart recent={usage.recent} />
      </div>

      <div className="min-w-0 space-y-2.5 lg:space-y-3">
      <section className={card}>
        <h2 className={heading}>Models, in the order they are tried</h2>
        {usage.models.map((m) => (
          <div key={m.id} className="flex items-center justify-between gap-3 py-2.5 border-t border-[#F0EBDC]">
            <div className="min-w-0">
              <p className="text-[13.5px] font-semibold text-[#292929] [overflow-wrap:anywhere]">{m.id}</p>
              <p className="text-xs text-[#777777]">
                {m.place}, {m.vendor}. {answersText(m.answers)}
                {m.notHelpful > 0 && <span className="text-red-700">, {m.notHelpful} not helpful</span>}
              </p>
            </div>
            <KeyTag ok={m.configured} label={m.configured ? 'Key set' : 'Key missing'} />
          </div>
        ))}
        {usage.earlier.length > 0 && (
          <div className="pt-2.5 border-t border-[#F0EBDC] text-xs text-[#777777]">
            <p className="font-semibold">Earlier models, not used now</p>
            {usage.earlier.map((m) => (
              <p key={m.id} className="flex justify-between gap-3 mt-1">
                <span className="min-w-0 [overflow-wrap:anywhere]">{m.id}</span>
                <span className="shrink-0">{answersText(m.answers)}</span>
              </p>
            ))}
          </div>
        )}
      </section>

      <section className={`${card} flex items-center justify-between gap-3`}>
        <div className="min-w-0">
          <p className="text-[13.5px] font-semibold text-[#292929]">Daily limit per reader</p>
          <p className="text-xs text-[#777777] [overflow-wrap:anywhere]">Change FREE_DAILY_AI_LIMIT in Vercel, then redeploy</p>
        </div>
        <b className="shrink-0 text-[#292929]">{dailyLimit} questions</b>
      </section>
      </div>
      </div>
    </div>
  );
}
