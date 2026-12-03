'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  X,
  User,
  ChevronUp,
  ChevronDown,
  ShieldCheck,
  Sparkles,
  LogOut,
  LogIn,
  Moon,
  Sun,
  Languages,
} from 'lucide-react';
import { useUI } from './UIProvider';
import { signOutAction } from '@/lib/auth/actions';

export interface NavUserSummary {
  isAuthenticated: boolean;
  fullName: string;
  email: string;
  userCode: string;
  isAdmin: boolean;
}

interface MobileNavDrawerProps {
  open: boolean;
  onClose: () => void;
  user: NavUserSummary;
}

export function MobileNavDrawer({ open, onClose, user }: MobileNavDrawerProps) {
  const { theme, toggleTheme, direction, toggleDirection } = useUI();
  const [browseOpen, setBrowseOpen] = useState(true);
  const [workspaceOpen, setWorkspaceOpen] = useState(true);
  const [adminOpen, setAdminOpen] = useState(false);

  if (!open) return null;

  const initials = (user.fullName || 'F')
    .split(' ')
    .map((s) => s[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background text-foreground animate-in fade-in duration-150">
      {/* Warm Scholarly Red Header */}
      <div className="bg-hero px-5 h-16 flex items-center justify-between shrink-0">
        <Link
          href="/"
          onClick={onClose}
          className="flex items-baseline gap-2 text-white select-none"
        >
          <span className="font-serif text-xl font-bold tracking-tight">Funun AI</span>
          <span className="text-white/50 text-xs">|</span>
          <span dir="rtl" lang="ar" className="font-classical text-xl font-bold">
            فُنُون
          </span>
        </Link>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close menu"
          className="w-10 h-10 rounded-xl bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Scrollable White Body */}
      <div className="flex-1 overflow-y-auto px-5 py-6 space-y-6">
        {/* User Profile Header */}
        {user.isAuthenticated ? (
          <div className="space-y-4">
            <div className="flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-primary/15 text-primary font-bold flex items-center justify-center text-sm shrink-0">
                {initials}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-foreground truncate uppercase tracking-wide">
                  {user.fullName}
                </p>
                <p className="text-xs text-muted-foreground truncate">{user.email}</p>
                <span className="inline-block mt-0.5 text-[10px] font-mono font-semibold text-primary">
                  ID: {user.userCode}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Link
                href="/profile"
                onClick={onClose}
                className="flex items-center justify-center gap-2 rounded-xl border border-border bg-surface py-2.5 text-sm font-medium text-foreground hover:border-primary/40 transition-colors"
              >
                <User className="w-4 h-4 text-muted-foreground" />
                <span>Profile</span>
              </Link>
              <Link
                href={user.isAdmin ? '/admin' : '/dashboard'}
                onClick={onClose}
                className="flex items-center justify-center gap-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground py-2.5 text-sm font-semibold transition-colors"
              >
                {user.isAdmin ? (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    <span>Admin Panel</span>
                  </>
                ) : (
                  <span>My Dashboard</span>
                )}
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <Link
              href="/login"
              onClick={onClose}
              className="flex items-center justify-center gap-2 rounded-xl border border-border bg-surface py-2.5 text-sm font-semibold text-foreground"
            >
              <LogIn className="w-4 h-4 text-primary" />
              <span>Sign In</span>
            </Link>
            <Link
              href="/register"
              onClick={onClose}
              className="flex items-center justify-center gap-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground py-2.5 text-sm font-semibold"
            >
              <span>Create Account</span>
            </Link>
          </div>
        )}

        <div className="border-t border-border" />

        {/* Prominent AI Research CTA */}
        <Link
          href="/research"
          onClick={onClose}
          className="w-full flex items-center justify-center gap-2 rounded-xl bg-muted hover:bg-muted/80 py-3.5 text-sm font-bold text-foreground transition-colors"
        >
          <Sparkles className="w-4 h-4 text-primary" />
          <span>AI Search (Gemini • ChatGPT • Claude)</span>
        </Link>

        {/* Browse Accordion */}
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => setBrowseOpen((v) => !v)}
            className="w-full flex items-center justify-between py-1 text-sm font-bold text-foreground"
          >
            <span>Browse • تصفح المكتبة</span>
            {browseOpen ? (
              <ChevronUp className="w-4 h-4 text-muted-foreground" />
            ) : (
              <ChevronDown className="w-4 h-4 text-muted-foreground" />
            )}
          </button>
          {browseOpen && (
            <div className="flex flex-col space-y-1 pl-1">
              <Link
                href="/search"
                onClick={onClose}
                className="py-2 text-sm text-muted-foreground hover:text-primary transition-colors"
              >
                Global Text Search — البحث في النصوص
              </Link>
              <Link
                href="/library"
                onClick={onClose}
                className="py-2 text-sm text-muted-foreground hover:text-primary transition-colors"
              >
                Books Library — مكتبة الكتب
              </Link>
              <Link
                href="/categories"
                onClick={onClose}
                className="py-2 text-sm text-muted-foreground hover:text-primary transition-colors"
              >
                Islamic Disciplines — العلوم والفنون
              </Link>
            </div>
          )}
        </div>

        <div className="border-t border-border" />

        {/* My Workspace Accordion */}
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => setWorkspaceOpen((v) => !v)}
            className="w-full flex items-center justify-between py-1 text-sm font-bold text-foreground"
          >
            <span>My Workspace • مساحتي الخاصة</span>
            {workspaceOpen ? (
              <ChevronUp className="w-4 h-4 text-muted-foreground" />
            ) : (
              <ChevronDown className="w-4 h-4 text-muted-foreground" />
            )}
          </button>
          {workspaceOpen && (
            <div className="flex flex-col space-y-1 pl-1">
              <Link
                href="/bookmarks"
                onClick={onClose}
                className="py-2 text-sm text-muted-foreground hover:text-primary transition-colors"
              >
                Bookmarks & Quotations — الإشارات والاقتباسات
              </Link>
              <Link
                href="/notes"
                onClick={onClose}
                className="py-2 text-sm text-muted-foreground hover:text-primary transition-colors"
              >
                My Notes — مذكراتي العلمية
              </Link>
              <Link
                href="/history"
                onClick={onClose}
                className="py-2 text-sm text-muted-foreground hover:text-primary transition-colors"
              >
                Chat History — سجل المحادثات
              </Link>
              <Link
                href="/settings"
                onClick={onClose}
                className="py-2 text-sm text-muted-foreground hover:text-primary transition-colors"
              >
                Reading Preferences — إعدادات القراءة
              </Link>
            </div>
          )}
        </div>

        {/* Admin Accordion (Admin Only) */}
        {user.isAdmin && (
          <>
            <div className="border-t border-border" />
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setAdminOpen((v) => !v)}
                className="w-full flex items-center justify-between py-1 text-sm font-bold text-primary"
              >
                <span className="flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Admin Console</span>
                </span>
                {adminOpen ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </button>
              {adminOpen && (
                <div className="flex flex-col space-y-1 pl-1">
                  <Link href="/admin" onClick={onClose} className="py-2 text-sm text-muted-foreground hover:text-primary">
                    Overview
                  </Link>
                  <Link href="/admin/books" onClick={onClose} className="py-2 text-sm text-muted-foreground hover:text-primary">
                    Book Management
                  </Link>
                  <Link href="/admin/import" onClick={onClose} className="py-2 text-sm text-muted-foreground hover:text-primary">
                    Shamela & File Import
                  </Link>
                  <Link href="/admin/users" onClick={onClose} className="py-2 text-sm text-muted-foreground hover:text-primary">
                    User Management
                  </Link>
                  <Link href="/admin/ai-config" onClick={onClose} className="py-2 text-sm text-muted-foreground hover:text-primary">
                    AI Configuration
                  </Link>
                </div>
              )}
            </div>
          </>
        )}

        <div className="border-t border-border" />

        {/* Display Controls & Sign Out */}
        <div className="flex items-center justify-between gap-3 pt-1">
          <button
            type="button"
            onClick={toggleDirection}
            className="flex-1 flex items-center justify-center gap-2 rounded-xl border border-border py-2.5 text-xs font-semibold text-foreground"
          >
            <Languages className="w-4 h-4 text-primary" />
            <span>{direction === 'rtl' ? 'English (LTR)' : 'العربية (RTL)'}</span>
          </button>
          <button
            type="button"
            onClick={toggleTheme}
            className="flex-1 flex items-center justify-center gap-2 rounded-xl border border-border py-2.5 text-xs font-semibold text-foreground"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="w-4 h-4 text-amber-400" />
                <span>Light Mode</span>
              </>
            ) : (
              <>
                <Moon className="w-4 h-4 text-primary" />
                <span>Dark Mode</span>
              </>
            )}
          </button>
        </div>

        {user.isAuthenticated && (
          <form action={signOutAction}>
            <button
              type="submit"
              className="w-full flex items-center justify-center gap-2 rounded-xl border border-border py-2.5 text-xs font-semibold text-muted-foreground hover:text-primary"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out • تسجيل الخروج</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
