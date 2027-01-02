'use client';

import React from 'react';
import Link from 'next/link';
import { PanelLeftClose, PanelLeftOpen, type LucideIcon } from 'lucide-react';

export interface SideItem {
  href: string;
  label: string;
  icon: LucideIcon;
  active: boolean;
  badge?: number;
  onClick?: (e: React.MouseEvent) => void;
}

export interface SideSection {
  title?: string;
  items: SideItem[];
}

interface DesktopSidebarProps {
  sections: SideSection[];
  user: { name: string; role: string; href: string };
  collapsed?: boolean;
  /** Without it the sidebar cannot be folded */
  toggle?: { onClick: () => void; label: string };
  footer?: React.ReactNode;
  /** The reader keeps the phone's bottom bar on tablets */
  tablet?: boolean;
}

/** The side menu, the same in the app and in the admin. From lg the wide desktop menu; from md to lg (a tablet held
 *  upright, no hover) the same items as a narrow rail, every icon with its label. */
export function DesktopSidebar({ sections, user, collapsed = false, toggle, footer, tablet = true }: DesktopSidebarProps) {
  const Fold = collapsed ? PanelLeftOpen : PanelLeftClose;
  return (
    <aside
      className={`app-chrome-side hidden ${tablet ? 'md:flex' : ''} lg:flex flex-col fixed inset-y-0 start-0 z-30 bg-[#2B2312] text-[#D9CDAA] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] transition-[width] duration-200 ease-out w-[88px] ${
        collapsed ? 'lg:w-[72px]' : 'lg:w-56'
      }`}
    >
      <div className={`h-16 shrink-0 flex items-center justify-center gap-2.5 ${collapsed ? '' : 'lg:justify-start lg:px-3'}`}>
        {(
          <Link href="/" aria-label="Funoon AI" className={`flex min-w-0 items-center gap-2.5 ${collapsed ? 'lg:hidden' : 'lg:flex-1'}`}>
            <span
              aria-hidden="true"
              lang="ar"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] bg-[#FFFFFF] pb-1.5 text-[23px] font-bold leading-none text-[#8C6D20] [font-family:var(--font-ruqaa)]"
            >
              ف
            </span>
            <span className="hidden lg:block truncate text-base font-bold text-white">Funoon AI</span>
          </Link>
        )}
        {toggle && (
          <button
            type="button"
            onClick={toggle.onClick}
            aria-label={toggle.label}
            title={toggle.label}
            className="hidden lg:grid h-9 w-9 shrink-0 place-items-center rounded-xl text-[#B4A67F] hover:bg-white/10 hover:text-white"
          >
            <Fold className="h-4 w-4 rtl:rotate-180" />
          </button>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto overflow-x-hidden px-1.5 lg:px-3 pb-3">
        {sections.map((section, i) => (
          <div key={section.title || i} className={i ? 'mt-3 border-t border-white/10 pt-3' : ''}>
            {section.title && !collapsed && <p className="hidden lg:block px-3 pb-1 text-xs text-[#9C8F6B]">{section.title}</p>}
            {section.items.map(({ href, label, icon: Icon, active, badge, onClick }) => (
              <Link
                key={href}
                href={href}
                prefetch={true}
                onClick={onClick}
                title={collapsed ? label : undefined}
                aria-current={active ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-center gap-1 rounded-xl py-2 transition-colors lg:flex-row lg:h-10 lg:gap-3 lg:py-0 lg:text-sm ${
                  collapsed ? '' : 'lg:justify-start lg:px-3'
                } ${active ? 'bg-[#8C6B1F] font-bold text-[#241C08]' : 'font-medium hover:bg-white/10 hover:text-white'}`}
              >
                <Icon className="h-[18px] w-[18px] shrink-0" />
                <span className={`max-w-full text-center text-[11px] leading-tight [overflow-wrap:anywhere] ${collapsed ? 'lg:sr-only' : 'lg:flex-1 lg:truncate lg:text-start lg:text-sm'}`}>{label}</span>
                {!!badge && (
                  <span
                    className={`absolute end-2 top-0.5 rounded-full bg-red-600 px-1.5 text-[10px] font-bold leading-4 text-white ${
                      collapsed ? 'lg:end-0.5' : 'lg:static'
                    }`}
                  >
                    {badge > 99 ? '99+' : badge}
                  </span>
                )}
              </Link>
            ))}
          </div>
        ))}
      </nav>

      <div className="shrink-0 px-1.5 lg:px-3 pb-3 space-y-2">
        <Link
          href={user.href}
          title={collapsed ? user.name : undefined}
          className={`flex items-center justify-center gap-2.5 rounded-2xl bg-white/10 hover:bg-white/15 py-2 ${collapsed ? '' : 'lg:justify-start lg:p-2.5'}`}
        >
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#F6EFDD] text-xs font-bold text-[#5A4410]">
            {(user.name || 'S').charAt(0).toUpperCase()}
          </span>
          {!collapsed && (
            <span className="hidden lg:block min-w-0">
              <span className="block truncate text-sm text-white">{user.name}</span>
              <span className="block truncate text-xs text-[#B4A67F]">{user.role}</span>
            </span>
          )}
        </Link>
        {footer}
      </div>
    </aside>
  );
}
