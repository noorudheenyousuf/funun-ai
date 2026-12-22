-- How many search chunks (vectors) a volume should have once fully indexed.
-- Written by workers/importer/index_qdrant_vectors.py; lets the admin Search index page show a real
-- "indexed so far / total" percentage per book. NULL = not counted yet.
ALTER TABLE public.volumes ADD COLUMN IF NOT EXISTS expected_chunks integer;
