'use client';

import React, { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import {
  Menu,
  ChevronDown,
  BookOpen,
  Users,
  Layers,
  Scale,
  Moon,
  Sun,
  User,
  Languages,
} from 'lucide-react';
import { useUI } from './UIProvider';
import { MobileNavDrawer, type NavUserSummary } from './MobileNavDrawer';

interface TopNavProps {
  user: NavUserSummary;
  counts: {
    books: number;
    authors: number;
    categories: number;
  };
}

export function TopNav({ user, counts }: TopNavProps) {
  const { theme, toggleTheme, direction, toggleDirection } = useUI();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [browseOpen, setBrowseOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setBrowseOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  return (
    <>
      <header className="w-full bg-hero text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          {/* Brand Wordmark */}
          <Link href="/" className="flex items-baseline gap-2 select-none">
            <span className="font-serif text-xl sm:text-2xl font-bold tracking-tight text-white">
              Funun AI
            </span>
            <span className="text-white/40 text-xs">|</span>
            <span dir="rtl" lang="ar" className="font-classical text-xl sm:text-2xl font-bold text-white">
              فُنُون
            </span>
          </Link>

          {/* Desktop Center Navigation */}
          <nav className="hidden md:flex items-center gap-1.5" aria-label="Main Navigation">
            {/* Browse Popover */}
            <div className="relative" ref={dropdownRef}>
              <button
                type="button"
                onClick={() => setBrowseOpen((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-medium transition-colors ${
                  browseOpen ? 'bg-white/20 text-white' : 'text-white/90 hover:bg-white/10'
                }`}
              >
                <span>Browse</span>
                <ChevronDown
                  className={`w-4 h-4 transition-transform ${browseOpen ? 'rotate-180' : ''}`}
                />
              </button>

              {browseOpen && (
                <div className="absolute left-0 mt-2 w-64 rounded-2xl bg-surface text-foreground shadow-2xl border border-border p-2 z-40">
                  <Link
                    href="/library"
                    onClick={() => setBrowseOpen(false)}
                    className="flex items-start gap-3 p-3 rounded-xl hover:bg-muted transition-colors"
                  >
                    <BookOpen className="w-4 h-4 text-primary mt-0.5 shrink-0" />
                    <div>
                      <div className="text-sm font-semibold text-foreground">Books</div>
                      <div className="text-xs text-muted-foreground">
                        {counts.books.toLocaleString()} Published Texts
                      </div>
                    </div>
                  </Link>
                  <Link
                    href="/search"
                    onClick={() => setBrowseOpen(false)}
                    className="flex items-start gap-3 p-3 rounded-xl hover:bg-muted transition-colors"
                  >
                    <Users className="w-4 h-4 text-primary mt-0.5 shrink-0" />
                    <div>
                      <div className="text-sm font-semibold text-foreground">Authors</div>
                      <div className="text-xs text-muted-foreground">
                        {counts.authors.toLocaleString()} Classical Scholars
                      </div>
                    </div>
                  </Link>
                  <Link
                    href="/categories"
                    onClick={() => setBrowseOpen(false)}
                    className="flex items-start gap-3 p-3 rounded-xl hover:bg-muted transition-colors"
                  >
                    <Layers className="w-4 h-4 text-primary mt-0.5 shrink-0" />
                    <div>
                      <div className="text-sm font-semibold text-foreground">Disciplines (الفنون)</div>
                      <div className="text-xs text-muted-foreground">
                        {counts.categories} Islamic Sciences
                      </div>
                    </div>
                  </Link>
                  <Link
                    href="/categories?discipline=fiqh"
                    onClick={() => setBrowseOpen(false)}
                    className="flex items-start gap-3 p-3 rounded-xl hover:bg-muted transition-colors"
                  >
                    <Scale className="w-4 h-4 text-primary mt-0.5 shrink-0" />
                    <div>
                      <div className="text-sm font-semibold text-foreground">Madhhabs</div>
                      <div className="text-xs text-muted-foreground">
                        Shafi&apos;i Priority & 4 Schools
                      </div>
                    </div>
                  </Link>
                </div>
              )}
            </div>

            <Link
              href="/research"
              className="px-3.5 py-2 rounded-xl text-sm font-medium text-white/90 hover:bg-white/10 transition-colors"
            >
              AI Search
            </Link>
            <Link
              href="/search"
              className="px-3.5 py-2 rounded-xl text-sm font-medium text-white/90 hover:bg-white/10 transition-colors"
            >
              Text Search
            </Link>
            <Link
              href="/dashboard"
              className="px-3.5 py-2 rounded-xl text-sm font-medium text-white/90 hover:bg-white/10 transition-colors"
            >
              Workspace
            </Link>
            {user.isAdmin && (
              <Link
                href="/admin"
                className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-surface text-primary-strong hover:bg-muted shadow-sm transition-colors"
              >
                Admin Console
              </Link>
            )}
          </nav>

          {/* Right Utility Controls */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleDirection}
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-white/90 hover:bg-white/10 transition-colors"
              title="Toggle Arabic RTL / English LTR"
            >
              <Languages className="w-4 h-4" />
              <span>{direction === 'rtl' ? 'English' : 'العربية'}</span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-lg text-white/90 hover:bg-white/10 transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <Link
              href={user.isAuthenticated ? '/profile' : '/login'}
              aria-label="Account"
              className="hidden md:inline-flex items-center justify-center w-9 h-9 rounded-lg text-white/90 hover:bg-white/10 transition-colors"
            >
              <User className="w-4 h-4" />
            </Link>

            {/* Mobile Hamburger Button (matches clean rounded translucent square) */}
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open menu"
              className="md:hidden w-10 h-10 rounded-xl bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors"
            >
              <Menu className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      <MobileNavDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        user={user}
      />
    </>
  );
}
