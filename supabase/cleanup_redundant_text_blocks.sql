-- ============================================================================
-- FUNUN AI (فنون AI) — Safe PostgreSQL Space Reclamation Script
-- ============================================================================
-- Run this ONLY in Supabase SQL Editor AFTER confirming:
--   `python workers/importer/migrate_pg_to_compressed.py --verify` passed
--   (all volumes have valid `storage_path` .json.gz files).
--
-- SAFETY:
-- - Keeps `public.pages`, `public.books`, `public.volumes`, `public.book_sections`,
--   `public.bookmarks`, and `public.personal_notes` 100% intact.
-- - Uses DELETE (NOT TRUNCATE CASCADE) so `bookmarks.text_block_id` and
--   `personal_notes.text_block_id` safely become NULL via `ON DELETE SET NULL`.
-- - Runs VACUUM FULL to return ~200+ MB immediately to Supabase Free Tier.
-- ============================================================================

DELETE FROM public.embeddings;
DELETE FROM public.text_blocks;

VACUUM FULL public.embeddings;
VACUUM FULL public.text_blocks;
