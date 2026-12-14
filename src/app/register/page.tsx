import Link from 'next/link';
import { User, Mail, KeyRound, ShieldAlert, ArrowLeft, BadgeCheck } from 'lucide-react';
import { FununLogo } from '@/components/brand/FununLogo';
import { ThemeAndDirectionControls } from '@/components/layout/ThemeAndDirectionControls';
import {
  registerAccountAction,
} from '@/lib/auth/actions';
import { GoogleSignInButton } from '@/components/auth/GoogleSignInButton';

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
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
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Funun AI</span>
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
              Create Scholar Account • حساب باحث جديد
            </h1>
            <p className="text-xs text-muted-foreground">
              Every account automatically receives a unique internal Funun User ID (<code className="font-mono">FN-XXXXX</code>).
            </p>
          </div>

          {params.error && (
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3.5 text-xs text-red-700 dark:text-red-300 flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{params.error}</span>
            </div>
          )}

          <GoogleSignInButton label="Continue with Google" />

          <div className="relative flex py-1 items-center">
            <div className="flex-grow border-t border-border" />
            <span className="flex-shrink mx-3 text-[11px] uppercase tracking-wider text-muted-foreground">
              Or Register with Email
            </span>
            <div className="flex-grow border-t border-border" />
          </div>

          <form action={registerAccountAction} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="full_name" className="block text-xs font-semibold text-foreground">
                Full Name (English)
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-muted-foreground absolute left-3 top-3" />
                <input
                  id="full_name"
                  name="full_name"
                  type="text"
                  required
                  placeholder="Dr. Ahmad Al-Shafii"
                  className="w-full rounded-xl border border-border bg-background pl-9 pr-3.5 py-2.5 text-sm text-foreground"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="arabic_name" className="block text-xs font-semibold text-foreground">
                Arabic Name (الاسم بالعربية — اختياري)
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
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-muted-foreground absolute left-3 top-3" />
                <input
                  id="email"
                  name="email"
                  type="email"
                  required
                  placeholder="scholar@university.edu"
                  className="w-full rounded-xl border border-border bg-background pl-9 pr-3.5 py-2.5 text-sm text-foreground"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="password" className="block text-xs font-semibold text-foreground">
                Password (minimum 8 characters)
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-muted-foreground absolute left-3 top-3" />
                <input
                  id="password"
                  name="password"
                  type="password"
                  minLength={8}
                  required
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-border bg-background pl-9 pr-3.5 py-2.5 text-sm text-foreground"
                />
              </div>
            </div>

            {inviteRequired && (
              <div className="space-y-1.5">
                <label htmlFor="invite_code" className="block text-xs font-semibold text-foreground">
                  Beta Invite Code (Required)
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
                Upon registration, PostgreSQL automatically assigns your unique internal User ID (<code className="font-mono">FN-XXXXX</code>) and links future Google OAuth logins using the same email.
              </span>
            </div>

            <button
              type="submit"
              className="w-full rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground font-semibold py-2.5 text-sm shadow-sm transition-colors"
            >
              Create Scholar Account
            </button>
          </form>

          <p className="text-center text-xs text-muted-foreground pt-2">
            Already registered?{' '}
            <Link href="/login" className="font-semibold text-primary hover:underline">
              Sign In
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
