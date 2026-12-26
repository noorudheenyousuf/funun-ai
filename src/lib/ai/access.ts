// Server-only: who may use AI. Admins always; readers with a paid plan; and Beta 20. Everyone else
// ("free users") reads and uses Text Search, but has no AI. (Which keys answer is planStore's job.)

import type { AuthenticatedContext } from '@/lib/auth/guards';
import { isBetaMember } from '@/lib/ai/beta';
import { getUserPlan } from '@/lib/ai/planStore';
import { isAiStopped } from '@/lib/ai/userStop';
import { isUserPremium } from '@/lib/ai/safety';

export type ReaderAccess = 'admin' | 'paid' | 'beta';

// Shown to readers; translated in lib/i18n/messages.ts, so keep them in step.
export const AI_NOT_OPEN_MESSAGE = 'AI Search is not open to everyone yet. It is coming soon.';
export const BETA_DAY_USED_MESSAGE = 'You have used your AI questions for today. Please ask again tomorrow.';
export const BETA_QUOTA_MESSAGE = 'The free AI limit has been reached for now. Please try again after a while.';

export async function getReaderAccess(ctx: AuthenticatedContext): Promise<ReaderAccess | null> {
  if (!ctx.user) return null;
  if (ctx.isAdmin) return 'admin';
  if (await isAiStopped(ctx.user.id)) return null;
  if (isUserPremium(ctx) || (await getUserPlan(ctx.user.id))) return 'paid';
  return (await isBetaMember(ctx.user.id)) ? 'beta' : null;
}

export function aiNotOpenResponse(): Response {
  return Response.json({ error: AI_NOT_OPEN_MESSAGE }, { status: 403 });
}
