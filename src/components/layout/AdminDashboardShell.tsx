'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import {
  LayoutDashboard,
  BookOpen,
  BookPlus,
  UploadCloud,
  History,
  UsersRound,
  Layers,
  UserRoundCog,
  Cpu,
  Database,
  Settings,
  ShieldCheck,
  ShieldAlert,
  UserCheck,
  Menu,
  X,
  LogOut,
  ArrowLeft,
  ChevronRight,
  ChevronDown,
  type LucideIcon,
} from 'lucide-react';
import { signOutAction } from '@/lib/auth/actions';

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
    subtitle: 'Dashboard · Storage · Usage · Statistics',
    icon: LayoutDashboard,
    href: '/admin',
  },
  {
    id: 'books',
    label: 'Books',
    subtitle: 'All Books · Add Book · Import Books',
    icon: BookOpen,
    items: [
      { href: '/admin/books', label: 'All Books', icon: BookOpen },
      { href: '/admin/books/new', label: 'Add New Book', icon: BookPlus },
      {
        href: '/admin/import',
        label: 'Import Books',
        icon: UploadCloud,
        matchPath: '/admin/import',
        matchTab: null,
      },
      {
        href: '/admin/import?tab=history',
        label: 'Import History',
        icon: History,
        matchPath: '/admin/import',
        matchTab: 'history',
      },
    ],
  },
  {
    id: 'library-setup',
    label: 'Library Setup',
    subtitle: 'Authors · Categories',
    icon: Layers,
    items: [
      { href: '/admin/authors', label: 'Authors Manager', icon: UsersRound },
      { href: '/admin/categories', label: 'Categories Manager', icon: Layers },
    ],
  },
  {
    id: 'users',
    label: 'Users',
    subtitle: 'User Management · Account Status',
    icon: UserRoundCog,
    items: [
      {
        href: '/admin/users',
        label: 'User Management',
        icon: UserRoundCog,
        matchPath: '/admin/users',
        matchTab: null,
      },
      {
        href: '/admin/users?tab=status',
        label: 'Account Status',
        icon: UserCheck,
        matchPath: '/admin/users',
        matchTab: 'status',
      },
      {
        href: '/admin/users?tab=roles',
        label: 'Roles & Permissions',
        icon: ShieldAlert,
        matchPath: '/admin/users',
        matchTab: 'roles',
      },
    ],
  },
  {
    id: 'system',
    label: 'System',
    subtitle: 'AI Configuration · Settings · Audit Logs',
    icon: Settings,
    items: [
      { href: '/admin/ai-config', label: 'AI Configuration', icon: Cpu },
      { href: '/admin/statistics', label: 'Storage & Service Status', icon: Database },
      {
        href: '/admin/settings',
        label: 'System Settings',
        icon: Settings,
        matchPath: '/admin/settings',
        matchTab: null,
      },
      {
        href: '/admin/settings?tab=audit',
        label: 'Security & Audit Logs',
        icon: ShieldCheck,
        matchPath: '/admin/settings',
        matchTab: 'audit',
      },
    ],
  },
];

interface AdminDashboardShellProps {
  children: React.ReactNode;
  userCode: string;
  fullName: string;
  email: string;
  isSupabaseConnected: boolean;
}

export function AdminDashboardShell({
  children,
  userCode,
  fullName,
  email,
  isSupabaseConnected,
}: AdminDashboardShellProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const currentTab = searchParams.get('tab');
  const [mobileOpen, setMobileOpen] = useState(false);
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

  const renderFiveCardNav = (isMobile: boolean) => (
    <div className="rounded-2xl border border-[#E8E3D6] bg-white p-2.5 space-y-2 shadow-2xs">
      <div className="px-2 pt-1 pb-0.5 flex items-center justify-between">
        <span className="text-[10px] font-bold uppercase tracking-wider text-[#777777]">
          ADMIN CONSOLE
        </span>
      </div>

      {ADMIN_NAV_SECTIONS.map((section) => {
        const Icon = section.icon;
        const isOverviewActive =
          section.href === '/admin' &&
          (pendingHref ? pendingHref === '/admin' : pathname === '/admin');
        const hasActiveChild = section.items?.some((item) => isSubItemActive(item)) ?? false;
        const isOpen = expandedGroup === section.id;

        if (section.href) {
          return (
            <Link
              key={section.id}
              href={section.href}
              prefetch={true}
              onClick={() => {
                setPendingHref(section.href!);
                if (isMobile) setMobileOpen(false);
              }}
              className={`flex items-center justify-between gap-2.5 px-3 py-3 rounded-xl transition-all duration-150 ${
                isOverviewActive
                  ? 'bg-gradient-to-r from-[#C29D3D] to-[#D6B45F] text-white shadow-xs'
                  : 'bg-[#FCFBF7] hover:bg-[#F7F0DE]/60 text-[#292929]'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    isOverviewActive ? 'bg-white/20 text-white' : 'bg-[#F7F0DE] text-[#967323]'
                  }`}
                >
                  <Icon className="w-4 h-4" strokeWidth={2} />
                </span>
                <div className="min-w-0">
                  <span className="block text-sm font-bold truncate leading-tight">
                    {section.label}
                  </span>
                  <span
                    className={`block text-[10px] truncate mt-0.5 ${
                      isOverviewActive ? 'text-white/90' : 'text-[#777777]'
                    }`}
                  >
                    {section.subtitle}
                  </span>
                </div>
              </div>
              <ChevronRight
                className={`w-4 h-4 shrink-0 ${
                  isOverviewActive ? 'text-white' : 'text-[#777777]'
                }`}
              />
            </Link>
          );
        }

        return (
          <div key={section.id} className="space-y-1">
            <button
              type="button"
              onClick={() => setExpandedGroup((prev) => (prev === section.id ? null : section.id))}
              aria-expanded={isOpen}
              className={`w-full text-start flex items-center justify-between gap-2.5 px-3 py-3 rounded-xl transition-all duration-150 ${
                hasActiveChild
                  ? 'bg-gradient-to-r from-[#C29D3D] to-[#D6B45F] text-white shadow-xs'
                  : 'bg-[#FCFBF7] hover:bg-[#F7F0DE]/60 text-[#292929]'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    hasActiveChild ? 'bg-white/20 text-white' : 'bg-[#F7F0DE] text-[#967323]'
                  }`}
                >
                  <Icon className="w-4 h-4" strokeWidth={2} />
                </span>
                <div className="min-w-0">
                  <span className="block text-sm font-bold truncate leading-tight">
                    {section.label}
                  </span>
                  <span
                    className={`block text-[10px] truncate mt-0.5 ${
                      hasActiveChild ? 'text-white/90' : 'text-[#777777]'
                    }`}
                  >
                    {section.subtitle}
                  </span>
                </div>
              </div>
              {isOpen ? (
                <ChevronDown
                  className={`w-4 h-4 shrink-0 ${
                    hasActiveChild ? 'text-white' : 'text-[#777777]'
                  }`}
                />
              ) : (
                <ChevronRight
                  className={`w-4 h-4 shrink-0 ${
                    hasActiveChild ? 'text-white' : 'text-[#777777]'
                  }`}
                />
              )}
            </button>

            {isOpen && section.items && (
              <div className="ms-4 ps-3 border-s-2 border-[#E8E3D6] space-y-1 py-1">
                {section.items.map((item) => {
                  const SubIcon = item.icon;
                  const active = isSubItemActive(item);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      prefetch={true}
                      onClick={() => {
                        setPendingHref(item.href);
                        if (isMobile) setMobileOpen(false);
                      }}
                      className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                        active
                          ? 'bg-[#F7F0DE] text-[#967323]'
                          : 'text-[#777777] hover:bg-[#FCFBF7] hover:text-[#292929]'
                      }`}
                    >
                      <SubIcon
                        className={`w-3.5 h-3.5 shrink-0 ${
                          active ? 'text-[#967323]' : 'text-[#777777]'
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#FCFBF7] text-[#292929]">
      {/* Desktop Admin Sidebar (Light Mode) */}
      <aside className="hidden lg:flex lg:w-[18.5rem] lg:flex-col fixed inset-y-0 start-0 z-30 border-e border-[#E8E3D6] bg-[#FCFBF7] shrink-0">
        <div className="h-16 px-5 border-b bg-[#C29D3D] text-[#292929] border-[#967323]/30 flex items-center justify-between shrink-0">
          <Link href="/admin" className="flex items-baseline gap-2">
            <span className="font-serif text-lg font-bold tracking-tight">Funun AI</span>
          </Link>
          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[#292929] text-[#FCFBF7]">
            <ShieldCheck className="w-3 h-3 text-[#D6B45F]" />
            ADMIN
          </span>
        </div>

        <div className="px-4 py-3 border-b border-[#E8E3D6] bg-white shrink-0">
          <p className="text-xs font-bold text-[#292929] truncate">{fullName}</p>
          <p className="text-[11px] text-[#777777] truncate">{email}</p>
          <div className="mt-2 flex items-center justify-between">
            <span className="text-[10px] font-mono font-semibold text-[#967323]">
              ID: {userCode}
            </span>
            <Link
              href="/library"
              prefetch={true}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#967323] hover:underline"
            >
              <ArrowLeft className="w-3 h-3" />
              Back to Funun AI
            </Link>
          </div>
        </div>

        <nav className="flex-1 p-3 overflow-y-auto" aria-label="Admin Navigation">
          {renderFiveCardNav(false)}
        </nav>

        <div className="p-3.5 border-t border-[#E8E3D6] bg-white shrink-0">
          <form action={signOutAction}>
            <button
              type="submit"
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-[#E8E3D6] text-xs font-semibold text-[#777777] hover:text-[#292929] hover:border-[#C29D3D] transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </form>
        </div>
      </aside>

      {/* Mobile Admin Slide Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-[1100] lg:hidden flex flex-col bg-[#FCFBF7]">
          <div className="h-14 sm:h-16 px-4 border-b bg-[#C29D3D] text-[#292929] border-[#967323]/30 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5" />
              <span className="font-bold text-base">Admin Console</span>
            </div>
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="w-9 h-9 rounded-xl bg-[#FCFBF7]/45 flex items-center justify-center text-[#292929]"
              aria-label="Close Admin Menu"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="px-4 py-3 border-b border-[#E8E3D6] bg-white flex items-center justify-between gap-2 shrink-0">
            <div className="min-w-0">
              <p className="text-xs font-bold truncate text-[#292929]">{fullName}</p>
              <p className="text-[11px] text-[#777777] truncate">{userCode}</p>
            </div>
            <Link
              href="/library"
              onClick={() => setMobileOpen(false)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E8E3D6] bg-[#FCFBF7] text-xs font-semibold text-[#967323] shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Funun AI</span>
            </Link>
          </div>

          <nav className="flex-1 p-4 overflow-y-auto pb-10">
            {renderFiveCardNav(true)}
          </nav>

          <div className="p-4 border-t border-[#E8E3D6] bg-white shrink-0">
            <form action={signOutAction}>
              <button
                type="submit"
                className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border border-[#E8E3D6] text-xs font-semibold text-[#777777] hover:text-[#292929]"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Main Content Area (No user-facing MobileBottomNav inside Admin Console) */}
      <div className="flex-1 flex flex-col min-w-0 lg:ps-[18.5rem] pt-[calc(3.5rem+env(safe-area-inset-top))] sm:pt-[calc(4rem+env(safe-area-inset-top))]">
        <header className="fixed top-0 inset-x-0 lg:start-[18.5rem] z-[1000] pt-[env(safe-area-inset-top)] h-[calc(3.5rem+env(safe-area-inset-top))] sm:h-[calc(4rem+env(safe-area-inset-top))] border-b bg-[#C29D3D] text-[#292929] border-[#967323]/30 px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden w-9 h-9 rounded-xl border border-[#292929]/20 bg-[#FCFBF7]/45 hover:bg-[#FCFBF7]/70 flex items-center justify-center text-[#292929] shrink-0"
              aria-label="Open Admin Menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h2 className="text-sm font-bold flex items-center gap-2 truncate">
                <span>Funun AI Admin Console</span>
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/library"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#292929]/20 bg-[#FCFBF7]/45 hover:bg-[#FCFBF7]/75 text-xs font-semibold text-[#292929] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Back to Funun AI</span>
              <span className="sm:hidden">App</span>
            </Link>
          </div>
        </header>

        {!isSupabaseConnected && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 sm:px-8 py-2.5 text-xs text-amber-800">
            <strong>Supabase Not Connected:</strong> Add your Supabase credentials to enable live admin operations.
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
