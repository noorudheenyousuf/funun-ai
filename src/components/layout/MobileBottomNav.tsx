'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Search, BookOpen, Library, User } from 'lucide-react';
import { useUI } from '@/components/layout/UIProvider';
import { useTabState, type MainTabKey } from '@/components/layout/TabStateProvider';
import { pick } from '@/lib/i18n/locale';

/** `floating`: a rounded bar above the page's edge; the reader and pages with their own bottom bar keep the flat one. */
export function MobileBottomNav({ hideOnTablet = false, floating = false }: { hideOnTablet?: boolean; floating?: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const { dict, locale } = useUI();
  const { lastRouteByTab, setSearchState, setResearchState, setTabRoute, isFromSaved } =
    useTabState();
  const [pendingHref, setPendingHref] = useState<string | null>(null);

  useEffect(() => {
    setPendingHref(null);
  }, [pathname]);

  const items: Array<{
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

  return (
    <nav
      aria-label={pick(locale, 'Bottom Navigation', 'താഴത്തെ മെനു', 'القائمة السفلية')}
      className={`app-chrome-bottom ${hideOnTablet ? 'md:hidden' : 'lg:hidden'} fixed z-40 ${
        floating
          ? 'm-nav inset-x-3.5 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] mx-auto max-w-md rounded-3xl border border-border bg-surface shadow-[0_12px_30px_-14px_rgba(0,0,0,0.35)]'
          : 'bottom-0 inset-x-0 bg-[#FFFFFF] dark:bg-[#222222] border-t border-[#E6E4DE] dark:border-[#383838] safe-area-bottom'
      }`}
    >
      <div className={`grid grid-cols-4 h-[66px] max-w-lg mx-auto ${floating ? 'gap-1 p-1.5' : 'px-2'}`}>
        {items.map((item) => {
          const Icon = item.icon;
          const active = pendingHref ? pendingHref === item.key : item.match(pathname);
          const targetHref = active ? item.href : lastRouteByTab[item.key] || item.href;
          return (
            <Link
              key={item.key}
              href={targetHref}
              prefetch={true}
              data-haptic="selection"
              onClick={(e) => {
                if (active && item.key === 'search') {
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
                setPendingHref(item.key);
              }}
              aria-current={active ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center gap-1 transition-colors min-h-[48px] ${
                floating ? 'rounded-[18px]' : 'rounded-xl'
              } ${
                active
                  ? `text-primary-strong font-semibold ${floating ? 'bg-primary-soft' : ''}`
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {active && !floating && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 inset-x-5 h-[2.5px] rounded-full bg-primary"
                />
              )}
              <Icon className={`w-5 h-5 ${active ? 'text-primary' : ''}`} />
              <span className="text-[11px] leading-snug truncate max-w-full px-1">
                {item.label}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
