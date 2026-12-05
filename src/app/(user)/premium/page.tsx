import { requireAuthenticatedUser } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { isProviderConfigured } from '@/lib/ai/providers';
import {
  PremiumCheckoutView,
  type PaymentOrderItem,
} from '@/components/billing/PremiumCheckoutView';

export default async function PremiumPage() {
  const ctx = await requireAuthenticatedUser();
  let orders: PaymentOrderItem[] = [];

  if (ctx.isConfigured && ctx.user) {
    const supabase = await createServerSupabaseClient();
    const { data } = await supabase
      .from('payment_orders')
      .select('id, plan_id, amount_inr, duration_days, upi_utr, status, created_at')
      .eq('user_id', ctx.user.id)
      .order('created_at', { ascending: false })
      .limit(10);
    if (Array.isArray(data)) {
      orders = data as PaymentOrderItem[];
    }
  }

  const tier = ctx.profile?.subscription_tier || 'free';
  const expiresAt = ctx.profile?.subscription_expires_at || null;
  const isPremium =
    tier === 'premium' && (!expiresAt || new Date(expiresAt).getTime() > Date.now());
  const claudeConfigured = isProviderConfigured('anthropic');

  return (
    <PremiumCheckoutView
      isPremium={isPremium}
      isAdmin={ctx.isAdmin}
      claudeConfigured={claudeConfigured}
      expiresAt={expiresAt}
      initialOrders={orders}
    />
  );
}
