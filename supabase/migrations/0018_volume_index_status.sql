-- ============================================================================
-- FUNUN AI (فنون AI) — Migration 0018: Per-volume Qdrant status, category lock,
-- and "needs-review" category.
--
-- RUN ONCE in Supabase SQL editor. Safe to re-run (IF NOT EXISTS / ON CONFLICT).
-- ============================================================================

-- 1. Volume-level Qdrant index flag.
--    books.is_indexed_in_qdrant now means "ALL volumes indexed".
--    Search routing uses volumes.is_indexed_in_qdrant so partially indexed books
--    (e.g. Tuhfat al-Muhtaj vol 1-2 only) still get their other volumes scanned.
ALTER TABLE public.volumes
  ADD COLUMN IF NOT EXISTS is_indexed_in_qdrant boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_volumes_book_qdrant
  ON public.volumes (book_id, is_indexed_in_qdrant);

-- 2. Admin-moved books are "locked" so Auto-Organize never overrides a manual choice.
ALTER TABLE public.books
  ADD COLUMN IF NOT EXISTS category_locked boolean NOT NULL DEFAULT false;

-- 3. Landing category for imported books whose Shamela category is not mapped.
INSERT INTO public.categories (slug, name_ar, name_en, description_ar, description_en, sort_order)
VALUES (
  'needs-review',
  'بحاجة إلى مراجعة',
  'Needs Review',
  'كتب مستوردة تنتظر تصنيفاً يدوياً.',
  'Imported books waiting for a manual category decision.',
  99
)
ON CONFLICT (slug) DO NOTHING;

-- 4. After running this file, run (from the repo root):
--      python workers/importer/sync_qdrant_volume_status.py
--    to mark which volumes already have vectors in Qdrant.
