import { getAuthContext, type AuthenticatedContext } from '@/lib/auth/guards';
import { createServiceRoleClient } from '@/lib/supabase/admin';
import { isPaymentTester } from '@/lib/billing/testers';

const fail = (error: string, status: number) => ({ ok: false as const, response: Response.json({ error }, { status }) });

/**
 * Who may open the notebook while it is being built: admins, plus the test accounts listed in
 * NOTEBOOK_TESTER_EMAILS or PAYMENT_TESTER_EMAILS (comma separated). Everyone else sees "coming soon".
 */
export function canUseNotebook(ctx: Pick<AuthenticatedContext, 'user' | 'isAdmin'>): boolean {
  if (ctx.isAdmin || isPaymentTester(ctx)) return true;
  const email = ctx.user?.email.trim().toLowerCase();
  if (!email) return false;
  return (process.env.NOTEBOOK_TESTER_EMAILS || '')
    .split(',')
    .some((allowed) => allowed.trim().toLowerCase() === email);
}

export const notebookClosedResponse = () => Response.json({ error: 'The notebook is coming soon.' }, { status: 403 });

/**
 * Who may add sources to this notebook. Admins only for now: opening it to Pro members means
 * changing the one `isAdmin` line here (and setting per-plan limits first, because reading scans
 * and recordings costs AI quota).
 */
export async function sourceAccess(notebookId: string) {
  const ctx = await getAuthContext();
  if (!ctx.isConfigured) return fail('Supabase is not configured yet.', 503);
  if (!ctx.user) return fail('Authentication required.', 401);
  if (!canUseNotebook(ctx)) return fail('Adding sources is not open yet.', 403);
  if (!/^[0-9a-f-]{36}$/i.test(notebookId)) return fail('Notebook not found.', 404);
  const db = createServiceRoleClient();
  if (!db) return fail('The server is not configured for uploads.', 503);
  const { data } = await db.from('notebooks').select('id').eq('id', notebookId).eq('user_id', ctx.user.id).maybeSingle();
  if (!data) return fail('Notebook not found.', 404);
  return { ok: true as const, db, userId: ctx.user.id, isAdmin: ctx.isAdmin };
}
