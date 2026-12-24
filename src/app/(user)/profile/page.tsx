import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { isUserPremium } from '@/lib/ai/safety';
import { getDailyAiUsage } from '@/lib/ai/dailyUsage';
import { getExtrasVisibility } from '@/lib/billing/visibility';
import { ProfileHub } from '@/components/profile/ProfileHub';

export default async function UserProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ message?: string; error?: string }>;
}) {
  const [ctx, params] = await Promise.all([getAuthContext(), searchParams]);

  // Restore original classical reading defaults (font, size, lineHeight, Harakat, parchment theme)
  // while preserving recentBooks and other saved keys.
  if (ctx.isConfigured && ctx.user && ctx.profile?.reading_preferences) {
    const cur = ctx.profile.reading_preferences;
    const needsReset =
      cur.fontFamily !== 'amiri' ||
      cur.fontSize !== 22 ||
      cur.lineHeight !== 2.1 ||
      cur.showHarakat !== true ||
      cur.readerTheme !== 'parchment';

    if (needsReset) {
      try {
        const supabase = await createServerSupabaseClient();
        await supabase
          .from('profiles')
          .update({
            reading_preferences: {
              ...cur,
              fontFamily: 'amiri',
              fontSize: 22,
              lineHeight: 2.1,
              showHarakat: true,
              readerTheme: 'parchment',
            },
          })
          .eq('id', ctx.user.id);
      } catch {
        // Non-blocking fallback
      }
    }
  }

  const aiUsage = ctx.user && !ctx.isAdmin && isUserPremium(ctx) ? await getDailyAiUsage(ctx.user.id).catch(() => null) : null;

  const extras = await getExtrasVisibility(ctx);

  return (
    <ProfileHub
      extras={extras}
      message={params.message}
      error={params.error}
      isAuthenticated={Boolean(ctx.user)}
      isAdmin={ctx.isAdmin}
      userCode={ctx.profile?.user_code || 'FN-10001'}
      email={ctx.profile?.email || 'scholar@funun.ai'}
      fullName={ctx.profile?.full_name || 'Scholar'}
      avatarUrl={ctx.profile?.avatar_url || null}
      madhhab={ctx.profile?.reading_preferences?.madhhab || ''}
      aiUsage={aiUsage}
    />
  );
}
