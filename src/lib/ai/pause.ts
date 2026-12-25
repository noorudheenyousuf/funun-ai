// Server-only: the emergency stop for AI. It is one row in app_settings, read fresh for every
// question, so it works at once on every server. Admins can still ask, to test a fix.

import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/supabase/admin';

export const AI_PAUSED_KEY = 'ai_paused';
/** Shown to readers; translated in lib/i18n/messages.ts, so keep both in step. */
export const AI_PAUSED_MESSAGE = 'AI answers are paused for a short while. Please try again later.';

export interface AiPause {
  /** null = could not be read */
  paused: boolean | null;
  since: string | null;
}

export async function getAiPause(): Promise<AiPause> {
  try {
    const db = createServiceRoleClient() ?? (await createServerSupabaseClient());
    const { data, error } = await db
      .from('app_settings')
      .select('value, updated_at')
      .eq('key', AI_PAUSED_KEY)
      .maybeSingle();
    if (error) return { paused: null, since: null };
    const paused = data?.value === true;
    return { paused, since: paused ? data!.updated_at : null };
  } catch {
    return { paused: null, since: null };
  }
}

/** True when this person may not use AI now. An unreadable switch counts as stopped: it guards money. */
export async function isAiPausedFor(ctx: { isAdmin: boolean }): Promise<boolean> {
  if (ctx.isAdmin) return false;
  return (await getAiPause()).paused !== false;
}

/** The refusal to send, or null when AI may be used. 403, because the app retries 5xx by itself. */
export async function aiPausedResponse(ctx: { isAdmin: boolean }): Promise<Response | null> {
  return (await isAiPausedFor(ctx)) ? Response.json({ error: AI_PAUSED_MESSAGE }, { status: 403 }) : null;
}
