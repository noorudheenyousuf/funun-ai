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
} from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import {
  signOutAction,
  updateProfileAction,
  updateReadingPreferencesAction,
} from '@/lib/auth/actions';
import { stripHarakatForDisplay } from '@/lib/arabic/normalize';
import { getServerI18n } from '@/lib/i18n/server';
import { AppearanceAndLanguageSettings } from '@/components/settings/AppearanceAndLanguageSettings';

const SAMPLE_CLASSICAL_TEXT =
  'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ — الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ، قَالَ الْإِمَامُ النَّوَوِيُّ رَحِمَهُ اللَّهُ تَعَالَى فِي مَنْهَجِ الطَّالِبِينَ: وَلَا يَصِحُّ الْوُضُوءُ وَالْغُسْلُ إِلَّا بِمَاءٍ مُطْلَقٍ.';

export default async function UserProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ message?: string; error?: string }>;
}) {
  const [ctx, params, { dict, locale }] = await Promise.all([
    getAuthContext(),
    searchParams,
    getServerI18n(),
  ]);

  const userCode = ctx.profile?.user_code || 'FN-10001';
  const email = ctx.profile?.email || 'scholar@funun.ai';
  const fullName = ctx.profile?.full_name || 'Scholar';
  const arabicName = ctx.profile?.arabic_name || '';
  const avatarUrl = ctx.profile?.avatar_url || null;
  const authProvider = ctx.profile?.auth_provider || 'email';

  const prefs = ctx.profile?.reading_preferences || {
    fontFamily: 'amiri',
    fontSize: 22,
    lineHeight: 2.1,
    showHarakat: true,
    readerTheme: 'parchment',
  };

  const previewText = prefs.showHarakat
    ? SAMPLE_CLASSICAL_TEXT
    : stripHarakatForDisplay(SAMPLE_CLASSICAL_TEXT);

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-8">
      {/* Header */}
      <div className="border-b border-border pb-5 space-y-1">
        <span className="text-xs font-semibold uppercase tracking-wider text-primary-strong">
          {dict.profilePage.eyebrow}
        </span>
        <h1 className="text-2xl font-bold text-foreground">{dict.profilePage.title}</h1>
        <p className="text-xs text-muted-foreground">{dict.profilePage.subtitle}</p>
      </div>

      {params.message === 'profile_updated' && (
        <div className="rounded-xl border border-primary/50 bg-primary-soft p-3.5 text-xs text-foreground flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />
          <span>{dict.profilePage.updatedSuccess}</span>
        </div>
      )}

      {params.message === 'preferences_saved' && (
        <div className="rounded-xl border border-primary/50 bg-primary-soft p-3.5 text-xs text-foreground flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />
          <span>{dict.settingsPage.savedSuccess}</span>
        </div>
      )}

      {/* Admin Console Access Card (visible only to ADMIN role) */}
      {ctx.isAdmin && (
        <div className="rounded-2xl border border-primary/50 bg-primary-soft/60 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary text-primary-foreground flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="space-y-0.5">
              <h2 className="text-sm font-bold text-foreground">
                {locale === 'ar' ? 'لوحة الإدارة (Admin Console)' : 'Admin Console'}
              </h2>
              <p className="text-xs text-muted-foreground">
                {locale === 'ar'
                  ? 'إدارة الكتب، المؤلفين، استيراد الشاملة، المستخدمين، وإعدادات الذكاء الاصطناعي.'
                  : 'Manage books, authors, Shamela imports, users, and AI provider settings.'}
              </p>
            </div>
          </div>

          <Link
            href="/admin"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold transition-colors shrink-0"
          >
            <span>{locale === 'ar' ? 'فتح لوحة الإدارة' : 'Open Admin Console'}</span>
            <ArrowUpRight className="w-4 h-4" />
          </Link>
        </div>
      )}

      {/* 1. Profile Identity Card & Edit Profile */}
      <section className="rounded-2xl border border-border bg-surface p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-border">
          <div className="flex items-center gap-4">
            {avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={avatarUrl}
                alt={fullName}
                className="w-14 h-14 rounded-2xl object-cover border border-border"
              />
            ) : (
              <div className="w-14 h-14 rounded-2xl bg-primary text-primary-foreground flex items-center justify-center text-xl font-bold shrink-0">
                {fullName.charAt(0).toUpperCase()}
              </div>
            )}

            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold text-foreground">{fullName}</h2>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-primary-soft text-primary-strong">
                  <BadgeCheck className="w-3.5 h-3.5 text-primary" />
                  <span>{userCode}</span>
                </span>
              </div>
              <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5" />
                <span>{email}</span>
              </p>
            </div>
          </div>

          {ctx.user && (
            <form action={signOutAction}>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-border bg-background hover:border-red-500/50 text-xs font-semibold text-muted-foreground hover:text-red-600 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{dict.nav.signOut}</span>
              </button>
            </form>
          )}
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
              <label htmlFor="arabic_name" className="block text-xs font-semibold text-foreground">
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

          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold transition-colors"
          >
            {dict.profilePage.saveProfile}
          </button>
        </form>
      </section>

      {/* 2. Appearance (Light / Dark / System) & Language (English / العربية) */}
      <AppearanceAndLanguageSettings />

      {/* 3. Reading Preferences */}
      <section className="rounded-2xl border border-border bg-surface p-5 sm:p-6 space-y-5">
        <div>
          <h2 className="text-base font-bold text-foreground">
            {dict.settingsPage.readingTitle}
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            {dict.settingsPage.readingDesc}
          </p>
        </div>

        <div className="rounded-xl border border-border overflow-hidden">
          <div className="bg-muted px-4 py-2.5 border-b border-border flex items-center gap-1.5 text-xs font-semibold text-foreground">
            <BookOpen className="w-4 h-4 text-primary" />
            <span>{dict.settingsPage.previewTitle}</span>
          </div>
          <div
            dir="rtl"
            lang="ar"
            style={{
              fontSize: `${prefs.fontSize}px`,
              lineHeight: prefs.lineHeight,
            }}
            className={`p-5 arabic-classical ${
              prefs.readerTheme === 'dark'
                ? 'reader-theme-dark'
                : prefs.readerTheme === 'light'
                ? 'reader-theme-light'
                : 'reader-theme-parchment'
            }`}
          >
            {previewText}
          </div>
        </div>

        <form action={updateReadingPreferencesAction} className="space-y-4">
          <input type="hidden" name="redirectTo" value="/profile" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="fontFamily" className="block text-xs font-semibold text-foreground">
                {dict.settingsPage.fontFamily}
              </label>
              <select
                id="fontFamily"
                name="fontFamily"
                defaultValue={prefs.fontFamily}
                className="w-full rounded-xl gold-glass-select px-3.5 py-2.5 text-sm"
              >
                <option value="amiri">Amiri Classical Naskh</option>
                <option value="scheherazade">Scheherazade New</option>
                <option value="naskh">IBM Plex Arabic Naskh</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="readerTheme" className="block text-xs font-semibold text-foreground">
                {dict.settingsPage.readerTheme}
              </label>
              <select
                id="readerTheme"
                name="readerTheme"
                defaultValue={prefs.readerTheme}
                className="w-full rounded-xl gold-glass-select px-3.5 py-2.5 text-sm"
              >
                <option value="parchment">{dict.reader.themeParchment}</option>
                <option value="light">{dict.reader.themeLight}</option>
                <option value="dark">{dict.reader.themeDark}</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="fontSize" className="block text-xs font-semibold text-foreground">
                {dict.settingsPage.fontSize}
              </label>
              <input
                id="fontSize"
                name="fontSize"
                type="number"
                min={16}
                max={36}
                defaultValue={prefs.fontSize}
                className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="lineHeight" className="block text-xs font-semibold text-foreground">
                {dict.settingsPage.lineSpacing}
              </label>
              <input
                id="lineHeight"
                name="lineHeight"
                type="number"
                step="0.1"
                min={1.6}
                max={2.8}
                defaultValue={prefs.lineHeight}
                className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="showHarakat" className="block text-xs font-semibold text-foreground">
              {dict.settingsPage.harakatDisplay}
            </label>
            <select
              id="showHarakat"
              name="showHarakat"
              defaultValue={prefs.showHarakat ? 'true' : 'false'}
              className="w-full rounded-xl gold-glass-select px-3.5 py-2.5 text-sm"
            >
              <option value="true">{dict.settingsPage.harakatShow}</option>
              <option value="false">{dict.settingsPage.harakatHide}</option>
            </select>
          </div>

          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold transition-colors"
          >
            {dict.settingsPage.saveReading}
          </button>
        </form>
      </section>

      {/* 4. Privacy & Security + About Funun AI */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <section className="rounded-2xl border border-border bg-surface p-5 space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-bold text-foreground">
            <Shield className="w-4 h-4 text-primary" />
            <span>{locale === 'ar' ? 'الخصوصية والأمان' : 'Privacy & Security'}</span>
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">
            {locale === 'ar'
              ? 'جميع ملاحظاتك وإشاراتك المرجعية وشروحك محمية بسياسات عزل المستخدمين (RLS) ولا يمكن لأي مستخدم آخر الوصول إليها.'
              : 'All personal notes, annotations, bookmarks, and search history are isolated per authenticated user via PostgreSQL Row Level Security.'}
          </p>
          <div className="pt-1 flex items-center gap-2 text-[11px] text-muted-foreground">
            <Lock className="w-3.5 h-3.5 text-primary" />
            <span>
              {dict.profilePage.provider}: <strong className="uppercase text-foreground">{authProvider}</strong> •{' '}
              {dict.profilePage.roles}: <strong className="text-foreground">{ctx.roles.join(', ') || 'USER'}</strong>
            </span>
          </div>
        </section>

        <section className="rounded-2xl border border-border bg-surface p-5 space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-bold text-foreground">
            <Info className="w-4 h-4 text-primary" />
            <span>{locale === 'ar' ? 'عن فنون AI' : 'About Funun AI'}</span>
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">
            {locale === 'ar'
              ? 'منصة إسلامية علمية للمكتبة التراثية الرقمية والبحث الذكي مع الحفاظ الكامل على النصوص العربية والتشكيل.'
              : 'Funun AI is an Islamic scholarly digital library and research platform built for classical Arabic reading, exact search, and private study.'}
          </p>
        </section>
      </div>
    </div>
  );
}
