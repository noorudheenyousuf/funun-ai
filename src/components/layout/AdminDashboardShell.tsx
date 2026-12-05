'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  BookOpen,
  PlusCircle,
  Users,
  Layers,
  Upload,
  UserCog,
  Cpu,
  Database,
  Settings,
  Menu,
  X,
  LogOut,
  ShieldCheck,
  ArrowLeft,
  Sun,
} from 'lucide-react';
import { useUI } from '@/components/layout/UIProvider';
import { MobileBottomNav } from '@/components/layout/MobileBottomNav';
import { signOutAction } from '@/lib/auth/actions';

const ADMIN_NAV_GROUPS = [
  {
    group: 'Library',
    items: [
      { href: '/admin', label: 'Overview', labelAr: 'نظرة عامة', icon: LayoutDashboard },
      { href: '/admin/books', label: 'Book Management', labelAr: 'إدارة الكتب', icon: BookOpen },
      { href: '/admin/books/new', label: 'Add New Book', labelAr: 'إضافة كتاب', icon: PlusCircle },
      { href: '/admin/authors', label: 'Authors', labelAr: 'المؤلفون', icon: Users },
      { href: '/admin/categories', label: 'Categories', labelAr: 'التصنيفات', icon: Layers },
    ],
  },
  {
    group: 'Ingestion & People',
    items: [
      { href: '/admin/import', label: 'Book Import', labelAr: 'استيراد الشاملة', icon: Upload },
      { href: '/admin/users', label: 'User Management', labelAr: 'إدارة المستخدمين', icon: UserCog },
    ],
  },
  {
    group: 'System',
    items: [
      { href: '/admin/ai-config', label: 'AI Configuration', labelAr: 'إعدادات الذكاء', icon: Cpu },
      { href: '/admin/statistics', label: 'Database Statistics', labelAr: 'إحصاءات القاعدة', icon: Database },
      { href: '/admin/settings', label: 'System Settings', labelAr: 'إعدادات النظام', icon: Settings },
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
  const { toggleTheme } = useUI();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);

  useEffect(() => {
    setPendingHref(null);
  }, [pathname]);

  const isNavActive = (href: string) => {
    if (pendingHref) return pendingHref === href;
    if (href === '/admin') return pathname === '/admin';
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <div className="min-h-screen flex bg-background text-foreground">
      {/* Desktop Admin Sidebar */}
      <aside className="hidden lg:flex lg:w-68 lg:flex-col border-r border-border bg-surface shrink-0">
        <div className="h-16 px-5 border-b bg-[#C49A3A] text-[#292929] border-[#A77D24]/30 dark:bg-[#222222] dark:text-[#F5F5F5] dark:border-[#C49A3A]/30 flex items-center justify-between">
          <Link href="/" className="flex items-baseline gap-2">
            <span className="font-serif text-lg font-bold">Funun AI</span>
          </Link>
          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[#292929] text-[#FFFDF7] dark:bg-[#C49A3A] dark:text-[#171717]">
            <ShieldCheck className="w-3 h-3" />
            ADMIN
          </span>
        </div>

        <div className="px-4 py-3 border-b border-border bg-surface-elevated">
          <p className="text-xs font-bold text-foreground truncate">{fullName}</p>
          <p className="text-[11px] text-muted-foreground truncate">{email}</p>
          <div className="mt-2 flex items-center justify-between">
            <span className="text-[10px] font-mono font-semibold text-primary-strong">
              ID: {userCode}
            </span>
            <Link
              href="/library"
              prefetch={true}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-primary"
            >
              <ArrowLeft className="w-3 h-3" />
              User View
            </Link>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-5 overflow-y-auto" aria-label="Admin Navigation">
          {ADMIN_NAV_GROUPS.map((section) => (
            <div key={section.group} className="space-y-1">
              <p className="px-3 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                {section.group}
              </p>
              {section.items.map((item) => {
                const Icon = item.icon;
                const active = isNavActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    prefetch={true}
                    onClick={() => setPendingHref(item.href)}
                    className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                      active
                        ? 'bg-primary text-primary-foreground shadow-sm'
                        : 'text-foreground/80 hover:bg-muted hover:text-primary'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </div>
                    <span
                      dir="rtl"
                      lang="ar"
                      className={`text-xs font-arabic shrink-0 ${
                        active ? 'text-primary-foreground/90' : 'text-muted-foreground'
                      }`}
                    >
                      {item.labelAr}
                    </span>
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="p-4 border-t border-border">
          <form action={signOutAction}>
            <button
              type="submit"
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-border text-xs font-semibold text-muted-foreground hover:text-primary transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </form>
        </div>
      </aside>

      {/* Mobile Admin Slide Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex flex-col bg-background">
          <div className="h-14 sm:h-16 px-4 border-b bg-[#C49A3A] text-[#292929] border-[#A77D24]/30 dark:bg-[#222222] dark:text-[#F5F5F5] dark:border-[#C49A3A]/30 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5" />
              <span className="font-bold text-base">Admin Console</span>
            </div>
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="w-9 h-9 rounded-xl bg-[#FFFDF7]/35 dark:bg-[#292929] flex items-center justify-center"
              aria-label="Close Admin Menu"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <nav className="flex-1 p-4 space-y-5 overflow-y-auto pb-24">
            {ADMIN_NAV_GROUPS.map((section) => (
              <div key={section.group} className="space-y-1">
                <p className="px-3 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  {section.group}
                </p>
                {section.items.map((item) => {
                  const Icon = item.icon;
                  const active = isNavActive(item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      prefetch={true}
                      onClick={() => {
                        setPendingHref(item.href);
                        setMobileOpen(false);
                      }}
                      className={`flex items-center justify-between gap-2 px-4 py-3 rounded-xl text-sm font-medium transition-colors ${
                        active ? 'bg-primary text-primary-foreground' : 'text-foreground hover:bg-muted'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </div>
                      <span
                        dir="rtl"
                        lang="ar"
                        className={`text-xs font-arabic shrink-0 ${
                          active ? 'text-primary-foreground/90' : 'text-muted-foreground'
                        }`}
                      >
                        {item.labelAr}
                      </span>
                    </Link>
                  );
                })}
              </div>
            ))}
          </nav>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0 pb-20 lg:pb-0">
        <header className="h-14 sm:h-16 border-b bg-[#C49A3A] text-[#292929] border-[#A77D24]/30 dark:bg-[#222222] dark:text-[#F5F5F5] dark:border-[#C49A3A]/30 px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-20 transition-colors">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden w-9 h-9 rounded-xl border border-[#292929]/20 bg-[#FFFDF7]/35 hover:bg-[#FFFDF7]/60 flex items-center justify-center text-[#292929] dark:border-[#383838] dark:bg-[#292929] dark:text-[#F5F5F5]"
              aria-label="Open Admin Menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div>
              <h2 className="text-sm font-bold flex items-center gap-2">
                <span>Admin Console</span>
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle theme"
            className="w-9 h-9 rounded-xl border border-[#292929]/20 bg-[#FFFDF7]/35 hover:bg-[#FFFDF7]/60 flex items-center justify-center text-[#292929] dark:border-[#383838] dark:bg-[#292929] dark:hover:border-[#C49A3A] dark:text-[#F5F5F5] transition-colors"
          >
            <Sun className="w-4 h-4 text-[#292929] dark:text-[#E8D5A5]" />
          </button>
        </header>

        {!isSupabaseConnected && (
          <div className="bg-amber-500/10 border-b border-amber-500/30 px-4 sm:px-8 py-2.5 text-xs text-amber-800 dark:text-amber-300">
            <strong>Supabase Not Connected:</strong> Add your Supabase credentials to enable live admin operations.
          </div>
        )}

        <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto">{children}</main>
      </div>

      {/* Mobile Bottom Navigation */}
      <MobileBottomNav />
    </div>
  );
}
