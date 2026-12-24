// Server-only: who sees the Pro and Notebook entries while they are being built.

import { canUseNotebook } from '@/lib/notebooks/access';
import { isPaymentTester } from '@/lib/billing/testers';
import { getUserPlan } from '@/lib/ai/planStore';
import { getDisplaySettings } from '@/lib/admin/displaySettings';
import type { AuthenticatedContext } from '@/lib/auth/guards';

/**
 * Admins and test accounts see both. Someone the admin gave a plan sees Pro.
 * The switch on Display settings shows both to everyone.
 */
export async function getExtrasVisibility(ctx: Pick<AuthenticatedContext, 'user' | 'isAdmin'>) {
  if (ctx.isAdmin) return { pro: true, notebook: true };
  const { showProAndNotebook } = await getDisplaySettings();
  if (showProAndNotebook) return { pro: true, notebook: true };
  return {
    pro: isPaymentTester(ctx) || Boolean(ctx.user && (await getUserPlan(ctx.user.id))),
    notebook: canUseNotebook(ctx),
  };
}
