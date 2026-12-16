import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/supabase/admin';
import { SHOW_BOOK_ENGLISH_NAMES_KEY } from '@/lib/admin/displaySettings';

export async function POST(request: Request) {
  const ctx = await getAuthContext();
  if (!ctx.isConfigured) {
    return NextResponse.json({ error: 'Supabase is not configured.' }, { status: 503 });
  }
  if (!ctx.user || !ctx.isAdmin) {
    return NextResponse.json({ error: 'Administrator access required.' }, { status: 403 });
  }

  let body: { showBookEnglishNames?: boolean };
  try {
    body = (await request.json()) as { showBookEnglishNames?: boolean };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const nextValue = Boolean(body.showBookEnglishNames);
  const supabase = await createServerSupabaseClient();
  const dbClient = createServiceRoleClient() ?? supabase;

  const { error } = await dbClient.from('app_settings').upsert(
    {
      key: SHOW_BOOK_ENGLISH_NAMES_KEY,
      value: nextValue,
      updated_by: ctx.user.id,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'key' }
  );

  if (error) {
    return NextResponse.json(
      { error: error.message || 'Failed to update display setting.' },
      { status: 500 }
    );
  }

  await supabase.from('audit_logs').insert({
    actor_user_id: ctx.user.id,
    action: 'UPDATE_DISPLAY_SETTINGS',
    target_table: 'app_settings',
    metadata: { key: SHOW_BOOK_ENGLISH_NAMES_KEY, value: nextValue },
  });

  revalidatePath('/', 'layout');
  return NextResponse.json({ ok: true, showBookEnglishNames: nextValue });
}
