-- ============================================================================
-- FUNUN AI (فنون AI) — Migration 0010: Dynamic Per-Book Qdrant Index Tracking
-- Enables incremental Qdrant indexing across top priority books without
-- hardcoding any book lists in application code.
-- ============================================================================

ALTER TABLE public.books
  ADD COLUMN IF NOT EXISTS is_indexed_in_qdrant boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_books_qdrant_published
  ON public.books (is_indexed_in_qdrant, publication_status)
  WHERE publication_status = 'published';
