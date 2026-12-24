import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth/guards';
import { activatePlan, checkoutSigned, fetchOrder } from '@/lib/billing/razorpay';

const fail = (status: number) =>
  NextResponse.json(
    { error: 'Your payment could not be confirmed. If money was taken, please contact us.' },
    { status }
  );

/** POST what the Razorpay checkout returned → switches the plan on if the payment is real */
export async function POST(request: Request) {
  const ctx = await getAuthContext();
  if (!ctx.user) return NextResponse.json({ error: 'Please sign in.' }, { status: 401 });
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const orderId = String(body?.razorpay_order_id || '');
  const paymentId = String(body?.razorpay_payment_id || '');
  if (!orderId || !paymentId || !checkoutSigned(orderId, paymentId, String(body?.razorpay_signature || ''))) {
    return fail(400);
  }
  const order = await fetchOrder(orderId).catch(() => null);
  if (!order || order.notes?.user_id !== ctx.user.id) return fail(400);
  return (await activatePlan(order, paymentId)) ? NextResponse.json({ ok: true }) : fail(500);
}
