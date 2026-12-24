// Server-only: Razorpay one-time payments for the plans. No automatic monthly charge.
// The order is always read back from Razorpay, so the browser cannot choose the plan or the price.

import { createHmac, timingSafeEqual } from 'node:crypto';
import { createServiceRoleClient } from '@/lib/supabase/admin';
import { paidGeminiKey } from '@/lib/ai/tier';
import { PLANS, isPlanId, type PlanId } from '@/lib/ai/plans';
import type { AuthenticatedContext } from '@/lib/auth/guards';

const API = 'https://api.razorpay.com/v1';

const keyId = () => process.env.RAZORPAY_KEY_ID?.trim() || '';
const keySecret = () => process.env.RAZORPAY_KEY_SECRET?.trim() || '';

export const isTestKey = () => keyId().startsWith('rzp_test_');

/**
 * May this person buy? Test keys take play money but switch on a real plan, so with them
 * only admins and PAYMENT_TESTER_EMAILS may pay. Without the billed AI key a plan gives nothing.
 */
export function canPay(ctx: Pick<AuthenticatedContext, 'user' | 'isAdmin'>): boolean {
  if (!ctx.user || !keyId() || !keySecret() || !paidGeminiKey()) return false;
  if (!isTestKey() || ctx.isAdmin) return true;
  const email = ctx.user.email.trim().toLowerCase();
  return (process.env.PAYMENT_TESTER_EMAILS || '')
    .split(',')
    .some((e) => e.trim().toLowerCase() === email && email !== '');
}

interface Order {
  id: string;
  amount: number;
  status: string;
  notes?: { user_id?: string; plan?: string };
}

async function razorpay(path: string, body?: unknown): Promise<Order | null> {
  const res = await fetch(`${API}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: `Basic ${Buffer.from(`${keyId()}:${keySecret()}`).toString('base64')}`,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    console.error('[Razorpay]', path.split('/')[1], res.status);
    return null;
  }
  return (await res.json()) as Order;
}

/** True once migration 0028 is in place; nothing is sold before that. */
export async function paymentsReady(): Promise<boolean> {
  const db = createServiceRoleClient();
  if (!db) return false;
  const { error } = await db.from('razorpay_payments').select('payment_id').limit(1);
  return !error;
}

export async function createOrder(userId: string, plan: PlanId) {
  const rupees = PLANS.find((p) => p.id === plan)!.rupees;
  const order = await razorpay('/orders', {
    amount: rupees * 100,
    currency: 'INR',
    receipt: `${plan}-${Date.now()}`,
    notes: { user_id: userId, plan },
  });
  return order ? { orderId: order.id, amount: order.amount, keyId: keyId() } : null;
}

export const fetchOrder = (orderId: string) => razorpay(`/orders/${encodeURIComponent(orderId)}`);

function sameSignature(data: string, secret: string, given: string): boolean {
  const expected = Buffer.from(createHmac('sha256', secret).update(data).digest('hex'));
  const got = Buffer.from(given);
  return secret !== '' && expected.length === got.length && timingSafeEqual(expected, got);
}

export const checkoutSigned = (orderId: string, paymentId: string, signature: string) =>
  sameSignature(`${orderId}|${paymentId}`, keySecret(), signature);

export const webhookSigned = (rawBody: string, signature: string) =>
  sameSignature(rawBody, process.env.RAZORPAY_WEBHOOK_SECRET?.trim() || '', signature);

/**
 * Switches the plan on for a paid order, once. Safe to call again for the same payment
 * (the browser and the webhook both report it).
 */
export async function activatePlan(order: Order, paymentId: string): Promise<boolean> {
  const db = createServiceRoleClient();
  const userId = order.notes?.user_id;
  const plan = order.notes?.plan;
  if (!db || !userId || !isPlanId(plan) || order.status !== 'paid') return false;
  const rupees = PLANS.find((p) => p.id === plan)!.rupees;
  if (order.amount !== rupees * 100) return false;

  const { error: recordError } = await db.from('razorpay_payments').insert({
    payment_id: paymentId,
    order_id: order.id,
    user_id: userId,
    plan,
    amount_inr: rupees,
    test: isTestKey(),
  });
  // 23505 = this payment or order is already recorded, so the plan was already switched on
  if (recordError) return recordError.code === '23505';

  const now = new Date().toISOString();
  const { error } = await db
    .from('user_plans')
    .upsert(
      { user_id: userId, plan, source: 'payment', period_start: now, used_tokens: 0, updated_at: now },
      { onConflict: 'user_id' }
    );
  if (error) {
    console.error('[Razorpay] plan not switched on:', error.message);
    // Forget the record so that a retry can switch it on
    await db.from('razorpay_payments').delete().eq('payment_id', paymentId);
    return false;
  }
  return true;
}
