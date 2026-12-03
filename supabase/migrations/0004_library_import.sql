-- ============================================================================
-- FUNUN AI (فنون AI) — Migration 0004: Library Import Provenance,
-- Shamela 4/5 Mapping, Immutable original_text, Import Job Leasing & RLS Fixes
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 1. Source provenance for duplicate detection
ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS external_source text,
  ADD COLUMN IF NOT EXISTS external_source_id text;
CREATE UNIQUE INDEX IF NOT EXISTS uq_categories_external
  ON public.categories (external_source, external_source_id)
  WHERE external_source_id IS NOT NULL;

ALTER TABLE public.authors
  ADD COLUMN IF NOT EXISTS external_source text,
  ADD COLUMN IF NOT EXISTS external_source_id text,
  ADD COLUMN IF NOT EXISTS death_text text;
CREATE UNIQUE INDEX IF NOT EXISTS uq_authors_external
  ON public.authors (external_source, external_source_id)
  WHERE external_source_id IS NOT NULL;

ALTER TABLE public.books
  ADD COLUMN IF NOT EXISTS source_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS source_fingerprint text;
ALTER TABLE public.books ALTER COLUMN madhhab SET DEFAULT 'General';
ALTER TABLE public.books ALTER COLUMN publication_status SET DEFAULT 'draft';
CREATE UNIQUE INDEX IF NOT EXISTS uq_books_external
  ON public.books (original_source, external_source_id)
  WHERE external_source_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_books_fingerprint
  ON public.books (source_fingerprint)
  WHERE source_fingerprint IS NOT NULL;

-- 2. Volumes & pages (Shamela part is TEXT; printed page may be NULL)
ALTER TABLE public.volumes ADD COLUMN IF NOT EXISTS volume_label text;
ALTER TABLE public.pages
  ADD COLUMN IF NOT EXISTS volume_label text,
  ADD COLUMN IF NOT EXISTS external_page_id integer,
  ADD COLUMN IF NOT EXISTS source_text_sha256 text;
CREATE UNIQUE INDEX IF NOT EXISTS uq_pages_external
  ON public.pages (edition_id, external_page_id)
  WHERE external_page_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_pages_printed
  ON public.pages (book_id, volume_number, printed_page_number);

-- 3. Sections (Shamela title tree)
ALTER TABLE public.book_sections
  ADD COLUMN IF NOT EXISTS external_section_id integer,
  ADD COLUMN IF NOT EXISTS start_page_id uuid REFERENCES public.pages(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_sections_external
  ON public.book_sections (edition_id, external_section_id)
  WHERE external_section_id IS NOT NULL;

-- 4. Text blocks: FTS strictly on normalized_text + integrity hash + immutability
ALTER TABLE public.text_blocks ADD COLUMN IF NOT EXISTS original_text_sha256 text;

CREATE OR REPLACE FUNCTION public.prepare_text_block_search_fields()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  -- NEVER modifies NEW.original_text.
  NEW.normalized_text := public.normalize_arabic_text(NEW.original_text);
  NEW.search_vector := to_tsvector('simple', COALESCE(NEW.normalized_text, ''));
  NEW.original_text_sha256 := encode(sha256(convert_to(NEW.original_text, 'UTF8')), 'hex');
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.protect_text_block_original()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.original_text IS DISTINCT FROM OLD.original_text THEN
    RAISE EXCEPTION 'text_blocks.original_text is immutable (id=%). Re-import into a new edition instead.', OLD.id
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_text_blocks_a_protect_original ON public.text_blocks;
CREATE TRIGGER trg_text_blocks_a_protect_original
  BEFORE UPDATE ON public.text_blocks
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_text_block_original();

UPDATE public.text_blocks
SET search_vector = to_tsvector('simple', COALESCE(normalized_text, ''));

-- 5. Embeddings: model-aware + staleness hash
ALTER TABLE public.embeddings ADD COLUMN IF NOT EXISTS source_text_sha256 text;
ALTER TABLE public.embeddings ALTER COLUMN model_name SET DEFAULT 'gemini-embedding-001';
CREATE INDEX IF NOT EXISTS idx_embeddings_model_book ON public.embeddings (model_name, book_id);

-- 6. Import jobs: stages, checkpoints, retries & leasing
ALTER TABLE public.import_jobs
  ADD COLUMN IF NOT EXISTS parent_job_id uuid REFERENCES public.import_jobs(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS job_kind text NOT NULL DEFAULT 'book_import'
    CHECK (job_kind IN ('catalog_sync', 'book_import', 'embedding', 'reindex')),
  ADD COLUMN IF NOT EXISTS source_path text,
  ADD COLUMN IF NOT EXISTS external_source_id text,
  ADD COLUMN IF NOT EXISTS target_book_id uuid REFERENCES public.books(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS stage text NOT NULL DEFAULT 'pending'
    CHECK (stage IN ('pending', 'metadata', 'structure', 'text', 'sections', 'embeddings', 'finalize', 'done')),
  ADD COLUMN IF NOT EXISTS checkpoint jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS options jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS attempt_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS max_attempts integer NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS locked_by text,
  ADD COLUMN IF NOT EXISTS locked_until timestamptz,
  ADD COLUMN IF NOT EXISTS last_error text,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE public.import_jobs DROP CONSTRAINT IF EXISTS import_jobs_status_check;
ALTER TABLE public.import_jobs ADD CONSTRAINT import_jobs_status_check
  CHECK (status IN ('queued', 'validating', 'running', 'completed', 'failed', 'cancelled', 'skipped_duplicate'));

CREATE INDEX IF NOT EXISTS idx_import_jobs_parent ON public.import_jobs (parent_job_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_import_jobs_active_book
  ON public.import_jobs (source_type, external_source_id)
  WHERE status IN ('queued', 'validating', 'running') AND external_source_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_import_jobs_updated_at ON public.import_jobs;
CREATE TRIGGER trg_import_jobs_updated_at
  BEFORE UPDATE ON public.import_jobs
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.claim_import_job(p_worker text, p_lease_seconds integer DEFAULT 300)
RETURNS public.import_jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  j public.import_jobs;
BEGIN
  SELECT * INTO j
  FROM public.import_jobs
  WHERE (status = 'queued' OR (status IN ('validating', 'running') AND locked_until < now()))
    AND attempt_count < max_attempts
  ORDER BY created_at
  FOR UPDATE SKIP LOCKED
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  UPDATE public.import_jobs
  SET
    status = 'running',
    locked_by = p_worker,
    locked_until = now() + make_interval(secs => p_lease_seconds),
    attempt_count = attempt_count + 1,
    started_at = COALESCE(started_at, now())
  WHERE id = j.id
  RETURNING * INTO j;

  RETURN j;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_import_job(text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_import_job(text, integer) TO service_role;

CREATE OR REPLACE FUNCTION public.retry_import_job(p_job_id uuid)
RETURNS void
LANGUAGE sql
SECURITY INVOKER
SET search_path = public
AS $$
  UPDATE public.import_jobs
  SET status = 'queued', locked_by = NULL, locked_until = NULL, attempt_count = 0, last_error = NULL
  WHERE id = p_job_id AND status IN ('failed', 'cancelled');
$$;

-- 7. Local source catalog table (admin-only)
CREATE TABLE IF NOT EXISTS public.import_source_catalog (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_type text NOT NULL CHECK (source_type IN ('shamela', 'pdf', 'txt', 'docx')),
  external_source_id text NOT NULL,
  title_ar text NOT NULL,
  author_name_ar text,
  source_category text,
  source_path text,
  is_available_locally boolean NOT NULL DEFAULT false,
  page_count integer,
  imported_book_id uuid REFERENCES public.books(id) ON DELETE SET NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  last_scanned_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_type, external_source_id)
);

ALTER TABLE public.import_source_catalog ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "import_source_catalog_admin_all" ON public.import_source_catalog;
CREATE POLICY "import_source_catalog_admin_all"
  ON public.import_source_catalog FOR ALL
  TO authenticated
  USING ((SELECT public.is_admin()))
  WITH CHECK ((SELECT public.is_admin()));

-- 8. RLS Hardening: Child library tables readable ONLY when parent book is published
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'book_authors', 'book_editions', 'volumes', 'pages',
    'book_sections', 'text_blocks', 'embeddings'
  ] LOOP
    EXECUTE format($f$
      ALTER POLICY %1$I ON public.%2$I
      USING (
        (SELECT public.is_admin())
        OR (
          (SELECT public.is_active_user())
          AND book_id IN (SELECT b.id FROM public.books b WHERE b.publication_status = 'published')
        )
      )
    $f$, t || '_select_authenticated', t);

    EXECUTE format($f$
      ALTER POLICY %1$I ON public.%2$I
      USING ((SELECT public.is_admin()))
      WITH CHECK ((SELECT public.is_admin()))
    $f$, t || '_admin_all', t);
  END LOOP;

  FOREACH t IN ARRAY ARRAY['books', 'authors', 'categories', 'import_jobs', 'ai_provider_settings'] LOOP
    EXECUTE format($f$
      ALTER POLICY %1$I ON public.%2$I
      USING ((SELECT public.is_admin()))
      WITH CHECK ((SELECT public.is_admin()))
    $f$, t || '_admin_all', t);
  END LOOP;
END $$;
