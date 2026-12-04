import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { isSupabaseConfigured } from '@/lib/supabase/client';

/**
 * GET /api/v1/auth/google
 * Server-side PKCE Google OAuth initiator.
 * Attaches the PKCE code_verifier cookie directly onto the redirect HTTP response
 * so mobile PWAs, Safari, Chrome, and embedded browsers persist it reliably.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const rawNext = searchParams.get('next') || '';
  const safeNext =
    rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '';

  const forwardedHost = request.headers.get('x-forwarded-host');
  const isLocal = process.env.NODE_ENV === 'development';
  const redirectOrigin =
    !isLocal && forwardedHost ? `https://${forwardedHost}` : origin;

  if (!isSupabaseConfigured()) {
    return NextResponse.redirect(
      `${redirectOrigin}/login?error=supabase_not_configured`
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

  const callbackUrl = safeNext
    ? `${redirectOrigin}/auth/callback?next=${encodeURIComponent(safeNext)}`
    : `${redirectOrigin}/auth/callback`;

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: callbackUrl,
      queryParams: {
        access_type: 'offline',
        prompt: 'select_account',
      },
    },
  });

  if (error || !data.url) {
    return NextResponse.redirect(
      `${redirectOrigin}/login?error=${encodeURIComponent(error?.message || 'google_oauth_failed')}`
    );
  }

  const response = NextResponse.redirect(data.url);
  pendingCookies.forEach(({ name, value, options }) => {
    response.cookies.set(name, value, {
      ...options,
      path: '/',
      sameSite: 'lax',
      secure: !isLocal,
    });
  });

  return response;
}
