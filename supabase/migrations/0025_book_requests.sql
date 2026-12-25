-- 0025: books readers ask for from Profile > Request a book, reviewed in Admin > Feedback.
-- Safe to run more than once.

CREATE TABLE IF NOT EXISTS public.book_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 300),
  author text CHECK (author IS NULL OR char_length(author) <= 200),
  note text CHECK (note IS NULL OR char_length(note) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_book_requests_created ON public.book_requests (created_at DESC);

ALTER TABLE public.book_requests ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT ON public.book_requests TO authenticated;
GRANT ALL ON public.book_requests TO service_role;

DROP POLICY IF EXISTS "book_requests_insert_own" ON public.book_requests;
CREATE POLICY "book_requests_insert_own" ON public.book_requests
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND public.is_active_user(auth.uid())
    AND reviewed_at IS NULL
    AND reviewed_by IS NULL
  );

DROP POLICY IF EXISTS "book_requests_select_own_or_admin" ON public.book_requests;
CREATE POLICY "book_requests_select_own_or_admin" ON public.book_requests
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin(auth.uid()));
