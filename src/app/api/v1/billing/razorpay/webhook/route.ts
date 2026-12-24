import { NextResponse } from 'next/server';
import { activatePlan, fetchOrder, webhookSigned } from '@/lib/billing/razorpay';

/**
 * Razorpay calls this (event order.paid), so a payment counts even if the buyer closed the page.
 * No sign-in: the request is trusted only when signed with RAZORPAY_WEBHOOK_SECRET.
 */
export async function POST(request: Request) {
  const raw = await request.text();
  if (!webhookSigned(raw, request.headers.get('x-razorpay-signature') || '')) {
    return NextResponse.json({ error: 'Bad signature.' }, { status: 401 });
  }
  const event = JSON.parse(raw) as {
    event?: string;
    payload?: { order?: { entity?: { id?: string } }; payment?: { entity?: { id?: string } } };
  };
  if (event.event !== 'order.paid') return NextResponse.json({ ok: true });
  const orderId = event.payload?.order?.entity?.id;
  const paymentId = event.payload?.payment?.entity?.id;
  const order = orderId ? await fetchOrder(orderId).catch(() => null) : null;
  // A failure is answered with 500 so that Razorpay sends it again
  return order && paymentId && (await activatePlan(order, paymentId))
    ? NextResponse.json({ ok: true })
    : NextResponse.json({ error: 'Not switched on.' }, { status: 500 });
}
