import { NextResponse } from 'next/server';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';

interface UpiSubmitBody {
  planId?: string;
  upiUtr?: string;
}

const PLAN_CONFIG: Record<string, { amountInr: number; durationDays: number }> = {
  quarterly_499: { amountInr: 499, durationDays: 90 },
  yearly_1499: { amountInr: 1499, durationDays: 365 },
};

/**
 * POST /api/v1/billing/upi-submit
 * Authenticated user submits their UPI Transaction Reference (UTR) after paying via Admin's UPI QR.
 */
export async function POST(request: Request) {
  const ctx = await getAuthContext();
  if (!ctx.isConfigured) {
    return NextResponse.json({ error: 'Supabase is not configured yet.' }, { status: 503 });
  }
  if (!ctx.user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  let body: UpiSubmitBody;
  try {
    body = (await request.json()) as UpiSubmitBody;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const planId = (body.planId || '').trim();
  const plan = PLAN_CONFIG[planId];
  if (!plan) {
    return NextResponse.json({ error: 'Invalid plan selected.' }, { status: 400 });
  }

  const upiUtr = (body.upiUtr || '').trim().replace(/\s+/g, '');
  if (upiUtr.length < 8 || upiUtr.length > 32) {
    return NextResponse.json(
      { error: 'Please enter a valid UPI Transaction ID / UTR (at least 8 characters).' },
      { status: 400 }
    );
  }

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from('payment_orders')
    .insert({
      user_id: ctx.user.id,
      plan_id: planId,
      amount_inr: plan.amountInr,
      duration_days: plan.durationDays,
      upi_utr: upiUtr,
      status: 'pending',
    })
    .select('*')
    .single();

  if (error) {
    return NextResponse.json(
      { error: error.message || 'Could not submit payment request.' },
      { status: 500 }
    );
  }

  return NextResponse.json({ order: data });
}
