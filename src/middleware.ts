import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { isSupabaseConfigured } from '@/lib/supabase/client';

const USER_PROTECTED_PREFIXES = [
  '/workspace',
  '/dashboard',
  '/research',
  '/gister',
  '/library',
  '/categories',
  '/search',
  '/bookmarks',
  '/notes',
  '/history',
  '/profile',
  '/settings',
  '/read',
  '/premium',
];

export async function middleware(request: NextRequest) {
  const response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  // If Supabase credentials are not yet entered into .env.local, allow UI preview
  // while displaying an environment configuration banner inside dashboards.
  if (!isSupabaseConfigured()) {
    return response;
  }

  const pathname = request.nextUrl.pathname;
  const isAdminRoute = pathname.startsWith('/admin');
  const isUserRoute = USER_PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );

  // Skip middleware auth round-trip on public routes (e.g. '/', '/login', '/register')
  if (!isAdminRoute && !isUserRoute) {
    return response;
  }

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: Array<{ name: string; value: string; options?: CookieOptions }>) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = '/login';
    loginUrl.searchParams.set('next', pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (isAdminRoute && user) {
    const { data: roles } = await supabase
      .from('user_roles')
      .select('role')
      .eq('user_id', user.id);

    const hasAdminRole = roles?.some((r) => r.role === 'ADMIN') ?? false;
    if (!hasAdminRole) {
      const userHomeUrl = request.nextUrl.clone();
      userHomeUrl.pathname = '/';
      userHomeUrl.searchParams.set('error', 'unauthorized_admin_route');
      return NextResponse.redirect(userHomeUrl);
    }
  }

  return response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
