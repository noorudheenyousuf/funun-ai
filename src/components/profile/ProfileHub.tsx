'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  BadgeCheck,
  Mail,
  ShieldCheck,
  ArrowUpRight,
  CheckCircle2,
  LogOut,
  Copy,
  Check,
  UserPen,
  Sun,
  Moon,
  Monitor,
  Languages,
  Vibrate,
  ChevronRight,
  AlertCircle,
  Crown,
  Sparkles,
} from 'lucide-react';
import { useUI, type ThemeMode } from '@/components/layout/UIProvider';
import { GoldGlassModal } from '@/components/ui/GoldGlassModal';
import { signOutAction, updateProfileAction } from '@/lib/auth/actions';
import type { Locale } from '@/lib/i18n/dictionaries';
import { pick } from '@/lib/i18n/locale';
import { translateMessage } from '@/lib/i18n/messages';

export type ProfileTabId = 'account' | 'reading' | 'preferences';

interface ProfileHubProps {
  message?: string;
  error?: string;
  isAuthenticated: boolean;
  isAdmin: boolean;
  canUseNotebook: boolean;
  userCode: string;
  email: string;
  fullName: string;
  arabicName: string;
  avatarUrl: string | null;
}

type ActiveModal = 'none' | 'editProfile' | 'theme' | 'language' | 'haptics';

export function ProfileHub({
  message,
  error,
  isAuthenticated,
  isAdmin,
  canUseNotebook,
  userCode,
  email,
  fullName,
  arabicName,
  avatarUrl,
}: ProfileHubProps) {
  const {
    dict,
    theme,
    setTheme,
    locale,
    setLocale,
    hapticsEnabled,
    setHapticsEnabled,
  } = useUI();

  const [copied, setCopied] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [activeModal, setActiveModal] = useState<ActiveModal>('none');

  // Pending modal selections (applied on OK / Save)
  const [pendingTheme, setPendingTheme] = useState<ThemeMode>(theme);
  const [pendingLocale, setPendingLocale] = useState<Locale>(locale);
  const [pendingHaptics, setPendingHaptics] = useState<boolean>(hapticsEnabled);

  const handleCopyUserCode = async () => {
    try {
      await navigator.clipboard.writeText(userCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  const openThemeModal = () => {
    setPendingTheme(theme);
    setActiveModal('theme');
  };

  const openLanguageModal = () => {
    setPendingLocale(locale);
    setActiveModal('language');
  };

  const openHapticsModal = () => {
    setPendingHaptics(hapticsEnabled);
    setActiveModal('haptics');
  };

  const themeOptions: Array<{
    id: ThemeMode;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'light', label: dict.settingsPage.themeLight, icon: Sun },
    { id: 'dark', label: dict.settingsPage.themeDark, icon: Moon },
    { id: 'system', label: dict.settingsPage.themeSystem, icon: Monitor },
  ];

  const currentThemeLabel =
    theme === 'light'
      ? dict.settingsPage.themeLight
      : theme === 'dark'
        ? dict.settingsPage.themeDark
        : dict.settingsPage.themeSystem;

  const langOptions: Array<{ id: Locale; title: string; desc: string }> = [
    { id: 'en', title: dict.settingsPage.langEnglish, desc: dict.settingsPage.langEnglishDesc },
    { id: 'ml', title: dict.settingsPage.langMalayalam, desc: dict.settingsPage.langMalayalamDesc },
    { id: 'ar', title: dict.settingsPage.langArabic, desc: dict.settingsPage.langArabicDesc },
  ];

  const currentLangLabel = langOptions.find((o) => o.id === locale)?.title;

  return (
    <div className="max-w-5xl mx-auto space-y-5 pb-10">
      {/* Status Banners */}
      {message === 'profile_updated' && (
        <div className="rounded-xl border border-primary/50 bg-primary-soft p-3.5 text-xs text-foreground flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />
          <span>{dict.profilePage.updatedSuccess}</span>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3.5 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{translateMessage(error, locale)}</span>
        </div>
      )}

      {/* 1. Compact Scholar Hero Card (Books/Notes/Search strip removed) */}
      <section className="rounded-2xl border border-border bg-surface overflow-hidden shadow-xs">
        <div className="p-5 sm:p-6">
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
        </div>
      </section>

      {/* 2. Account Section (Always Open: Edit Profile + Sign Out) */}
      <section className="space-y-2.5">
        <h2 className="px-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">
          {dict.profilePage.tabAccount}
        </h2>

        <div className="rounded-2xl border border-border bg-surface divide-y divide-border overflow-hidden shadow-xs">
          <button
            type="button"
            data-haptic="selection"
            onClick={() => setActiveModal('editProfile')}
            className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-muted/50 transition-colors text-start"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-9 h-9 rounded-xl bg-primary-soft text-primary flex items-center justify-center shrink-0">
                <UserPen className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground">
                  {dict.profilePage.editIdentityTitle}
                </p>
                <p className="text-xs text-muted-foreground truncate">
                  {fullName} · {userCode}
                </p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0 rtl:rotate-180" />
          </button>
        </div>
      </section>

      {/* 3. Settings Section (Attached Grouped Card: Theme, Language, Haptic Feedback) */}
      <section className="space-y-2.5">
        <h2 className="px-1 text-xs font-bold uppercase tracking-wider text-muted-foreground">
          {dict.profilePage.tabPreferences}
        </h2>

        <div className="rounded-2xl border border-border bg-surface divide-y divide-border overflow-hidden shadow-xs">
          {/* Theme */}
          <button
            type="button"
            data-haptic="selection"
            onClick={openThemeModal}
            className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-muted/50 transition-colors text-start"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-9 h-9 rounded-xl bg-primary-soft text-primary flex items-center justify-center shrink-0">
                {theme === 'dark' ? (
                  <Moon className="w-4 h-4" />
                ) : theme === 'system' ? (
                  <Monitor className="w-4 h-4" />
                ) : (
                  <Sun className="w-4 h-4" />
                )}
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground">{pick(locale, 'Theme', 'തീം', 'المظهر')}</p>
                <p className="text-xs text-muted-foreground truncate">{currentThemeLabel}</p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0 rtl:rotate-180" />
          </button>

          {/* Language */}
          <button
            type="button"
            data-haptic="selection"
            onClick={openLanguageModal}
            className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-muted/50 transition-colors text-start"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-9 h-9 rounded-xl bg-primary-soft text-primary flex items-center justify-center shrink-0">
                <Languages className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground">
                  {dict.settingsPage.languageTitle}
                </p>
                <p className="text-xs text-muted-foreground truncate">{currentLangLabel}</p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0 rtl:rotate-180" />
          </button>

          {/* Haptic Feedback */}
          <button
            type="button"
            data-haptic="selection"
            onClick={openHapticsModal}
            className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-muted/50 transition-colors text-start"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-9 h-9 rounded-xl bg-primary-soft text-primary flex items-center justify-center shrink-0">
                <Vibrate className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground">
                  {dict.settingsPage.hapticsTitle}
                </p>
                <p className="text-xs text-muted-foreground truncate">
                  {hapticsEnabled ? dict.settingsPage.hapticsOn : dict.settingsPage.hapticsOff}
                </p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0 rtl:rotate-180" />
          </button>
        </div>
      </section>

      {/* 3b. FUNOON NOTEBOOK (who sees it: admin Display settings) & FUNOON AI Pro (admin-only for now) */}
      {canUseNotebook && (
          <section className="pt-1">
            <div className="rounded-2xl border border-border bg-surface overflow-hidden shadow-xs">
              <Link
                href="/gister"
                data-haptic="selection"
                className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-muted/50 transition-colors text-start"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-xl bg-primary-soft text-primary flex items-center justify-center shrink-0">
                    <Sparkles className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-foreground">FUNOON NOTEBOOK</p>
                    <p className="text-xs text-muted-foreground truncate">
                      {pick(locale, 'Study your books and files with AI', 'പുസ്തകങ്ങളും ഫയലുകളും AI സഹായത്തോടെ പഠിക്കാം', 'ادرس كتبك وملفاتك بمساعدة الذكاء الاصطناعي')}
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0 rtl:rotate-180" />
              </Link>
            </div>
          </section>
      )}
      {isAdmin && (
          <section className="pt-1">
            <div className="rounded-2xl border border-border bg-surface overflow-hidden shadow-xs">
              <Link
                href="/premium"
                data-haptic="selection"
                className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-muted/50 transition-colors text-start"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-xl bg-primary-soft text-primary flex items-center justify-center shrink-0">
                    <Crown className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-foreground">FUNOON AI Pro</p>
                    <p className="text-xs text-muted-foreground truncate">
                      Compare Free vs. Pro features &amp; subscribe
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0 rtl:rotate-180" />
              </Link>
            </div>
          </section>
      )}

      {/* 5. Sign Out (Bottom of Profile Page) */}
      {isAuthenticated && (
        <section className="pt-2">
          <div className="rounded-2xl border border-border bg-surface overflow-hidden shadow-xs">
            <form action={signOutAction}>
              <button
                type="submit"
                data-haptic="warning"
                className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-center gap-2.5 hover:bg-red-500/5 transition-colors"
              >
                <LogOut className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
                <span className="text-sm font-semibold text-red-600 dark:text-red-400">
                  {dict.nav.signOut}
                </span>
              </button>
            </form>
          </div>
        </section>
      )}

      {/* Modal 1: Edit Profile */}
      <GoldGlassModal
        open={activeModal === 'editProfile'}
        onClose={() => setActiveModal('none')}
        title={dict.profilePage.editIdentityTitle}
        icon={<UserPen className="w-4 h-4 text-primary" />}
        maxWidthClass="max-w-md"
      >
        <form action={updateProfileAction} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="modal_full_name" className="block text-xs font-semibold text-foreground">
              {dict.profilePage.fullNameEn}
            </label>
            <input
              id="modal_full_name"
              name="full_name"
              type="text"
              defaultValue={fullName}
              required
              className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground focus:border-primary focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="modal_arabic_name"
              className="block text-xs font-semibold text-foreground"
            >
              {dict.profilePage.arabicName}
            </label>
            <input
              id="modal_arabic_name"
              name="arabic_name"
              type="text"
              dir="rtl"
              defaultValue={arabicName}
              className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm font-arabic text-foreground focus:border-primary focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs pt-1">
            <div className="rounded-xl border border-border bg-background/80 px-3 py-2 space-y-0.5">
              <span className="text-[11px] text-muted-foreground">
                {dict.profilePage.userIdLabel}
              </span>
              <p className="font-mono font-bold text-primary-strong">{userCode}</p>
            </div>
            <div className="rounded-xl border border-border bg-background/80 px-3 py-2 space-y-0.5">
              <span className="text-[11px] text-muted-foreground">
                {dict.profilePage.emailLabel}
              </span>
              <p className="font-semibold text-foreground truncate">{email}</p>
            </div>
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setActiveModal('none')}
              className="px-4 py-2 rounded-xl border border-border text-xs font-semibold text-muted-foreground hover:text-foreground"
            >
              {pick(locale, 'Cancel', 'വേണ്ട', 'إلغاء')}
            </button>
            <button
              type="submit"
              data-haptic="medium"
              className="px-5 py-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold transition-colors"
            >
              {dict.profilePage.saveProfile}
            </button>
          </div>
        </form>
      </GoldGlassModal>

      {/* Modal 2: Theme Selector (Light / Dark / System + OK) */}
      <GoldGlassModal
        open={activeModal === 'theme'}
        onClose={() => setActiveModal('none')}
        title={pick(locale, 'Theme', 'തീം', 'المظهر')}
        icon={<Sun className="w-4 h-4 text-primary" />}
        maxWidthClass="max-w-sm"
      >
        <div className="space-y-3">
          <div className="space-y-1.5">
            {themeOptions.map((opt) => {
              const Icon = opt.icon;
              const selected = pendingTheme === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-haptic="selection"
                  onClick={() => setPendingTheme(opt.id)}
                  className={`w-full rounded-xl px-3.5 py-3 flex items-center justify-between gap-3 text-start ${
                    selected ? 'gold-glass-item-active' : 'gold-glass-item'
                  }`}
                >
                  <span className="flex items-center gap-2.5 text-sm font-semibold">
                    <Icon className="w-4 h-4 text-primary shrink-0" />
                    <span>{opt.label}</span>
                  </span>
                  {selected && <Check className="w-4 h-4 text-primary-strong shrink-0" />}
                </button>
              );
            })}
          </div>

          <div className="pt-2 border-t border-border flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setActiveModal('none')}
              className="px-4 py-2 rounded-xl border border-border text-xs font-semibold text-muted-foreground hover:text-foreground"
            >
              {pick(locale, 'Cancel', 'വേണ്ട', 'إلغاء')}
            </button>
            <button
              type="button"
              data-haptic="success"
              onClick={() => {
                setTheme(pendingTheme);
                setActiveModal('none');
              }}
              className="px-5 py-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold transition-colors"
            >
              {pick(locale, 'OK', 'ശരി', 'موافق')}
            </button>
          </div>
        </div>
      </GoldGlassModal>

      {/* Modal 3: Language Selector (English / Arabic + Save) */}
      <GoldGlassModal
        open={activeModal === 'language'}
        onClose={() => setActiveModal('none')}
        title={dict.settingsPage.languageTitle}
        icon={<Languages className="w-4 h-4 text-primary" />}
        maxWidthClass="max-w-sm"
      >
        <div className="space-y-3">
          <div className="space-y-1.5">
            {langOptions.map((opt) => {
              const selected = pendingLocale === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-haptic="selection"
                  onClick={() => setPendingLocale(opt.id)}
                  className={`w-full rounded-xl px-3.5 py-3 flex items-center justify-between gap-3 text-start ${
                    selected ? 'gold-glass-item-active' : 'gold-glass-item'
                  }`}
                >
                  <div className="space-y-0.5">
                    <div className={`text-sm font-bold ${opt.id === 'ar' ? 'font-arabic' : ''}`}>
                      {opt.title}
                    </div>
                    <div className="text-[11px] opacity-75">{opt.desc}</div>
                  </div>
                  {selected && <Check className="w-4 h-4 text-primary-strong shrink-0" />}
                </button>
              );
            })}
          </div>

          <div className="pt-2 border-t border-border flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setActiveModal('none')}
              className="px-4 py-2 rounded-xl border border-border text-xs font-semibold text-muted-foreground hover:text-foreground"
            >
              {pick(locale, 'Cancel', 'വേണ്ട', 'إلغاء')}
            </button>
            <button
              type="button"
              data-haptic="success"
              onClick={() => {
                setLocale(pendingLocale);
                setActiveModal('none');
              }}
              className="px-5 py-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold transition-colors"
            >
              {pick(locale, 'Save', 'സേവ്', 'حفظ')}
            </button>
          </div>
        </div>
      </GoldGlassModal>

      {/* Modal 4: Haptic Feedback (Enable / Off + OK) */}
      <GoldGlassModal
        open={activeModal === 'haptics'}
        onClose={() => setActiveModal('none')}
        title={dict.settingsPage.hapticsTitle}
        icon={<Vibrate className="w-4 h-4 text-primary" />}
        maxWidthClass="max-w-sm"
      >
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground leading-relaxed">
            {dict.settingsPage.hapticsDesc}
          </p>

          <div className="space-y-1.5">
            {[
              { value: true, label: dict.settingsPage.hapticsOn },
              { value: false, label: dict.settingsPage.hapticsOff },
            ].map((opt) => {
              const selected = pendingHaptics === opt.value;
              return (
                <button
                  key={String(opt.value)}
                  type="button"
                  onClick={() => setPendingHaptics(opt.value)}
                  className={`w-full rounded-xl px-3.5 py-3 flex items-center justify-between gap-3 text-start ${
                    selected ? 'gold-glass-item-active' : 'gold-glass-item'
                  }`}
                >
                  <span className="text-sm font-semibold">{opt.label}</span>
                  {selected && <Check className="w-4 h-4 text-primary-strong shrink-0" />}
                </button>
              );
            })}
          </div>

          <div className="pt-2 border-t border-border flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setActiveModal('none')}
              className="px-4 py-2 rounded-xl border border-border text-xs font-semibold text-muted-foreground hover:text-foreground"
            >
              {pick(locale, 'Cancel', 'വേണ്ട', 'إلغاء')}
            </button>
            <button
              type="button"
              onClick={() => {
                setHapticsEnabled(pendingHaptics);
                setActiveModal('none');
              }}
              className="px-5 py-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold transition-colors"
            >
              {pick(locale, 'OK', 'ശരി', 'موافق')}
            </button>
          </div>
        </div>
      </GoldGlassModal>
    </div>
  );
}
