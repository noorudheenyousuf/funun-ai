import { asMadhhab } from '@/lib/ai/fiqhPlan';
import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth/guards';
import { parseReaderFonts } from '@/lib/reader/typography';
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

  let recentBooks = Array.isArray(current.recentBooks) ? current.recentBooks : [];

  if (Array.isArray(body.recentBooks)) {
    recentBooks = body.recentBooks
      .filter(
        (item): item is {
          slug: string;
          title_ar: string;
          author_name_ar?: string;
          volume_label?: string;
          page_number: number;
          openedAt: number;
        } =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as Record<string, unknown>).slug === 'string' &&
          typeof (item as Record<string, unknown>).title_ar === 'string' &&
          typeof (item as Record<string, unknown>).page_number === 'number'
      )
      .slice(0, 30);
  } else if (body.recentBook && typeof body.recentBook === 'object') {
    const rb = body.recentBook as Record<string, unknown>;
    if (
      typeof rb.slug === 'string' &&
      typeof rb.title_ar === 'string' &&
      typeof rb.page_number === 'number'
    ) {
      const entry = {
        slug: rb.slug,
        title_ar: rb.title_ar,
        author_name_ar:
          typeof rb.author_name_ar === 'string' ? rb.author_name_ar : undefined,
        volume_label:
          typeof rb.volume_label === 'string' ? rb.volume_label : undefined,
        page_number: rb.page_number,
        openedAt:
          typeof rb.openedAt === 'number' ? rb.openedAt : Date.now(),
      };
      // Counts towards "Most opened"; once a day per reader and book (migration 0031)
      await (await createServerSupabaseClient()).rpc('record_book_open', { p_slug: rb.slug });
      recentBooks = [
        entry,
        ...recentBooks.filter((item) => item.slug !== entry.slug),
      ].slice(0, 30);
    }
  }

  const updatedPrefs = {
    ...current,
    fontFamily,
    zoom,
    showHarakat,
    pageMode,
    recentBooks,
    readerFonts: parseReaderFonts(body.readerFonts) ?? current.readerFonts,
    welcomeSeen: body.welcomeSeen === true || current.welcomeSeen === true,
    // '' clears it; anything else unknown leaves it as it was
    madhhab: body.madhhab === '' ? undefined : (asMadhhab(body.madhhab) ?? current.madhhab),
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
