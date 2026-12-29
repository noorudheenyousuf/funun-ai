-- 0033: table permissions that were missing. Without them the server cannot read or write
-- user_plans (403, 42501), so nobody with a paid plan was recognised. Run after 0027 and 0031.
-- Safe to run more than once.

GRANT SELECT ON public.user_plans TO authenticated;
GRANT ALL ON public.user_plans TO service_role;

-- 0031 gave book_opens no grant; npm run backup and restore use the service role
GRANT ALL ON public.book_opens TO service_role;

NOTIFY pgrst, 'reload schema';
