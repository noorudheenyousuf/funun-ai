import { NextResponse } from 'next/server';
import { getDisplaySettings } from '@/lib/admin/displaySettings';
import { getAuthContext } from '@/lib/auth/guards';
import { canBuyPlan, isPlanId } from '@/lib/ai/plans';
import { getQuestionTokens, getUserPlan } from '@/lib/ai/planStore';
import { canPay, createOrder, paymentsReady } from '@/lib/billing/razorpay';

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/** POST { plan } → a Razorpay order for that plan's price */
export async function POST(request: Request) {
  const ctx = await getAuthContext();
  if (!ctx.user) return fail('Please sign in.', 401);
  const body = (await request.json().catch(() => null)) as { plan?: unknown } | null;
  if (!isPlanId(body?.plan)) return fail('Invalid JSON request body.', 400);
  if (!canPay(ctx) || !(await paymentsReady())) return fail('Payment is not available yet.', 403);
  // A setting that cannot be read counts as paused: better no sale than one that should not happen
  const settings = await getDisplaySettings();
  if (settings.proSalesPaused || settings.tableMissing) return fail('Payment is not available yet.', 403);
  if (!canBuyPlan(body.plan, await getUserPlan(ctx.user.id), (await getQuestionTokens()).standard)) return fail('You already have this plan.', 409);

  const order = await createOrder(ctx.user.id, body.plan).catch(() => null);
  return order ? NextResponse.json(order) : fail('The payment could not be started. Please try again.', 502);
}
