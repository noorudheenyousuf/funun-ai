import { NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';

/**
 * OAuth (Google) & Email Confirmation Callback Handler
 * Links Google OAuth or Email login session, verifies active status,
 * and routes the user according to their verified role in public.user_roles.
 */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const rawNext = searchParams.get('next') || '';
  const safeNext =
    rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '';

  const forwardedHost = request.headers.get('x-forwarded-host');
  const isLocal = process.env.NODE_ENV === 'development';
  const redirectOrigin =
    !isLocal && forwardedHost ? `https://${forwardedHost}` : origin;

  if (code) {
    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error && data.user) {
      const [{ data: profile }, { data: roles }] = await Promise.all([
        supabase
          .from('profiles')
          .select('is_active')
          .eq('id', data.user.id)
          .maybeSingle(),
        supabase
          .from('user_roles')
          .select('role')
          .eq('user_id', data.user.id),
      ]);

      if (profile && !profile.is_active) {
        await supabase.auth.signOut();
        return NextResponse.redirect(
          `${redirectOrigin}/login?error=account_deactivated`
        );
      }

      const isAdmin = roles?.some((r) => r.role === 'ADMIN') ?? false;
      const destination = safeNext || (isAdmin ? '/admin' : '/');
      return NextResponse.redirect(`${redirectOrigin}${destination}`);
    }
  }

  return NextResponse.redirect(
    `${redirectOrigin}/login?error=oauth_callback_failed`
  );
}
