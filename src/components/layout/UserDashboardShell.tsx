'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Home,
  Sparkles,
  BookOpen,
  Layers,
  Search,
  Bookmark,
  FileText,
  History,
  User,
  Settings,
  Menu,
  X,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import { FununLogo } from '@/components/brand/FununLogo';
import { ThemeAndDirectionControls } from '@/components/layout/ThemeAndDirectionControls';
import { signOutAction } from '@/lib/auth/actions';

export interface UserNavItem {
  href: string;
  labelEn: string;
  labelAr: string;
  icon: React.ComponentType<{ className?: string }>;
}

const USER_NAV_ITEMS: UserNavItem[] = [
  { href: '/dashboard', labelEn: 'Home', labelAr: 'الرئيسية', icon: Home },
  { href: '/research', labelEn: 'AI Research', labelAr: 'البحث بالذكاء الاصطناعي', icon: Sparkles },
  { href: '/library', labelEn: 'Books Library', labelAr: 'مكتبة الكتب', icon: BookOpen },
  { href: '/categories', labelEn: 'Categories', labelAr: 'التصنيفات والفنون', icon: Layers },
  { href: '/search', labelEn: 'Advanced Search', labelAr: 'البحث المتقدم', icon: Search },
  { href: '/bookmarks', labelEn: 'Bookmarks', labelAr: 'الإشارات والاقتباسات', icon: Bookmark },
  { href: '/notes', labelEn: 'My Notes', labelAr: 'ملاحظاتي العلمية', icon: FileText },
  { href: '/history', labelEn: 'Chat History', labelAr: 'سجل الأبحاث', icon: History },
  { href: '/profile', labelEn: 'My Profile', labelAr: 'الملف الشخصي', icon: User },
  { href: '/settings', labelEn: 'Settings', labelAr: 'إعدادات القراءة', icon: Settings },
];

interface UserDashboardShellProps {
  children: React.ReactNode;
  userCode: string;
  fullName: string;
  email: string;
  isAdmin: boolean;
  isConfigured: boolean;
}

export function UserDashboardShell({
  children,
  userCode,
  fullName,
  email,
  isAdmin,
  isConfigured,
}: UserDashboardShellProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="min-h-screen flex bg-background text-foreground">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-72 lg:flex-col lg:fixed lg:inset-y-0 border-r border-border bg-surface z-20">
        <div className="h-16 px-5 flex items-center justify-between border-b border-border">
          <Link href="/dashboard">
            <FununLogo size="sm" />
          </Link>
          <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded-md bg-primary/10 text-primary border border-primary/20">
            {userCode}
          </span>
        </div>

        <div className="px-4 py-3 border-b border-border bg-muted/40">
          <p className="text-xs font-bold text-foreground truncate">{fullName}</p>
          <p className="text-[11px] text-muted-foreground truncate">{email}</p>
          <div className="mt-1.5 flex items-center gap-1.5">
            <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold bg-primary/15 text-primary">
              SCHOLAR WORKSPACE
            </span>
            {isAdmin && (
              <Link
                href="/admin"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:underline"
              >
                <ShieldCheck className="w-3 h-3" />
                <span>Admin Switch</span>
              </Link>
            )}
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {USER_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              pathname === item.href ||
              (item.href !== '/dashboard' && pathname.startsWith(`${item.href}/`));
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                  active
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'text-foreground/80 hover:bg-muted hover:text-foreground'
                }`}
              >
                <div className="flex items-center gap-3">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.labelEn}</span>
                </div>
                <span
                  dir="rtl"
                  lang="ar"
                  className={`text-xs font-arabic ${
                    active ? 'text-primary-foreground/90' : 'text-muted-foreground'
                  }`}
                >
                  {item.labelAr}
                </span>
              </Link>
            );
          })}
        </nav>

        <div className="p-3 border-t border-border">
          <form action={signOutAction}>
            <button
              type="submit"
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-muted-foreground hover:text-primary hover:bg-muted transition-colors"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out • تسجيل الخروج</span>
            </button>
          </form>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative w-72 max-w-xs bg-surface border-r border-border flex flex-col z-50">
            <div className="h-16 px-4 flex items-center justify-between border-b border-border">
              <FununLogo size="sm" />
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="p-2 rounded-lg text-muted-foreground hover:text-foreground"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
              {USER_NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={`flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium ${
                      active
                        ? 'bg-primary text-primary-foreground'
                        : 'text-foreground/80 hover:bg-muted'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <Icon className="w-4 h-4" />
                      <span>{item.labelEn}</span>
                    </div>
                    <span dir="rtl" lang="ar" className="text-xs font-arabic">
                      {item.labelAr}
                    </span>
                  </Link>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-72 flex flex-col min-w-0">
        <header className="sticky top-0 z-10 h-16 border-b border-border bg-surface/90 backdrop-blur-md px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-border text-foreground"
              aria-label="Open Navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-primary">
                Funun AI Scholar Dashboard
              </span>
              <span className="hidden sm:inline-block mx-2 text-muted-foreground">•</span>
              <span className="hidden sm:inline-block text-xs text-muted-foreground font-arabic">
                لوحة الباحث العلمي (قراءة وبحث فقط — المكتبة المشتركة محمية)
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <ThemeAndDirectionControls />
          </div>
        </header>

        {!isConfigured && (
          <div className="bg-amber-500/10 border-b border-amber-500/30 px-4 sm:px-8 py-2.5 text-xs text-amber-800 dark:text-amber-300 flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong>Database Connection Notice:</strong> Configure{' '}
              <code className="font-mono">.env.local</code> with your Supabase project keys and run migrations{' '}
              <code className="font-mono">0001</code>–<code className="font-mono">0003</code> to activate live PostgreSQL persistence.
            </span>
            <Link href="/login" className="font-semibold underline">
              Auth Setup
            </Link>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
