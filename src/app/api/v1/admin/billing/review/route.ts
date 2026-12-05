import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth/guards';
import { createServiceRoleClient } from '@/lib/supabase/admin';

interface ReviewBody {
  orderId?: string;
  decision?: 'approved' | 'rejected';
  adminNote?: string;
}

/**
 * POST /api/v1/admin/billing/review
 * Admin-only endpoint to approve or reject a user's UPI Premium payment request.
 * Approving immediately activates profiles.subscription_tier = 'premium' for the plan duration.
 */
export async function POST(request: Request) {
  const ctx = await getAuthContext();
  if (!ctx.isConfigured) {
    return NextResponse.json({ error: 'Supabase is not configured yet.' }, { status: 503 });
  }
  if (!ctx.user || !ctx.isAdmin) {
    return NextResponse.json({ error: 'Admin privileges required.' }, { status: 403 });
  }

  let body: ReviewBody;
  try {
    body = (await request.json()) as ReviewBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const orderId = (body.orderId || '').trim();
  const decision = body.decision;
  if (!orderId || (decision !== 'approved' && decision !== 'rejected')) {
    return NextResponse.json({ error: 'Invalid orderId or decision.' }, { status: 400 });
  }

  const adminSb = createServiceRoleClient();
  if (!adminSb) {
    return NextResponse.json(
      { error: 'SUPABASE_SERVICE_ROLE_KEY is not configured.' },
      { status: 503 }
    );
  }
  const { data: order, error: fetchErr } = await adminSb
    .from('payment_orders')
    .select('*')
    .eq('id', orderId)
    .maybeSingle();

  if (fetchErr || !order) {
    return NextResponse.json({ error: 'Payment order not found.' }, { status: 404 });
  }

  const nowIso = new Date().toISOString();
  const { error: updateOrderErr } = await adminSb
    .from('payment_orders')
    .update({
      status: decision,
      admin_note: (body.adminNote || '').trim(),
      reviewed_by: ctx.user.id,
      reviewed_at: nowIso,
    })
    .eq('id', orderId);

  if (updateOrderErr) {
    return NextResponse.json({ error: updateOrderErr.message }, { status: 500 });
  }

  if (decision === 'approved') {
    const durationDays = Number(order.duration_days) || 90;
    const expiresAt = new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000).toISOString();

    const { error: profileErr } = await adminSb
      .from('profiles')
      .update({
        subscription_tier: 'premium',
        subscription_expires_at: expiresAt,
      })
      .eq('id', order.user_id);

    if (profileErr) {
      return NextResponse.json({ error: profileErr.message }, { status: 500 });
    }
  }

  return NextResponse.json({ ok: true, orderId, decision });
}
