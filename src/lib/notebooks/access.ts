import { cache } from 'react';
import { getReaderAccess } from '@/lib/ai/access';
import { getAuthContext, type AuthenticatedContext } from '@/lib/auth/guards';
import { createServiceRoleClient } from '@/lib/supabase/admin';
import { isPaymentTester } from '@/lib/billing/testers';

const fail = (error: string, status: number) => ({ ok: false as const, response: Response.json({ error }, { status }) });

export const NOTEBOOK_ACCESS_KEY = 'notebook_access';
export const NOTEBOOK_ACCESS_MODES = ['admins', 'testers', 'everyone'] as const;
export type NotebookAccessMode = (typeof NOTEBOOK_ACCESS_MODES)[number];

/**
 * Admins, plus the test accounts in NOTEBOOK_TESTER_EMAILS or PAYMENT_TESTER_EMAILS (comma separated).
 * They may add every kind of source; other readers get BETA_LIMITS (sourceTypes.ts).
 */
export function isNotebookTester(ctx: Pick<AuthenticatedContext, 'user' | 'isAdmin'>): boolean {
  if (ctx.isAdmin || isPaymentTester(ctx)) return true;
  const email = ctx.user?.email.trim().toLowerCase();
  if (!email) return false;
  return (process.env.NOTEBOOK_TESTER_EMAILS || '')
    .split(',')
    .some((allowed) => allowed.trim().toLowerCase() === email);
}

/** Admins only whenever the setting is missing or cannot be read. */
export async function getNotebookAccessMode(): Promise<NotebookAccessMode> {
  const db = createServiceRoleClient();
  if (!db) return 'admins';
  const { data } = await db.from('app_settings').select('value').eq('key', NOTEBOOK_ACCESS_KEY).maybeSingle();
  return NOTEBOOK_ACCESS_MODES.find((m) => m === data?.value) ?? 'admins';
}

/** Like every AI feature, only for readers who have AI: Beta 20 members and people with a plan. */
const readerMayUse = cache(async (ctx: AuthenticatedContext): Promise<boolean> => {
  const mode = await getNotebookAccessMode();
  if (mode === 'admins' || !(await getReaderAccess(ctx))) return false;
  if (mode === 'everyone') return true;
  const { data } = await createServiceRoleClient()!
    .from('notebook_testers')
    .select('user_id')
    .eq('user_id', ctx.user!.id)
    .maybeSingle();
  return Boolean(data);
});

export async function canUseNotebook(ctx: AuthenticatedContext): Promise<boolean> {
  if (!ctx.user) return false;
  return isNotebookTester(ctx) || readerMayUse(ctx);
}

/** For the notebook API routes, after the sign-in check: a 403 response, or null when allowed. */
export async function notebookClosed(ctx: AuthenticatedContext): Promise<Response | null> {
  if (await canUseNotebook(ctx)) return null;
  return Response.json({ error: 'The notebook is coming soon.' }, { status: 403 });
}

/** Who may add sources to this notebook. What a reader may add is in BETA_LIMITS (sourceTypes.ts). */
export async function sourceAccess(notebookId: string) {
  const ctx = await getAuthContext();
  if (!ctx.isConfigured) return fail('Supabase is not configured yet.', 503);
  if (!ctx.user) return fail('Authentication required.', 401);
  const closed = await notebookClosed(ctx);
  if (closed) return { ok: false as const, response: closed };
  if (!/^[0-9a-f-]{36}$/i.test(notebookId)) return fail('Notebook not found.', 404);
  const db = createServiceRoleClient();
  if (!db) return fail('The server is not configured for uploads.', 503);
  const { data } = await db.from('notebooks').select('id').eq('id', notebookId).eq('user_id', ctx.user.id).maybeSingle();
  if (!data) return fail('Notebook not found.', 404);
  return { ok: true as const, db, userId: ctx.user.id, isAdmin: ctx.isAdmin, allSources: isNotebookTester(ctx) };
}
