-- ============================================================================
-- FUNUN AI (فنون AI) — Migration 0001: Complete 20-Table PostgreSQL + pgvector Schema
-- Database: Supabase PostgreSQL 16+
-- Description: Normalized relational schema for Islamic scholarly research,
--              traditional Arabic book preservation, hybrid FTS + pgvector
--              semantic retrieval, and strict role-based user isolation.
-- ============================================================================

-- 1. Enable Required PostgreSQL Extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "vector";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- 2. Create User Code Sequence for Unique Internal User IDs (e.g., FN-10001)
CREATE SEQUENCE IF NOT EXISTS public.funun_user_code_seq
  START WITH 10001
  INCREMENT BY 1
  NO MINVALUE
  NO MAXVALUE
  CACHE 1;

-- Helper function to generate formatted User ID (FN-XXXXX)
CREATE OR REPLACE FUNCTION public.generate_funun_user_code()
RETURNS text
LANGUAGE plpgsql
AS $$
DECLARE
  next_val bigint;
BEGIN
  next_val := nextval('public.funun_user_code_seq');
  RETURN 'FN-' || next_val::text;
END;
$$;

-- Helper function for automatic updated_at timestamp maintenance
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- Non-destructive Arabic Normalization Function in SQL
-- Preserves original_text intact while populating normalized_text for search
CREATE OR REPLACE FUNCTION public.normalize_arabic_text(input_text text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  res text;
BEGIN
  IF input_text IS NULL THEN
    RETURN '';
  END IF;

  -- Strip Arabic harakat (tashkeel: U+064B to U+065F, U+0670, U+06D6 to U+06ED) and tatweel (U+0640)
  res := regexp_replace(input_text, '[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]', '', 'g');
  -- Normalize Alef variants (أ إ آ ٱ) to bare Alef (ا)
  res := regexp_replace(res, '[أإآٱ]', 'ا', 'g');
  -- Normalize Teh Marbuta (ة) to Heh (ه)
  res := regexp_replace(res, 'ة', 'ه', 'g');
  -- Normalize Alef Maqsura (ى) to Yeh (ي)
  res := regexp_replace(res, 'ى', 'ي', 'g');
  -- Normalize Waw with Hamza (ؤ) and Yeh with Hamza (ئ)
  res := regexp_replace(res, 'ؤ', 'و', 'g');
  res := regexp_replace(res, 'ئ', 'ي', 'g');
  -- Collapse extra whitespace
  res := trim(regexp_replace(res, '\s+', ' ', 'g'));

  RETURN res;
END;
$$;

-- ============================================================================
-- TABLE 1: profiles
-- Stores unified internal user accounts for both Google OAuth & UserID/Email auth
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  user_code text NOT NULL UNIQUE DEFAULT public.generate_funun_user_code(),
  email text NOT NULL UNIQUE,
  full_name text NOT NULL DEFAULT '',
  arabic_name text DEFAULT '',
  avatar_url text,
  auth_provider text NOT NULL DEFAULT 'email' CHECK (auth_provider IN ('email', 'google', 'linked')),
  is_active boolean NOT NULL DEFAULT true,
  reading_preferences jsonb NOT NULL DEFAULT '{
    "fontFamily": "amiri",
    "fontSize": 22,
    "lineHeight": 2.1,
    "showHarakat": true,
    "readerTheme": "parchment"
  }'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_profiles_user_code_upper ON public.profiles (UPPER(user_code));
CREATE INDEX IF NOT EXISTS idx_profiles_email_lower ON public.profiles (LOWER(email));

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- TABLE 2: user_roles
-- Stores role assignments (ADMIN, USER) with strict server/RLS protection
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('ADMIN', 'USER')),
  assigned_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);

CREATE INDEX IF NOT EXISTS idx_user_roles_user_id ON public.user_roles (user_id);
CREATE INDEX IF NOT EXISTS idx_user_roles_role ON public.user_roles (role);

-- ============================================================================
-- TABLE 3: categories
-- Classical Islamic sciences & disciplines (العلوم والفنون)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name_ar text NOT NULL,
  name_en text NOT NULL,
  description_ar text DEFAULT '',
  description_en text DEFAULT '',
  parent_id uuid REFERENCES public.categories(id) ON DELETE SET NULL,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_categories_sort_order ON public.categories (sort_order);

CREATE TRIGGER trg_categories_updated_at
  BEFORE UPDATE ON public.categories
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- TABLE 4: authors
-- Classical and contemporary Islamic scholars (العلماء والمؤلفون)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.authors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name_ar text NOT NULL,
  name_en text DEFAULT '',
  kunya_ar text DEFAULT '',
  laqab_ar text DEFAULT '',
  death_year_hijri integer,
  death_year_gregorian integer,
  madhhab text DEFAULT 'Shafii' CHECK (madhhab IN ('Shafii', 'Hanafi', 'Maliki', 'Hanbali', 'General', 'Other')),
  biography_ar text DEFAULT '',
  biography_en text DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_authors_name_ar ON public.authors USING gin (name_ar gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_authors_madhhab ON public.authors (madhhab);
CREATE INDEX IF NOT EXISTS idx_authors_death_hijri ON public.authors (death_year_hijri);

CREATE TRIGGER trg_authors_updated_at
  BEFORE UPDATE ON public.authors
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- TABLE 5: books
-- Master catalog of shared Islamic books
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.books (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title_ar text NOT NULL,
  title_en text DEFAULT '',
  category_id uuid NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
  madhhab text NOT NULL DEFAULT 'Shafii' CHECK (madhhab IN ('Shafii', 'Hanafi', 'Maliki', 'Hanbali', 'General', 'Other')),
  subject text DEFAULT '',
  language text NOT NULL DEFAULT 'ar' CHECK (language IN ('ar', 'en', 'multilingual')),
  original_source text NOT NULL DEFAULT 'shamela' CHECK (original_source IN ('shamela', 'pdf', 'txt', 'docx', 'manual')),
  external_source_id text,
  copyright_status text NOT NULL DEFAULT 'public_domain' CHECK (copyright_status IN ('public_domain', 'authorized', 'open_waqf', 'restricted')),
  publication_status text NOT NULL DEFAULT 'published' CHECK (publication_status IN ('draft', 'published', 'archived')),
  total_volumes integer NOT NULL DEFAULT 1 CHECK (total_volumes >= 1),
  description_ar text DEFAULT '',
  description_en text DEFAULT '',
  cover_image_url text,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_books_category_id ON public.books (category_id);
CREATE INDEX IF NOT EXISTS idx_books_madhhab ON public.books (madhhab);
CREATE INDEX IF NOT EXISTS idx_books_publication_status ON public.books (publication_status);
CREATE INDEX IF NOT EXISTS idx_books_title_ar_trgm ON public.books USING gin (title_ar gin_trgm_ops);

CREATE TRIGGER trg_books_updated_at
  BEFORE UPDATE ON public.books
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- TABLE 6: book_authors
-- Many-to-many join supporting primary authors, commentators, investigators
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.book_authors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  book_id uuid NOT NULL REFERENCES public.books(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES public.authors(id) ON DELETE CASCADE,
  contribution_role text NOT NULL DEFAULT 'author' CHECK (contribution_role IN ('author', 'commentator', 'investigator', 'abridger', 'translator')),
  author_order integer NOT NULL DEFAULT 1,
  UNIQUE (book_id, author_id, contribution_role)
);

CREATE INDEX IF NOT EXISTS idx_book_authors_book_id ON public.book_authors (book_id);
CREATE INDEX IF NOT EXISTS idx_book_authors_author_id ON public.book_authors (author_id);

-- ============================================================================
-- TABLE 7: book_editions
-- Editions (الطبعات والتحقيقات) of a given book
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.book_editions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  book_id uuid NOT NULL REFERENCES public.books(id) ON DELETE CASCADE,
  edition_name_ar text NOT NULL DEFAULT 'الطبعة المعتمدة',
  edition_name_en text DEFAULT 'Standard Edition',
  publisher_ar text DEFAULT '',
  publisher_en text DEFAULT '',
  investigator_ar text DEFAULT '',
  edition_number text DEFAULT '1',
  publication_year_hijri integer,
  publication_year_gregorian integer,
  is_default boolean NOT NULL DEFAULT true,
  total_volumes integer NOT NULL DEFAULT 1,
  source_file_path text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_book_editions_book_id ON public.book_editions (book_id);

-- ============================================================================
-- TABLE 8: volumes
-- Individual volumes (المجلدات / الأجزاء) of an edition
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.volumes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  book_id uuid NOT NULL REFERENCES public.books(id) ON DELETE CASCADE,
  edition_id uuid NOT NULL REFERENCES public.book_editions(id) ON DELETE CASCADE,
  volume_number integer NOT NULL CHECK (volume_number >= 1),
  title_ar text NOT NULL,
  title_en text DEFAULT '',
  start_page integer NOT NULL DEFAULT 1,
  end_page integer NOT NULL DEFAULT 1,
  total_pages integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (edition_id, volume_number)
);

CREATE INDEX IF NOT EXISTS idx_volumes_book_edition ON public.volumes (book_id, edition_id, volume_number);

-- ============================================================================
-- TABLE 9: pages
-- Individual book pages preserving exact print volume & page numbering
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  book_id uuid NOT NULL REFERENCES public.books(id) ON DELETE CASCADE,
  edition_id uuid NOT NULL REFERENCES public.book_editions(id) ON DELETE CASCADE,
  volume_id uuid NOT NULL REFERENCES public.volumes(id) ON DELETE CASCADE,
  volume_number integer NOT NULL,
  page_number integer NOT NULL,
  printed_page_number integer,
  original_pdf_page_ref text,
  processing_status text NOT NULL DEFAULT 'verified' CHECK (processing_status IN ('verified', 'raw_import', 'ocr_pending_review')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (edition_id, volume_number, page_number)
);

CREATE INDEX IF NOT EXISTS idx_pages_book_vol_page ON public.pages (book_id, volume_number, page_number);

-- ============================================================================
-- TABLE 10: book_sections
-- Hierarchical Table of Contents / Chapters (الأبواب والفصول والمسائل)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.book_sections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  book_id uuid NOT NULL REFERENCES public.books(id) ON DELETE CASCADE,
  edition_id uuid NOT NULL REFERENCES public.book_editions(id) ON DELETE CASCADE,
  volume_id uuid REFERENCES public.volumes(id) ON DELETE CASCADE,
  parent_section_id uuid REFERENCES public.book_sections(id) ON DELETE CASCADE,
  title_ar text NOT NULL,
  title_en text DEFAULT '',
  section_level integer NOT NULL DEFAULT 1 CHECK (section_level >= 1),
  sort_order integer NOT NULL DEFAULT 0,
  start_page_number integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_book_sections_book_sort ON public.book_sections (book_id, edition_id, sort_order);

-- ============================================================================
-- TABLE 11: text_blocks
-- Immutable original Arabic text blocks + non-destructive normalized search text
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.text_blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  book_id uuid NOT NULL REFERENCES public.books(id) ON DELETE CASCADE,
  edition_id uuid NOT NULL REFERENCES public.book_editions(id) ON DELETE CASCADE,
  volume_id uuid NOT NULL REFERENCES public.volumes(id) ON DELETE CASCADE,
  page_id uuid NOT NULL REFERENCES public.pages(id) ON DELETE CASCADE,
  section_id uuid REFERENCES public.book_sections(id) ON DELETE SET NULL,
  volume_number integer NOT NULL,
  page_number integer NOT NULL,
  block_position integer NOT NULL DEFAULT 1,
  original_text text NOT NULL,
  normalized_text text NOT NULL DEFAULT '',
  search_vector tsvector,
  block_type text NOT NULL DEFAULT 'body' CHECK (block_type IN ('body', 'heading', 'footnote', 'poetry', 'hadith_matn', 'quran_ayah')),
  processing_status text NOT NULL DEFAULT 'verified' CHECK (processing_status IN ('verified', 'raw_import', 'ocr_unverified')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (page_id, block_position)
);

-- Trigger to auto-populate normalized_text and search_vector without touching original_text
CREATE OR REPLACE FUNCTION public.prepare_text_block_search_fields()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  -- Never modify NEW.original_text!
  NEW.normalized_text := public.normalize_arabic_text(NEW.original_text);
  NEW.search_vector := to_tsvector('simple', COALESCE(NEW.normalized_text, '') || ' ' || COALESCE(NEW.original_text, ''));
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_text_blocks_prepare_search
  BEFORE INSERT OR UPDATE OF original_text ON public.text_blocks
  FOR EACH ROW
  EXECUTE FUNCTION public.prepare_text_block_search_fields();

CREATE INDEX IF NOT EXISTS idx_text_blocks_page_pos ON public.text_blocks (page_id, block_position);
CREATE INDEX IF NOT EXISTS idx_text_blocks_book_vol_page ON public.text_blocks (book_id, volume_number, page_number);
CREATE INDEX IF NOT EXISTS idx_text_blocks_search_vector ON public.text_blocks USING gin (search_vector);
CREATE INDEX IF NOT EXISTS idx_text_blocks_normalized_trgm ON public.text_blocks USING gin (normalized_text gin_trgm_ops);

-- ============================================================================
-- TABLE 12: embeddings
-- pgvector semantic embeddings linked directly to text_blocks and exact references
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.embeddings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  text_block_id uuid NOT NULL REFERENCES public.text_blocks(id) ON DELETE CASCADE,
  book_id uuid NOT NULL REFERENCES public.books(id) ON DELETE CASCADE,
  page_id uuid NOT NULL REFERENCES public.pages(id) ON DELETE CASCADE,
  model_name text NOT NULL DEFAULT 'text-embedding-004',
  dimensions integer NOT NULL DEFAULT 768,
  embedding vector(768) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (text_block_id, model_name)
);

CREATE INDEX IF NOT EXISTS idx_embeddings_book_id ON public.embeddings (book_id);
CREATE INDEX IF NOT EXISTS idx_embeddings_hnsw_cosine ON public.embeddings USING hnsw (embedding vector_cosine_ops);

-- ============================================================================
-- TABLE 13: conversations
-- User AI research conversations with scope & provider selection
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT 'بحث علمي جديد',
  selected_provider text NOT NULL DEFAULT 'gemini' CHECK (selected_provider IN ('gemini', 'openai', 'anthropic')),
  selected_model text NOT NULL DEFAULT 'gemini-2.5-pro',
  search_scope text NOT NULL DEFAULT 'all' CHECK (search_scope IN ('all', 'category', 'book', 'selected_books')),
  scope_filter_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_conversations_user_updated ON public.conversations (user_id, updated_at DESC);

CREATE TRIGGER trg_conversations_updated_at
  BEFORE UPDATE ON public.conversations
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- TABLE 14: messages
-- Individual user prompts and cited AI scholarly responses
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content text NOT NULL,
  provider text CHECK (provider IN ('gemini', 'openai', 'anthropic')),
  model text,
  citations jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_messages_conversation_created ON public.messages (conversation_id, created_at ASC);

-- ============================================================================
-- TABLE 15: bookmarks
-- Private user page bookmarks and saved verbatim Arabic quotations
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.bookmarks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  book_id uuid NOT NULL REFERENCES public.books(id) ON DELETE CASCADE,
  edition_id uuid REFERENCES public.book_editions(id) ON DELETE SET NULL,
  volume_id uuid REFERENCES public.volumes(id) ON DELETE SET NULL,
  page_id uuid NOT NULL REFERENCES public.pages(id) ON DELETE CASCADE,
  text_block_id uuid REFERENCES public.text_blocks(id) ON DELETE SET NULL,
  bookmark_type text NOT NULL DEFAULT 'page' CHECK (bookmark_type IN ('page', 'quotation')),
  quoted_original_text text,
  label text DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bookmarks_user_created ON public.bookmarks (user_id, created_at DESC);

-- ============================================================================
-- TABLE 16: personal_notes
-- Private user research annotations and scholarly notes
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.personal_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  book_id uuid REFERENCES public.books(id) ON DELETE SET NULL,
  page_id uuid REFERENCES public.pages(id) ON DELETE SET NULL,
  text_block_id uuid REFERENCES public.text_blocks(id) ON DELETE SET NULL,
  title text NOT NULL,
  content text NOT NULL,
  tags text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_personal_notes_user_updated ON public.personal_notes (user_id, updated_at DESC);

CREATE TRIGGER trg_personal_notes_updated_at
  BEFORE UPDATE ON public.personal_notes
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- TABLE 17: search_history
-- Private per-user search query log
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.search_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  query_text text NOT NULL,
  search_type text NOT NULL DEFAULT 'hybrid' CHECK (search_type IN ('exact', 'keyword', 'normalized', 'semantic', 'hybrid')),
  filters jsonb NOT NULL DEFAULT '{}'::jsonb,
  results_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_search_history_user_created ON public.search_history (user_id, created_at DESC);

-- ============================================================================
-- TABLE 18: import_jobs
-- Admin book ingestion pipeline tracker (Shamela, PDF, TXT, DOCX)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.import_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  initiated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  source_type text NOT NULL CHECK (source_type IN ('shamela', 'pdf', 'txt', 'docx')),
  source_name text NOT NULL,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'validating', 'running', 'completed', 'failed', 'cancelled')),
  total_items integer NOT NULL DEFAULT 0,
  processed_items integer NOT NULL DEFAULT 0,
  failed_items integer NOT NULL DEFAULT 0,
  error_report jsonb NOT NULL DEFAULT '[]'::jsonb,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_import_jobs_status_created ON public.import_jobs (status, created_at DESC);

-- ============================================================================
-- TABLE 19: ai_provider_settings
-- Server-managed AI provider registry (Gemini, OpenAI, Anthropic)
-- Note: Secret API keys are NEVER stored in plain readable columns; keys live
--       solely in server environment variables.
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.ai_provider_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_key text NOT NULL UNIQUE CHECK (provider_key IN ('gemini', 'openai', 'anthropic')),
  display_name text NOT NULL,
  display_name_ar text NOT NULL,
  is_enabled boolean NOT NULL DEFAULT true,
  default_model text NOT NULL,
  available_models jsonb NOT NULL DEFAULT '[]'::jsonb,
  temperature numeric(3,2) NOT NULL DEFAULT 0.20 CHECK (temperature >= 0.0 AND temperature <= 1.0),
  max_tokens integer NOT NULL DEFAULT 4096,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ============================================================================
-- TABLE 20: audit_logs
-- Immutable security & administrative audit trail
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  action text NOT NULL,
  target_table text NOT NULL,
  target_record_id uuid,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  ip_address text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON public.audit_logs (actor_user_id);

-- ============================================================================
-- AUTHENTICATION & AUDIT TRIGGERS
-- ============================================================================

-- Trigger 1: Automatically create internal profile & assign default USER role
--            when a new user signs up via Google OAuth or Email/Password.
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  detected_provider text;
  meta_full_name text;
  meta_arabic_name text;
  meta_avatar text;
BEGIN
  detected_provider := COALESCE(NEW.raw_app_meta_data->>'provider', 'email');
  IF detected_provider NOT IN ('email', 'google') THEN
    detected_provider := 'email';
  END IF;

  meta_full_name := COALESCE(
    NEW.raw_user_meta_data->>'full_name',
    NEW.raw_user_meta_data->>'name',
    split_part(COALESCE(NEW.email, 'scholar'), '@', 1)
  );
  meta_arabic_name := COALESCE(NEW.raw_user_meta_data->>'arabic_name', '');
  meta_avatar := NEW.raw_user_meta_data->>'avatar_url';

  INSERT INTO public.profiles (
    id,
    email,
    full_name,
    arabic_name,
    avatar_url,
    auth_provider
  )
  VALUES (
    NEW.id,
    COALESCE(NEW.email, NEW.id::text || '@funun.local'),
    meta_full_name,
    meta_arabic_name,
    meta_avatar,
    detected_provider
  )
  ON CONFLICT (id) DO UPDATE
  SET
    email = EXCLUDED.email,
    auth_provider = CASE
      WHEN public.profiles.auth_provider <> EXCLUDED.auth_provider THEN 'linked'
      ELSE public.profiles.auth_provider
    END,
    avatar_url = COALESCE(public.profiles.avatar_url, EXCLUDED.avatar_url),
    updated_at = now();

  -- Assign default 'USER' role
  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, 'USER')
  ON CONFLICT (user_id, role) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_auth_user();

-- Trigger 2: Automatically audit all changes to user_roles
CREATE OR REPLACE FUNCTION public.log_user_role_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.audit_logs (actor_user_id, action, target_table, target_record_id, metadata)
    VALUES (
      auth.uid(),
      'ROLE_GRANTED',
      'user_roles',
      NEW.user_id,
      jsonb_build_object('role', NEW.role, 'assigned_by', NEW.assigned_by)
    );
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    INSERT INTO public.audit_logs (actor_user_id, action, target_table, target_record_id, metadata)
    VALUES (
      auth.uid(),
      'ROLE_REVOKED',
      'user_roles',
      OLD.user_id,
      jsonb_build_object('role', OLD.role)
    );
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_user_roles ON public.user_roles;
CREATE TRIGGER trg_audit_user_roles
  AFTER INSERT OR DELETE ON public.user_roles
  FOR EACH ROW
  EXECUTE FUNCTION public.log_user_role_change();
