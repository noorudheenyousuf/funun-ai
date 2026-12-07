-- ============================================================================
-- FUNUN AI (فنون AI) — 0008: Fast Book-Grouped Full-Text Search RPC
-- Searches 100% of published books via idx_text_blocks_search_vector (GIN),
-- grouping matches per book_id with exact per-book total counts and
-- paged per-book hits for the One-Card-Per-Book reader UI.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.build_arabic_prefix_tsquery(p_query text)
RETURNS tsquery
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  norm text;
  tokens text[];
  tok text;
  base text;
  al_form text;
  variants text[];
  and_parts text[] := ARRAY[]::text[];
  tsq_str text;
BEGIN
  norm := public.normalize_arabic_text(p_query);
  IF norm = '' THEN
    RETURN to_tsquery('simple', '');
  END IF;

  tokens := regexp_split_to_array(norm, '\s+');
  FOREACH tok IN ARRAY tokens LOOP
    tok := regexp_replace(tok, '[''":!&|()<>\\]', '', 'g');
    IF length(tok) = 0 THEN
      CONTINUE;
    END IF;

    IF tok LIKE 'ال%' AND length(tok) > 3 THEN
      base := substr(tok, 3);
      al_form := tok;
    ELSE
      base := tok;
      al_form := 'ال' || tok;
    END IF;

    variants := ARRAY[
      quote_literal(tok),
      quote_literal(base),
      quote_literal(al_form),
      quote_literal('و' || base),
      quote_literal('ف' || base),
      quote_literal('ب' || base),
      quote_literal('ك' || base),
      quote_literal('ل' || base),
      quote_literal('و' || al_form),
      quote_literal('ف' || al_form),
      quote_literal('ب' || al_form),
      quote_literal('ك' || al_form),
      quote_literal('لل' || base)
    ];

    and_parts := array_append(and_parts, '(' || array_to_string(variants, ' | ') || ')');
  END LOOP;

  IF array_length(and_parts, 1) IS NULL THEN
    RETURN to_tsquery('simple', '');
  END IF;

  tsq_str := array_to_string(and_parts, ' & ');
  RETURN to_tsquery('simple', tsq_str);
EXCEPTION
  WHEN OTHERS THEN
    RETURN websearch_to_tsquery('simple', norm);
END;
$$;

CREATE OR REPLACE FUNCTION public.search_books_grouped(
  p_query text,
  p_mode text DEFAULT 'keyword',
  p_match_diacritics boolean DEFAULT false,
  p_category_ids uuid[] DEFAULT NULL,
  p_author_ids uuid[] DEFAULT NULL,
  p_madhhabs text[] DEFAULT NULL,
  p_book_ids uuid[] DEFAULT NULL,
  p_volume_number integer DEFAULT NULL,
  p_printed_page_from integer DEFAULT NULL,
  p_printed_page_to integer DEFAULT NULL,
  p_per_book_limit integer DEFAULT 5,
  p_per_book_offset integer DEFAULT 0,
  p_max_books integer DEFAULT 100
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
  book_total_matches bigint,
  book_hit_rank integer
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
WITH params AS (
  SELECT CASE
    WHEN p_mode = 'phrase'
      THEN phraseto_tsquery('simple', public.normalize_arabic_text(p_query))
    WHEN p_match_diacritics
      THEN websearch_to_tsquery('simple', public.normalize_arabic_text(p_query))
    ELSE public.build_arabic_prefix_tsquery(p_query)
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
      OR b.category_id IN (
        SELECT c.id FROM public.categories c WHERE c.parent_id = ANY (p_category_ids)
      )
    )
    AND (
      p_author_ids IS NULL
      OR EXISTS (
        SELECT 1 FROM public.book_authors ba
        WHERE ba.book_id = b.id AND ba.author_id = ANY (p_author_ids)
      )
    )
),
matched AS (
  SELECT
    tb.id,
    tb.book_id,
    tb.volume_number,
    tb.page_number,
    tb.block_position,
    COUNT(*) OVER (PARTITION BY tb.book_id) AS book_total_matches,
    (ROW_NUMBER() OVER (
      PARTITION BY tb.book_id
      ORDER BY tb.volume_number ASC, tb.page_number ASC, tb.block_position ASC
    ))::int AS book_hit_rank
  FROM public.text_blocks tb
  JOIN public.pages pg ON pg.id = tb.page_id
  CROSS JOIN params
  WHERE tb.book_id IN (SELECT id FROM scope)
    AND tb.search_vector @@ params.tsq
    AND (NOT p_match_diacritics OR strpos(tb.original_text, p_query) > 0)
    AND (p_volume_number IS NULL OR tb.volume_number = p_volume_number)
    AND (p_printed_page_from IS NULL OR pg.printed_page_number >= p_printed_page_from)
    AND (p_printed_page_to IS NULL OR pg.printed_page_number <= p_printed_page_to)
),
paged AS (
  SELECT m.*
  FROM matched m
  WHERE m.book_hit_rank > GREATEST(0, p_per_book_offset)
    AND m.book_hit_rank <= GREATEST(0, p_per_book_offset) + LEAST(GREATEST(1, p_per_book_limit), 50)
),
top_books AS (
  SELECT DISTINCT book_id, book_total_matches
  FROM paged
  ORDER BY book_total_matches DESC, book_id ASC
  LIMIT LEAST(GREATEST(1, p_max_books), 200)
)
SELECT
  tb.id AS text_block_id,
  b.id AS book_id,
  b.slug AS book_slug,
  b.title_ar AS book_title_ar,
  (
    SELECT a.name_ar
    FROM public.book_authors ba
    JOIN public.authors a ON a.id = ba.author_id
    WHERE ba.book_id = b.id
    ORDER BY (ba.contribution_role <> 'author'), ba.author_order
    LIMIT 1
  ) AS author_name_ar,
  ed.edition_name_ar,
  tb.volume_number,
  v.volume_label,
  tb.page_number,
  pg.printed_page_number,
  s.title_ar AS section_title_ar,
  tb.original_text,
  p.book_total_matches,
  p.book_hit_rank
FROM paged p
JOIN top_books topb ON topb.book_id = p.book_id
JOIN public.text_blocks tb ON tb.id = p.id
JOIN public.books b ON b.id = tb.book_id
JOIN public.pages pg ON pg.id = tb.page_id
JOIN public.volumes v ON v.id = tb.volume_id
JOIN public.book_editions ed ON ed.id = tb.edition_id
LEFT JOIN public.book_sections s ON s.id = tb.section_id
ORDER BY p.book_total_matches DESC, b.title_ar ASC, p.book_hit_rank ASC;
$$;

REVOKE ALL ON FUNCTION public.search_books_grouped(
  text, text, boolean, uuid[], uuid[], text[], uuid[],
  integer, integer, integer, integer, integer, integer
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.search_books_grouped(
  text, text, boolean, uuid[], uuid[], text[], uuid[],
  integer, integer, integer, integer, integer, integer
) TO authenticated;
