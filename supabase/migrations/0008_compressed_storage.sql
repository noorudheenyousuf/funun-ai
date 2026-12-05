-- ============================================================================
-- FUNUN AI (فنون AI) — Migration 0008: Compressed Hybrid Book Storage (.json.gz)
-- Allows storing gzip-compressed volume text in Supabase Storage (1 GB Free)
-- or Cloudflare R2 (10 GB Free) while keeping PostgreSQL lightweight & fast.
-- ============================================================================

-- 1. Track compressed volume object path on each volume
ALTER TABLE public.volumes
  ADD COLUMN IF NOT EXISTS storage_path text,
  ADD COLUMN IF NOT EXISTS compressed_bytes integer;

-- 2. Create private Supabase Storage bucket `book-texts` (if not already created)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'book-texts',
  'book-texts',
  false,
  52428800, -- 50 MB max per compressed volume file
  ARRAY['application/gzip', 'application/octet-stream', 'application/json']
)
ON CONFLICT (id) DO NOTHING;

-- 3. Storage RLS Policies: authenticated users can read published books; admins can upload/delete
DROP POLICY IF EXISTS "book_texts_authenticated_read" ON storage.objects;
CREATE POLICY "book_texts_authenticated_read"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (bucket_id = 'book-texts');

DROP POLICY IF EXISTS "book_texts_admin_write" ON storage.objects;
CREATE POLICY "book_texts_admin_write"
  ON storage.objects FOR ALL
  TO authenticated
  USING (bucket_id = 'book-texts' AND (SELECT public.is_admin()))
  WITH CHECK (bucket_id = 'book-texts' AND (SELECT public.is_admin()));
