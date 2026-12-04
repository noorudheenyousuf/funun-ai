import Link from 'next/link';
import { CheckCircle2, BookOpen, User, LogOut } from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { signOutAction, updateReadingPreferencesAction } from '@/lib/auth/actions';
import { stripHarakatForDisplay } from '@/lib/arabic/normalize';
import { getServerI18n } from '@/lib/i18n/server';
import { AppearanceAndLanguageSettings } from '@/components/settings/AppearanceAndLanguageSettings';

const SAMPLE_CLASSICAL_TEXT =
  'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ — الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ، قَالَ الْإِمَامُ النَّوَوِيُّ رَحِمَهُ اللَّهُ تَعَالَى فِي مَنْهَجِ الطَّالِبِينَ: وَلَا يَصِحُّ الْوُضُوءُ وَالْغُسْلُ إِلَّا بِمَاءٍ مُطْلَقٍ.';

export default async function UserSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ message?: string; error?: string }>;
}) {
  const [ctx, params, { dict }] = await Promise.all([
    getAuthContext(),
    searchParams,
    getServerI18n(),
  ]);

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
    <div className="max-w-3xl space-y-6">
      <div className="border-b border-border pb-5 space-y-1">
        <span className="text-xs font-semibold uppercase tracking-wider text-primary-strong">
          {dict.settingsPage.eyebrow}
        </span>
        <h1 className="text-2xl font-bold text-foreground">{dict.settingsPage.title}</h1>
        <p className="text-xs text-muted-foreground">{dict.settingsPage.subtitle}</p>
      </div>

      {params.message === 'preferences_saved' && (
        <div className="rounded-xl border border-primary/40 bg-primary/10 p-3.5 text-xs text-foreground flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />
          <span>{dict.settingsPage.savedSuccess}</span>
        </div>
      )}

      {/* 1. Appearance & 2. Language */}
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

        {/* Live Non-Destructive Arabic Preview */}
        <div className="rounded-xl border border-border overflow-hidden">
          <div className="bg-muted/60 px-4 py-2.5 border-b border-border flex items-center justify-between text-xs">
            <span className="font-semibold text-foreground flex items-center gap-1.5">
              <BookOpen className="w-4 h-4 text-primary" />
              <span>{dict.settingsPage.previewTitle}</span>
            </span>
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
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="fontFamily" className="block text-xs font-semibold text-foreground">
                {dict.settingsPage.fontFamily}
              </label>
              <select
                id="fontFamily"
                name="fontFamily"
                defaultValue={prefs.fontFamily}
                className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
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
                className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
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
              className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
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

      {/* 4. Account */}
      <section className="rounded-2xl border border-border bg-surface p-5 sm:p-6 space-y-4">
        <div>
          <h2 className="text-base font-bold text-foreground">{dict.settingsPage.accountTitle}</h2>
          <p className="text-xs text-muted-foreground mt-0.5">{dict.settingsPage.accountDesc}</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="rounded-xl border border-border bg-background p-3.5 space-y-0.5">
            <span className="text-muted-foreground">{dict.settingsPage.userId}</span>
            <p className="font-mono font-bold text-primary-strong">
              {ctx.profile?.user_code || 'FN-10001'}
            </p>
          </div>
          <div className="rounded-xl border border-border bg-background p-3.5 space-y-0.5">
            <span className="text-muted-foreground">{dict.settingsPage.email}</span>
            <p className="font-semibold text-foreground truncate">
              {ctx.profile?.email || '—'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <Link
            href="/profile"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-border bg-background hover:border-primary/60 text-xs font-semibold text-foreground transition-colors"
          >
            <User className="w-3.5 h-3.5 text-primary" />
            <span>{dict.settingsPage.manageProfile}</span>
          </Link>

          {ctx.user && (
            <form action={signOutAction}>
              <button
                type="submit"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-border bg-background hover:border-red-500/50 text-xs font-semibold text-muted-foreground hover:text-red-600 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{dict.nav.signOut}</span>
              </button>
            </form>
          )}
        </div>
      </section>
    </div>
  );
}
