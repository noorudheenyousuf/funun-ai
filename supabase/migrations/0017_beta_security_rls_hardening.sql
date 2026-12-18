-- ============================================================================
-- FUNUN AI (فنون AI) — Migration 0017: Phase 1 Beta Security & RLS Hardening
-- 1. Prevents non-admin privilege escalation on profiles.subscription_tier / expires_at.
-- 2. Restricts consume_beta_invite(text) to service_role only (prevents anon exhaustion).
-- 3. Derives premium tier directly from public.profiles inside consume_notebook_quota.
-- ============================================================================

-- 1. Harden profile privileged column protection trigger
CREATE OR REPLACE FUNCTION public.protect_profile_privileged_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND current_user NOT IN ('postgres', 'supabase_admin')
     AND NOT public.is_admin(auth.uid()) THEN
    IF NEW.is_active IS DISTINCT FROM OLD.is_active
       OR NEW.user_code IS DISTINCT FROM OLD.user_code
       OR NEW.subscription_tier IS DISTINCT FROM OLD.subscription_tier
       OR NEW.subscription_expires_at IS DISTINCT FROM OLD.subscription_expires_at
       OR NEW.email IS DISTINCT FROM OLD.email
       OR NEW.auth_provider IS DISTINCT FROM OLD.auth_provider THEN
      RAISE EXCEPTION 'Unauthorized: Privileged profile columns cannot be modified.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- 2. Restrict consume_beta_invite to service_role so anon callers cannot brute-force/exhaust invites
REVOKE EXECUTE ON FUNCTION public.consume_beta_invite(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_beta_invite(text) TO service_role;

-- 3. Harden consume_notebook_quota to derive premium status server-side from public.profiles
CREATE OR REPLACE FUNCTION public.consume_notebook_quota(
  p_is_deep_model boolean DEFAULT false,
  p_is_premium boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid uuid;
  v_is_admin boolean;
  v_verified_premium boolean;
  v_month_key text;
  v_total_limit integer;
  v_deep_limit integer;
  v_row public.notebook_monthly_usage%ROWTYPE;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('allowed', false, 'reason', 'unauthenticated');
  END IF;

  v_is_admin := public.is_admin(v_uid);
  v_month_key := to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM');

  IF v_is_admin THEN
    RETURN jsonb_build_object(
      'allowed', true,
      'is_admin', true,
      'month_key', v_month_key,
      'total_limit', 999999,
      'deep_limit', 999999
    );
  END IF;

  SELECT (
    p.subscription_tier = 'premium'
    AND (p.subscription_expires_at IS NULL OR p.subscription_expires_at > now())
  )
  INTO v_verified_premium
  FROM public.profiles p
  WHERE p.id = v_uid;

  v_verified_premium := COALESCE(v_verified_premium, false);

  IF v_verified_premium THEN
    v_total_limit := 40;
    v_deep_limit := 20;
  ELSE
    v_total_limit := 8;
    v_deep_limit := 0;
  END IF;

  INSERT INTO public.notebook_monthly_usage (user_id, month_key, total_count, deep_count)
  VALUES (v_uid, v_month_key, 0, 0)
  ON CONFLICT (user_id, month_key) DO NOTHING;

  SELECT * INTO v_row
  FROM public.notebook_monthly_usage
  WHERE user_id = v_uid AND month_key = v_month_key
  FOR UPDATE;

  IF p_is_deep_model AND NOT v_verified_premium THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'reason', 'premium_required',
      'total_count', v_row.total_count,
      'total_limit', v_total_limit,
      'deep_count', v_row.deep_count,
      'deep_limit', v_deep_limit
    );
  END IF;

  IF p_is_deep_model AND v_row.deep_count >= v_deep_limit THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'reason', 'deep_quota_exceeded',
      'total_count', v_row.total_count,
      'total_limit', v_total_limit,
      'deep_count', v_row.deep_count,
      'deep_limit', v_deep_limit
    );
  END IF;

  IF v_row.total_count >= v_total_limit THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'reason', 'monthly_quota_exceeded',
      'total_count', v_row.total_count,
      'total_limit', v_total_limit,
      'deep_count', v_row.deep_count,
      'deep_limit', v_deep_limit
    );
  END IF;

  UPDATE public.notebook_monthly_usage
  SET total_count = total_count + 1,
      deep_count = deep_count + CASE WHEN p_is_deep_model THEN 1 ELSE 0 END,
      updated_at = now()
  WHERE user_id = v_uid AND month_key = v_month_key
  RETURNING * INTO v_row;

  RETURN jsonb_build_object(
    'allowed', true,
    'month_key', v_month_key,
    'total_count', v_row.total_count,
    'total_limit', v_total_limit,
    'deep_count', v_row.deep_count,
    'deep_limit', v_deep_limit,
    'remaining_total', GREATEST(0, v_total_limit - v_row.total_count),
    'remaining_deep', GREATEST(0, v_deep_limit - v_row.deep_count)
  );
END;
$$;
