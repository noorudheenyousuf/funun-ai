import Link from 'next/link';
import { CheckCircle2, User, LogOut } from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { signOutAction } from '@/lib/auth/actions';
import { getServerI18n } from '@/lib/i18n/server';
import { AppearanceAndLanguageSettings } from '@/components/settings/AppearanceAndLanguageSettings';
import { ReadingPreferencesForm } from '@/components/settings/ReadingPreferencesForm';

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

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-8">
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

      {/* 3. Reading Preferences (Live Interactive Preview) */}
      <ReadingPreferencesForm initialPrefs={prefs} redirectTo="/settings" />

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
