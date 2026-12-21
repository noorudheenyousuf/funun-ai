-- ============================================================================
-- FUNUN AI — Migration 0019: AI answer feedback, text-error reports, page corrections
-- Tables: ai_feedback, text_reports, page_text_overrides, page_text_versions
-- Book text lives in HuggingFace .json.gz volumes (read-only for the server), so an
-- accepted correction is stored in page_text_overrides and applied on read; the
-- previous text is kept in page_text_versions.
-- RLS: users insert/read only their own feedback + reports; admins read all and
-- update report status. Re-run safe (IF NOT EXISTS / DROP POLICY IF EXISTS).
-- ============================================================================

-- 1. ai_feedback ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ai_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  conversation_id uuid REFERENCES public.conversations(id) ON DELETE SET NULL,
  message_id uuid REFERENCES public.messages(id) ON DELETE SET NULL,
  question text NOT NULL CHECK (char_length(question) <= 4000),
  answer text NOT NULL CHECK (char_length(answer) <= 40000),
  -- retrieved chunk/page ids, e.g. [{"text_block_id":"gz-shamela-9059-v1-p12","book_id":"...","volume_number":1,"page_number":12}]
  source_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  rating text NOT NULL CHECK (rating IN ('up', 'down')),
  reason text CHECK (reason IN ('wrong_answer', 'wrong_source', 'incomplete', 'other')),
  comment text CHECK (comment IS NULL OR char_length(comment) <= 2000),
  model text,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- a reason is only meaningful on a thumbs-down
  CONSTRAINT ai_feedback_reason_only_on_down CHECK (rating = 'down' OR reason IS NULL)
);

CREATE INDEX IF NOT EXISTS idx_ai_feedback_created ON public.ai_feedback (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_feedback_user ON public.ai_feedback (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_feedback_rating ON public.ai_feedback (rating, reason);
-- one rating per user per assistant message (user can change it with an upsert)
CREATE UNIQUE INDEX IF NOT EXISTS uq_ai_feedback_user_message
  ON public.ai_feedback (user_id, message_id) WHERE message_id IS NOT NULL;

-- 2. text_reports -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.text_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  book_id uuid NOT NULL REFERENCES public.books(id) ON DELETE CASCADE,
  volume_number integer NOT NULL DEFAULT 1,
  page_number integer NOT NULL CHECK (page_number >= 1),
  selected_text text NOT NULL CHECK (char_length(selected_text) BETWEEN 1 AND 4000),
  context_before text NOT NULL DEFAULT '' CHECK (char_length(context_before) <= 500),
  context_after text NOT NULL DEFAULT '' CHECK (char_length(context_after) <= 500),
  suggested_text text CHECK (suggested_text IS NULL OR char_length(suggested_text) <= 4000),
  note text CHECK (note IS NULL OR char_length(note) <= 2000),
  status text NOT NULL DEFAULT 'new'
    CHECK (status IN ('new', 'resolved', 'rejected', 'pending_reindex')),
  admin_note text,                       -- rejection reason / reindex error message
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  resolved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_text_reports_status_created ON public.text_reports (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_text_reports_book ON public.text_reports (book_id, volume_number, page_number);
CREATE INDEX IF NOT EXISTS idx_text_reports_user ON public.text_reports (user_id, created_at DESC);

-- 3. page_text_overrides (current corrected text, applied on read) -------------
CREATE TABLE IF NOT EXISTS public.page_text_overrides (
  book_id uuid NOT NULL REFERENCES public.books(id) ON DELETE CASCADE,
  volume_number integer NOT NULL DEFAULT 1,
  page_number integer NOT NULL CHECK (page_number >= 1),
  text text NOT NULL,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (book_id, volume_number, page_number)
);

-- 4. page_text_versions (history of every replaced text) ----------------------
CREATE TABLE IF NOT EXISTS public.page_text_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  book_id uuid NOT NULL REFERENCES public.books(id) ON DELETE CASCADE,
  volume_number integer NOT NULL DEFAULT 1,
  page_number integer NOT NULL,
  old_text text NOT NULL,
  new_text text,
  report_id uuid REFERENCES public.text_reports(id) ON DELETE SET NULL,
  changed_at timestamptz NOT NULL DEFAULT now(),
  changed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_page_text_versions_page
  ON public.page_text_versions (book_id, volume_number, page_number, changed_at DESC);

-- 5. RLS ----------------------------------------------------------------------
ALTER TABLE public.ai_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.text_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.page_text_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.page_text_versions ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, DELETE ON public.ai_feedback TO authenticated;
-- users may only change the rating fields of their own row (never question/answer/sources)
GRANT UPDATE (rating, reason, comment) ON public.ai_feedback TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.text_reports TO authenticated;
GRANT SELECT ON public.page_text_overrides TO authenticated;
GRANT SELECT ON public.page_text_versions TO authenticated;
GRANT ALL ON public.ai_feedback, public.text_reports,
             public.page_text_overrides, public.page_text_versions TO service_role;

-- ai_feedback: insert own, read own or (admin) all; users may update only rating/reason/comment
-- of their own row (column grant above) or retract (delete) it.
DROP POLICY IF EXISTS "ai_feedback_insert_own" ON public.ai_feedback;
CREATE POLICY "ai_feedback_insert_own" ON public.ai_feedback
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND public.is_active_user(auth.uid()));

DROP POLICY IF EXISTS "ai_feedback_select_own_or_admin" ON public.ai_feedback;
CREATE POLICY "ai_feedback_select_own_or_admin" ON public.ai_feedback
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "ai_feedback_update_own" ON public.ai_feedback;
CREATE POLICY "ai_feedback_update_own" ON public.ai_feedback
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

DROP POLICY IF EXISTS "ai_feedback_delete_own" ON public.ai_feedback;
CREATE POLICY "ai_feedback_delete_own" ON public.ai_feedback
  FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- text_reports: insert own (always as 'new', never pre-resolved)
DROP POLICY IF EXISTS "text_reports_insert_own" ON public.text_reports;
CREATE POLICY "text_reports_insert_own" ON public.text_reports
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND public.is_active_user(auth.uid())
    AND status = 'new'
    AND resolved_at IS NULL
    AND resolved_by IS NULL
    AND admin_note IS NULL
  );

DROP POLICY IF EXISTS "text_reports_select_own_or_admin" ON public.text_reports;
CREATE POLICY "text_reports_select_own_or_admin" ON public.text_reports
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_admin(auth.uid()));

DROP POLICY IF EXISTS "text_reports_admin_update" ON public.text_reports;
CREATE POLICY "text_reports_admin_update" ON public.text_reports
  FOR UPDATE TO authenticated
  USING (public.is_admin(auth.uid()))
  WITH CHECK (public.is_admin(auth.uid()));

-- page_text_overrides: any signed-in reader may read (it is public book text);
-- writes happen only from admin server routes via the service role.
DROP POLICY IF EXISTS "page_text_overrides_read" ON public.page_text_overrides;
CREATE POLICY "page_text_overrides_read" ON public.page_text_overrides
  FOR SELECT TO authenticated USING (true);

-- page_text_versions: admin only
DROP POLICY IF EXISTS "page_text_versions_admin_read" ON public.page_text_versions;
CREATE POLICY "page_text_versions_admin_read" ON public.page_text_versions
  FOR SELECT TO authenticated USING (public.is_admin(auth.uid()));
