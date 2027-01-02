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
  Home,
  Sparkles,
  NotebookPen,
  LayoutDashboard,
  BookCopy,
  Users,
  Flag,
  Layers,
  Sun,
  LogIn,
} from 'lucide-react';
import { useUI } from '@/components/layout/UIProvider';
import { useTabState, type MainTabKey } from '@/components/layout/TabStateProvider';
import { BrandLettering, FununLogo } from '@/components/brand/FununLogo';
import { ALFUNOON, WORDMARK } from '@/components/brand/wordmarkPaths';
import { MobileBottomNav } from '@/components/layout/MobileBottomNav';
import { DesktopSidebar, type SideItem, type SideSection } from '@/components/layout/DesktopSidebar';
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
  showNotebook?: boolean;
  /** Count badges of the admin's pages, keyed by href */
  badges?: Record<string, number>;
}

export function AppShell({
  children,
  user,
  variant = 'internal',
  isConfigured = true,
  showNotebook = false,
  badges = {},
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
  const { lastRouteByTab, searchState, setSearchState, setResearchState, setTabRoute, isFromSaved } =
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

  const tabItem = (key: MainTabKey): SideItem => {
    const item = navItems.find((n) => n.key === key)!;
    const active = pendingHref ? pendingHref === key : item.match(pathname);
    return {
      href: active ? item.href : lastRouteByTab[key] || item.href,
      label: item.label,
      icon: item.icon,
      active,
      onClick: (e) => handleNavClick(e, key, active),
    };
  };
  const pageItem = (href: string, label: string, icon: SideItem['icon']): SideItem => ({
    href,
    label,
    icon,
    active: pathname === href || pathname.startsWith(`${href}/`),
    badge: badges[href],
  });
  const sideSections: SideSection[] = [
    {
      items: [
        {
          href: '/',
          label: pick(locale, 'Home', 'ഹോം', 'الرئيسية'),
          icon: Home,
          active: pathname === '/',
          // The same fresh start as the Search tab of the phone
          onClick: (e) => handleNavClick(e, 'search', true),
        },
        {
          // Opens like Home; the chat page comes once a question is asked
          ...pageItem('/research', pick(locale, 'AI Search', 'AI സെർച്ച്', 'بحث الذكاء'), Sparkles),
          href: '/search?mode=ai',
          active: pathname.startsWith('/research') || (pathname === '/search' && searchState?.mode === 'ai'),
          onClick: () => window.dispatchEvent(new CustomEvent('funun:search-mode', { detail: 'ai' })),
        },
        {
          ...pageItem('/search', pick(locale, 'Text Search', 'ടെക്സ്റ്റ് സെർച്ച്', 'بحث النص'), Search),
          // The switch on the page starts on Text, whatever was used last
          href: '/search?mode=text',
          active: pathname === '/search' && searchState?.mode !== 'ai',
          onClick: () => window.dispatchEvent(new CustomEvent('funun:search-mode', { detail: 'text' })),
        },
        tabItem('library'),
      ],
    },
    {
      title: pick(locale, 'My study', 'എന്റെ പഠനം', 'دراستي'),
      items: [
        tabItem('workspace'),
        ...(showNotebook ? [pageItem('/gister', pick(locale, 'Notebook', 'നോട്ട്ബുക്ക്', 'الدفتر'), NotebookPen)] : []),
        tabItem('profile'),
      ],
    },
    ...(user.isAdmin
      ? [
          {
            title: pick(locale, 'Manage', 'മാനേജ്', 'الإدارة'),
            items: [
              { ...pageItem('/admin', 'Dashboard', LayoutDashboard), active: false },
              pageItem('/admin/books', 'Books', BookCopy),
              pageItem('/admin/users', 'Users', Users),
              pageItem('/admin/feedback', 'Feedback', Flag),
              pageItem('/admin/panel', 'Admin Panel', Layers),
            ],
          },
        ]
      : []),
  ];

  const isHomePage = pathname === '/';
  const isReaderPage = pathname.startsWith('/read/');
  const isFullBleedLibrary =
    pathname === '/library' || pathname.startsWith('/library/') || pathname === '/workspace' || pathname === '/profile';
  const isFullBleedResearch = pathname === '/research' || pathname.startsWith('/research/');
  const isNotebook = pathname === '/gister';

  // The reader keeps the phone-style bottom bar on tablets, so the text gets the full width
  const showTabletRail = !isReaderPage;

  // The four main pages (and the library's own) wear the phone design (.ui-v2)
  const appPage = pathname === '/' || pathname === '/search' || pathname.startsWith('/library') || pathname === '/workspace' || pathname === '/profile';
  // A book's page has a bar of its own at the bottom, so the navigation under it stays flat
  const floatingNav = appPage && !pathname.startsWith('/library/books/');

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
    <div className={`min-h-screen flex flex-col bg-background text-foreground ${appPage ? 'ui-v2' : `ui-head ${isReaderPage ? 'ui-reader' : ''}`}`}>
      {/* Tablet rail (700-1023px, a tablet held upright): touch screens have no hover, so every icon carries its label */}
      {showTabletRail && (
        <aside
          aria-label={pick(locale, 'Primary Navigation', 'പ്രധാന മെനു', 'القائمة الرئيسية')}
          className="hidden md:flex lg:hidden flex-col fixed top-[calc(4rem+env(safe-area-inset-top))] bottom-0 start-0 z-30 w-[88px] bg-surface border-e border-border pb-[env(safe-area-inset-bottom)]"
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

      {/* Desktop: every page one click away */}
      <DesktopSidebar
        collapsed={!sidebarExpanded}
        toggle={{ onClick: toggleSidebar, label: sidebarExpanded ? dict.nav.collapseSidebar : dict.nav.expandSidebar }}
        sections={sideSections}
        user={{
          name: effectiveUser.isAuthenticated ? effectiveUser.fullName || dict.nav.profile : dict.nav.signIn,
          role: effectiveUser.isAdmin ? pick(locale, 'Admin', 'അഡ്മിൻ', 'الإدارة') : effectiveUser.email || '',
          href: effectiveUser.isAuthenticated ? '/profile' : '/login',
        }}
      />

      {/* Main Content Area */}
      <div
        className={`app-chrome-pad m-header-pad flex-1 flex flex-col min-w-0 transition-[padding] duration-200 ease-out pt-[calc(3.5rem+env(safe-area-inset-top))] sm:pt-[calc(4rem+env(safe-area-inset-top))] ${floatingNav ? 'max-md:pb-24 pb-[60px]' : 'pb-[60px]'} lg:pb-0 ${showTabletRail ? 'md:ps-[88px] md:pb-0' : ''} ${
          sidebarExpanded ? 'lg:ps-56' : 'lg:ps-[72px]'
        }`}
      >
        {/* Permanently Fixed Gold Theme Header (Full-width edge-to-edge, locked at top: 0) */}
        <header
          className={`app-chrome-top m-header fixed top-0 inset-x-0 ${sidebarExpanded ? 'lg:start-56' : 'lg:start-[72px]'} z-[1000] pt-[env(safe-area-inset-top)] h-[calc(3.5rem+env(safe-area-inset-top))] sm:h-[calc(4rem+env(safe-area-inset-top))] border-b bg-[#C49A3A] text-[#292929] border-[#A77D24]/30 v2:bg-[var(--head)] v2:text-[var(--head-ink)] v2:border-b-0`}
        >
          <div className="m-header-in h-14 sm:h-16 w-full px-4 sm:px-6 lg:px-6 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3.5 min-w-0">
              <Link href="/" className={`shrink-0 flex items-center ${isFullBleedResearch ? 'lg:hidden' : ''}`}>
                <FununLogo size="sm" onGold className="max-md:!hidden lg:!hidden" />
                <span className="flex items-center gap-2.5 md:max-lg:hidden">
                    <span
                      aria-hidden="true"
                      lang="ar"
                      className="grid h-10 w-10 place-items-center rounded-xl bg-[#FFFAF0] pb-1.5 text-[25px] font-bold leading-none text-[#8C6D20] [font-family:var(--font-ruqaa)]"
                    >
                      ف
                    </span>
                    {locale === 'ar' ? (
                      <BrandLettering art={ALFUNOON} scale={34 / ALFUNOON.height} label="الفنون" />
                    ) : (
                      <BrandLettering art={WORDMARK} scale={0.25} label="Funoon AI" />
                    )}
                  </span>
              </Link>
              {/* Desktop: a page may put its title here (AI chat) */}
              <div id="app-header-title" className="hidden lg:block min-w-0 text-[var(--cap-ink)]" />
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={dict.nav.toggleTheme}
                className="w-9 h-9 rounded-xl border border-[#292929]/20 bg-[#FFFDF7]/35 hover:bg-[#FFFDF7]/60 flex items-center justify-center text-[#292929] transition-colors v2:w-10 v2:h-10 v2:rounded-full v2:bg-transparent v2:text-[var(--head-ink)] v2:border-current/30"
              >
                <Sun className="w-4 h-4 v2:w-[22px] v2:h-[22px]" />
              </button>

              {pathname === '/profile' && (
                <style>{`@media (max-width: 699px) { .m-account { display: none } }`}</style>
              )}
              {effectiveUser.isAuthenticated ? (
                <Link
                  href="/profile"
                  prefetch={true}
                  aria-label={effectiveUser.fullName || dict.nav.profile}
                  title={effectiveUser.fullName || dict.nav.profile}
                  className="m-account w-9 h-9 rounded-xl v2:w-10 v2:h-10 v2:rounded-full overflow-hidden ring-1 ring-[#292929]/20 flex items-center justify-center shrink-0 hover:opacity-90 transition-opacity"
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
                  <span className="hidden lg:block text-start text-[13.5px] font-bold leading-tight">
                    {effectiveUser.fullName || dict.nav.profile}
                    {effectiveUser.isAdmin && (
                      <span className="block text-[12px] font-medium opacity-80">{pick(locale, 'Admin', 'അഡ്മിൻ', 'الإدارة')}</span>
                    )}
                  </span>
                </Link>
              ) : (
                <Link
                  href="/login"
                  className="m-account inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl v2:w-10 v2:h-10 v2:justify-center v2:rounded-full v2:!bg-transparent v2:!text-[var(--head-ink)] v2:p-0 v2:border v2:border-current/30 bg-[#292929] hover:bg-[#171717] text-[#FFFDF7] text-xs font-semibold transition-colors"
                >
                  <LogIn className={`w-3.5 h-3.5 text-[#E8D5A5] max-md:hidden`} />
                  <span className="max-md:sr-only">{dict.nav.signIn}</span>
                  <User aria-hidden="true" className="w-[22px] h-[22px] md:hidden" />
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

        {/* Desktop: pages without a band of their own get the curved foot of the header */}
        {(pathname === '/premium' || pathname === '/settings' || pathname.startsWith('/library/books/')) && (
          <div aria-hidden="true" className="app-cap" />
        )}

        <main
          className={
            variant === 'home' || isHomePage || isFullBleedLibrary || isFullBleedResearch || isNotebook || isReaderPage
              ? 'relative flex-1 w-full'
              : `relative flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-6 sm:py-8 ${pathname === '/search' ? 'max-md:!p-0' : ''}`
          }
        >
          {children}
        </main>
      </div>

      {/* Mobile 4-Item Fixed Bottom Navigation */}
      <MobileBottomNav hideOnTablet={showTabletRail} floating={floatingNav} />
    </div>
  );
}
