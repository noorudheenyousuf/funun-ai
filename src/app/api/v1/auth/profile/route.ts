import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth/guards';

/**
 * Clean REST API v1 Profile Endpoint for Web & Future Android Client
 */
export async function GET() {
  const ctx = await getAuthContext();

  if (!ctx.isConfigured) {
    return NextResponse.json(
      {
        authenticated: false,
        supabaseConfigured: false,
        message: 'Supabase environment variables are not configured yet.',
      },
      { status: 200 }
    );
  }

  if (!ctx.user || !ctx.profile) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }

  return NextResponse.json({
    authenticated: true,
    user: ctx.user,
    profile: ctx.profile,
    roles: ctx.roles,
    isAdmin: ctx.isAdmin,
  });
}
