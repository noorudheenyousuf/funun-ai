-- 0027: paid plans with a token balance, and a mark on AI usage that ran on the billed keys.

CREATE TABLE IF NOT EXISTS public.user_plans (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  plan text NOT NULL CHECK (plan IN ('p99', 'p149', 'p500')),
  source text NOT NULL DEFAULT 'admin' CHECK (source IN ('admin', 'payment')),
  period_start timestamptz NOT NULL DEFAULT now(),
  used_tokens bigint NOT NULL DEFAULT 0 CHECK (used_tokens >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- People may read their own plan. Only the server (service role) writes, so nobody can give
-- themselves a plan or a balance.
ALTER TABLE public.user_plans ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "user_plans_select_own_or_admin" ON public.user_plans;
CREATE POLICY "user_plans_select_own_or_admin"
  ON public.user_plans FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id OR public.is_admin(auth.uid()));

-- Takes tokens in one step, so two questions at once cannot both spend the last ones.
-- Returns what is left, or NULL when there is not enough.
CREATE OR REPLACE FUNCTION public.spend_ai_tokens(p_user uuid, p_tokens bigint, p_limit bigint)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_left bigint;
BEGIN
  -- A new 30-day period starts with a full balance
  UPDATE public.user_plans
  SET period_start = period_start + floor(extract(epoch FROM now() - period_start) / 2592000) * interval '30 days',
      used_tokens = 0
  WHERE user_id = p_user AND now() >= period_start + interval '30 days';

  UPDATE public.user_plans
  SET used_tokens = used_tokens + p_tokens, updated_at = now()
  WHERE user_id = p_user AND used_tokens + p_tokens <= p_limit
  RETURNING p_limit - used_tokens INTO v_left;

  RETURN v_left;
END;
$$;

-- Gives tokens back when a question got no answer.
CREATE OR REPLACE FUNCTION public.refund_ai_tokens(p_user uuid, p_tokens bigint)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.user_plans
  SET used_tokens = greatest(used_tokens - p_tokens, 0), updated_at = now()
  WHERE user_id = p_user;
$$;

REVOKE EXECUTE ON FUNCTION public.spend_ai_tokens(uuid, bigint, bigint) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.refund_ai_tokens(uuid, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.spend_ai_tokens(uuid, bigint, bigint) TO service_role;
GRANT EXECUTE ON FUNCTION public.refund_ai_tokens(uuid, bigint) TO service_role;

ALTER TABLE public.ai_usage ADD COLUMN IF NOT EXISTS paid boolean NOT NULL DEFAULT false;
