import Link from 'next/link';
import { User, Mail, KeyRound, ShieldAlert, ArrowLeft, BadgeCheck } from 'lucide-react';
import { FununLogo } from '@/components/brand/FununLogo';
import { ThemeAndDirectionControls } from '@/components/layout/ThemeAndDirectionControls';
import {
  registerAccountAction,
} from '@/lib/auth/actions';
import { GoogleSignInButton } from '@/components/auth/GoogleSignInButton';
import { getServerLocale } from '@/lib/i18n/server';
import { translateMessage } from '@/lib/i18n/messages';
import { pick } from '@/lib/i18n/locale';

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const [params, locale] = await Promise.all([searchParams, getServerLocale()]);
  const inviteRequired =
    process.env.BETA_INVITE_ONLY === 'true' ||
    Boolean((process.env.BETA_INVITE_CODE || '').trim());

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <header className="border-b border-border bg-surface px-4 sm:px-8 h-16 flex items-center justify-between">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-primary"
        >
          <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
          <span>{pick(locale, 'Back to Funun AI', 'ഹോമിലേക്ക്', 'العودة إلى فنون AI')}</span>
        </Link>
        <ThemeAndDirectionControls />
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 sm:p-8 shadow-lg space-y-6">
          <div className="space-y-2 text-center">
            <div className="flex justify-center mb-2">
              <FununLogo size="md" />
            </div>
            <h1 className="text-2xl font-bold text-foreground">
              {pick(locale, 'Create Account', 'പുതിയ അക്കൗണ്ട്', 'إنشاء حساب')}
            </h1>
            <p className="text-xs text-muted-foreground">
              {pick(locale, 'Free, and it takes less than a minute.', 'സൗജന്യമാണ്, ഒരു മിനിറ്റ് മതി.', 'مجانًا، وفي أقل من دقيقة.')}
            </p>
          </div>

          {params.error && (
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3.5 text-xs text-red-700 dark:text-red-300 flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{translateMessage(params.error, locale)}</span>
            </div>
          )}

          <GoogleSignInButton />

          <div className="relative flex py-1 items-center">
            <div className="flex-grow border-t border-border" />
            <span className="flex-shrink mx-3 text-[11px] uppercase tracking-wider text-muted-foreground">
              {pick(locale, 'Or Register with Email', 'അല്ലെങ്കിൽ ഇമെയിൽ വഴി', 'أو بالبريد الإلكتروني')}
            </span>
            <div className="flex-grow border-t border-border" />
          </div>

          <form action={registerAccountAction} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="full_name" className="block text-xs font-semibold text-foreground">
                {pick(locale, 'Full Name (English)', 'മുഴുവൻ പേര് (ഇംഗ്ലീഷിൽ)', 'الاسم الكامل (بالإنجليزية)')}
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-muted-foreground absolute start-3 top-3" />
                <input
                  id="full_name"
                  name="full_name"
                  type="text"
                  required
                  placeholder="Dr. Ahmad Al-Shafii"
                  className="w-full rounded-xl border border-border bg-background ps-9 pe-3.5 py-2.5 text-sm text-foreground"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="arabic_name" className="block text-xs font-semibold text-foreground">
                {pick(locale, 'Arabic Name (optional)', 'പേര് അറബിയിൽ (നിർബന്ധമില്ല)', 'الاسم بالعربية (اختياري)')}
              </label>
              <input
                id="arabic_name"
                name="arabic_name"
                type="text"
                dir="rtl"
                placeholder="أحمد الشافعي"
                className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground font-arabic"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="email" className="block text-xs font-semibold text-foreground">
                {pick(locale, 'Email Address', 'ഇമെയിൽ', 'البريد الإلكتروني')}
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-muted-foreground absolute start-3 top-3" />
                <input
                  id="email"
                  name="email"
                  type="email"
                  required
                  placeholder="scholar@university.edu"
                  className="w-full rounded-xl border border-border bg-background ps-9 pe-3.5 py-2.5 text-sm text-foreground"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="password" className="block text-xs font-semibold text-foreground">
                {pick(locale, 'Password (minimum 8 characters)', 'പാസ്‌വേഡ് (കുറഞ്ഞത് 8 അക്ഷരം)', 'كلمة المرور (8 أحرف على الأقل)')}
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-muted-foreground absolute start-3 top-3" />
                <input
                  id="password"
                  name="password"
                  type="password"
                  minLength={8}
                  required
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-border bg-background ps-9 pe-3.5 py-2.5 text-sm text-foreground"
                />
              </div>
            </div>

            {inviteRequired && (
              <div className="space-y-1.5">
                <label htmlFor="invite_code" className="block text-xs font-semibold text-foreground">
                  {pick(locale, 'Beta Invite Code (Required)', 'ഇൻവൈറ്റ് കോഡ് (നിർബന്ധം)', 'رمز الدعوة (مطلوب)')}
                </label>
                <input
                  id="invite_code"
                  name="invite_code"
                  type="text"
                  required
                  placeholder="FUNOON-BETA-2026"
                  className="w-full rounded-xl border border-primary/40 bg-background px-3.5 py-2.5 text-sm font-mono uppercase text-foreground"
                />
              </div>
            )}

            <div className="rounded-xl bg-muted p-3 text-[11px] text-muted-foreground flex items-start gap-2">
              <BadgeCheck className="w-4 h-4 text-primary shrink-0 mt-0.5" />
              <span>
                {pick(locale, 'You will get your own User ID (FN-XXXXX). You can also sign in later with Google using the same email.', 'നിങ്ങൾക്കൊരു യൂസർ ID (FN-XXXXX) കിട്ടും. ഇതേ ഇമെയിലുള്ള Google വഴിയും പിന്നീട് ലോഗിൻ ചെയ്യാം.', 'ستحصل على معرّف خاص (FN-XXXXX)، ويمكنك لاحقًا الدخول عبر Google بالبريد نفسه.')}
              </span>
            </div>

            <button
              type="submit"
              className="w-full rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground font-semibold py-2.5 text-sm shadow-sm transition-colors"
            >
              {pick(locale, 'Create Account', 'അക്കൗണ്ട് തുടങ്ങുക', 'إنشاء الحساب')}
            </button>
          </form>

          <p className="text-center text-xs text-muted-foreground pt-2">
            {pick(locale, 'Already registered?', 'അക്കൗണ്ട് ഉണ്ടോ?', 'لديك حساب؟')}{' '}
            <Link href="/login" className="font-semibold text-primary hover:underline">
              {pick(locale, 'Sign In', 'ലോഗിൻ', 'تسجيل الدخول')}
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
