import React from 'react';
import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';

interface AdminPageHeaderProps {
  title: string;
  subtitle?: string;
  icon?: LucideIcon;
  actions?: React.ReactNode;
}

export function AdminPageHeader({
  title,
  subtitle,
  icon: Icon,
  actions,
}: AdminPageHeaderProps) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E8E3D6] pb-5">
      <div className="min-w-0">
        <h1 className="text-xl sm:text-2xl font-bold text-[#292929] flex items-center gap-2.5 tracking-tight">
          {Icon && (
            <span className="w-9 h-9 rounded-xl bg-[#F7F0DE] border border-[#E8E3D6] flex items-center justify-center shrink-0">
              <Icon className="w-5 h-5 text-[#967323]" strokeWidth={2} />
            </span>
          )}
          <span className="truncate">{title}</span>
        </h1>
        {subtitle && (
          <p className="text-xs text-[#777777] mt-1.5 leading-relaxed">
            {subtitle}
          </p>
        )}
      </div>

      {actions && (
        <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>
      )}
    </div>
  );
}

interface AdminStatCardProps {
  label: string;
  value: string | number;
  sublabel?: string;
  icon: LucideIcon;
  href?: string;
}

export function AdminStatCard({
  label,
  value,
  sublabel,
  icon: Icon,
  href,
}: AdminStatCardProps) {
  const content = (
    <div className="rounded-2xl border border-[#E8E3D6] bg-white p-4 sm:p-5 hover:border-[#C29D3D] hover:shadow-xs transition-all duration-150 space-y-3 h-full">
      <div className="flex items-center justify-between gap-2">
        <span className="w-9 h-9 rounded-xl bg-[#F7F0DE] border border-[#E8E3D6]/70 flex items-center justify-center shrink-0">
          <Icon className="w-4 h-4 text-[#967323]" strokeWidth={2} />
        </span>
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#777777] truncate">
          {label}
        </span>
      </div>
      <div>
        <p className="text-2xl sm:text-3xl font-bold text-[#292929] tracking-tight">
          {value}
        </p>
        {sublabel && (
          <p className="text-[11px] text-[#777777] mt-1 truncate">
            {sublabel}
          </p>
        )}
      </div>
    </div>
  );

  if (href) {
    return (
      <Link href={href} className="block group focus:outline-none">
        {content}
      </Link>
    );
  }
  return content;
}

type BadgeVariant =
  | 'published'
  | 'draft'
  | 'archived'
  | 'pending'
  | 'processing'
  | 'completed'
  | 'failed'
  | 'active'
  | 'inactive'
  | 'gold'
  | 'neutral';

const BADGE_CLASSES: Record<BadgeVariant, string> = {
  published: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  draft: 'bg-amber-50 text-amber-800 border-amber-200',
  pending: 'bg-amber-50 text-amber-800 border-amber-200',
  processing: 'bg-[#F7F0DE] text-[#967323] border-[#D6B45F]/50',
  failed: 'bg-red-50 text-red-700 border-red-200',
  inactive: 'bg-red-50 text-red-700 border-red-200',
  archived: 'bg-neutral-100 text-neutral-600 border-neutral-200',
  gold: 'bg-[#F7F0DE] text-[#967323] border-[#D6B45F]/50',
  neutral: 'bg-[#FCFBF7] text-[#777777] border-[#E8E3D6]',
};

export function AdminStatusBadge({
  status,
  label,
}: {
  status: BadgeVariant | string;
  label?: string;
}) {
  const key = (status in BADGE_CLASSES ? status : 'neutral') as BadgeVariant;
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full border text-[10px] font-bold uppercase tracking-wide ${BADGE_CLASSES[key]}`}
    >
      {label || status}
    </span>
  );
}

export function AdminEmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-[#E8E3D6] bg-white p-10 text-center space-y-3">
      <div className="w-11 h-11 rounded-2xl bg-[#F7F0DE] border border-[#E8E3D6] flex items-center justify-center mx-auto">
        <Icon className="w-5 h-5 text-[#967323]" strokeWidth={2} />
      </div>
      <h2 className="text-base font-bold text-[#292929]">{title}</h2>
      <p className="text-xs text-[#777777] max-w-md mx-auto leading-relaxed">
        {description}
      </p>
      {action && <div className="pt-1">{action}</div>}
    </div>
  );
}
