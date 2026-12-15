-- ============================================================================
-- FUNUN AI (فنون AI) — Migration 0012: Notebook Workspace Tables & RLS
-- ============================================================================

-- 1. notebooks: User's research notebooks + saved Overview card
CREATE TABLE IF NOT EXISTS public.notebooks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT 'Untitled Notebook',
  overview_summary text NOT NULL DEFAULT '',
  overview_topics jsonb NOT NULL DEFAULT '[]'::jsonb,
  suggested_questions jsonb NOT NULL DEFAULT '[]'::jsonb,
  user_edited boolean NOT NULL DEFAULT false,
  output_language text NOT NULL DEFAULT 'ml' CHECK (output_language IN ('ml', 'ar', 'en')),
  last_sources_hash text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notebooks_user_updated
  ON public.notebooks (user_id, updated_at DESC);

ALTER TABLE public.notebooks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own notebooks" ON public.notebooks;
CREATE POLICY "Users manage own notebooks"
  ON public.notebooks
  FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- 2. notebook_sources: Books linked to a notebook (max enforced in API: 5 free / 10 premium)
CREATE TABLE IF NOT EXISTS public.notebook_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  notebook_id uuid NOT NULL REFERENCES public.notebooks(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  book_id uuid NOT NULL REFERENCES public.books(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (notebook_id, book_id)
);

CREATE INDEX IF NOT EXISTS idx_notebook_sources_notebook
  ON public.notebook_sources (notebook_id);

ALTER TABLE public.notebook_sources ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own notebook_sources" ON public.notebook_sources;
CREATE POLICY "Users manage own notebook_sources"
  ON public.notebook_sources
  FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- 3. notes: Notebook Studio saved notes & generated artifacts
CREATE TABLE IF NOT EXISTS public.notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  notebook_id uuid NOT NULL REFERENCES public.notebooks(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  note_type text NOT NULL DEFAULT 'saved_answer'
    CHECK (note_type IN ('saved_answer', 'summary', 'study_notes', 'quiz', 'flashcards', 'mind_map', 'timeline')),
  title text NOT NULL DEFAULT 'Note',
  content text NOT NULL DEFAULT '',
  structured_data jsonb,
  output_language text NOT NULL DEFAULT 'ml' CHECK (output_language IN ('ml', 'ar', 'en')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notes_notebook_created
  ON public.notes (notebook_id, created_at DESC);

ALTER TABLE public.notes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own notes" ON public.notes;
CREATE POLICY "Users manage own notes"
  ON public.notes
  FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- 4. book_summaries: Shared per-book cached summary (generated once per book, reused across notebooks)
CREATE TABLE IF NOT EXISTS public.book_summaries (
  book_id uuid PRIMARY KEY REFERENCES public.books(id) ON DELETE CASCADE,
  summary_ar text NOT NULL DEFAULT '',
  key_topics jsonb NOT NULL DEFAULT '[]'::jsonb,
  model_used text NOT NULL DEFAULT 'gemini-3.8-flash',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.book_summaries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users read book_summaries" ON public.book_summaries;
CREATE POLICY "Authenticated users read book_summaries"
  ON public.book_summaries
  FOR SELECT
  TO authenticated
  USING (true);

GRANT ALL ON public.notebooks, public.notebook_sources, public.notes TO authenticated, service_role;
GRANT SELECT ON public.book_summaries TO authenticated;
GRANT ALL ON public.book_summaries TO service_role;

-- 5. notebook_messages: Persisted chat history inside each notebook
CREATE TABLE IF NOT EXISTS public.notebook_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  notebook_id uuid NOT NULL REFERENCES public.notebooks(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user', 'assistant')),
  content text NOT NULL,
  model_used text NOT NULL DEFAULT 'gemini-3.8-flash',
  citations jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notebook_messages_notebook_created
  ON public.notebook_messages (notebook_id, created_at ASC);

ALTER TABLE public.notebook_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own notebook_messages" ON public.notebook_messages;
CREATE POLICY "Users manage own notebook_messages"
  ON public.notebook_messages
  FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

GRANT ALL ON public.notebook_messages TO authenticated, service_role;
