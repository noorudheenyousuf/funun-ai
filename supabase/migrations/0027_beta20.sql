-- 0027: Beta 20. The people who may use AI for free on the separate beta key, and their daily count.
-- Everything here is written by the server only (service role). Safe to run more than once.

CREATE TABLE IF NOT EXISTS public.beta_members (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  added_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- One row per person and day. The day is the Pacific date, because Google resets its free quota then.
CREATE TABLE IF NOT EXISTS public.beta_usage (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  day date NOT NULL,
  questions integer NOT NULL DEFAULT 0 CHECK (questions >= 0),
  PRIMARY KEY (user_id, day)
);

ALTER TABLE public.beta_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.beta_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.beta_members, public.beta_usage FROM anon, authenticated;
GRANT ALL ON public.beta_members, public.beta_usage TO service_role;

-- Never more than 20 members, even when two admins add someone at the same moment
CREATE OR REPLACE FUNCTION public.limit_beta_members()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('beta_members'));
  IF (SELECT count(*) FROM public.beta_members) >= 20 THEN
    RAISE EXCEPTION 'beta_full';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_limit_beta_members ON public.beta_members;
CREATE TRIGGER trg_limit_beta_members
  BEFORE INSERT ON public.beta_members
  FOR EACH ROW
  EXECUTE FUNCTION public.limit_beta_members();

-- Counts one question; false when the person has already asked p_limit questions that day
CREATE OR REPLACE FUNCTION public.consume_beta_question(p_user uuid, p_day date, p_limit integer)
RETURNS boolean
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.beta_usage AS u (user_id, day, questions)
  VALUES (p_user, p_day, 1)
  ON CONFLICT (user_id, day) DO UPDATE SET questions = u.questions + 1
  WHERE u.questions < p_limit;
  RETURN FOUND;
END;
$$;

-- Gives the question back when no answer could be written
CREATE OR REPLACE FUNCTION public.refund_beta_question(p_user uuid, p_day date)
RETURNS void
LANGUAGE sql
SET search_path = public
AS $$
  UPDATE public.beta_usage SET questions = questions - 1
  WHERE user_id = p_user AND day = p_day AND questions > 0;
$$;

REVOKE EXECUTE ON FUNCTION public.consume_beta_question(uuid, date, integer) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.refund_beta_question(uuid, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_beta_question(uuid, date, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.refund_beta_question(uuid, date) TO service_role;

-- Fix for 0017: inside a SECURITY DEFINER function current_user is the function's owner, so its
-- check was always skipped and people could change their own plan. Ask who sent the request instead.
CREATE OR REPLACE FUNCTION public.protect_profile_privileged_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF COALESCE(auth.role(), '') IN ('anon', 'authenticated')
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
