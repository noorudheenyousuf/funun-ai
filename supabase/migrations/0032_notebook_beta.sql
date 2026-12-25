-- ============================================================================
-- FUNUN AI (فنون AI) — Migration 0032: opening FUNOON NOTEBOOK to beta readers
-- Run after 0024. Until it is run, the notebook stays admin-only.
-- ============================================================================

-- 1. Who may use the notebook: "admins" | "testers" | "everyone"
INSERT INTO public.app_settings (key, value)
VALUES ('notebook_access', '"admins"'::jsonb)
ON CONFLICT (key) DO NOTHING;

-- Chosen testers. Kept out of app_settings because that table is publicly readable.
CREATE TABLE IF NOT EXISTS public.notebook_testers (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2. One row per file a reader added. It stays when the file is deleted, so adding and deleting
--    again cannot use up the shared daily AI quota.
CREATE TABLE IF NOT EXISTS public.notebook_upload_usage (
  upload_id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_notebook_upload_usage_created ON public.notebook_upload_usage (created_at);

-- Server only: RLS is on and there are no policies.
ALTER TABLE public.notebook_testers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notebook_upload_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.notebook_testers, public.notebook_upload_usage FROM anon, authenticated;
GRANT ALL ON public.notebook_testers, public.notebook_upload_usage TO service_role;

-- 3. Free readers: 20 notebook questions a month (was 8). Otherwise the same as in 0017.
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
    v_total_limit := 20;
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

NOTIFY pgrst, 'reload schema';
