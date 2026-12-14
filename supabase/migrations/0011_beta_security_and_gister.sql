-- ============================================================================
-- FUNUN AI (فنون AI) — Migration 0011: Beta Invite Security & Gister Credits
-- ============================================================================

-- 1. Beta Invite Codes table (prevents unauthorized link-sharing during Beta)
CREATE TABLE IF NOT EXISTS public.beta_invites (
  code text PRIMARY KEY,
  label text NOT NULL DEFAULT '',
  max_uses integer NOT NULL DEFAULT 25 CHECK (max_uses > 0),
  used_count integer NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  is_active boolean NOT NULL DEFAULT true,
  expires_at timestamptz,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.beta_invites ENABLE ROW LEVEL SECURITY;

GRANT ALL ON public.beta_invites TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.beta_invites TO authenticated;

DROP POLICY IF EXISTS "Admins manage beta_invites" ON public.beta_invites;
CREATE POLICY "Admins manage beta_invites"
  ON public.beta_invites
  FOR ALL
  TO authenticated
  USING (public.is_admin(auth.uid()))
  WITH CHECK (public.is_admin(auth.uid()));

-- Atomic invite verification + consumption RPC
CREATE OR REPLACE FUNCTION public.consume_beta_invite(p_code text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_code text;
  v_updated integer;
BEGIN
  v_code := upper(trim(coalesce(p_code, '')));
  IF v_code = '' THEN
    RETURN false;
  END IF;

  UPDATE public.beta_invites
  SET used_count = used_count + 1
  WHERE upper(code) = v_code
    AND is_active = true
    AND (expires_at IS NULL OR expires_at > now())
    AND used_count < max_uses;

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated > 0;
END;
$$;

GRANT EXECUTE ON FUNCTION public.consume_beta_invite(text) TO anon, authenticated, service_role;

-- 2. Gister Studio Credits & Subscription Tracking
CREATE TABLE IF NOT EXISTS public.gister_credits (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  plan_tier text NOT NULL DEFAULT 'free' CHECK (plan_tier IN ('free', 'pro')),
  monthly_gister_credits integer NOT NULL DEFAULT 10 CHECK (monthly_gister_credits >= 0),
  used_gister_credits integer NOT NULL DEFAULT 0 CHECK (used_gister_credits >= 0),
  reset_at timestamptz NOT NULL DEFAULT (date_trunc('month', now()) + interval '1 month'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.gister_credits ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.gister_credits TO authenticated;
GRANT ALL ON public.gister_credits TO service_role;

DROP POLICY IF EXISTS "Users read own gister_credits" ON public.gister_credits;
CREATE POLICY "Users read own gister_credits"
  ON public.gister_credits
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() OR public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "Admins manage gister_credits" ON public.gister_credits;
CREATE POLICY "Admins manage gister_credits"
  ON public.gister_credits
  FOR ALL
  TO authenticated
  USING (public.is_admin(auth.uid()))
  WITH CHECK (public.is_admin(auth.uid()));

-- Atomic Gister credit check & increment RPC (admins bypass limits; beta testing friendly)
CREATE OR REPLACE FUNCTION public.consume_gister_credit(p_enforce_limit boolean DEFAULT true)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid;
  v_is_admin boolean;
  v_row public.gister_credits%ROWTYPE;
  v_next_reset timestamptz;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'unauthenticated');
  END IF;

  v_is_admin := public.is_admin(v_uid);
  v_next_reset := date_trunc('month', now()) + interval '1 month';

  INSERT INTO public.gister_credits (user_id, plan_tier, monthly_gister_credits, used_gister_credits, reset_at)
  VALUES (v_uid, 'free', 10, 0, v_next_reset)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO v_row FROM public.gister_credits WHERE user_id = v_uid FOR UPDATE;

  IF v_row.reset_at <= now() THEN
    UPDATE public.gister_credits
    SET used_gister_credits = 0,
        reset_at = v_next_reset,
        updated_at = now()
    WHERE user_id = v_uid
    RETURNING * INTO v_row;
  END IF;

  IF p_enforce_limit AND NOT v_is_admin AND v_row.used_gister_credits >= v_row.monthly_gister_credits THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'reason', 'monthly_limit_reached',
      'plan_tier', v_row.plan_tier,
      'monthly_gister_credits', v_row.monthly_gister_credits,
      'used_gister_credits', v_row.used_gister_credits,
      'remaining', 0,
      'reset_at', v_row.reset_at
    );
  END IF;

  UPDATE public.gister_credits
  SET used_gister_credits = used_gister_credits + 1,
      updated_at = now()
  WHERE user_id = v_uid
  RETURNING * INTO v_row;

  RETURN jsonb_build_object(
    'allowed', true,
    'plan_tier', v_row.plan_tier,
    'monthly_gister_credits', v_row.monthly_gister_credits,
    'used_gister_credits', v_row.used_gister_credits,
    'remaining', GREATEST(0, v_row.monthly_gister_credits - v_row.used_gister_credits),
    'reset_at', v_row.reset_at
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.consume_gister_credit(boolean) TO authenticated, service_role;
