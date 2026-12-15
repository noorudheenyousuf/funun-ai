import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { createServiceRoleClient } from '@/lib/supabase/admin';

/**
 * OAuth (Google) & Email Confirmation Callback Handler
 * Exchanges the PKCE code for a session and attaches all Supabase auth cookies
 * directly onto the returned NextResponse.redirect so the browser persists them.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const oauthError = searchParams.get('error_description') || searchParams.get('error');
  const rawNext = searchParams.get('next') || '';
  const safeNext =
    rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '';

  const forwardedHost = request.headers.get('x-forwarded-host');
  const isLocal = process.env.NODE_ENV === 'development';
  const redirectOrigin =
    !isLocal && forwardedHost ? `https://${forwardedHost}` : origin;

  if (oauthError) {
    return NextResponse.redirect(
      `${redirectOrigin}/login?error=${encodeURIComponent(oauthError)}`
    );
  }

  if (!code) {
    return NextResponse.redirect(
      `${redirectOrigin}/login?error=oauth_callback_failed`
    );
  }

  const pendingCookies: Array<{
    name: string;
    value: string;
    options?: CookieOptions;
  }> = [];

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(
          cookiesToSet: Array<{
            name: string;
            value: string;
            options?: CookieOptions;
          }>
        ) {
          cookiesToSet.forEach((cookie) => pendingCookies.push(cookie));
        },
      },
    }
  );

  const { data, error } = await supabase.auth.exchangeCodeForSession(code);

  if (error || !data.user) {
    const message = error?.message || 'oauth_callback_failed';
    return NextResponse.redirect(
      `${redirectOrigin}/login?error=${encodeURIComponent(message)}`
    );
  }

  const [{ data: profile }, { data: roles }] = await Promise.all([
    supabase
      .from('profiles')
      .select('is_active, avatar_url')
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

  // Enforce MAX_BETA_USERS cap on brand-new Google OAuth signups (existing users & admins always allowed)
  const isAdmin = roles?.some((r) => r.role === 'ADMIN') ?? false;
  const maxBetaUsers = Math.max(0, Number(process.env.MAX_BETA_USERS ?? 20) || 0);
  const createdMs = data.user.created_at ? Date.parse(data.user.created_at) : 0;
  const isBrandNewUser = createdMs > 0 && Date.now() - createdMs < 120_000;

  if (maxBetaUsers > 0 && !isAdmin && isBrandNewUser) {
    const adminClient = createServiceRoleClient();
    if (adminClient) {
      const { count } = await adminClient
        .from('profiles')
        .select('id', { count: 'exact', head: true });
      if (typeof count === 'number' && count > maxBetaUsers) {
        await adminClient.auth.admin.deleteUser(data.user.id).catch(() => {});
        await supabase.auth.signOut();
        return NextResponse.redirect(
          `${redirectOrigin}/login?error=${encodeURIComponent(`Beta tester limit (${maxBetaUsers} users) reached.`)}`
        );
      }
    }
  }

  // Sync Google profile photo into public.profiles if not stored yet
  const googleIdentity = data.user.identities?.find((id) => id.provider === 'google');
  const googleAvatar =
    (data.user.user_metadata?.avatar_url as string | undefined) ||
    (data.user.user_metadata?.picture as string | undefined) ||
    (googleIdentity?.identity_data?.avatar_url as string | undefined) ||
    (googleIdentity?.identity_data?.picture as string | undefined) ||
    null;
  if (googleAvatar && (!profile || !profile.avatar_url)) {
    await supabase
      .from('profiles')
      .update({ avatar_url: googleAvatar })
      .eq('id', data.user.id);
  }

  const destination = safeNext || '/';
  const response = NextResponse.redirect(`${redirectOrigin}${destination}`);

  // Attach every session cookie directly onto the redirect response
  pendingCookies.forEach(({ name, value, options }) => {
    response.cookies.set(name, value, options);
  });

  return response;
}
