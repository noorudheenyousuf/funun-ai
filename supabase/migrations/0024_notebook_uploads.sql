-- ============================================================================
-- FUNUN AI (فنون AI) — Migration 0024: sources a user adds to a notebook
-- (PDF, Word, EPUB, audio, web pages, YouTube, podcasts ...)
--
-- Only the extracted text is kept. The uploaded file sits in the private
-- `notebook-sources` bucket while it is being read and is then deleted.
-- Users can only READ their own rows; every write goes through the server
-- (service role), which checks who may add sources.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.notebook_uploads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  notebook_id uuid NOT NULL REFERENCES public.notebooks(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('pdf', 'md', 'docx', 'pptx', 'epub', 'mobi', 'txt', 'image', 'audio', 'web', 'youtube', 'podcast')),
  title text NOT NULL DEFAULT 'Untitled',
  source_url text,
  storage_path text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'paused', 'ready', 'failed')),
  error text,
  warning text,
  progress integer NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  unit_count integer NOT NULL DEFAULT 0,
  char_count integer NOT NULL DEFAULT 0,
  job jsonb NOT NULL DEFAULT '{}'::jsonb,
  locked_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notebook_uploads_notebook
  ON public.notebook_uploads (notebook_id, created_at);

CREATE TABLE IF NOT EXISTS public.notebook_upload_chunks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  upload_id uuid NOT NULL REFERENCES public.notebook_uploads(id) ON DELETE CASCADE,
  notebook_id uuid NOT NULL REFERENCES public.notebooks(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  chunk_index integer NOT NULL,
  locator integer NOT NULL DEFAULT 1,
  locator_label text NOT NULL DEFAULT '',
  content text NOT NULL,
  normalized text NOT NULL DEFAULT '',
  embedding vector(768),
  UNIQUE (upload_id, chunk_index)
);

CREATE INDEX IF NOT EXISTS idx_notebook_upload_chunks_notebook
  ON public.notebook_upload_chunks (notebook_id);

ALTER TABLE public.notebook_uploads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notebook_upload_chunks ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.notebook_uploads, public.notebook_upload_chunks FROM anon, authenticated;
GRANT SELECT ON public.notebook_uploads, public.notebook_upload_chunks TO authenticated;
GRANT ALL ON public.notebook_uploads, public.notebook_upload_chunks TO service_role;

DROP POLICY IF EXISTS "Users read own notebook_uploads" ON public.notebook_uploads;
CREATE POLICY "Users read own notebook_uploads"
  ON public.notebook_uploads FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Users read own notebook_upload_chunks" ON public.notebook_upload_chunks;
CREATE POLICY "Users read own notebook_upload_chunks"
  ON public.notebook_upload_chunks FOR SELECT TO authenticated
  USING (user_id = auth.uid());

-- Best passages of one notebook: meaning (vector) plus exact words. A notebook holds at most a few
-- thousand chunks, so an exact scan is fast and no vector index is needed. Runs as the caller (RLS).
CREATE OR REPLACE FUNCTION public.match_notebook_chunks(
  p_notebook_id uuid,
  p_embedding vector(768) DEFAULT NULL,
  p_terms text[] DEFAULT '{}',
  p_limit integer DEFAULT 14
)
RETURNS TABLE (
  id uuid,
  upload_id uuid,
  chunk_index integer,
  locator integer,
  locator_label text,
  content text,
  score double precision
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, extensions
AS $$
  SELECT s.id, s.upload_id, s.chunk_index, s.locator, s.locator_label, s.content, s.score
  FROM (
    SELECT c.*,
      COALESCE(1 - (c.embedding <=> p_embedding), 0)
      + 0.08 * LEAST(5, (SELECT count(*) FROM unnest(p_terms) t WHERE t <> '' AND strpos(c.normalized, t) > 0))
      AS score
    FROM public.notebook_upload_chunks c
    JOIN public.notebook_uploads u ON u.id = c.upload_id AND u.status = 'ready'
    WHERE c.notebook_id = p_notebook_id
  ) s
  WHERE s.score > 0
  ORDER BY s.score DESC
  LIMIT LEAST(GREATEST(p_limit, 1), 60);
$$;

REVOKE ALL ON FUNCTION public.match_notebook_chunks(uuid, vector, text[], integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.match_notebook_chunks(uuid, vector, text[], integer) TO authenticated, service_role;

-- Saves many vectors in one call (server only).
CREATE OR REPLACE FUNCTION public.set_notebook_chunk_embeddings(p_ids uuid[], p_vectors text[])
RETURNS void
LANGUAGE sql
SECURITY INVOKER
SET search_path = public, extensions
AS $$
  UPDATE public.notebook_upload_chunks c
  SET embedding = v.vec::vector(768)
  FROM unnest(p_ids, p_vectors) AS v(id, vec)
  WHERE c.id = v.id;
$$;

REVOKE ALL ON FUNCTION public.set_notebook_chunk_embeddings(uuid[], text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_notebook_chunk_embeddings(uuid[], text[]) TO service_role;

-- Private bucket with no storage policies: files go in only through one-time signed upload links
-- made by the server, and nobody but the server can read them back.
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('notebook-sources', 'notebook-sources', false, 52428800)
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = 52428800;

NOTIFY pgrst, 'reload schema';
