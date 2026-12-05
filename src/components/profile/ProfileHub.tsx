'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  BadgeCheck,
  Mail,
  Shield,
  ShieldCheck,
  ArrowUpRight,
  CheckCircle2,
  BookOpen,
  Info,
  LogOut,
  Lock,
  Copy,
  Check,
  User,
  SlidersHorizontal,
  Bookmark,
  StickyNote,
  History,
  AlertCircle,
} from 'lucide-react';
import { useUI } from '@/components/layout/UIProvider';
import { signOutAction, updateProfileAction } from '@/lib/auth/actions';
import { AppearanceAndLanguageSettings } from '@/components/settings/AppearanceAndLanguageSettings';
import {
  ReadingPreferencesForm,
  type ReadingPreferencesValues,
} from '@/components/settings/ReadingPreferencesForm';

export type ProfileTabId = 'account' | 'reading' | 'preferences';

interface ProfileHubProps {
  initialTab: ProfileTabId;
  message?: string;
  error?: string;
  isAuthenticated: boolean;
  isAdmin: boolean;
  userCode: string;
  email: string;
  fullName: string;
  arabicName: string;
  avatarUrl: string | null;
  authProvider: string;
  roles: string[];
  readingPreferences: ReadingPreferencesValues;
  stats: {
    bookmarks: number;
    notes: number;
    searches: number;
  };
}

export function ProfileHub({
  initialTab,
  message,
  error,
  isAuthenticated,
  isAdmin,
  userCode,
  email,
  fullName,
  arabicName,
  avatarUrl,
  authProvider,
  roles,
  readingPreferences,
  stats,
}: ProfileHubProps) {
  const { dict } = useUI();
  const [activeTab, setActiveTab] = useState<ProfileTabId>(initialTab);
  const [copied, setCopied] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);

  const handleTabChange = (tab: ProfileTabId) => {
    setActiveTab(tab);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('tab', tab);
      url.searchParams.delete('message');
      url.searchParams.delete('error');
      window.history.replaceState({}, '', url.toString());
    }
  };

  const handleCopyUserCode = async () => {
    try {
      await navigator.clipboard.writeText(userCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  const tabs: Array<{
    id: ProfileTabId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'account', label: dict.profilePage.tabAccount, icon: User },
    { id: 'reading', label: dict.profilePage.tabReading, icon: BookOpen },
    { id: 'preferences', label: dict.profilePage.tabPreferences, icon: SlidersHorizontal },
  ];

  const statItems = [
    {
      href: '/bookmarks',
      label: dict.profilePage.statBookmarks,
      value: stats.bookmarks,
      icon: Bookmark,
    },
    {
      href: '/notes',
      label: dict.profilePage.statNotes,
      value: stats.notes,
      icon: StickyNote,
    },
    {
      href: '/history',
      label: dict.profilePage.statHistory,
      value: stats.searches,
      icon: History,
    },
  ];

  return (
    <div className="max-w-3xl mx-auto space-y-5 pb-10">
      {/* Status Banners */}
      {message === 'profile_updated' && (
        <div className="rounded-xl border border-primary/50 bg-primary-soft p-3.5 text-xs text-foreground flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />
          <span>{dict.profilePage.updatedSuccess}</span>
        </div>
      )}

      {message === 'preferences_saved' && (
        <div className="rounded-xl border border-primary/50 bg-primary-soft p-3.5 text-xs text-foreground flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />
          <span>{dict.settingsPage.savedSuccess}</span>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3.5 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{decodeURIComponent(error)}</span>
        </div>
      )}

      {/* 1. Compact Scholar Hero Card */}
      <section className="rounded-2xl border border-border bg-surface overflow-hidden shadow-xs">
        <div className="p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              {avatarUrl && !avatarFailed ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={avatarUrl}
                  alt={fullName}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFailed(true)}
                  className="w-16 h-16 rounded-2xl object-cover border border-primary/30 shrink-0"
                />
              ) : (
                <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#E5C77A] via-[#C49A3A] to-[#84611B] text-[#FFFDF7] flex items-center justify-center text-2xl font-bold shrink-0 shadow-xs">
                  {fullName.charAt(0).toUpperCase()}
                </div>
              )}

              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <h1 className="text-lg sm:text-xl font-bold text-foreground truncate">
                    {fullName}
                  </h1>
                  {arabicName && (
                    <span
                      dir="rtl"
                      lang="ar"
                      className="text-sm font-arabic font-semibold text-primary-strong truncate"
                    >
                      {arabicName}
                    </span>
                  )}
                </div>

                <p className="text-xs text-muted-foreground flex items-center gap-1.5 truncate">
                  <Mail className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{email}</span>
                </p>

                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    data-haptic="success"
                    onClick={handleCopyUserCode}
                    title={dict.profilePage.copyId}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-primary-soft hover:bg-primary/20 text-primary-strong text-[11px] font-mono font-semibold transition-colors"
                  >
                    <BadgeCheck className="w-3.5 h-3.5 text-primary shrink-0" />
                    <span>{userCode}</span>
                    {copied ? (
                      <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Copy className="w-3 h-3 opacity-70" />
                    )}
                    {copied && (
                      <span className="font-sans text-[10px] text-emerald-700 dark:text-emerald-400">
                        {dict.profilePage.copiedId}
                      </span>
                    )}
                  </button>

                  {isAdmin && (
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-primary/40 bg-background text-[10px] font-bold uppercase tracking-wide text-primary-strong">
                      <ShieldCheck className="w-3 h-3 text-primary" />
                      <span>ADMIN</span>
                    </span>
                  )}
                </div>
              </div>
            </div>

            {isAdmin && (
              <Link
                href="/admin"
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold transition-colors shrink-0"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{dict.profilePage.openAdmin}</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            )}
          </div>

          {/* Quick Scholar Activity Strip */}
          <div className="grid grid-cols-3 gap-2.5 pt-1">
            {statItems.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="group rounded-xl border border-border bg-background hover:border-primary/50 px-3 py-2.5 flex items-center gap-2.5 transition-colors"
                >
                  <div className="w-8 h-8 rounded-lg bg-primary-soft text-primary flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-foreground leading-tight">
                      {item.value.toLocaleString()}
                    </div>
                    <div className="text-[11px] text-muted-foreground truncate group-hover:text-foreground transition-colors">
                      {item.label}
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* 2. Segmented Tab Bar */}
      <div
        role="tablist"
        aria-label={dict.profilePage.title}
        className="grid grid-cols-3 gap-1 p-1 rounded-2xl border border-border bg-muted/70"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => handleTabChange(tab.id)}
              className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all ${
                active
                  ? 'bg-surface text-foreground shadow-xs ring-1 ring-primary/35'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-primary' : ''}`} />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* 3. Active Tab Panel */}
      {activeTab === 'account' && (
        <div role="tabpanel" className="space-y-5">
          {/* Edit Scholar Identity */}
          <section className="rounded-2xl border border-border bg-surface p-5 sm:p-6 space-y-5">
            <div>
              <h2 className="text-base font-bold text-foreground">
                {dict.profilePage.editIdentityTitle}
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                {dict.profilePage.editIdentityDesc}
              </p>
            </div>

            <form action={updateProfileAction} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="full_name" className="block text-xs font-semibold text-foreground">
                    {dict.profilePage.fullNameEn}
                  </label>
                  <input
                    id="full_name"
                    name="full_name"
                    type="text"
                    defaultValue={fullName}
                    required
                    className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground focus:border-primary focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="arabic_name"
                    className="block text-xs font-semibold text-foreground"
                  >
                    {dict.profilePage.arabicName}
                  </label>
                  <input
                    id="arabic_name"
                    name="arabic_name"
                    type="text"
                    dir="rtl"
                    defaultValue={arabicName}
                    className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm font-arabic text-foreground focus:border-primary focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1">
                <div className="rounded-xl border border-border bg-background px-3.5 py-2.5 space-y-0.5">
                  <span className="text-muted-foreground">{dict.profilePage.userIdLabel}</span>
                  <p className="font-mono font-bold text-primary-strong">{userCode}</p>
                </div>
                <div className="rounded-xl border border-border bg-background px-3.5 py-2.5 space-y-0.5">
                  <span className="text-muted-foreground">{dict.profilePage.emailLabel}</span>
                  <p className="font-semibold text-foreground truncate">{email}</p>
                </div>
              </div>

              <p className="text-[11px] text-muted-foreground">{dict.profilePage.loginHint}</p>

              <button
                type="submit"
                data-haptic="medium"
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold transition-colors"
              >
                {dict.profilePage.saveProfile}
              </button>
            </form>
          </section>

          {/* Linked Auth & Session */}
          <section className="rounded-2xl border border-border bg-surface p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-bold text-foreground">
                <Lock className="w-4 h-4 text-primary" />
                <span>{dict.profilePage.linkedAuth}</span>
              </div>
              <p className="text-xs text-muted-foreground">
                {dict.profilePage.provider}:{' '}
                <strong className="uppercase text-foreground">{authProvider}</strong> •{' '}
                {dict.profilePage.roles}:{' '}
                <strong className="text-foreground">{roles.join(', ') || 'USER'}</strong>
              </p>
            </div>

            {isAuthenticated && (
              <form action={signOutAction}>
                <button
                  type="submit"
                  data-haptic="warning"
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-border bg-background hover:border-red-500/50 text-xs font-semibold text-muted-foreground hover:text-red-600 transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{dict.nav.signOut}</span>
                </button>
              </form>
            )}
          </section>
        </div>
      )}

      {activeTab === 'reading' && (
        <div role="tabpanel">
          <ReadingPreferencesForm initialPrefs={readingPreferences} redirectTo="/profile" />
        </div>
      )}

      {activeTab === 'preferences' && (
        <div role="tabpanel" className="space-y-5">
          <AppearanceAndLanguageSettings />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <section className="rounded-2xl border border-border bg-surface p-5 space-y-2.5">
              <div className="flex items-center gap-2 text-sm font-bold text-foreground">
                <Shield className="w-4 h-4 text-primary" />
                <span>{dict.profilePage.securityTitle}</span>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {dict.profilePage.securityDesc}
              </p>
            </section>

            <section className="rounded-2xl border border-border bg-surface p-5 space-y-2.5">
              <div className="flex items-center gap-2 text-sm font-bold text-foreground">
                <Info className="w-4 h-4 text-primary" />
                <span>{dict.profilePage.aboutTitle}</span>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {dict.profilePage.aboutDesc}
              </p>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
