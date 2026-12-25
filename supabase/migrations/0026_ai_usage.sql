-- 0026: how much AI each AI Search question used (tokens per model), for Admin > System > AI cost.
-- Holds no question text. Written by the server only, read by admins only. Safe to run more than once.

CREATE TABLE IF NOT EXISTS public.ai_usage (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  is_admin boolean NOT NULL DEFAULT false,
  -- { "<model>": { "calls": 1, "input": 900, "cached": 0, "output": 120 } }
  usage jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_usage_created ON public.ai_usage (created_at DESC);

ALTER TABLE public.ai_usage ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.ai_usage FROM anon, authenticated;
GRANT SELECT ON public.ai_usage TO authenticated;
GRANT ALL ON public.ai_usage TO service_role;

DROP POLICY IF EXISTS "ai_usage_select_admin" ON public.ai_usage;
CREATE POLICY "ai_usage_select_admin" ON public.ai_usage
  FOR SELECT TO authenticated
  USING (public.is_admin(auth.uid()));
