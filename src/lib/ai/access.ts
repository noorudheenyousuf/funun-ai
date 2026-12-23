// Server-only: who may use AI. Admins always; Beta 20 on the free beta key; paying readers on the
// readers' key. Everyone else ("free users") reads and uses Text Search, but has no AI.

import type { AuthenticatedContext } from '@/lib/auth/guards';
import { isBetaMember } from '@/lib/ai/beta';
import { aiPausedResponse } from '@/lib/ai/pause';
import { isUserPremium } from '@/lib/ai/safety';

export type AiAccess = 'admin' | 'paid' | 'beta';

// Shown to readers; translated in lib/i18n/messages.ts, so keep them in step.
export const AI_NOT_OPEN_MESSAGE = 'AI Search is not open to everyone yet. It is coming soon.';
export const BETA_DAY_USED_MESSAGE = 'You have used your AI questions for today. Please ask again tomorrow.';
export const BETA_QUOTA_MESSAGE = 'The free AI limit has been reached for now. Please try again after a while.';

export async function getAiAccess(ctx: AuthenticatedContext): Promise<AiAccess | null> {
  if (!ctx.user) return null;
  if (ctx.isAdmin) return 'admin';
  if (isUserPremium(ctx)) return 'paid';
  return (await isBetaMember(ctx.user.id)) ? 'beta' : null;
}

export function aiNotOpenResponse(): Response {
  return Response.json({ error: AI_NOT_OPEN_MESSAGE }, { status: 403 });
}

/** For the notebook routes, which are not part of the beta: the refusal to send, or null. */
export async function notebookAiRefusal(ctx: AuthenticatedContext): Promise<Response | null> {
  const paused = await aiPausedResponse(ctx);
  if (paused) return paused;
  return ctx.isAdmin || isUserPremium(ctx) ? null : aiNotOpenResponse();
}
