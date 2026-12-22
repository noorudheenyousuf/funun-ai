import Link from 'next/link';
import { Mail, ArrowLeft, CheckCircle2, ShieldAlert } from 'lucide-react';
import { FununLogo } from '@/components/brand/FununLogo';
import { ThemeAndDirectionControls } from '@/components/layout/ThemeAndDirectionControls';
import { requestPasswordResetAction } from '@/lib/auth/actions';
import { pick } from '@/lib/i18n/locale';
import { getServerLocale } from '@/lib/i18n/server';
import { translateMessage } from '@/lib/i18n/messages';

export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; message?: string }>;
}) {
  const [params, locale] = await Promise.all([searchParams, getServerLocale()]);

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground">
      <header className="border-b border-border bg-surface px-4 sm:px-8 h-16 flex items-center justify-between">
        <Link
          href="/login"
          className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-primary"
        >
          <ArrowLeft className="w-4 h-4 rtl:rotate-180" />
          <span>{pick(locale, 'Back to Sign In', 'ലോഗിനിലേക്ക്', 'العودة إلى الدخول')}</span>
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
              {pick(locale, 'Password Recovery', 'പാസ്‌വേഡ് മറന്നോ?', 'استعادة كلمة المرور')}
            </h1>
            <p className="text-xs text-muted-foreground">
              {pick(locale, 'Enter your registered email address to receive a secure password reset link.', 'നിങ്ങളുടെ ഇമെയിൽ നൽകിയാൽ പുതിയ പാസ്‌വേഡിനുള്ള ലിങ്ക് അയക്കാം.', 'أدخل بريدك المسجّل لنرسل لك رابط تعيين كلمة مرور جديدة.')}
            </p>
          </div>

          {params.error && (
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3.5 text-xs text-red-700 dark:text-red-300 flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{translateMessage(params.error, locale)}</span>
            </div>
          )}

          {params.message === 'reset_link_sent' && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3.5 text-xs text-emerald-800 dark:text-emerald-300 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                {pick(locale, 'If an account exists for that email, we have sent the link.', 'ഈ ഇമെയിലിൽ അക്കൗണ്ട് ഉണ്ടെങ്കിൽ ലിങ്ക് അയച്ചിട്ടുണ്ട്.', 'إن كان لهذا البريد حساب فقد أرسلنا إليه الرابط.')}
              </span>
            </div>
          )}

          <form action={requestPasswordResetAction} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="email" className="block text-xs font-semibold text-foreground">
                {pick(locale, 'Registered Email Address', 'ഇമെയിൽ', 'البريد الإلكتروني المسجّل')}
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-muted-foreground absolute start-3 top-3" />
                <input
                  id="email"
                  name="email"
                  type="email"
                  required
                  placeholder="scholar@example.com"
                  className="w-full rounded-xl border border-border bg-background ps-9 pe-3.5 py-2.5 text-sm text-foreground"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground font-semibold py-2.5 text-sm shadow-sm transition-colors"
            >
              {pick(locale, 'Send Recovery Link', 'ലിങ്ക് അയക്കുക', 'إرسال الرابط')}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
