// Small dependency-free SVG/CSS charts for the admin console. Server-safe (no hooks).
// Colours follow the existing gold / cream tokens.

import React from 'react';
import { TrendingDown, TrendingUp, Minus } from 'lucide-react';

export const CHART_COLORS = {
  gold: '#C29D3D',
  goldDark: '#967323',
  goldSoft: '#F7F0DE',
  line: '#E8E3D6',
  ink: '#292929',
  muted: '#777777',
  green: '#059669',
  blue: '#3b82f6',
  red: '#dc2626',
  violet: '#8b5cf6',
};

/* ------------------------------ Delta ------------------------------ */

/** Percentage change badge (current vs previous). */
export function Delta({ current, previous, invert = false }: { current: number; previous: number; invert?: boolean }) {
  if (previous === 0 && current === 0) {
    return (
      <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-[#777777]">
        <Minus className="w-3 h-3" /> no change
      </span>
    );
  }
  const pct = previous === 0 ? 100 : Math.round(((current - previous) / previous) * 100);
  const up = pct > 0;
  const flat = pct === 0;
  const good = flat ? null : invert ? !up : up;
  const color = flat ? 'text-[#777777]' : good ? 'text-emerald-700' : 'text-red-700';
  const Icon = flat ? Minus : up ? TrendingUp : TrendingDown;
  return (
    <span className={`inline-flex items-center gap-0.5 text-[11px] font-semibold ${color}`}>
      <Icon className="w-3 h-3" />
      {up ? '+' : ''}
      {pct}%
    </span>
  );
}

/* ----------------------------- Sparkline ---------------------------- */

export function Sparkline({
  values,
  color = CHART_COLORS.gold,
  height = 32,
}: {
  values: number[];
  color?: string;
  height?: number;
}) {
  const w = 100;
  const max = Math.max(1, ...values);
  const step = values.length > 1 ? w / (values.length - 1) : w;
  const pts = values.map((v, i) => [i * step, height - 3 - (v / max) * (height - 6)] as const);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(2)},${y.toFixed(2)}`).join(' ');
  const area = `${line} L${w},${height} L0,${height} Z`;
  return (
    <svg
      viewBox={`0 0 ${w} ${height}`}
      preserveAspectRatio="none"
      className="w-full"
      style={{ height }}
      aria-hidden
    >
      <path d={area} fill={color} opacity={0.12} />
      <path
        d={line}
        fill="none"
        stroke={color}
        strokeWidth={1.75}
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
        className="admin-draw"
        pathLength={1}
      />
    </svg>
  );
}

/* ---------------------------- Area chart ---------------------------- */

export interface AreaSeries {
  name: string;
  color: string;
  values: number[];
}

export function AreaChart({
  labels,
  series,
  height = 190,
}: {
  labels: string[];
  series: AreaSeries[];
  height?: number;
}) {
  const w = 600;
  const h = 200;
  const padT = 10;
  const padB = 6;
  const n = labels.length;
  const max = Math.max(1, ...series.flatMap((s) => s.values));
  const niceMax = Math.max(4, Math.ceil(max / 4) * 4);
  const step = n > 1 ? w / (n - 1) : w;
  const y = (v: number) => h - padB - (v / niceMax) * (h - padT - padB);
  const grid = [0, 0.25, 0.5, 0.75, 1];

  return (
    <div className="w-full">
      <div className="flex">
        <div
          className="flex flex-col justify-between text-[10px] text-[#777777] pe-2 font-mono tabular-nums"
          style={{ height }}
          aria-hidden
        >
          {[...grid].reverse().map((g) => (
            <span key={g}>{Math.round(niceMax * g)}</span>
          ))}
        </div>
        <div className="relative flex-1 min-w-0" style={{ height }}>
          <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="absolute inset-0 w-full h-full">
            {grid.map((g) => (
              <line
                key={g}
                x1={0}
                x2={w}
                y1={y(niceMax * g)}
                y2={y(niceMax * g)}
                stroke={CHART_COLORS.line}
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
                strokeDasharray={g === 0 ? undefined : '3 4'}
              />
            ))}
            {series.map((s) => {
              const pts = s.values.map((v, i) => `${i * step},${y(v)}`);
              const line = `M${pts.join(' L')}`;
              const area = `${line} L${(n - 1) * step},${h - padB} L0,${h - padB} Z`;
              return (
                <g key={s.name}>
                  <path d={area} fill={s.color} opacity={0.1} />
                  <path
                    d={line}
                    fill="none"
                    stroke={s.color}
                    strokeWidth={2}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                    className="admin-draw"
                    pathLength={1}
                  />
                </g>
              );
            })}
          </svg>
          {/* hover columns: native tooltip with the exact numbers */}
          <div className="absolute inset-0 flex">
            {labels.map((l, i) => (
              <div
                key={l + i}
                className="flex-1 hover:bg-[#F7F0DE]/60 transition-colors"
                title={`${l}\n${series.map((s) => `${s.name}: ${s.values[i]}`).join('\n')}`}
              />
            ))}
          </div>
        </div>
      </div>
      <div className="flex justify-between text-[10px] text-[#777777] ps-7 pt-1.5">
        <span>{labels[0]}</span>
        <span>{labels[Math.floor(n / 2)]}</span>
        <span>{labels[n - 1]}</span>
      </div>
    </div>
  );
}

/* ------------------------------ Donut ------------------------------- */

export interface DonutSegment {
  label: string;
  value: number;
  color: string;
}

export function Donut({
  segments,
  centerValue,
  centerLabel,
  size = 132,
}: {
  segments: DonutSegment[];
  centerValue?: string;
  centerLabel?: string;
  size?: number;
}) {
  const total = segments.reduce((n, s) => n + s.value, 0);
  const r = 42;
  const c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <div className="flex items-center gap-4">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
          <circle cx={50} cy={50} r={r} fill="none" stroke={CHART_COLORS.goldSoft} strokeWidth={11} />
          {total > 0 &&
            segments.map((s) => {
              const len = (s.value / total) * c;
              const el = (
                <circle
                  key={s.label}
                  cx={50}
                  cy={50}
                  r={r}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={11}
                  strokeDasharray={`${Math.max(0, len - 1)} ${c - Math.max(0, len - 1)}`}
                  strokeDashoffset={-offset}
                >
                  <title>{`${s.label}: ${s.value}`}</title>
                </circle>
              );
              offset += len;
              return el;
            })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-lg font-bold text-[#292929] leading-none">{centerValue ?? total}</span>
          {centerLabel && <span className="text-[10px] text-[#777777] mt-1">{centerLabel}</span>}
        </div>
      </div>
      <ul className="space-y-1.5 min-w-0 text-xs">
        {segments.map((s) => (
          <li key={s.label} className="flex items-center gap-2 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: s.color }} />
            <span className="text-[#777777] truncate">{s.label}</span>
            <span className="font-bold text-[#292929] tabular-nums ms-auto ps-2">{s.value.toLocaleString()}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ------------------------------ BarList ----------------------------- */

export function BarList({
  rows,
  color = CHART_COLORS.gold,
  emptyText = 'No data yet.',
}: {
  rows: { label: string; value: number; hint?: string; display?: string }[];
  color?: string;
  emptyText?: string;
}) {
  if (rows.length === 0) return <p className="text-xs text-[#777777]">{emptyText}</p>;
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.label} className="space-y-1">
          <div className="flex items-center justify-between gap-3 text-xs">
            <span dir="auto" className="font-semibold text-[#292929] truncate">
              {r.label}
            </span>
            <span className="font-mono tabular-nums text-[#777777] shrink-0">
              {r.display ?? r.value.toLocaleString()}
              {r.hint ? ` · ${r.hint}` : ''}
            </span>
          </div>
          <div className="h-2 rounded-full bg-[#F7F0DE] overflow-hidden">
            <div
              className="h-full rounded-full admin-grow"
              style={{ width: `${Math.max(3, (r.value / max) * 100)}%`, background: color }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------ Gauge ------------------------------- */

export function Gauge({
  value,
  max,
  label,
  sublabel,
  warnAt = 0.7,
  dangerAt = 0.9,
  size = 120,
}: {
  value: number;
  max: number;
  label: string;
  sublabel?: string;
  warnAt?: number;
  dangerAt?: number;
  size?: number;
}) {
  const ratio = max > 0 ? Math.min(1, value / max) : 0;
  const color = ratio >= dangerAt ? CHART_COLORS.red : ratio >= warnAt ? '#d97706' : CHART_COLORS.gold;
  const r = 42;
  const c = 2 * Math.PI * r;
  return (
    <div className="flex flex-col items-center text-center gap-2">
      <div className="relative" style={{ width: size, height: size }}>
        <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
          <circle cx={50} cy={50} r={r} fill="none" stroke={CHART_COLORS.goldSoft} strokeWidth={10} />
          <circle
            cx={50}
            cy={50}
            r={r}
            fill="none"
            stroke={color}
            strokeWidth={10}
            strokeLinecap="round"
            strokeDasharray={`${ratio * c} ${c}`}
            className="admin-gauge"
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="text-xl font-bold text-[#292929] tabular-nums">{Math.round(ratio * 100)}%</span>
        </div>
      </div>
      <div>
        <p className="text-xs font-bold text-[#292929]">{label}</p>
        {sublabel && <p className="text-[11px] text-[#777777] mt-0.5">{sublabel}</p>}
      </div>
    </div>
  );
}
