-- ============================================================================
-- FUNUN AI (فنون AI) — Migration 0009: Groq Provider + Claude Premium UPI Billing
-- ============================================================================

-- 1. Allow 'groq' in conversations.selected_provider and messages.provider
ALTER TABLE public.conversations
  DROP CONSTRAINT IF EXISTS conversations_selected_provider_check;

ALTER TABLE public.conversations
  ADD CONSTRAINT conversations_selected_provider_check
  CHECK (selected_provider IN ('gemini', 'openai', 'anthropic', 'groq'));

ALTER TABLE public.messages
  DROP CONSTRAINT IF EXISTS messages_provider_check;

ALTER TABLE public.messages
  ADD CONSTRAINT messages_provider_check
  CHECK (provider IN ('gemini', 'openai', 'anthropic', 'groq'));

-- 2. Add subscription_tier & expiry to public.profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS subscription_tier text NOT NULL DEFAULT 'free'
    CHECK (subscription_tier IN ('free', 'premium')),
  ADD COLUMN IF NOT EXISTS subscription_expires_at timestamptz;

-- 3. Create payment_orders table for direct UPI QR verification & Admin approval
CREATE TABLE IF NOT EXISTS public.payment_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  plan_id text NOT NULL CHECK (plan_id IN ('quarterly_499', 'yearly_1499')),
  amount_inr integer NOT NULL CHECK (amount_inr > 0),
  duration_days integer NOT NULL DEFAULT 90,
  upi_utr text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  admin_note text DEFAULT '',
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payment_orders_user_created
  ON public.payment_orders (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_payment_orders_status_created
  ON public.payment_orders (status, created_at DESC);

-- 4. Enable RLS & explicit grants
ALTER TABLE public.payment_orders ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT ON public.payment_orders TO authenticated;
GRANT ALL ON public.payment_orders TO service_role;

DROP POLICY IF EXISTS "Users read own payment_orders" ON public.payment_orders;
CREATE POLICY "Users read own payment_orders"
  ON public.payment_orders
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() OR public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Users create own pending payment_orders" ON public.payment_orders;
CREATE POLICY "Users create own pending payment_orders"
  ON public.payment_orders
  FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid() AND status = 'pending');

DROP POLICY IF EXISTS "Admins manage payment_orders" ON public.payment_orders;
CREATE POLICY "Admins manage payment_orders"
  ON public.payment_orders
  FOR UPDATE
  TO authenticated
  USING (public.is_admin(auth.uid()))
  WITH CHECK (public.is_admin(auth.uid()));
