-- 0030: at most 100 accounts (app_settings key max_users), and the first 20 readers join Beta 20 by
-- themselves. Needs 0029. Safe to run again.

-- The 101st sign-up fails, for Google and email alike
CREATE OR REPLACE FUNCTION public.limit_accounts()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  cap integer;
BEGIN
  -- An existing account signing in again (or a restore) is not a new one
  IF EXISTS (SELECT 1 FROM public.profiles WHERE id = NEW.id) THEN
    RETURN NEW;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('max_users'));
  SELECT CASE WHEN jsonb_typeof(value) = 'number' THEN (value #>> '{}')::integer END
    INTO cap FROM public.app_settings WHERE key = 'max_users';
  IF (SELECT count(*) FROM public.profiles) >= COALESCE(cap, 100) THEN
    RAISE EXCEPTION 'signups_full';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_limit_accounts ON public.profiles;
CREATE TRIGGER trg_limit_accounts
  BEFORE INSERT ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.limit_accounts();

-- A new reader takes a free Beta 20 seat, if there is one
CREATE OR REPLACE FUNCTION public.join_beta_on_signup()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  BEGIN
    INSERT INTO public.beta_members (user_id) VALUES (NEW.id) ON CONFLICT (user_id) DO NOTHING;
  EXCEPTION WHEN OTHERS THEN
    -- All 20 seats are taken (or the table is in trouble): the sign-up itself must still work
    NULL;
  END;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_join_beta_on_signup ON public.profiles;
CREATE TRIGGER trg_join_beta_on_signup
  AFTER INSERT ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.join_beta_on_signup();

-- Readers who signed up before this, oldest first, into the seats still free
INSERT INTO public.beta_members (user_id)
SELECT p.id
FROM public.profiles p
WHERE p.is_active
  AND NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = p.id AND r.role::text ILIKE 'admin')
  AND NOT EXISTS (SELECT 1 FROM public.beta_members b WHERE b.user_id = p.id)
ORDER BY p.created_at
LIMIT GREATEST(0, 20 - (SELECT count(*) FROM public.beta_members));
