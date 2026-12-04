-- ============================================================================
-- FUNUN AI (فنون AI) — Migration 0006: Live Database Storage Telemetry (Admin)
-- Returns real PostgreSQL database size, per-table Data vs. Index sizes,
-- row estimates, and book/page counts for visual storage monitoring.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_database_storage_stats()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_total_db_bytes bigint;
  v_books_count bigint;
  v_pages_count bigint;
  v_blocks_count bigint;
  v_tables jsonb;
BEGIN
  -- Strictly enforce ADMIN role (never rely on frontend visibility alone)
  IF NOT public.is_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Unauthorized: Administrator role required to inspect database storage.';
  END IF;

  SELECT pg_database_size(current_database()) INTO v_total_db_bytes;
  SELECT count(*) INTO v_books_count FROM public.books;
  SELECT count(*) INTO v_pages_count FROM public.pages;
  SELECT count(*) INTO v_blocks_count FROM public.text_blocks;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'table_name', t.table_name,
        'row_estimate', t.row_estimate,
        'data_bytes', t.data_bytes,
        'index_bytes', t.index_bytes,
        'total_bytes', t.total_bytes
      )
      ORDER BY t.total_bytes DESC
    ),
    '[]'::jsonb
  )
  INTO v_tables
  FROM (
    SELECT
      c.relname AS table_name,
      GREATEST(c.reltuples::bigint, 0) AS row_estimate,
      pg_table_size(c.oid) AS data_bytes,
      pg_indexes_size(c.oid) AS index_bytes,
      pg_total_relation_size(c.oid) AS total_bytes
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind = 'r'
  ) t;

  RETURN jsonb_build_object(
    'total_db_bytes', v_total_db_bytes,
    'books_count', v_books_count,
    'pages_count', v_pages_count,
    'blocks_count', v_blocks_count,
    'tables', v_tables,
    'measured_at', now()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_database_storage_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_database_storage_stats() TO authenticated;
