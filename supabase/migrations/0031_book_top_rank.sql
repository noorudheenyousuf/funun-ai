-- 0031: the admin's Top 10 per discipline, and how often readers open each book. Safe to run again.

ALTER TABLE public.books ADD COLUMN IF NOT EXISTS top_rank smallint CHECK (top_rank BETWEEN 1 AND 10);

-- A book moved to another discipline leaves the old Top 10
CREATE OR REPLACE FUNCTION public.clear_top_rank_on_move()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.category_id IS DISTINCT FROM OLD.category_id THEN
    NEW.top_rank := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_clear_top_rank_on_move ON public.books;
CREATE TRIGGER trg_clear_top_rank_on_move
  BEFORE UPDATE OF category_id ON public.books
  FOR EACH ROW
  EXECUTE FUNCTION public.clear_top_rank_on_move();

-- Put a book at a place in its discipline's Top 10 (NULL removes it) and renumber the rest
CREATE OR REPLACE FUNCTION public.set_book_top_rank(p_book uuid, p_rank integer)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  cat uuid;
  ids uuid[];
  pos integer;
BEGIN
  IF NOT public.is_admin(auth.uid()) THEN
    RAISE EXCEPTION 'admin_only';
  END IF;
  SELECT category_id INTO cat FROM public.books WHERE id = p_book;
  IF cat IS NULL THEN
    RAISE EXCEPTION 'book_not_found';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('top_rank:' || cat::text));

  SELECT COALESCE(array_agg(id ORDER BY top_rank, title_ar, id), '{}') INTO ids
  FROM public.books WHERE category_id = cat AND top_rank IS NOT NULL AND id <> p_book;

  IF p_rank IS NOT NULL THEN
    pos := LEAST(GREATEST(p_rank, 1), cardinality(ids) + 1, 10);
    ids := ids[1:pos - 1] || p_book || ids[pos:];
  END IF;

  UPDATE public.books SET top_rank = NULL
  WHERE category_id = cat AND top_rank IS NOT NULL AND NOT (id = ANY (ids[1:10]));
  UPDATE public.books b SET top_rank = t.n
  FROM unnest(ids[1:10]) WITH ORDINALITY AS t(id, n)
  WHERE b.id = t.id AND b.top_rank IS DISTINCT FROM t.n;
END;
$$;

REVOKE ALL ON FUNCTION public.set_book_top_rank(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_book_top_rank(uuid, integer) TO authenticated;

-- One row per reader, book and day, so opening a book again the same day counts once
CREATE TABLE IF NOT EXISTS public.book_opens (
  book_id uuid NOT NULL REFERENCES public.books(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  day date NOT NULL DEFAULT current_date,
  PRIMARY KEY (book_id, user_id, day)
);
-- No policies on purpose: only the two functions below touch it
ALTER TABLE public.book_opens ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.record_book_open(p_slug text)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  INSERT INTO public.book_opens (book_id, user_id)
  SELECT b.id, auth.uid() FROM public.books b
  WHERE b.slug = p_slug AND b.publication_status = 'published'
    AND auth.uid() IS NOT NULL AND NOT public.is_admin(auth.uid())
  ON CONFLICT DO NOTHING;
$$;

REVOKE ALL ON FUNCTION public.record_book_open(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_book_open(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.book_open_counts()
RETURNS TABLE (book_id uuid, opens bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT o.book_id, count(*) FROM public.book_opens o GROUP BY o.book_id;
$$;

REVOKE ALL ON FUNCTION public.book_open_counts() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.book_open_counts() TO service_role;
