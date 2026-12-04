'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Home,
  Sparkles,
  Search,
  BookOpen,
  Bookmark,
  History,
  Settings,
  User,
  ShieldCheck,
  PanelLeftOpen,
  PanelLeftClose,
  Sun,
  Moon,
  Languages,
  LogIn,
} from 'lucide-react';
import { useUI } from '@/components/layout/UIProvider';
import { FununLogo } from '@/components/brand/FununLogo';
import { MobileBottomNav } from '@/components/layout/MobileBottomNav';

export interface AppShellUser {
  isAuthenticated: boolean;
  fullName?: string;
  email?: string;
  userCode?: string;
  isAdmin?: boolean;
}

interface AppShellProps {
  children: React.ReactNode;
  user: AppShellUser;
  variant?: 'home' | 'internal';
  isConfigured?: boolean;
}

export function AppShell({
  children,
  user,
  variant = 'internal',
  isConfigured = true,
}: AppShellProps) {
  const pathname = usePathname();
  const {
    resolvedTheme,
    toggleTheme,
    locale,
    toggleLocale,
    dict,
    sidebarExpanded,
    toggleSidebar,
  } = useUI();

  const primaryNav = [
    { href: '/', label: dict.nav.home, icon: Home, match: (p: string) => p === '/' },
    {
      href: '/research',
      label: dict.nav.aiResearch,
      icon: Sparkles,
      match: (p: string) => p.startsWith('/research'),
    },
    {
      href: '/search',
      label: dict.nav.textSearch,
      icon: Search,
      match: (p: string) => p.startsWith('/search'),
    },
    {
      href: '/library',
      label: dict.nav.library,
      icon: BookOpen,
      match: (p: string) =>
        p.startsWith('/library') || p.startsWith('/categories') || p.startsWith('/read/'),
    },
    {
      href: '/bookmarks',
      label: dict.nav.saved,
      icon: Bookmark,
      match: (p: string) => p.startsWith('/bookmarks') || p.startsWith('/notes'),
    },
    {
      href: '/history',
      label: dict.nav.history,
      icon: History,
      match: (p: string) => p.startsWith('/history'),
    },
  ];

  const bottomNav = [
    {
      href: '/settings',
      label: dict.nav.settings,
      icon: Settings,
      match: (p: string) => p.startsWith('/settings'),
    },
    {
      href: user.isAuthenticated ? '/profile' : '/login',
      label: user.isAuthenticated ? dict.nav.profile : dict.nav.signIn,
      icon: user.isAuthenticated ? User : LogIn,
      match: (p: string) => p.startsWith('/profile') || p.startsWith('/dashboard'),
    },
  ];

  const isReaderPage = pathname.startsWith('/read/');

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      {/* Desktop Collapsible Vertical Sidebar — LEFT in LTR, RIGHT in RTL */}
      <aside
        aria-label="Primary Navigation"
        className={`hidden lg:flex lg:flex-col fixed inset-y-0 start-0 z-30 bg-surface border-e border-border transition-[width] duration-200 ease-out ${
          sidebarExpanded ? 'w-60' : 'w-[72px]'
        }`}
      >
        {/* Top Brand + Collapse/Expand Toggle */}
        <div
          className={`h-16 flex items-center border-b border-border shrink-0 ${
            sidebarExpanded ? 'px-4 justify-between' : 'justify-center px-2'
          }`}
        >
          <Link href="/" aria-label={dict.brand.name} className="min-w-0">
            <FununLogo size="sm" iconOnly={!sidebarExpanded} />
          </Link>

          {sidebarExpanded && (
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label={dict.nav.collapseSidebar}
              title={dict.nav.collapseSidebar}
              className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            >
              <PanelLeftClose className={`w-4 h-4 ${locale === 'ar' ? 'rotate-180' : ''}`} />
            </button>
          )}
        </div>

        {/* Expand Trigger when collapsed */}
        {!sidebarExpanded && (
          <div className="flex justify-center pt-3 pb-1">
            <button
              type="button"
              onClick={toggleSidebar}
              aria-label={dict.nav.expandSidebar}
              title={dict.nav.expandSidebar}
              className="w-10 h-9 rounded-xl flex items-center justify-center text-muted-foreground hover:text-primary-strong hover:bg-primary/10 transition-colors"
            >
              <PanelLeftOpen className={`w-4 h-4 ${locale === 'ar' ? 'rotate-180' : ''}`} />
            </button>
          </div>
        )}

        {/* Primary Links */}
        <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-1">
          {primaryNav.map((item) => {
            const Icon = item.icon;
            const active = item.match(pathname);
            return (
              <Link
                key={item.href}
                href={item.href}
                title={!sidebarExpanded ? item.label : undefined}
                aria-current={active ? 'page' : undefined}
                className={`group relative flex items-center rounded-xl transition-colors ${
                  sidebarExpanded
                    ? 'gap-3 px-3 py-2.5 text-sm font-medium'
                    : 'justify-center w-11 h-11 mx-auto'
                } ${
                  active
                    ? 'bg-primary/15 text-primary-strong font-semibold'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-2 start-0 w-[3px] rounded-full bg-primary"
                  />
                )}
                <Icon className={`w-[18px] h-[18px] shrink-0 ${active ? 'text-primary' : ''}`} />
                {sidebarExpanded && <span className="truncate">{item.label}</span>}

                {!sidebarExpanded && (
                  <span
                    role="tooltip"
                    className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity fixed ms-14 px-2.5 py-1.5 rounded-lg bg-[#123C32] text-[#F7F5EF] text-xs font-medium shadow-md whitespace-nowrap z-50"
                  >
                    {item.label}
                  </span>
                )}
              </Link>
            );
          })}

          {user.isAdmin && (
            <Link
              href="/admin"
              title={!sidebarExpanded ? dict.nav.adminConsole : undefined}
              className={`group relative flex items-center rounded-xl transition-colors mt-3 ${
                sidebarExpanded
                  ? 'gap-3 px-3 py-2.5 text-sm font-medium'
                  : 'justify-center w-11 h-11 mx-auto'
              } text-primary-strong bg-primary/10 hover:bg-primary/20`}
            >
              <ShieldCheck className="w-[18px] h-[18px] shrink-0 text-primary" />
              {sidebarExpanded && <span className="truncate">{dict.nav.adminConsole}</span>}
              {!sidebarExpanded && (
                <span
                  role="tooltip"
                  className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity fixed ms-14 px-2.5 py-1.5 rounded-lg bg-[#123C32] text-[#F7F5EF] text-xs font-medium shadow-md whitespace-nowrap z-50"
                >
                  {dict.nav.adminConsole}
                </span>
              )}
            </Link>
          )}
        </nav>

        {/* Bottom Utility Links: Settings & Profile */}
        <div className="border-t border-border px-2.5 py-3 space-y-1 shrink-0">
          {bottomNav.map((item) => {
            const Icon = item.icon;
            const active = item.match(pathname);
            return (
              <Link
                key={item.href}
                href={item.href}
                title={!sidebarExpanded ? item.label : undefined}
                aria-current={active ? 'page' : undefined}
                className={`group relative flex items-center rounded-xl transition-colors ${
                  sidebarExpanded
                    ? 'gap-3 px-3 py-2.5 text-sm font-medium'
                    : 'justify-center w-11 h-11 mx-auto'
                } ${
                  active
                    ? 'bg-primary/15 text-primary-strong font-semibold'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-2 start-0 w-[3px] rounded-full bg-primary"
                  />
                )}
                <Icon className={`w-[18px] h-[18px] shrink-0 ${active ? 'text-primary' : ''}`} />
                {sidebarExpanded && <span className="truncate">{item.label}</span>}
                {!sidebarExpanded && (
                  <span
                    role="tooltip"
                    className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity fixed ms-14 px-2.5 py-1.5 rounded-lg bg-[#123C32] text-[#F7F5EF] text-xs font-medium shadow-md whitespace-nowrap z-50"
                  >
                    {item.label}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      </aside>

      {/* Main Content Area — auto-adjusts width based on sidebar state */}
      <div
        className={`flex-1 flex flex-col min-w-0 transition-[padding] duration-200 ease-out ${
          variant === 'home' ? '' : 'pb-24 lg:pb-0'
        } ${sidebarExpanded ? 'lg:ps-60' : 'lg:ps-[72px]'}`}
      >
        {/* Compact Theme-Colored Top Header */}
        <header className="sticky top-0 z-20 h-14 sm:h-16 border-b bg-[#C49A52] text-[#123C32] border-[#123C32]/15 dark:bg-[#123C32] dark:text-[#F7F5EF] dark:border-primary/25 transition-colors">
          <div className="h-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3">
            {/* Left / Start: Brand on mobile or compact title on desktop */}
            <div className="flex items-center gap-3 min-w-0">
              <Link href="/" className="lg:hidden">
                <FununLogo size="sm" onGold />
              </Link>
              <div className="hidden lg:flex items-center gap-2.5 min-w-0">
                <span
                  className="w-2 h-2 rounded-full bg-[#123C32] dark:bg-primary shrink-0"
                  aria-hidden="true"
                />
                <span className="text-xs font-semibold text-[#123C32] dark:text-[#F7F5EF] truncate">
                  {dict.brand.tagline}
                </span>
              </div>
            </div>

            {/* Right / End: Language Switch, Theme Toggle, Profile */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={toggleLocale}
                aria-label={locale === 'en' ? dict.nav.switchToArabic : dict.nav.switchToEnglish}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-[#123C32]/20 bg-[#123C32]/10 hover:bg-[#123C32]/20 text-xs font-semibold text-[#123C32] dark:border-white/15 dark:bg-white/10 dark:hover:bg-white/15 dark:text-[#F7F5EF] transition-colors"
              >
                <Languages className="w-3.5 h-3.5 text-[#123C32] dark:text-primary" />
                <span>{locale === 'en' ? 'العربية' : 'EN'}</span>
              </button>

              <button
                type="button"
                onClick={toggleTheme}
                aria-label={dict.nav.toggleTheme}
                className="w-9 h-9 rounded-xl border border-[#123C32]/20 bg-[#123C32]/10 hover:bg-[#123C32]/20 flex items-center justify-center text-[#123C32] dark:border-white/15 dark:bg-white/10 dark:hover:bg-white/15 dark:text-[#F7F5EF] transition-colors"
              >
                {resolvedTheme === 'dark' ? (
                  <Sun className="w-4 h-4 text-primary" />
                ) : (
                  <Moon className="w-4 h-4 text-[#123C32]" />
                )}
              </button>

              {user.isAuthenticated ? (
                <Link
                  href="/profile"
                  className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl border border-[#123C32]/20 bg-[#123C32]/10 hover:bg-[#123C32]/20 text-xs font-semibold text-[#123C32] dark:border-white/15 dark:bg-white/10 dark:hover:bg-white/15 dark:text-[#F7F5EF] transition-colors"
                >
                  <span className="w-6 h-6 rounded-full bg-[#123C32] dark:bg-primary text-[#F7F5EF] dark:text-[#123C32] flex items-center justify-center text-[11px] font-bold">
                    {(user.fullName || 'S').charAt(0).toUpperCase()}
                  </span>
                  <span className="hidden sm:inline max-w-[110px] truncate">
                    {user.fullName || dict.nav.profile}
                  </span>
                </Link>
              ) : (
                <Link
                  href="/login"
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#123C32] hover:bg-[#17483D] text-[#F7F5EF] dark:bg-primary dark:hover:bg-primary-hover dark:text-[#123C32] text-xs font-semibold transition-colors"
                >
                  <LogIn className="w-3.5 h-3.5 text-primary dark:text-[#123C32]" />
                  <span>{dict.nav.signIn}</span>
                </Link>
              )}
            </div>
          </div>
        </header>

        {!isConfigured && variant === 'internal' && (
          <div className="bg-primary/10 border-b border-primary/25 px-4 sm:px-8 py-2 text-xs text-foreground flex flex-wrap items-center justify-between gap-2">
            <span>
              Configure <code className="font-mono">.env.local</code> with your Supabase keys to activate live PostgreSQL persistence.
            </span>
            <Link href="/login" className="font-semibold text-primary-strong underline">
              {dict.nav.signIn}
            </Link>
          </div>
        )}

        <main
          className={
            variant === 'home'
              ? 'flex-1'
              : isReaderPage
              ? 'flex-1 w-full px-3 sm:px-6 lg:px-10 py-4 sm:py-6'
              : 'flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8'
          }
        >
          {children}
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation Bar */}
      <MobileBottomNav />
    </div>
  );
}
