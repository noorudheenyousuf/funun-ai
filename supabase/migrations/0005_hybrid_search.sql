-- ============================================================================
-- FUNUN AI (فنون AI) — Migration 0005: Hybrid Search (FTS + pgvector RRF),
-- Catalog Search & Per-User Rate Limiting
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_books_title_norm_trgm
  ON public.books USING gin (public.normalize_arabic_text(title_ar) gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_authors_name_norm_trgm
  ON public.authors USING gin (public.normalize_arabic_text(name_ar) gin_trgm_ops);

CREATE OR REPLACE FUNCTION public.hybrid_search(
  p_query text,
  p_query_embedding vector(768) DEFAULT NULL,
  p_mode text DEFAULT 'hybrid',
  p_match_diacritics boolean DEFAULT false,
  p_category_ids uuid[] DEFAULT NULL,
  p_author_ids uuid[] DEFAULT NULL,
  p_madhhabs text[] DEFAULT NULL,
  p_book_ids uuid[] DEFAULT NULL,
  p_volume_number integer DEFAULT NULL,
  p_printed_page_from integer DEFAULT NULL,
  p_printed_page_to integer DEFAULT NULL,
  p_embedding_model text DEFAULT 'gemini-embedding-001',
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0,
  p_candidates integer DEFAULT 200,
  p_rrf_k integer DEFAULT 60
)
RETURNS TABLE (
  text_block_id uuid,
  book_id uuid,
  book_slug text,
  book_title_ar text,
  author_name_ar text,
  edition_name_ar text,
  volume_number integer,
  volume_label text,
  page_number integer,
  printed_page_number integer,
  section_title_ar text,
  original_text text,
  keyword_rank integer,
  semantic_rank integer,
  semantic_distance double precision,
  score double precision
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, extensions
AS $$
WITH params AS (
  SELECT CASE
    WHEN p_mode = 'phrase'
      THEN phraseto_tsquery('simple', public.normalize_arabic_text(p_query))
    ELSE websearch_to_tsquery('simple', public.normalize_arabic_text(p_query))
  END AS tsq
),
scope AS (
  SELECT b.id
  FROM public.books b
  WHERE b.publication_status = 'published'
    AND (p_book_ids IS NULL OR b.id = ANY (p_book_ids))
    AND (p_madhhabs IS NULL OR b.madhhab = ANY (p_madhhabs))
    AND (
      p_category_ids IS NULL
      OR b.category_id = ANY (p_category_ids)
      OR b.category_id IN (SELECT c.id FROM public.categories c WHERE c.parent_id = ANY (p_category_ids))
    )
    AND (
      p_author_ids IS NULL
      OR EXISTS (
        SELECT 1 FROM public.book_authors ba
        WHERE ba.book_id = b.id AND ba.author_id = ANY (p_author_ids)
      )
    )
),
kw_raw AS (
  SELECT tb.id, ts_rank_cd(tb.search_vector, params.tsq) AS r
  FROM public.text_blocks tb
  JOIN public.pages pg ON pg.id = tb.page_id
  CROSS JOIN params
  WHERE p_mode IN ('keyword', 'phrase', 'hybrid')
    AND tb.book_id IN (SELECT id FROM scope)
    AND tb.search_vector @@ params.tsq
    AND (NOT p_match_diacritics OR strpos(tb.original_text, p_query) > 0)
    AND (p_volume_number IS NULL OR tb.volume_number = p_volume_number)
    AND (p_printed_page_from IS NULL OR pg.printed_page_number >= p_printed_page_from)
    AND (p_printed_page_to IS NULL OR pg.printed_page_number <= p_printed_page_to)
  ORDER BY r DESC
  LIMIT p_candidates
),
kw AS (
  SELECT id, (row_number() OVER (ORDER BY r DESC))::int AS rnk FROM kw_raw
),
sem_raw AS (
  SELECT e.text_block_id AS id, (e.embedding <=> p_query_embedding) AS dist
  FROM public.embeddings e
  JOIN public.text_blocks tb ON tb.id = e.text_block_id
  JOIN public.pages pg ON pg.id = tb.page_id
  WHERE p_mode IN ('semantic', 'hybrid')
    AND p_query_embedding IS NOT NULL
    AND e.model_name = p_embedding_model
    AND e.book_id IN (SELECT id FROM scope)
    AND (p_volume_number IS NULL OR tb.volume_number = p_volume_number)
    AND (p_printed_page_from IS NULL OR pg.printed_page_number >= p_printed_page_from)
    AND (p_printed_page_to IS NULL OR pg.printed_page_number <= p_printed_page_to)
  ORDER BY e.embedding <=> p_query_embedding
  LIMIT p_candidates
),
sem AS (
  SELECT id, dist, (row_number() OVER (ORDER BY dist))::int AS rnk FROM sem_raw
),
fused AS (
  SELECT
    COALESCE(kw.id, sem.id) AS id,
    kw.rnk AS keyword_rank,
    sem.rnk AS semantic_rank,
    sem.dist,
    COALESCE(1.0 / (p_rrf_k + kw.rnk), 0) + COALESCE(1.0 / (p_rrf_k + sem.rnk), 0) AS score
  FROM kw
  FULL OUTER JOIN sem ON sem.id = kw.id
)
SELECT
  f.id,
  b.id,
  b.slug,
  b.title_ar,
  (
    SELECT a.name_ar
    FROM public.book_authors ba
    JOIN public.authors a ON a.id = ba.author_id
    WHERE ba.book_id = b.id
    ORDER BY (ba.contribution_role <> 'author'), ba.author_order
    LIMIT 1
  ),
  ed.edition_name_ar,
  tb.volume_number,
  v.volume_label,
  tb.page_number,
  pg.printed_page_number,
  s.title_ar,
  tb.original_text,
  f.keyword_rank,
  f.semantic_rank,
  f.dist,
  f.score::double precision
FROM fused f
JOIN public.text_blocks tb ON tb.id = f.id
JOIN public.books b ON b.id = tb.book_id
JOIN public.pages pg ON pg.id = tb.page_id
JOIN public.volumes v ON v.id = tb.volume_id
JOIN public.book_editions ed ON ed.id = tb.edition_id
LEFT JOIN public.book_sections s ON s.id = tb.section_id
ORDER BY f.score DESC, f.keyword_rank NULLS LAST
LIMIT LEAST(p_limit, 100)
OFFSET p_offset;
$$;

REVOKE ALL ON FUNCTION public.hybrid_search(
  text, vector, text, boolean, uuid[], uuid[], text[], uuid[],
  integer, integer, integer, text, integer, integer, integer, integer
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.hybrid_search(
  text, vector, text, boolean, uuid[], uuid[], text[], uuid[],
  integer, integer, integer, text, integer, integer, integer, integer
) TO authenticated;

CREATE OR REPLACE FUNCTION public.search_catalog(p_query text, p_limit integer DEFAULT 20)
RETURNS TABLE (
  kind text,
  id uuid,
  slug text,
  name_ar text,
  name_en text,
  similarity real
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, extensions
AS $$
  WITH q AS (SELECT public.normalize_arabic_text(p_query) AS nq)
  SELECT * FROM (
    SELECT
      'book'::text,
      b.id,
      b.slug,
      b.title_ar,
      b.title_en,
      similarity(public.normalize_arabic_text(b.title_ar), q.nq)
    FROM public.books b, q
    WHERE public.normalize_arabic_text(b.title_ar) ILIKE '%' || q.nq || '%'
    UNION ALL
    SELECT
      'author'::text,
      a.id,
      ''::text,
      a.name_ar,
      a.name_en,
      similarity(public.normalize_arabic_text(a.name_ar), q.nq)
    FROM public.authors a, q
    WHERE public.normalize_arabic_text(a.name_ar) ILIKE '%' || q.nq || '%'
  ) r
  ORDER BY 6 DESC
  LIMIT LEAST(p_limit, 50);
$$;

GRANT EXECUTE ON FUNCTION public.search_catalog(text, integer) TO authenticated;

CREATE TABLE IF NOT EXISTS public.rate_limit_buckets (
  bucket_key text PRIMARY KEY,
  window_start timestamptz NOT NULL,
  request_count integer NOT NULL
);

ALTER TABLE public.rate_limit_buckets ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.consume_rate_limit(
  p_scope text,
  p_limit integer,
  p_window_seconds integer
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  k text;
  allowed boolean;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN false;
  END IF;
  k := p_scope || ':' || auth.uid()::text;
  INSERT INTO public.rate_limit_buckets AS r (bucket_key, window_start, request_count)
  VALUES (k, now(), 1)
  ON CONFLICT (bucket_key) DO UPDATE SET
    window_start = CASE
      WHEN r.window_start < now() - make_interval(secs => p_window_seconds)
      THEN now()
      ELSE r.window_start
    END,
    request_count = CASE
      WHEN r.window_start < now() - make_interval(secs => p_window_seconds)
      THEN 1
      ELSE r.request_count + 1
    END
  RETURNING request_count <= p_limit INTO allowed;
  RETURN allowed;
END;
$$;

GRANT EXECUTE ON FUNCTION public.consume_rate_limit(text, integer, integer) TO authenticated;
