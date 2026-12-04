import { BadgeCheck, Mail, Shield, CheckCircle2 } from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { updateProfileAction } from '@/lib/auth/actions';
import { getServerI18n } from '@/lib/i18n/server';

export default async function UserProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ message?: string; error?: string }>;
}) {
  const [ctx, params, { dict }] = await Promise.all([
    getAuthContext(),
    searchParams,
    getServerI18n(),
  ]);

  const userCode = ctx.profile?.user_code || 'FN-10001';
  const email = ctx.profile?.email || 'scholar@funun.ai';
  const fullName = ctx.profile?.full_name || 'Scholar';
  const arabicName = ctx.profile?.arabic_name || '';
  const authProvider = ctx.profile?.auth_provider || 'email';

  return (
    <div className="max-w-3xl space-y-6">
      <div className="border-b border-border pb-5 space-y-1">
        <span className="text-xs font-semibold uppercase tracking-wider text-primary-strong">
          {dict.profilePage.eyebrow}
        </span>
        <h1 className="text-2xl font-bold text-foreground">{dict.profilePage.title}</h1>
        <p className="text-xs text-muted-foreground">{dict.profilePage.subtitle}</p>
      </div>

      {params.message === 'profile_updated' && (
        <div className="rounded-xl border border-primary/40 bg-primary/10 p-3.5 text-xs text-foreground flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />
          <span>{dict.profilePage.updatedSuccess}</span>
        </div>
      )}

      <div className="rounded-2xl border border-border bg-surface p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-border">
          <div className="space-y-1">
            <span className="text-xs text-muted-foreground">{dict.profilePage.userIdLabel}</span>
            <div className="flex items-center gap-2">
              <span className="text-2xl font-mono font-extrabold text-primary-strong">
                {userCode}
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-primary/15 text-primary-strong">
                <BadgeCheck className="w-3.5 h-3.5 text-primary" />
                <span>{dict.profilePage.activeAccount}</span>
              </span>
            </div>
            <p className="text-xs text-muted-foreground">{dict.profilePage.loginHint}</p>
          </div>

          <div className="rounded-xl bg-muted p-3.5 text-xs space-y-1">
            <div className="flex items-center gap-1.5 font-semibold text-foreground">
              <Shield className="w-3.5 h-3.5 text-primary" />
              <span>{dict.profilePage.linkedAuth}</span>
            </div>
            <p className="text-muted-foreground">
              {dict.profilePage.provider}: <strong className="uppercase">{authProvider}</strong>
            </p>
            <p className="text-muted-foreground">
              {dict.profilePage.roles}: <strong>{ctx.roles.join(', ') || 'USER'}</strong>
            </p>
          </div>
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
                className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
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
                className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm font-arabic text-foreground"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-muted-foreground">
              {dict.profilePage.emailLabel}
            </label>
            <div className="flex items-center gap-2 rounded-xl border border-border bg-muted/50 px-3.5 py-2.5 text-sm text-muted-foreground">
              <Mail className="w-4 h-4" />
              <span>{email}</span>
            </div>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-[#123C32] hover:bg-[#17483D] text-[#F7F5EF] text-xs font-semibold transition-colors"
            >
              {dict.profilePage.saveProfile}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
