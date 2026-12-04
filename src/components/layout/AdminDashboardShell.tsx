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
} from 'lucide-react';
import { ThemeAndDirectionControls } from './ThemeAndDirectionControls';
import { signOutAction } from '@/lib/auth/actions';

const ADMIN_NAV_ITEMS = [
  { href: '/admin', labelEn: 'Overview', labelAr: 'نظرة عامة', icon: LayoutDashboard },
  { href: '/admin/books', labelEn: 'Book Management', labelAr: 'إدارة الكتب', icon: BookOpen },
  { href: '/admin/books/new', labelEn: 'Add New Book', labelAr: 'إضافة كتاب', icon: PlusCircle },
  { href: '/admin/authors', labelEn: 'Authors', labelAr: 'المؤلفون', icon: Users },
  { href: '/admin/categories', labelEn: 'Categories', labelAr: 'التصنيفات', icon: Layers },
  { href: '/admin/import', labelEn: 'Book Import', labelAr: 'استيراد الشاملة', icon: Upload },
  { href: '/admin/users', labelEn: 'User Management', labelAr: 'إدارة المستخدمين', icon: UserCog },
  { href: '/admin/ai-config', labelEn: 'AI Configuration', labelAr: 'إعدادات الذكاء', icon: Cpu },
  { href: '/admin/statistics', labelEn: 'Database Statistics', labelAr: 'إحصاءات القاعدة', icon: Database },
  { href: '/admin/settings', labelEn: 'System Settings', labelAr: 'إعدادات النظام', icon: Settings },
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
  const [mobileOpen, setMobileOpen] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);

  useEffect(() => {
    setPendingHref(null);
  }, [pathname]);

  return (
    <div className="min-h-screen flex bg-background text-foreground">
      {/* Desktop Admin Sidebar */}
      <aside className="hidden lg:flex lg:w-72 lg:flex-col border-r border-border bg-surface shrink-0">
        <div className="h-16 px-5 bg-hero text-white flex items-center justify-between">
          <Link href="/" className="flex items-baseline gap-2">
            <span className="font-serif text-lg font-bold">Funun AI</span>
            <span dir="rtl" lang="ar" className="font-classical text-lg font-bold">
              فُنُون
            </span>
          </Link>
          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/20 text-white">
            <ShieldCheck className="w-3 h-3" />
            ADMIN
          </span>
        </div>

        <div className="px-4 py-3 border-b border-border bg-surface-elevated">
          <p className="text-xs font-bold text-foreground truncate">{fullName}</p>
          <p className="text-[11px] text-muted-foreground truncate">{email}</p>
          <div className="mt-2 flex items-center justify-between">
            <span className="text-[10px] font-mono font-semibold text-primary">
              ID: {userCode}
            </span>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-primary"
            >
              <ArrowLeft className="w-3 h-3" />
              User View
            </Link>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Admin Navigation">
          {ADMIN_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = pendingHref
              ? pendingHref === item.href
              : item.href === '/admin'
              ? pathname === '/admin'
              : pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={true}
                onClick={() => setPendingHref(item.href)}
                className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                  active
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'text-foreground/80 hover:bg-muted hover:text-primary'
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

      {/* Mobile Admin Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex flex-col bg-background">
          <div className="h-16 px-5 bg-hero text-white flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5" />
              <span className="font-bold text-base">Funun Admin</span>
            </div>
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center"
              aria-label="Close Admin Menu"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <nav className="flex-1 p-4 space-y-1 overflow-y-auto">
            {ADMIN_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = item.href === '/admin' ? pathname === '/admin' : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center justify-between px-4 py-3 rounded-xl text-sm font-medium ${
                    active ? 'bg-primary text-primary-foreground' : 'text-foreground hover:bg-muted'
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
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 border-b border-border bg-surface px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-xl border border-border text-foreground"
              aria-label="Open Admin Menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div>
              <h2 className="text-sm font-bold text-foreground flex items-center gap-2">
                <span>Admin Console • لوحة الإدارة</span>
              </h2>
              <p className="text-[11px] text-muted-foreground hidden sm:block">
                RLS-Protected Shared Library &amp; System Governance
              </p>
            </div>
          </div>

          <ThemeAndDirectionControls />
        </header>

        {!isSupabaseConnected && (
          <div className="bg-amber-500/10 border-b border-amber-500/30 px-4 sm:px-8 py-2.5 text-xs text-amber-800 dark:text-amber-300">
            <strong>Supabase Not Connected:</strong> Add your Supabase credentials in{' '}
            <code className="font-mono">.env.local</code> (or Vercel/Render env vars) and apply migrations{' '}
            <code className="font-mono">0001..0003</code> to enable live admin operations.
          </div>
        )}

        <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
