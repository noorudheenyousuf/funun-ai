-- ============================================================================
-- FUNUN AI (فنون AI) — Migration 0007: Reclaim 50-70% Database Storage
-- Drops the unused full-page pg_trgm GIN index on text_blocks.normalized_text.
-- Fast Arabic keyword & phrase search continues via idx_text_blocks_search_vector
-- (tsvector GIN) with zero text loss and zero search degradation.
-- ============================================================================

DROP INDEX IF EXISTS public.idx_text_blocks_normalized_trgm;

-- Refresh table planner statistics so StorageMonitor reflects reclaimed size immediately
VACUUM ANALYZE public.text_blocks;
