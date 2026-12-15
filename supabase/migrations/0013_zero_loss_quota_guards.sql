-- ============================================================================
-- FUNUN AI (فنون AI) — Migration 0013: Zero-Loss Monthly Notebook Quota Guards
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.notebook_monthly_usage (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  month_key text NOT NULL, -- e.g. '2026-12'
  total_count integer NOT NULL DEFAULT 0 CHECK (total_count >= 0),
  deep_count integer NOT NULL DEFAULT 0 CHECK (deep_count >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, month_key)
);

ALTER TABLE public.notebook_monthly_usage ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.notebook_monthly_usage TO authenticated;
GRANT ALL ON public.notebook_monthly_usage TO service_role;

DROP POLICY IF EXISTS "Users read own notebook_monthly_usage" ON public.notebook_monthly_usage;
CREATE POLICY "Users read own notebook_monthly_usage"
  ON public.notebook_monthly_usage
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() OR public.is_admin(auth.uid()));

-- Atomic monthly quota enforcement RPC (Free: 8 total / 0 deep; ₹200 Premium: 40 total / 20 deep; Admin: unlimited)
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

  IF p_is_premium THEN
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

  IF p_is_deep_model AND NOT p_is_premium THEN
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

GRANT EXECUTE ON FUNCTION public.consume_notebook_quota(boolean, boolean) TO authenticated, service_role;
