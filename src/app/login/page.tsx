import Link from 'next/link';
import { KeyRound, Mail, ShieldAlert, CheckCircle2, ArrowLeft } from 'lucide-react';
import { FununLogo } from '@/components/brand/FununLogo';
import { AuthThemeButton } from '@/components/auth/AuthThemeButton';
import {
  signInWithIdentifierAction,
} from '@/lib/auth/actions';
import { GoogleSignInButton } from '@/components/auth/GoogleSignInButton';
import { isSupabaseConfigured } from '@/lib/supabase/client';

const ERROR_MESSAGES: Record<string, string> = {
  supabase_not_configured:
    'Supabase environment variables are not configured yet in .env.local. Copy .env.example to .env.local and add your project credentials.',
  missing_credentials: 'Please enter your Funun User ID (or email) and password.',
  user_id_lookup_requires_service_key:
    'Logging in via Funun User ID (FN-XXXXX) requires SUPABASE_SERVICE_ROLE_KEY in .env.local.',
  invalid_user_id_or_password:
    'No active scholar profile matched that Funun User ID, or the password was incorrect.',
  invalid_credentials: 'Invalid email/User ID or password. Please verify your credentials.',
  account_deactivated:
    'Your account has been deactivated by an administrator. Please contact support.',
  google_oauth_failed:
    'Could not initiate Google OAuth sign-in. Ensure Google Provider is enabled in Supabase Auth.',
  oauth_callback_failed: 'OAuth authentication callback could not be verified.',
};

const INFO_MESSAGES: Record<string, string> = {
  verification_email_sent:
    'Registration successful! Please check your email inbox to confirm your account; your unique Funun User ID (FN-XXXXX) has been assigned.',
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; message?: string; next?: string }>;
}) {
  const params = await searchParams;
  const configured = isSupabaseConfigured();
  const rawError = params.error || '';
  const errorMsg = rawError
    ? rawError.toLowerCase().includes('pkce') || rawError.toLowerCase().includes('code verifier')
      ? 'Your Google sign-in session expired. Please click "Continue with Google" again.'
      : ERROR_MESSAGES[rawError] || rawError
    : null;
  const infoMsg = params.message ? INFO_MESSAGES[params.message] || params.message : null;

  return (
    <div className="min-h-screen flex flex-col bg-gold-hero text-foreground">
      <header className="sticky top-0 z-20 h-14 sm:h-16 border-b bg-[#C49A3A] text-[#292929] border-[#A77D24]/30 dark:bg-[#222222] dark:text-[#F5F5F5] dark:border-[#C49A3A]/30 px-4 sm:px-8 flex items-center justify-between transition-colors">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-sm font-semibold text-[#292929] hover:opacity-80 dark:text-[#F5F5F5] transition-opacity"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Funun AI</span>
        </Link>
        <AuthThemeButton />
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-md rounded-2xl border border-[#E8D5A5] dark:border-border bg-surface p-6 sm:p-8 shadow-lg space-y-6">
          <div className="space-y-2 text-center">
            <div className="flex justify-center mb-2">
              <FununLogo size="md" />
            </div>
            <h1 className="text-2xl font-bold text-foreground">
              Sign In
            </h1>
            <p className="text-xs text-muted-foreground">
              Sign in with Google or your internal Funun User ID
            </p>
          </div>

          {!configured && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs text-amber-800 dark:text-amber-300 space-y-1">
              <div className="font-semibold flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>Supabase Environment Pending (.env.local)</span>
              </div>
              <p>
                Add <code className="font-mono">NEXT_PUBLIC_SUPABASE_URL</code> and{' '}
                <code className="font-mono">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> to enable live authentication, or preview the{' '}
                <Link href="/dashboard" className="underline font-semibold">
                  User Dashboard
                </Link>{' '}
                and{' '}
                <Link href="/admin" className="underline font-semibold">
                  Admin Dashboard
                </Link>
                .
              </p>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3.5 text-xs text-red-700 dark:text-red-300 flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {infoMsg && (
            <div className="rounded-xl border border-primary/50 bg-primary-soft p-3.5 text-xs text-foreground flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-primary shrink-0 mt-0.5" />
              <span>{infoMsg}</span>
            </div>
          )}

          {/* Method A: Google OAuth Login (Browser PKCE Flow) */}
          <GoogleSignInButton nextPath={params.next} />

          <div className="relative flex py-1 items-center">
            <div className="flex-grow border-t border-border" />
            <span className="flex-shrink mx-3 text-[11px] uppercase tracking-wider text-muted-foreground">
              Or Login with User ID / Email
            </span>
            <div className="flex-grow border-t border-border" />
          </div>

          {/* Method B: User ID or Email + Password Login */}
          <form action={signInWithIdentifierAction} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="identifier"
                className="block text-xs font-semibold text-foreground"
              >
                Funun User ID or Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-muted-foreground absolute left-3 top-3" />
                <input
                  id="identifier"
                  name="identifier"
                  type="text"
                  required
                  placeholder="example@gmail.com"
                  className="w-full rounded-xl border border-border bg-background pl-9 pr-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="password"
                  className="block text-xs font-semibold text-foreground"
                >
                  Password
                </label>
                <Link
                  href="/forgot-password"
                  className="text-xs font-medium text-primary hover:underline"
                >
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-muted-foreground absolute left-3 top-3" />
                <input
                  id="password"
                  name="password"
                  type="password"
                  required
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-border bg-background pl-9 pr-3.5 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground font-semibold py-2.5 text-sm shadow-sm transition-colors"
            >
              Sign In to Funun AI
            </button>
          </form>

          <p className="text-center text-xs text-muted-foreground pt-2">
            Don&apos;t have a scholar account?{' '}
            <Link href="/register" className="font-semibold text-primary hover:underline">
              Create an Account
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
