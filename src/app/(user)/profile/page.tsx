import { BadgeCheck, Mail, Shield, CheckCircle2 } from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { updateProfileAction } from '@/lib/auth/actions';

export default async function UserProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ message?: string; error?: string }>;
}) {
  const ctx = await getAuthContext();
  const params = await searchParams;

  const userCode = ctx.profile?.user_code || 'FN-10001';
  const email = ctx.profile?.email || 'scholar@funun.ai';
  const fullName = ctx.profile?.full_name || 'Scholar';
  const arabicName = ctx.profile?.arabic_name || '';
  const authProvider = ctx.profile?.auth_provider || 'email';

  return (
    <div className="max-w-3xl space-y-6">
      <div className="border-b border-border pb-5">
        <span className="text-xs font-semibold uppercase tracking-wider text-primary">
          Unified Scholar Identity
        </span>
        <h1 className="text-2xl font-bold text-foreground">
          My Profile • الملف الشخصي للباحث
        </h1>
        <p className="text-xs text-muted-foreground mt-1">
          Manage your profile details and view your linked Funun User ID (<code className="font-mono">{userCode}</code>).
        </p>
      </div>

      {params.message === 'profile_updated' && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3.5 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>Your scholar profile has been updated in PostgreSQL.</span>
        </div>
      )}

      <div className="rounded-2xl border border-border bg-surface p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-border">
          <div className="space-y-1">
            <span className="text-xs text-muted-foreground">Unique Internal Funun User ID</span>
            <div className="flex items-center gap-2">
              <span className="text-2xl font-mono font-extrabold text-primary">{userCode}</span>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                <BadgeCheck className="w-3.5 h-3.5" />
                <span>Active Account</span>
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              You can use <code className="font-mono font-semibold">{userCode}</code> or your email address to log in with your password.
            </p>
          </div>

          <div className="rounded-xl bg-muted p-3.5 text-xs space-y-1">
            <div className="flex items-center gap-1.5 font-semibold text-foreground">
              <Shield className="w-3.5 h-3.5 text-primary" />
              <span>Linked Authentication</span>
            </div>
            <p className="text-muted-foreground">
              Provider: <strong className="uppercase">{authProvider}</strong>
            </p>
            <p className="text-muted-foreground">
              Roles: <strong>{ctx.roles.join(', ') || 'USER'}</strong>
            </p>
          </div>
        </div>

        <form action={updateProfileAction} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="full_name" className="block text-xs font-semibold text-foreground">
                Full Name (English)
              </label>
              <input
                id="full_name"
                name="full_name"
                type="text"
                defaultValue={fullName}
                required
                className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="arabic_name" className="block text-xs font-semibold text-foreground">
                Arabic Name (الاسم بالعربية)
              </label>
              <input
                id="arabic_name"
                name="arabic_name"
                type="text"
                dir="rtl"
                defaultValue={arabicName}
                className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm font-arabic text-foreground"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-muted-foreground">
              Registered Email Address (Linked to Google OAuth & Password Login)
            </label>
            <div className="flex items-center gap-2 rounded-xl border border-border bg-muted/50 px-3.5 py-2.5 text-sm text-muted-foreground">
              <Mail className="w-4 h-4" />
              <span>{email}</span>
            </div>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-sm font-semibold transition-colors"
            >
              Save Profile Changes
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
