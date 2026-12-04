'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Home, Search, BookOpen, Bookmark, User } from 'lucide-react';
import { useUI } from '@/components/layout/UIProvider';

export function MobileBottomNav() {
  const pathname = usePathname();
  const { dict } = useUI();

  const items = [
    { href: '/', label: dict.nav.home, icon: Home, match: (p: string) => p === '/' },
    {
      href: '/search',
      label: dict.nav.search,
      icon: Search,
      match: (p: string) => p.startsWith('/search') || p.startsWith('/research'),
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
      match: (p: string) =>
        p.startsWith('/bookmarks') || p.startsWith('/notes') || p.startsWith('/history'),
    },
    {
      href: '/profile',
      label: dict.nav.profile,
      icon: User,
      match: (p: string) =>
        p.startsWith('/profile') || p.startsWith('/settings') || p.startsWith('/dashboard'),
    },
  ];

  return (
    <nav
      aria-label="Mobile Navigation"
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 shadow-[0_-4px_20px_rgba(18,60,50,0.06)]"
    >
      {/* Keep Bottom Navigation Bar in its current surface color */}
      <div className="bg-surface/95 backdrop-blur-md border-t border-border">
        <div className="grid grid-cols-5 h-16 max-w-lg mx-auto px-1">
          {items.map((item) => {
            const Icon = item.icon;
            const active = item.match(pathname);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`relative flex flex-col items-center justify-center gap-1 rounded-xl transition-colors min-h-[48px] ${
                  active
                    ? 'text-primary-strong font-semibold'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 inset-x-4 h-0.5 rounded-full bg-primary"
                  />
                )}
                <Icon className={`w-5 h-5 ${active ? 'text-primary' : ''}`} />
                <span className="text-[11px] leading-none truncate max-w-full px-1">
                  {item.label}
                </span>
              </Link>
            );
          })}
        </div>
      </div>

      {/* Small theme-colored portion below the bottom navigation bar */}
      <div
        aria-hidden="true"
        className="w-full min-h-[8px] bg-[#C49A52] dark:bg-[#123C32] safe-area-bottom"
      />
    </nav>
  );
}
