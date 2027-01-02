'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import {
  SlidersHorizontal,
  LayoutDashboard,
  BookOpen,
  Layers,
  UserRoundCog,
  Cpu,
  IndianRupee,
  Database,
  Sparkles,
  Flag,
  Settings,
  ShieldCheck,
  LogOut,
  ArrowLeft,
  ChevronDown,
  Home,
  Search,
  Library,
  NotebookPen,
  User,
  BookCopy,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { FununLogo } from '@/components/brand/FununLogo';
import { signOutAction } from '@/lib/auth/actions';
import { DesktopSidebar } from '@/components/layout/DesktopSidebar';

interface AdminSubItem {
  href: string;
  label: string;
  icon: LucideIcon;
  matchPath?: string;
  matchTab?: string | null;
}

interface AdminNavSection {
  id: string;
  label: string;
  subtitle: string;
  icon: LucideIcon;
  href?: string;
  items?: AdminSubItem[];
}

const ADMIN_NAV_SECTIONS: AdminNavSection[] = [
  {
    id: 'overview',
    label: 'Overview',
    subtitle: 'Dashboard and live status',
    icon: LayoutDashboard,
    href: '/admin',
  },
  {
    id: 'books',
    label: 'Books',
    subtitle: 'Browse, publish and organise',
    icon: BookOpen,
    href: '/admin/books',
  },
  {
    id: 'library-setup',
    label: 'Library',
    subtitle: 'Authors and disciplines',
    icon: Layers,
    items: [
      { href: '/admin/categories', label: 'Disciplines', icon: Layers },
    ],
  },
  {
    id: 'users',
    label: 'Users',
    subtitle: 'Accounts and usage',
    icon: UserRoundCog,
    href: '/admin/users',
  },
  {
    id: 'system',
    label: 'System',
    subtitle: 'AI, search, logs',
    icon: Settings,
    items: [
      { href: '/admin/ai-config', label: 'AI models', icon: Cpu },
      { href: '/admin/ai-cost', label: 'AI cost', icon: IndianRupee },
      { href: '/admin/qdrant', label: 'Search index', icon: Sparkles },
      { href: '/admin/feedback', label: 'Feedback', icon: Flag },
      { href: '/admin/statistics', label: 'Storage', icon: Database },
      { href: '/admin/permissions', label: 'Display settings', icon: SlidersHorizontal },
      { href: '/admin/settings', label: 'Activity log', icon: ShieldCheck },
    ],
  },
];

interface AdminDashboardShellProps {
  children: React.ReactNode;
  userCode: string;
  fullName: string;
  email: string;
  isSupabaseConnected: boolean;
  /** Count badges keyed by nav href, e.g. { '/admin/feedback': 3 } */
  badges?: Record<string, number>;
}

export function AdminDashboardShell({
  children,
  userCode,
  fullName,
  email,
  isSupabaseConnected,
  badges = {},
}: AdminDashboardShellProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const currentTab = searchParams.get('tab');
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [expandedGroup, setExpandedGroup] = useState<string | null>(null);

  const isSubItemActive = (item: AdminSubItem) => {
    if (pendingHref) return pendingHref === item.href;
    if (item.matchPath) {
      if (pathname !== item.matchPath) return false;
      return item.matchTab === null ? !currentTab : currentTab === item.matchTab;
    }
    if (item.href === '/admin/books') return pathname === '/admin/books';
    return pathname === item.href || pathname.startsWith(`${item.href}/`);
  };

  useEffect(() => {
    setPendingHref(null);
    setOpenGroup(null);
    // Auto-expand the section matching the current route
    const activeSection = ADMIN_NAV_SECTIONS.find((sec) =>
      sec.items?.some((item) => {
        if (item.matchPath) {
          if (pathname !== item.matchPath) return false;
          return item.matchTab === null ? !currentTab : currentTab === item.matchTab;
        }
        if (item.href === '/admin/books') return pathname === '/admin/books';
        return pathname === item.href || pathname.startsWith(`${item.href}/`);
      })
    );
    setExpandedGroup(activeSection ? activeSection.id : null);
  }, [pathname, currentTab]);

  // "/" jumps to the page's search box, unless the admin is typing or a dialog is open
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      const at = e.target as HTMLElement | null;
      if (at?.isContentEditable || at?.closest?.('input:not([type="checkbox"]), textarea, select')) return;
      if (document.querySelector('[role="dialog"]')) return;
      const box = document.querySelector<HTMLInputElement>('main input[type="search"]');
      if (!box) return;
      e.preventDefault();
      box.focus();
      box.select();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const badgeFor = (href: string) => badges[href] ?? 0;

  const item = (href: string, label: string, icon: LucideIcon, active?: boolean) => ({
    href,
    label,
    icon,
    active: active ?? (pathname === href || pathname.startsWith(`${href}/`)),
    badge: badges[href],
  });
  // The pages reached through the Admin Panel keep it lit
  const inPanel = !['/admin/books', '/admin/users', '/admin/feedback'].some((p) => pathname.startsWith(p)) && pathname !== '/admin';
  const sideSections = [
    {
      items: [
        item('/', 'Home', Home, false),
        item('/research', 'AI Search', Sparkles),
        item('/search', 'Text Search', Search),
        item('/library', 'Library', BookOpen),
      ],
    },
    {
      title: 'My study',
      items: [item('/workspace', 'My Shelf', Library), item('/gister', 'Notebook', NotebookPen), item('/profile', 'Profile', User)],
    },
    {
      title: 'Manage',
      items: [
        item('/admin', 'Dashboard', LayoutDashboard, pathname === '/admin'),
        item('/admin/books', 'Books', BookCopy),
        item('/admin/users', 'Users', Users),
        item('/admin/feedback', 'Feedback', Flag),
        item('/admin/panel', 'Admin Panel', Layers, inPanel),
      ],
    },
  ];

  const renderNav = () => (
    <ul className="space-y-1">
      {ADMIN_NAV_SECTIONS.map((section) => {
        const Icon = section.icon;
        const isDirectActive =
          Boolean(section.href) &&
          (pendingHref
            ? pendingHref === section.href
            : section.href === '/admin'
              ? pathname === '/admin'
              : pathname === section.href || pathname.startsWith(`${section.href}/`));
        const hasActiveChild = section.items?.some((item) => isSubItemActive(item)) ?? false;
        const isActive = isDirectActive || hasActiveChild;
        const isOpen = expandedGroup === section.id;
        const sectionBadge = section.href
          ? badgeFor(section.href)
          : (section.items ?? []).reduce((n, it) => n + badgeFor(it.href), 0);

        const rowCls = `group relative flex items-center gap-3 w-full text-start px-2.5 py-2.5 rounded-xl transition-colors duration-200 motion-reduce:transition-none ${
          isActive ? 'bg-[#F7F0DE]' : 'hover:bg-[#F7F0DE]/60'
        }`;

        const rowInner = (
          <>
            <span
              aria-hidden
              className={`absolute start-0 top-1/2 -translate-y-1/2 w-1 rounded-full bg-[#C29D3D] transition-all duration-300 ease-out motion-reduce:transition-none ${
                isActive ? 'h-6 opacity-100' : 'h-0 opacity-0'
              }`}
            />
            <span
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-all duration-300 motion-reduce:transition-none group-hover:scale-105 ${
                isActive
                  ? 'bg-gradient-to-br from-[#C29D3D] to-[#D6B45F] text-white shadow-sm'
                  : 'bg-white border border-[#E8E3D6] text-[#967323]'
              }`}
            >
              <Icon className="w-4 h-4" strokeWidth={2} />
            </span>
            <span className="min-w-0 flex-1">
              <span
                className={`block text-sm font-bold truncate leading-tight ${
                  isActive ? 'text-[#7a5c17]' : 'text-[#292929]'
                }`}
              >
                {section.label}
              </span>
              <span className="block text-[11px] text-[#777777] truncate mt-0.5">
                {section.subtitle}
              </span>
            </span>
            {sectionBadge > 0 && !isOpen && (
              <span className="min-w-5 h-5 px-1.5 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center">
                {sectionBadge > 99 ? '99+' : sectionBadge}
              </span>
            )}
            {section.items && (
              <ChevronDown
                className={`w-4 h-4 shrink-0 text-[#777777] transition-transform duration-300 ease-out motion-reduce:transition-none ${
                  isOpen ? 'rotate-180 text-[#967323]' : ''
                }`}
              />
            )}
          </>
        );

        return (
          <li key={section.id}>
            {section.href ? (
              <Link
                href={section.href}
                prefetch={true}
                onClick={() => {
                  setPendingHref(section.href!);
                }}
                className={rowCls}
              >
                {rowInner}
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => setExpandedGroup((prev) => (prev === section.id ? null : section.id))}
                aria-expanded={isOpen}
                className={rowCls}
              >
                {rowInner}
              </button>
            )}

            {section.items && (
              <div
                className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none ${
                  isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                }`}
              >
                <div className="overflow-hidden">
                  <div className="ms-[1.35rem] ps-4 border-s border-[#E8E3D6] space-y-0.5 py-1.5">
                    {section.items.map((item, idx) => {
                      const SubIcon = item.icon;
                      const active = isSubItemActive(item);
                      const count = badgeFor(item.href);
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          prefetch={true}
                          tabIndex={isOpen ? 0 : -1}
                          onClick={() => {
                            setPendingHref(item.href);
                                    }}
                          style={{ transitionDelay: isOpen ? `${idx * 40}ms` : '0ms' }}
                          className={`relative flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-semibold transition-all duration-300 motion-reduce:transition-none ${
                            isOpen ? 'translate-x-0 opacity-100' : '-translate-x-2 opacity-0'
                          } ${
                            active
                              ? 'bg-white text-[#7a5c17] shadow-xs border border-[#E8E3D6]'
                              : 'text-[#555555] hover:bg-white hover:text-[#292929] border border-transparent'
                          }`}
                        >
                          <span
                            aria-hidden
                            className={`absolute -start-[1.18rem] top-1/2 -translate-y-1/2 rounded-full transition-all duration-300 motion-reduce:transition-none ${
                              active ? 'w-2 h-2 bg-[#C29D3D] ring-4 ring-[#F7F0DE]' : 'w-1 h-1 bg-[#E8E3D6]'
                            }`}
                          />
                          <SubIcon
                            className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-[#C29D3D]' : 'text-[#999999]'}`}
                          />
                          <span className="truncate flex-1">{item.label}</span>
                          {count > 0 && (
                            <span className="min-w-5 h-5 px-1.5 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center">
                              {count > 99 ? '99+' : count}
                            </span>
                          )}
                        </Link>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );

  return (
    <div className="ui-admin ui-head min-h-screen flex bg-[#FCFBF7] text-[#292929]">
      {/* Desktop: the app's own side menu, so nothing is a dead end */}
      <DesktopSidebar
        sections={sideSections}
        user={{ name: fullName, role: `Admin · ${userCode}`, href: '/profile' }}
        footer={
          <form action={signOutAction}>
            <button
              type="submit"
              className="flex w-full items-center justify-center gap-2 rounded-xl py-1.5 text-xs text-[#B4A67F] hover:bg-white/10 hover:text-white"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign out
            </button>
          </form>
        }
      />

      {/* Tablet rail (700-1023px): icons with labels; groups open the same floating panel as on phones */}
      <aside className="hidden md:flex lg:hidden flex-col fixed top-[calc(4rem+env(safe-area-inset-top))] bottom-0 start-0 z-[1096] w-[88px] border-e border-[#E8E3D6] bg-white pb-[env(safe-area-inset-bottom)]">
        <nav aria-label="Admin Navigation" className="flex-1 overflow-y-auto px-2 py-4 space-y-2">
          {ADMIN_NAV_SECTIONS.map((sec) => {
            const Icon = sec.icon;
            const direct =
              Boolean(sec.href) &&
              (pendingHref
                ? pendingHref === sec.href
                : sec.href === '/admin'
                  ? pathname === '/admin'
                  : pathname === sec.href || pathname.startsWith(`${sec.href}/`));
            const active = direct || (sec.items?.some((it) => isSubItemActive(it)) ?? false) || openGroup === sec.id;
            const badge = sec.href
              ? badgeFor(sec.href)
              : (sec.items ?? []).reduce((n, it) => n + badgeFor(it.href), 0);
            const cls = `w-full flex flex-col items-center gap-1 rounded-2xl py-1.5 transition-colors ${
              active ? 'text-[#7a5c17] font-semibold' : 'text-[#6b675e] hover:text-[#292929]'
            }`;
            const inner = (
              <>
                <span
                  className={`relative w-14 h-9 rounded-full flex items-center justify-center transition-colors ${
                    active ? 'bg-[#F0E2BC]' : ''
                  }`}
                >
                  <Icon className="w-[22px] h-[22px]" />
                  {badge > 0 && (
                    <span className="absolute -top-1 end-1 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center">
                      {badge > 99 ? '99+' : badge}
                    </span>
                  )}
                </span>
                <span className="text-xs leading-snug flex items-center gap-0.5">
                  {sec.label}
                  {sec.items && <ChevronDown aria-hidden className="w-3 h-3 -rotate-90 rtl:rotate-90" />}
                </span>
              </>
            );
            return sec.href ? (
              <Link
                key={sec.id}
                href={sec.href}
                prefetch={true}
                aria-current={direct ? 'page' : undefined}
                onClick={() => {
                  setPendingHref(sec.href!);
                  setOpenGroup(null);
                }}
                className={cls}
              >
                {inner}
              </Link>
            ) : (
              <button
                key={sec.id}
                type="button"
                aria-expanded={openGroup === sec.id}
                aria-haspopup="menu"
                onClick={() => setOpenGroup((g) => (g === sec.id ? null : sec.id))}
                className={cls}
              >
                {inner}
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Main Content Area (No user-facing MobileBottomNav inside Admin Console) */}
      <div className="flex-1 flex flex-col min-w-0 md:ps-[88px] lg:ps-56 pt-[calc(3.5rem+env(safe-area-inset-top))] sm:pt-[calc(4rem+env(safe-area-inset-top))]">
        <header className="adm-header app-chrome-top fixed top-0 inset-x-0 lg:start-56 z-[1000] pt-[env(safe-area-inset-top)] h-[calc(3.5rem+env(safe-area-inset-top))] sm:h-[calc(4rem+env(safe-area-inset-top))] border-b bg-[#C29D3D] text-[#292929] border-[#967323]/30 px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            {/* Phones have no sidebar, so the logo lives here; on desktop the sidebar carries it */}
            <Link href="/admin" aria-label="Funoon AI admin" className="lg:hidden flex items-center gap-2.5 min-w-0">
              <FununLogo size="sm" onGold />
              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[#292929] text-[#FCFBF7]">
                <ShieldCheck className="w-3 h-3 text-[#D6B45F]" />
                ADMIN
              </span>
            </Link>
            <h2 className="hidden lg:block text-sm font-bold truncate">Admin Console</h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/library"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#292929]/20 bg-[#FCFBF7]/45 hover:bg-[#FCFBF7]/75 text-xs font-semibold text-[#292929] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Back to Funoon AI</span>
              <span className="sm:hidden">App</span>
            </Link>
          </div>
        </header>

        {!isSupabaseConnected && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 sm:px-8 py-2.5 text-xs text-amber-800">
            <strong>Supabase Not Connected:</strong> Add your Supabase credentials to enable live admin operations.
          </div>
        )}

        {pathname !== '/admin/panel' && <div aria-hidden="true" className="adm-cap hidden" />}

        <main key={pathname} className="admin-page-in relative flex-1 p-4 sm:p-6 lg:p-8 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:pb-8 max-w-7xl 2xl:max-w-[96rem] w-full mx-auto">{children}</main>
      </div>

      {/* Phone navigation: five tabs; groups open a floating panel above the bar (beside the rail on tablets) */}
      <div className="lg:hidden">
        <div
          aria-hidden={!openGroup}
          onClick={() => setOpenGroup(null)}
          className={`fixed inset-0 z-[1090] bg-black/25 transition-opacity duration-200 motion-reduce:transition-none ${
            openGroup ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        />

        {ADMIN_NAV_SECTIONS.filter((sec) => sec.items).map((sec) => {
          const open = openGroup === sec.id;
          return (
            <div
              key={sec.id}
              role="menu"
              aria-label={sec.label}
              className={`fixed z-[1095] inset-x-3 mx-auto max-w-sm bottom-[calc(4.5rem+env(safe-area-inset-bottom)+0.5rem)] md:bottom-auto md:end-auto md:start-[96px] md:mx-0 md:w-80 ${
                sec.id === 'system'
                  ? 'md:top-[calc(4.5rem+env(safe-area-inset-top))] md:max-h-[calc(100dvh-5rem-env(safe-area-inset-top))] md:overflow-y-auto'
                  : 'md:top-[calc(12.5rem+env(safe-area-inset-top))]'
              } rounded-2xl border border-[#E8E3D6] bg-white shadow-xl p-2 origin-bottom transition-all duration-250 ease-out motion-reduce:transition-none ${
                open ? 'opacity-100 translate-y-0 scale-100' : 'opacity-0 translate-y-3 scale-95 pointer-events-none'
              }`}
            >
              <p className="px-3 pt-1.5 pb-2 text-xs font-bold text-[#777777]">{sec.label}</p>
              {sec.items!.map((item, idx) => {
                const SubIcon = item.icon;
                const active = isSubItemActive(item);
                const count = badgeFor(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    prefetch={true}
                    role="menuitem"
                    tabIndex={open ? 0 : -1}
                    onClick={() => setPendingHref(item.href)}
                    style={{ transitionDelay: open ? `${idx * 35}ms` : '0ms' }}
                    className={`flex items-center gap-3 px-3 py-3 rounded-xl text-sm font-semibold transition-all duration-300 motion-reduce:transition-none ${
                      open ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-0'
                    } ${active ? 'bg-[#F7F0DE] text-[#7a5c17]' : 'text-[#292929] hover:bg-[#FCFBF7]'}`}
                  >
                    <span
                      className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                        active ? 'bg-gradient-to-br from-[#C29D3D] to-[#D6B45F] text-white' : 'bg-[#F7F0DE] text-[#967323]'
                      }`}
                    >
                      <SubIcon className="w-4 h-4" />
                    </span>
                    <span className="flex-1 truncate">{item.label}</span>
                    {count > 0 && (
                      <span className="min-w-5 h-5 px-1.5 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center">
                        {count}
                      </span>
                    )}
                  </Link>
                );
              })}
              {sec.id === 'system' && (
                <div className="mt-1 pt-2 border-t border-[#E8E3D6] flex items-center gap-2 px-1">
                  <Link
                    href="/library"
                    className="flex-1 inline-flex items-center justify-center gap-1.5 h-10 rounded-xl border border-[#E8E3D6] text-xs font-semibold text-[#967323]"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" /> Back to app
                  </Link>
                  <form action={signOutAction} className="flex-1">
                    <button
                      type="submit"
                      className="w-full inline-flex items-center justify-center gap-1.5 h-10 rounded-xl border border-[#E8E3D6] text-xs font-semibold text-[#777777]"
                    >
                      <LogOut className="w-3.5 h-3.5" /> Sign out
                    </button>
                  </form>
                </div>
              )}
            </div>
          );
        })}

        <nav
          aria-label="Admin sections"
          className="adm-nav md:hidden fixed bottom-0 inset-x-0 z-[1100] bg-white border-t border-[#E8E3D6] pb-[env(safe-area-inset-bottom)]"
        >
          <ul className="grid grid-cols-5 h-[4.5rem] max-w-lg mx-auto px-1">
            {ADMIN_NAV_SECTIONS.map((sec) => {
              const Icon = sec.icon;
              const direct =
                Boolean(sec.href) &&
                (pendingHref
                  ? pendingHref === sec.href
                  : sec.href === '/admin'
                    ? pathname === '/admin'
                    : pathname === sec.href || pathname.startsWith(`${sec.href}/`));
              const child = sec.items?.some((it) => isSubItemActive(it)) ?? false;
              const active = direct || child || openGroup === sec.id;
              const badge = sec.href
                ? badgeFor(sec.href)
                : (sec.items ?? []).reduce((n, it) => n + badgeFor(it.href), 0);
              const short = sec.id === 'library-setup' ? 'Library' : sec.label;
              const inner = (
                <>
                  <span
                    aria-hidden
                    className={`absolute top-0 inset-x-5 h-[2.5px] rounded-full bg-[#C29D3D] transition-transform duration-300 origin-center motion-reduce:transition-none ${
                      active ? 'scale-x-100' : 'scale-x-0'
                    }`}
                  />
                  <span className="relative">
                    <Icon
                      className={`w-5 h-5 transition-transform duration-200 motion-reduce:transition-none ${
                        active ? 'text-[#C29D3D] -translate-y-0.5' : ''
                      }`}
                    />
                    {badge > 0 && (
                      <span className="absolute -top-1.5 -end-2.5 min-w-4 h-4 px-1 rounded-full bg-red-600 text-white text-[9px] font-bold flex items-center justify-center">
                        {badge}
                      </span>
                    )}
                  </span>
                  <span className="text-[11px] leading-none truncate max-w-full px-1">{short}</span>
                  {sec.items && (
                    <ChevronDown
                      aria-hidden
                      className={`absolute bottom-1 w-3 h-3 transition-transform duration-300 motion-reduce:transition-none ${
                        openGroup === sec.id ? '' : 'rotate-180'
                      } ${active ? 'text-[#C29D3D]' : 'text-[#bbb]'}`}
                    />
                  )}
                </>
              );
              const cls = `relative w-full h-full flex flex-col items-center justify-center gap-1 rounded-xl min-h-[48px] transition-colors ${
                active ? 'text-[#7a5c17] font-semibold' : 'text-[#777777]'
              }`;
              return (
                <li key={sec.id} data-active={active}>
                  {sec.href ? (
                    <Link
                      href={sec.href}
                      prefetch={true}
                      aria-current={direct ? 'page' : undefined}
                      onClick={() => {
                        setPendingHref(sec.href!);
                        setOpenGroup(null);
                      }}
                      className={cls}
                    >
                      {inner}
                    </Link>
                  ) : (
                    <button
                      type="button"
                      aria-expanded={openGroup === sec.id}
                      aria-haspopup="menu"
                      onClick={() => setOpenGroup((g) => (g === sec.id ? null : sec.id))}
                      className={cls}
                    >
                      {inner}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
    </div>
  );
}
