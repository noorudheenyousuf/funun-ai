import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';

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

/**
 * Persist per-user reading preferences from the Book Reader settings drawer.
 */
export async function PATCH(request: Request) {
  const ctx = await getAuthContext();
  if (!ctx.isConfigured || !ctx.user || !ctx.profile) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const current = ctx.profile.reading_preferences;
  const fontFamily =
    body.fontFamily === 'amiri' ||
    body.fontFamily === 'scheherazade' ||
    body.fontFamily === 'naskh'
      ? body.fontFamily
      : current.fontFamily;

  const zoom =
    typeof body.zoom === 'number' && Number.isFinite(body.zoom)
      ? Math.min(160, Math.max(70, Math.round(body.zoom)))
      : current.zoom ?? 100;

  const showHarakat =
    typeof body.showHarakat === 'boolean' ? body.showHarakat : current.showHarakat;

  const pageMode =
    body.pageMode === 'single' || body.pageMode === 'scrollable'
      ? body.pageMode
      : current.pageMode ?? 'scrollable';

  const updatedPrefs = {
    ...current,
    fontFamily,
    zoom,
    showHarakat,
    pageMode,
  };

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from('profiles')
    .update({ reading_preferences: updatedPrefs })
    .eq('id', ctx.user.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, reading_preferences: updatedPrefs });
}
