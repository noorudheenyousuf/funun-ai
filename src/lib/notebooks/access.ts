import { getAuthContext } from '@/lib/auth/guards';
import { createServiceRoleClient } from '@/lib/supabase/admin';

const fail = (error: string, status: number) => ({ ok: false as const, response: Response.json({ error }, { status }) });

/**
 * Who may add sources to this notebook. Admins only for now: opening it to Pro members means
 * changing the one `isAdmin` line here (and setting per-plan limits first, because reading scans
 * and recordings costs AI quota).
 */
export async function sourceAccess(notebookId: string) {
  const ctx = await getAuthContext();
  if (!ctx.isConfigured) return fail('Supabase is not configured yet.', 503);
  if (!ctx.user) return fail('Authentication required.', 401);
  if (!ctx.isAdmin) return fail('Adding sources is not open yet.', 403);
  if (!/^[0-9a-f-]{36}$/i.test(notebookId)) return fail('Notebook not found.', 404);
  const db = createServiceRoleClient();
  if (!db) return fail('The server is not configured for uploads.', 503);
  const { data } = await db.from('notebooks').select('id').eq('id', notebookId).eq('user_id', ctx.user.id).maybeSingle();
  if (!data) return fail('Notebook not found.', 404);
  return { ok: true as const, db, userId: ctx.user.id, isAdmin: ctx.isAdmin };
}
