'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Search,
  BookOpen,
  Library,
  User,
  ShieldCheck,
  PanelLeftOpen,
  PanelLeftClose,
  Sun,
  LogIn,
} from 'lucide-react';
import { useUI } from '@/components/layout/UIProvider';
import { useTabState, type MainTabKey } from '@/components/layout/TabStateProvider';
import { FununLogo } from '@/components/brand/FununLogo';
import { MobileBottomNav } from '@/components/layout/MobileBottomNav';
import { pick } from '@/lib/i18n/locale';

export interface AppShellUser {
  isAuthenticated: boolean;
  fullName?: string;
  email?: string;
  userCode?: string;
  avatarUrl?: string | null;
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
  const router = useRouter();
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [cachedUser, setCachedUser] = useState<AppShellUser | null>(null);

  useEffect(() => {
    setPendingHref(null);
  }, [pathname]);

  useEffect(() => {
    try {
      if (user.isAuthenticated) {
        const snapshot: AppShellUser = {
          isAuthenticated: true,
          fullName: user.fullName,
          email: user.email,
          userCode: user.userCode,
          avatarUrl: user.avatarUrl,
          isAdmin: user.isAdmin,
        };
        localStorage.setItem('funun_header_cache', JSON.stringify(snapshot));
        setCachedUser(snapshot);
      } else {
        const raw = localStorage.getItem('funun_header_cache');
        if (raw) {
          setCachedUser(JSON.parse(raw) as AppShellUser);
        }
      }
    } catch {
      // Ignore storage errors in restricted browsing modes
    }
  }, [user.isAuthenticated, user.fullName, user.email, user.userCode, user.avatarUrl, user.isAdmin]);

  const effectiveUser = user.isAuthenticated ? user : cachedUser ?? user;

  const {
    toggleTheme,
    locale,
    dict,
    sidebarExpanded,
    toggleSidebar,
  } = useUI();
  const { lastRouteByTab, setSearchState, setResearchState, setTabRoute, isFromSaved } =
    useTabState();

  const navItems: Array<{
    key: MainTabKey;
    href: string;
    label: string;
    icon: typeof Search;
    match: (p: string) => boolean;
  }> = [
    {
      key: 'search',
      href: '/',
      label: dict.nav.search,
      icon: Search,
      match: (p: string) => p === '/' || p.startsWith('/search') || p.startsWith('/research'),
    },
    {
      key: 'library',
      href: '/library',
      label: dict.nav.library,
      icon: BookOpen,
      match: (p: string) =>
        (p.startsWith('/library') && !p.startsWith('/library/recent')) ||
        p.startsWith('/categories') ||
        (p.startsWith('/read/') && !isFromSaved),
    },
    {
      key: 'workspace',
      href: '/workspace',
      label: dict.nav.saved,
      icon: Library,
      match: (p: string) =>
        p.startsWith('/workspace') ||
        p.startsWith('/dashboard') ||
        p.startsWith('/bookmarks') ||
        p.startsWith('/notes') ||
        p.startsWith('/history') ||
        p.startsWith('/library/recent') ||
        (p.startsWith('/read/') && isFromSaved),
    },
    {
      key: 'profile',
      href: '/profile',
      label: dict.nav.profile,
      icon: User,
      match: (p: string) => p.startsWith('/profile') || p.startsWith('/settings'),
    },
  ];

  const isHomePage = pathname === '/';
  const isReaderPage = pathname.startsWith('/read/');
  const isFullBleedLibrary =
    pathname === '/library' || pathname.startsWith('/library/') || pathname === '/workspace' || pathname === '/profile';
  const isFullBleedResearch = pathname === '/research' || pathname.startsWith('/research/');

  // The reader keeps the phone-style bottom bar on tablets, so the text gets the full width
  const showTabletRail = !isReaderPage;

  const handleNavClick = (e: React.MouseEvent, key: MainTabKey, active: boolean) => {
    if (active && key === 'search') {
      e.preventDefault();
      setSearchState(null);
      setResearchState(null);
      setTabRoute('search', '/');
      window.dispatchEvent(new Event('funun:reset-search'));
      if (pathname !== '/') {
        router.push('/');
      }
      return;
    }
    setPendingHref(key);
  };

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      {/* Tablet rail (700-1023px, and any wider touch screen): touch screens have no hover, so every icon carries its label */}
      {showTabletRail && (
        <aside
          aria-label={pick(locale, 'Primary Navigation', 'പ്രധാന മെനു', 'القائمة الرئيسية')}
          className="hidden md:flex lg:hidden lg:touch:flex flex-col fixed top-[calc(4rem+env(safe-area-inset-top))] bottom-0 start-0 z-30 w-[88px] bg-surface border-e border-border pb-[env(safe-area-inset-bottom)]"
        >
          <nav className="flex-1 overflow-y-auto overflow-x-hidden px-1 py-4 space-y-2">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = pendingHref ? pendingHref === item.key : item.match(pathname);
              return (
                <Link
                  key={item.key}
                  href={active ? item.href : lastRouteByTab[item.key] || item.href}
                  prefetch={true}
                  data-haptic="selection"
                  onClick={(e) => handleNavClick(e, item.key, active)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex flex-col items-center gap-1 rounded-2xl py-1.5 transition-colors ${
                    active ? 'text-primary-strong font-semibold' : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <span
                    className={`w-14 h-9 rounded-full flex items-center justify-center transition-colors ${
                      active ? 'bg-primary-soft' : ''
                    }`}
                  >
                    <Icon className={`w-[22px] h-[22px] ${active ? 'text-primary-strong' : ''}`} />
                  </span>
                  <span className={`leading-snug text-center whitespace-nowrap ${locale === 'ml' ? 'text-[10px] tracking-tight' : 'text-xs'}`}>{item.label}</span>
                </Link>
              );
            })}
          </nav>
          {user.isAdmin && (
            <div className="border-t border-border px-2 py-3 shrink-0">
              <Link
                href="/admin"
                aria-label={dict.nav.adminConsole}
                className="flex flex-col items-center gap-1 rounded-2xl py-1.5 text-primary-strong"
              >
                <span className="w-14 h-9 rounded-full flex items-center justify-center bg-primary-soft">
                  <ShieldCheck className="w-[22px] h-[22px]" />
                </span>
                <span className="text-xs leading-snug">{pick(locale, 'Admin', 'അഡ്മിൻ', 'الإدارة')}</span>
              </Link>
            </div>
          )}
        </aside>
      )}

      {/* Desktop Compact Collapsible 4-Item Rail — LEFT in LTR, RIGHT in RTL, positioned BELOW the full-width header */}
      <aside
        aria-label={pick(locale, 'Primary Navigation', 'പ്രധാന മെനു', 'القائمة الرئيسية')}
        className={`app-chrome-side hidden lg:flex ${showTabletRail ? 'lg:touch:hidden' : ''} lg:flex-col fixed top-[calc(3.5rem+env(safe-area-inset-top))] sm:top-[calc(4rem+env(safe-area-inset-top))] bottom-0 start-0 z-30 bg-surface border-e border-border transition-[width] duration-200 ease-out ${
          sidebarExpanded ? 'w-56' : 'w-[72px]'
        }`}
      >
        <div
          className={`flex items-center pt-3 pb-1 shrink-0 ${
            sidebarExpanded ? 'px-3.5 justify-between' : 'justify-center'
          }`}
        >
          {sidebarExpanded && (
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground px-1">
              {pick(locale, 'Menu', 'മെനു', 'القائمة')}
            </span>
          )}
          <button
            type="button"
            onClick={toggleSidebar}
            aria-label={sidebarExpanded ? dict.nav.collapseSidebar : dict.nav.expandSidebar}
            title={sidebarExpanded ? dict.nav.collapseSidebar : dict.nav.expandSidebar}
            className="w-10 h-9 rounded-xl flex items-center justify-center text-muted-foreground hover:text-primary-strong hover:bg-primary/10 transition-colors"
          >
            {sidebarExpanded ? (
              <PanelLeftClose className={`w-4 h-4 ${locale === 'ar' ? 'rotate-180' : ''}`} />
            ) : (
              <PanelLeftOpen className={`w-4 h-4 ${locale === 'ar' ? 'rotate-180' : ''}`} />
            )}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pendingHref ? pendingHref === item.key : item.match(pathname);
            const targetHref = active ? item.href : lastRouteByTab[item.key] || item.href;
            return (
              <Link
                key={item.key}
                href={targetHref}
                prefetch={true}
                onClick={(e) => handleNavClick(e, item.key, active)}
                title={!sidebarExpanded ? item.label : undefined}
                aria-current={active ? 'page' : undefined}
                className={`group relative flex items-center rounded-xl transition-colors ${
                  sidebarExpanded
                    ? 'gap-3 px-3 py-2.5 text-sm font-medium'
                    : 'justify-center w-11 h-11 mx-auto'
                } ${
                  active
                    ? 'bg-primary-soft text-primary-strong font-semibold'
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
                    className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity fixed ms-14 px-2.5 py-1.5 rounded-lg bg-[#252525] text-[#F5F5F5] text-xs font-medium shadow-md whitespace-nowrap z-50"
                  >
                    {item.label}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {user.isAdmin && (
          <div className="border-t border-border px-2.5 py-3 shrink-0">
            <Link
              href="/admin"
              title={!sidebarExpanded ? dict.nav.adminConsole : undefined}
              className={`group relative flex items-center rounded-xl transition-colors ${
                sidebarExpanded
                  ? 'gap-3 px-3 py-2.5 text-sm font-medium'
                  : 'justify-center w-11 h-11 mx-auto'
              } text-primary-strong bg-primary-soft hover:bg-primary/20`}
            >
              <ShieldCheck className="w-[18px] h-[18px] shrink-0 text-primary" />
              {sidebarExpanded && <span className="truncate">{dict.nav.adminConsole}</span>}
              {!sidebarExpanded && (
                <span
                  role="tooltip"
                  className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity fixed ms-14 px-2.5 py-1.5 rounded-lg bg-[#252525] text-[#F5F5EF] text-xs font-medium shadow-md whitespace-nowrap z-50"
                >
                  {dict.nav.adminConsole}
                </span>
              )}
            </Link>
          </div>
        )}
      </aside>

      {/* Main Content Area */}
      <div
        className={`app-chrome-pad flex-1 flex flex-col min-w-0 transition-[padding] duration-200 ease-out pt-[calc(3.5rem+env(safe-area-inset-top))] sm:pt-[calc(4rem+env(safe-area-inset-top))] pb-[60px] lg:pb-0 ${showTabletRail ? 'md:ps-[88px] lg:touch:ps-[88px] md:pb-0' : ''} ${
          sidebarExpanded ? 'lg:ps-56' : 'lg:ps-[72px]'
        }`}
      >
        {/* Permanently Fixed Gold Theme Header (Full-width edge-to-edge, locked at top: 0) */}
        <header
          className="app-chrome-top fixed top-0 inset-x-0 z-[1000] pt-[env(safe-area-inset-top)] h-[calc(3.5rem+env(safe-area-inset-top))] sm:h-[calc(4rem+env(safe-area-inset-top))] border-b bg-[#C49A3A] text-[#292929] border-[#A77D24]/30"
        >
          <div className="h-14 sm:h-16 w-full px-4 sm:px-6 lg:px-6 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              <Link href="/" className="shrink-0 flex items-center">
                <FununLogo size="sm" onGold />
              </Link>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={dict.nav.toggleTheme}
                className="w-9 h-9 rounded-xl border border-[#292929]/20 bg-[#FFFDF7]/35 hover:bg-[#FFFDF7]/60 flex items-center justify-center text-[#292929] transition-colors"
              >
                <Sun className="w-4 h-4 text-[#292929]" />
              </button>

              {effectiveUser.isAuthenticated ? (
                <Link
                  href="/profile"
                  prefetch={true}
                  aria-label={effectiveUser.fullName || dict.nav.profile}
                  title={effectiveUser.fullName || dict.nav.profile}
                  className="w-9 h-9 rounded-xl overflow-hidden ring-1 ring-[#292929]/20 flex items-center justify-center shrink-0 hover:opacity-90 transition-opacity"
                >
                  {effectiveUser.avatarUrl && !avatarFailed ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={effectiveUser.avatarUrl}
                      alt={effectiveUser.fullName || dict.nav.profile}
                      referrerPolicy="no-referrer"
                      onError={() => setAvatarFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="w-full h-full bg-[#292929] text-[#FFFDF7] flex items-center justify-center text-xs font-bold">
                      {(effectiveUser.fullName || 'S').charAt(0).toUpperCase()}
                    </span>
                  )}
                </Link>
              ) : (
                <Link
                  href="/login"
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#292929] hover:bg-[#171717] text-[#FFFDF7] text-xs font-semibold transition-colors"
                >
                  <LogIn className="w-3.5 h-3.5 text-[#E8D5A5]" />
                  <span>{dict.nav.signIn}</span>
                </Link>
              )}
            </div>
          </div>
        </header>

        {!isConfigured && variant === 'internal' && (
          <div className="bg-primary-soft border-b border-primary/25 px-4 sm:px-8 py-2 text-xs text-foreground flex flex-wrap items-center justify-between gap-2">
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
            variant === 'home' || isHomePage || isFullBleedLibrary || isFullBleedResearch || isReaderPage
              ? 'flex-1 w-full'
              : 'flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-6 sm:py-8'
          }
        >
          {children}
        </main>
      </div>

      {/* Mobile 4-Item Fixed Bottom Navigation */}
      <MobileBottomNav hideOnTablet={showTabletRail} />
    </div>
  );
}
