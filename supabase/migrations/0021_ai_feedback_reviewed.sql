-- Admin review state for AI answer feedback.
-- A thumbs-down stays "open" (red on the admin dashboard) until an admin marks it reviewed.
ALTER TABLE public.ai_feedback
  ADD COLUMN IF NOT EXISTS reviewed_at timestamptz,
  ADD COLUMN IF NOT EXISTS reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL;

-- Users can only change rating/reason/comment (column grant in 0019); reviewed_* is written
-- by the admin API with the service role.
CREATE INDEX IF NOT EXISTS idx_ai_feedback_open_down
  ON public.ai_feedback (created_at DESC)
  WHERE rating = 'down' AND reviewed_at IS NULL;
