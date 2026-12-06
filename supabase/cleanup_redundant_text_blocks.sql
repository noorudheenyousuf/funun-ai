-- ============================================================================
-- FUNUN AI (فنون AI) — Safe PostgreSQL Space Reclamation Script
-- ============================================================================
-- Run this in Supabase SQL Editor AFTER confirming:
--   `python workers/importer/migrate_pg_to_compressed.py --verify` passed.
--
-- IMPORTANT (Avoids ERROR 25001: VACUUM cannot run inside a transaction block):
-- Supabase SQL Editor wraps multi-statement runs in a transaction block.
-- Therefore, run STEP 1 and STEP 2 SEPARATELY!
-- ============================================================================

-- ----------------------------------------------------------------------------
-- STEP 1: Delete redundant rows (run this block first)
-- ----------------------------------------------------------------------------
DELETE FROM public.embeddings;
DELETE FROM public.text_blocks;

-- ----------------------------------------------------------------------------
-- STEP 2: Reclaim disk space (clear editor and run THIS ONE LINE ALONE)
-- ----------------------------------------------------------------------------
-- VACUUM FULL public.text_blocks;
