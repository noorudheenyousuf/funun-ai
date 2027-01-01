import { NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/supabase/admin';
import { writeAdminAudit } from '@/lib/admin/audit';
import {
  CARD_FONT_KEY,
  CATEGORY_FONT_KEY,
  PRO_SALES_PAUSED_KEY,
  SHOW_BOOK_ENGLISH_NAMES_KEY,
  SHOW_CATEGORY_LOCAL_NAMES_KEY,
  SHOW_PRO_AND_NOTEBOOK_KEY,
} from '@/lib/admin/displaySettings';

export async function POST(request: Request) {
  const ctx = await getAuthContext();
  if (!ctx.isConfigured) {
    return NextResponse.json({ error: 'Supabase is not configured.' }, { status: 503 });
  }
  if (!ctx.user || !ctx.isAdmin) {
    return NextResponse.json({ error: 'Administrator access required.' }, { status: 403 });
  }

  let body: { showBookEnglishNames?: boolean; showCategoryLocalNames?: boolean; showProAndNotebook?: boolean; proSalesPaused?: boolean; cardFont?: string; categoryFont?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const changes: Array<{ key: string; value: boolean | string }> = [];
  if (typeof body.showBookEnglishNames === 'boolean') {
    changes.push({ key: SHOW_BOOK_ENGLISH_NAMES_KEY, value: body.showBookEnglishNames });
  }
  if (typeof body.showCategoryLocalNames === 'boolean') {
    changes.push({ key: SHOW_CATEGORY_LOCAL_NAMES_KEY, value: body.showCategoryLocalNames });
  }
  if (typeof body.showProAndNotebook === 'boolean') {
    changes.push({ key: SHOW_PRO_AND_NOTEBOOK_KEY, value: body.showProAndNotebook });
  }
  if (typeof body.proSalesPaused === 'boolean') {
    changes.push({ key: PRO_SALES_PAUSED_KEY, value: body.proSalesPaused });
  }
  if (body.cardFont === 'classic' || body.cardFont === 'modern' || body.cardFont === 'ruqaa') {
    changes.push({ key: CARD_FONT_KEY, value: body.cardFont });
  }
  if (body.categoryFont === 'classic' || body.categoryFont === 'modern' || body.categoryFont === 'ruqaa') {
    changes.push({ key: CATEGORY_FONT_KEY, value: body.categoryFont });
  }
  if (changes.length === 0) {
    return NextResponse.json({ error: 'Nothing to change.' }, { status: 400 });
  }

  const supabase = await createServerSupabaseClient();
  const db = createServiceRoleClient() ?? supabase;
  const now = new Date().toISOString();

  const { error } = await db
    .from('app_settings')
    .upsert(changes.map((c) => ({ ...c, updated_by: ctx.user!.id, updated_at: now })), { onConflict: 'key' });
  if (error) {
    return NextResponse.json({ error: error.message || 'Failed to update display setting.' }, { status: 500 });
  }

  for (const c of changes) {
    await writeAdminAudit(db, {
      actorId: ctx.user.id,
      action: 'DISPLAY_SETTING_CHANGED',
      table: 'app_settings',
      metadata: { key: c.key, value: c.value },
    });
  }

  revalidatePath('/', 'layout');
  return NextResponse.json({ ok: true });
}
