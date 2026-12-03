-- >>> supabase\migrations\0001_initial_schema.sql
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


-- >>> supabase\migrations\0002_rls_policies.sql
-- ============================================================================
-- FUNUN AI (فنون AI) — Migration 0002: Row-Level Security (RLS) Policies
-- Enforces strict database-level authorization across all 20 tables.
-- ============================================================================

-- 1. Security Helper Function: Check if a user has the ADMIN role
CREATE OR REPLACE FUNCTION public.is_admin(check_user_id uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.profiles p ON p.id = ur.user_id
    WHERE ur.user_id = COALESCE(check_user_id, auth.uid())
      AND ur.role = 'ADMIN'
      AND p.is_active = true
  );
$$;

-- 2. Security Helper Function: Check if current user is active
CREATE OR REPLACE FUNCTION public.is_active_user(check_user_id uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = COALESCE(check_user_id, auth.uid())
      AND p.is_active = true
  );
$$;

-- 3. Prevent non-admins from altering their own is_active status or user_code
CREATE OR REPLACE FUNCTION public.protect_profile_privileged_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin(auth.uid()) THEN
    IF NEW.is_active IS DISTINCT FROM OLD.is_active THEN
      RAISE EXCEPTION 'Unauthorized: Only administrators can activate or deactivate accounts.';
    END IF;
    IF NEW.user_code IS DISTINCT FROM OLD.user_code THEN
      RAISE EXCEPTION 'Unauthorized: Internal Funun User ID cannot be modified.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_columns ON public.profiles;
CREATE TRIGGER trg_protect_profile_columns
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_privileged_columns();

-- ============================================================================
-- ENABLE RLS ON ALL 20 TABLES
-- ============================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.authors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.books ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.book_authors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.book_editions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.volumes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.book_sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.text_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.embeddings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookmarks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.personal_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.search_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.import_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_provider_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- 1. profiles POLICIES
-- ============================================================================
CREATE POLICY "profiles_select_own_or_admin"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (auth.uid() = id OR public.is_admin());

CREATE POLICY "profiles_update_own_or_admin"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (auth.uid() = id OR public.is_admin())
  WITH CHECK (auth.uid() = id OR public.is_admin());

-- ============================================================================
-- 2. user_roles POLICIES
-- Users can read their own roles; ONLY admins can grant/revoke roles,
-- and an admin cannot strip their own ADMIN role accidentally.
-- ============================================================================
CREATE POLICY "user_roles_select_own_or_admin"
  ON public.user_roles FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id OR public.is_admin());

CREATE POLICY "user_roles_insert_admin_only"
  ON public.user_roles FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin() AND user_id <> auth.uid());

CREATE POLICY "user_roles_delete_admin_only"
  ON public.user_roles FOR DELETE
  TO authenticated
  USING (public.is_admin() AND user_id <> auth.uid());

-- ============================================================================
-- 3-12. SHARED ISLAMIC LIBRARY TABLES
-- All active authenticated users can read published books & catalog metadata.
-- ONLY administrators can insert, update, or delete shared library records.
-- ============================================================================

-- categories
CREATE POLICY "categories_select_authenticated"
  ON public.categories FOR SELECT
  TO authenticated
  USING (public.is_active_user());

CREATE POLICY "categories_admin_all"
  ON public.categories FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- authors
CREATE POLICY "authors_select_authenticated"
  ON public.authors FOR SELECT
  TO authenticated
  USING (public.is_active_user());

CREATE POLICY "authors_admin_all"
  ON public.authors FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- books
CREATE POLICY "books_select_published_or_admin"
  ON public.books FOR SELECT
  TO authenticated
  USING ((publication_status = 'published' AND public.is_active_user()) OR public.is_admin());

CREATE POLICY "books_admin_all"
  ON public.books FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- book_authors
CREATE POLICY "book_authors_select_authenticated"
  ON public.book_authors FOR SELECT
  TO authenticated
  USING (public.is_active_user());

CREATE POLICY "book_authors_admin_all"
  ON public.book_authors FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- book_editions
CREATE POLICY "book_editions_select_authenticated"
  ON public.book_editions FOR SELECT
  TO authenticated
  USING (public.is_active_user());

CREATE POLICY "book_editions_admin_all"
  ON public.book_editions FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- volumes
CREATE POLICY "volumes_select_authenticated"
  ON public.volumes FOR SELECT
  TO authenticated
  USING (public.is_active_user());

CREATE POLICY "volumes_admin_all"
  ON public.volumes FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- pages
CREATE POLICY "pages_select_authenticated"
  ON public.pages FOR SELECT
  TO authenticated
  USING (public.is_active_user());

CREATE POLICY "pages_admin_all"
  ON public.pages FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- book_sections
CREATE POLICY "book_sections_select_authenticated"
  ON public.book_sections FOR SELECT
  TO authenticated
  USING (public.is_active_user());

CREATE POLICY "book_sections_admin_all"
  ON public.book_sections FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- text_blocks
CREATE POLICY "text_blocks_select_authenticated"
  ON public.text_blocks FOR SELECT
  TO authenticated
  USING (public.is_active_user());

CREATE POLICY "text_blocks_admin_all"
  ON public.text_blocks FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- embeddings
CREATE POLICY "embeddings_select_authenticated"
  ON public.embeddings FOR SELECT
  TO authenticated
  USING (public.is_active_user());

CREATE POLICY "embeddings_admin_all"
  ON public.embeddings FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ============================================================================
-- 13-17. PRIVATE USER TABLES (Strictly isolated to auth.uid() = user_id)
-- ============================================================================

-- conversations
CREATE POLICY "conversations_owner_all"
  ON public.conversations FOR ALL
  TO authenticated
  USING (auth.uid() = user_id AND public.is_active_user())
  WITH CHECK (auth.uid() = user_id AND public.is_active_user());

-- messages (via parent conversation ownership)
CREATE POLICY "messages_owner_all"
  ON public.messages FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = messages.conversation_id
        AND c.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = messages.conversation_id
        AND c.user_id = auth.uid()
    )
  );

-- bookmarks
CREATE POLICY "bookmarks_owner_all"
  ON public.bookmarks FOR ALL
  TO authenticated
  USING (auth.uid() = user_id AND public.is_active_user())
  WITH CHECK (auth.uid() = user_id AND public.is_active_user());

-- personal_notes
CREATE POLICY "personal_notes_owner_all"
  ON public.personal_notes FOR ALL
  TO authenticated
  USING (auth.uid() = user_id AND public.is_active_user())
  WITH CHECK (auth.uid() = user_id AND public.is_active_user());

-- search_history
CREATE POLICY "search_history_owner_all"
  ON public.search_history FOR ALL
  TO authenticated
  USING (auth.uid() = user_id AND public.is_active_user())
  WITH CHECK (auth.uid() = user_id AND public.is_active_user());

-- ============================================================================
-- 18-20. ADMINISTRATIVE & SYSTEM TABLES
-- ============================================================================

-- import_jobs (Admin only)
CREATE POLICY "import_jobs_admin_all"
  ON public.import_jobs FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ai_provider_settings (Authenticated users can read enabled providers; only Admins can modify)
CREATE POLICY "ai_provider_settings_select_authenticated"
  ON public.ai_provider_settings FOR SELECT
  TO authenticated
  USING (public.is_active_user());

CREATE POLICY "ai_provider_settings_admin_all"
  ON public.ai_provider_settings FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- audit_logs (Admin read-only; inserts happen via security definer triggers/server)
CREATE POLICY "audit_logs_admin_select"
  ON public.audit_logs FOR SELECT
  TO authenticated
  USING (public.is_admin());

CREATE POLICY "audit_logs_admin_insert"
  ON public.audit_logs FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());


-- >>> supabase\migrations\0003_seed_categories_ai.sql
-- ============================================================================
-- FUNUN AI (فنون AI) — Migration 0003: Seed Classical Categories & AI Providers
-- ============================================================================

-- 1. Seed the 10 Required Islamic Book Categories (العلوم والفنون)
INSERT INTO public.categories (slug, name_ar, name_en, description_ar, description_en, sort_order)
VALUES
  (
    'fiqh',
    'الفقه',
    'Fiqh (Islamic Jurisprudence)',
    'كتب الفقه الإسلامي، مع العناية الخاصة بمتون وشروح وحواشي الفقه الشافعي وسائر المذاهب المعتمدة.',
    'Classical manuals, commentaries, and fatwa collections of Islamic jurisprudence, prioritizing Shafi''i texts alongside other madhhabs.',
    1
  ),
  (
    'tafsir',
    'التفسير وعلوم القرآن',
    'Tafsir (Quranic Exegesis)',
    'تفاسير القرآن الكريم بالمأثور والرأي وأحكام القرآن وعلوم التنزيل.',
    'Classical and analytical commentaries on the Noble Quran and Quranic sciences.',
    2
  ),
  (
    'hadith',
    'الحديث وعلومه',
    'Hadith & Sunnah',
    'كتب الصحاح والسنن والمسانيد وشروح الحديث ومصطلحه وعلله.',
    'Canonical Hadith collections, commentaries, chains of transmission, and Hadith terminology.',
    3
  ),
  (
    'aqeedah',
    'العقيدة',
    'Aqeedah (Islamic Theology)',
    'مصنفات أصول الدين والعقيدة الإسلامية والردود العلمية.',
    'Foundational texts of Islamic creed and systematic theology.',
    4
  ),
  (
    'usul-al-fiqh',
    'أصول الفقه',
    'Usul al-Fiqh (Legal Theory)',
    'قواعد الاستنباط وأصول الفقه والقواعد الفقهية ومقاصد الشريعة.',
    'Methodology of Islamic legal derivation, legal maxims, and objectives of Sharia.',
    5
  ),
  (
    'arabic-grammar',
    'النحو والصرف',
    'Arabic Grammar & Morphology',
    'متون وشروح النحو والصرف وعلوم اللغة العربية.',
    'Classical treaties on Arabic syntax (Nahw) and morphology (Sarf).',
    6
  ),
  (
    'arabic-literature',
    'الأدب والبلاغة',
    'Arabic Literature & Rhetoric',
    'علوم البلاغة والمعاني والبيان والبديع والأدب العربي والمعاجم.',
    'Arabic rhetoric (Balaghah), eloquence, classical poetry, and lexicons.',
    7
  ),
  (
    'tasawwuf',
    'التصوف والتزكية',
    'Tasawwuf (Purification & Ethics)',
    'كتب تزكية النفوس والآداب الشرعية والأخلاق والسلوك.',
    'Spiritual purification, Islamic ethics, and inward scholarly discipline.',
    8
  ),
  (
    'islamic-history',
    'التاريخ والتراجم',
    'Islamic History & Biographies',
    'السيرة النبوية، وطبقات العلماء، والتراجم، والتاريخ الإسلامي.',
    'Prophetic biography (Sirah), biographical dictionaries (Tabaqat), and Islamic history.',
    9
  ),
  (
    'other-sciences',
    'العلوم والفنون الأخرى',
    'Other Islamic Sciences',
    'سائر العلوم والفنون الإسلامية وآداب البحث والمناظرة والمنطق.',
    'Additional classical disciplines, logic, disputation ethics (Adab al-Bahth), and indices.',
    10
  )
ON CONFLICT (slug) DO UPDATE
SET
  name_ar = EXCLUDED.name_ar,
  name_en = EXCLUDED.name_en,
  description_ar = EXCLUDED.description_ar,
  description_en = EXCLUDED.description_en,
  sort_order = EXCLUDED.sort_order;

-- 2. Seed the 3 Required AI Research Providers
INSERT INTO public.ai_provider_settings (
  provider_key,
  display_name,
  display_name_ar,
  is_enabled,
  default_model,
  available_models,
  temperature,
  max_tokens
)
VALUES
  (
    'gemini',
    'Google Gemini',
    'جوجل جيميناي (Gemini)',
    true,
    'gemini-2.5-pro',
    '["gemini-2.5-pro", "gemini-2.5-flash"]'::jsonb,
    0.15,
    4096
  ),
  (
    'openai',
    'OpenAI ChatGPT',
    'أوبن إيه آي (ChatGPT)',
    true,
    'gpt-4o',
    '["gpt-4o", "gpt-4o-mini"]'::jsonb,
    0.15,
    4096
  ),
  (
    'anthropic',
    'Anthropic Claude',
    'أنثروبيك كلود (Claude)',
    true,
    'claude-3-7-sonnet-latest',
    '["claude-3-7-sonnet-latest", "claude-3-5-haiku-latest"]'::jsonb,
    0.15,
    4096
  )
ON CONFLICT (provider_key) DO UPDATE
SET
  display_name = EXCLUDED.display_name,
  display_name_ar = EXCLUDED.display_name_ar,
  available_models = EXCLUDED.available_models;


-- >>> supabase\migrations\0004_library_import.sql
-- ============================================================================
-- FUNUN AI (فنون AI) — Migration 0004: Library Import Provenance,
-- Shamela 4/5 Mapping, Immutable original_text, Import Job Leasing & RLS Fixes
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 1. Source provenance for duplicate detection
ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS external_source text,
  ADD COLUMN IF NOT EXISTS external_source_id text;
CREATE UNIQUE INDEX IF NOT EXISTS uq_categories_external
  ON public.categories (external_source, external_source_id)
  WHERE external_source_id IS NOT NULL;

ALTER TABLE public.authors
  ADD COLUMN IF NOT EXISTS external_source text,
  ADD COLUMN IF NOT EXISTS external_source_id text,
  ADD COLUMN IF NOT EXISTS death_text text;
CREATE UNIQUE INDEX IF NOT EXISTS uq_authors_external
  ON public.authors (external_source, external_source_id)
  WHERE external_source_id IS NOT NULL;

ALTER TABLE public.books
  ADD COLUMN IF NOT EXISTS source_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS source_fingerprint text;
ALTER TABLE public.books ALTER COLUMN madhhab SET DEFAULT 'General';
ALTER TABLE public.books ALTER COLUMN publication_status SET DEFAULT 'draft';
CREATE UNIQUE INDEX IF NOT EXISTS uq_books_external
  ON public.books (original_source, external_source_id)
  WHERE external_source_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_books_fingerprint
  ON public.books (source_fingerprint)
  WHERE source_fingerprint IS NOT NULL;

-- 2. Volumes & pages (Shamela part is TEXT; printed page may be NULL)
ALTER TABLE public.volumes ADD COLUMN IF NOT EXISTS volume_label text;
ALTER TABLE public.pages
  ADD COLUMN IF NOT EXISTS volume_label text,
  ADD COLUMN IF NOT EXISTS external_page_id integer,
  ADD COLUMN IF NOT EXISTS source_text_sha256 text;
CREATE UNIQUE INDEX IF NOT EXISTS uq_pages_external
  ON public.pages (edition_id, external_page_id)
  WHERE external_page_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_pages_printed
  ON public.pages (book_id, volume_number, printed_page_number);

-- 3. Sections (Shamela title tree)
ALTER TABLE public.book_sections
  ADD COLUMN IF NOT EXISTS external_section_id integer,
  ADD COLUMN IF NOT EXISTS start_page_id uuid REFERENCES public.pages(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_sections_external
  ON public.book_sections (edition_id, external_section_id)
  WHERE external_section_id IS NOT NULL;

-- 4. Text blocks: FTS strictly on normalized_text + integrity hash + immutability
ALTER TABLE public.text_blocks ADD COLUMN IF NOT EXISTS original_text_sha256 text;

CREATE OR REPLACE FUNCTION public.prepare_text_block_search_fields()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  -- NEVER modifies NEW.original_text.
  NEW.normalized_text := public.normalize_arabic_text(NEW.original_text);
  NEW.search_vector := to_tsvector('simple', COALESCE(NEW.normalized_text, ''));
  NEW.original_text_sha256 := encode(sha256(convert_to(NEW.original_text, 'UTF8')), 'hex');
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.protect_text_block_original()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.original_text IS DISTINCT FROM OLD.original_text THEN
    RAISE EXCEPTION 'text_blocks.original_text is immutable (id=%). Re-import into a new edition instead.', OLD.id
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_text_blocks_a_protect_original ON public.text_blocks;
CREATE TRIGGER trg_text_blocks_a_protect_original
  BEFORE UPDATE ON public.text_blocks
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_text_block_original();

UPDATE public.text_blocks
SET search_vector = to_tsvector('simple', COALESCE(normalized_text, ''));

-- 5. Embeddings: model-aware + staleness hash
ALTER TABLE public.embeddings ADD COLUMN IF NOT EXISTS source_text_sha256 text;
ALTER TABLE public.embeddings ALTER COLUMN model_name SET DEFAULT 'gemini-embedding-001';
CREATE INDEX IF NOT EXISTS idx_embeddings_model_book ON public.embeddings (model_name, book_id);

-- 6. Import jobs: stages, checkpoints, retries & leasing
ALTER TABLE public.import_jobs
  ADD COLUMN IF NOT EXISTS parent_job_id uuid REFERENCES public.import_jobs(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS job_kind text NOT NULL DEFAULT 'book_import'
    CHECK (job_kind IN ('catalog_sync', 'book_import', 'embedding', 'reindex')),
  ADD COLUMN IF NOT EXISTS source_path text,
  ADD COLUMN IF NOT EXISTS external_source_id text,
  ADD COLUMN IF NOT EXISTS target_book_id uuid REFERENCES public.books(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS stage text NOT NULL DEFAULT 'pending'
    CHECK (stage IN ('pending', 'metadata', 'structure', 'text', 'sections', 'embeddings', 'finalize', 'done')),
  ADD COLUMN IF NOT EXISTS checkpoint jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS options jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS attempt_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS max_attempts integer NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS locked_by text,
  ADD COLUMN IF NOT EXISTS locked_until timestamptz,
  ADD COLUMN IF NOT EXISTS last_error text,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE public.import_jobs DROP CONSTRAINT IF EXISTS import_jobs_status_check;
ALTER TABLE public.import_jobs ADD CONSTRAINT import_jobs_status_check
  CHECK (status IN ('queued', 'validating', 'running', 'completed', 'failed', 'cancelled', 'skipped_duplicate'));

CREATE INDEX IF NOT EXISTS idx_import_jobs_parent ON public.import_jobs (parent_job_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_import_jobs_active_book
  ON public.import_jobs (source_type, external_source_id)
  WHERE status IN ('queued', 'validating', 'running') AND external_source_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_import_jobs_updated_at ON public.import_jobs;
CREATE TRIGGER trg_import_jobs_updated_at
  BEFORE UPDATE ON public.import_jobs
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.claim_import_job(p_worker text, p_lease_seconds integer DEFAULT 300)
RETURNS public.import_jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  j public.import_jobs;
BEGIN
  SELECT * INTO j
  FROM public.import_jobs
  WHERE (status = 'queued' OR (status IN ('validating', 'running') AND locked_until < now()))
    AND attempt_count < max_attempts
  ORDER BY created_at
  FOR UPDATE SKIP LOCKED
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  UPDATE public.import_jobs
  SET
    status = 'running',
    locked_by = p_worker,
    locked_until = now() + make_interval(secs => p_lease_seconds),
    attempt_count = attempt_count + 1,
    started_at = COALESCE(started_at, now())
  WHERE id = j.id
  RETURNING * INTO j;

  RETURN j;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_import_job(text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_import_job(text, integer) TO service_role;

CREATE OR REPLACE FUNCTION public.retry_import_job(p_job_id uuid)
RETURNS void
LANGUAGE sql
SECURITY INVOKER
SET search_path = public
AS $$
  UPDATE public.import_jobs
  SET status = 'queued', locked_by = NULL, locked_until = NULL, attempt_count = 0, last_error = NULL
  WHERE id = p_job_id AND status IN ('failed', 'cancelled');
$$;

-- 7. Local source catalog table (admin-only)
CREATE TABLE IF NOT EXISTS public.import_source_catalog (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_type text NOT NULL CHECK (source_type IN ('shamela', 'pdf', 'txt', 'docx')),
  external_source_id text NOT NULL,
  title_ar text NOT NULL,
  author_name_ar text,
  source_category text,
  source_path text,
  is_available_locally boolean NOT NULL DEFAULT false,
  page_count integer,
  imported_book_id uuid REFERENCES public.books(id) ON DELETE SET NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  last_scanned_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_type, external_source_id)
);

ALTER TABLE public.import_source_catalog ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "import_source_catalog_admin_all" ON public.import_source_catalog;
CREATE POLICY "import_source_catalog_admin_all"
  ON public.import_source_catalog FOR ALL
  TO authenticated
  USING ((SELECT public.is_admin()))
  WITH CHECK ((SELECT public.is_admin()));

-- 8. RLS Hardening: Child library tables readable ONLY when parent book is published
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'book_authors', 'book_editions', 'volumes', 'pages',
    'book_sections', 'text_blocks', 'embeddings'
  ] LOOP
    EXECUTE format($f$
      ALTER POLICY %1$I ON public.%2$I
      USING (
        (SELECT public.is_admin())
        OR (
          (SELECT public.is_active_user())
          AND book_id IN (SELECT b.id FROM public.books b WHERE b.publication_status = 'published')
        )
      )
    $f$, t || '_select_authenticated', t);

    EXECUTE format($f$
      ALTER POLICY %1$I ON public.%2$I
      USING ((SELECT public.is_admin()))
      WITH CHECK ((SELECT public.is_admin()))
    $f$, t || '_admin_all', t);
  END LOOP;

  FOREACH t IN ARRAY ARRAY['books', 'authors', 'categories', 'import_jobs', 'ai_provider_settings'] LOOP
    EXECUTE format($f$
      ALTER POLICY %1$I ON public.%2$I
      USING ((SELECT public.is_admin()))
      WITH CHECK ((SELECT public.is_admin()))
    $f$, t || '_admin_all', t);
  END LOOP;
END $$;


-- >>> supabase\migrations\0005_hybrid_search.sql
-- ============================================================================
-- FUNUN AI (فنون AI) — Migration 0005: Hybrid Search (FTS + pgvector RRF),
-- Catalog Search & Per-User Rate Limiting
-- ============================================================================

CREATE INDEX IF NOT EXISTS idx_books_title_norm_trgm
  ON public.books USING gin (public.normalize_arabic_text(title_ar) gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_authors_name_norm_trgm
  ON public.authors USING gin (public.normalize_arabic_text(name_ar) gin_trgm_ops);

CREATE OR REPLACE FUNCTION public.hybrid_search(
  p_query text,
  p_query_embedding vector(768) DEFAULT NULL,
  p_mode text DEFAULT 'hybrid',
  p_match_diacritics boolean DEFAULT false,
  p_category_ids uuid[] DEFAULT NULL,
  p_author_ids uuid[] DEFAULT NULL,
  p_madhhabs text[] DEFAULT NULL,
  p_book_ids uuid[] DEFAULT NULL,
  p_volume_number integer DEFAULT NULL,
  p_printed_page_from integer DEFAULT NULL,
  p_printed_page_to integer DEFAULT NULL,
  p_embedding_model text DEFAULT 'gemini-embedding-001',
  p_limit integer DEFAULT 20,
  p_offset integer DEFAULT 0,
  p_candidates integer DEFAULT 200,
  p_rrf_k integer DEFAULT 60
)
RETURNS TABLE (
  text_block_id uuid,
  book_id uuid,
  book_slug text,
  book_title_ar text,
  author_name_ar text,
  edition_name_ar text,
  volume_number integer,
  volume_label text,
  page_number integer,
  printed_page_number integer,
  section_title_ar text,
  original_text text,
  keyword_rank integer,
  semantic_rank integer,
  semantic_distance double precision,
  score double precision
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, extensions
AS $$
WITH params AS (
  SELECT CASE
    WHEN p_mode = 'phrase'
      THEN phraseto_tsquery('simple', public.normalize_arabic_text(p_query))
    ELSE websearch_to_tsquery('simple', public.normalize_arabic_text(p_query))
  END AS tsq
),
scope AS (
  SELECT b.id
  FROM public.books b
  WHERE b.publication_status = 'published'
    AND (p_book_ids IS NULL OR b.id = ANY (p_book_ids))
    AND (p_madhhabs IS NULL OR b.madhhab = ANY (p_madhhabs))
    AND (
      p_category_ids IS NULL
      OR b.category_id = ANY (p_category_ids)
      OR b.category_id IN (SELECT c.id FROM public.categories c WHERE c.parent_id = ANY (p_category_ids))
    )
    AND (
      p_author_ids IS NULL
      OR EXISTS (
        SELECT 1 FROM public.book_authors ba
        WHERE ba.book_id = b.id AND ba.author_id = ANY (p_author_ids)
      )
    )
),
kw_raw AS (
  SELECT tb.id, ts_rank_cd(tb.search_vector, params.tsq) AS r
  FROM public.text_blocks tb
  JOIN public.pages pg ON pg.id = tb.page_id
  CROSS JOIN params
  WHERE p_mode IN ('keyword', 'phrase', 'hybrid')
    AND tb.book_id IN (SELECT id FROM scope)
    AND tb.search_vector @@ params.tsq
    AND (NOT p_match_diacritics OR strpos(tb.original_text, p_query) > 0)
    AND (p_volume_number IS NULL OR tb.volume_number = p_volume_number)
    AND (p_printed_page_from IS NULL OR pg.printed_page_number >= p_printed_page_from)
    AND (p_printed_page_to IS NULL OR pg.printed_page_number <= p_printed_page_to)
  ORDER BY r DESC
  LIMIT p_candidates
),
kw AS (
  SELECT id, (row_number() OVER (ORDER BY r DESC))::int AS rnk FROM kw_raw
),
sem_raw AS (
  SELECT e.text_block_id AS id, (e.embedding <=> p_query_embedding) AS dist
  FROM public.embeddings e
  JOIN public.text_blocks tb ON tb.id = e.text_block_id
  JOIN public.pages pg ON pg.id = tb.page_id
  WHERE p_mode IN ('semantic', 'hybrid')
    AND p_query_embedding IS NOT NULL
    AND e.model_name = p_embedding_model
    AND e.book_id IN (SELECT id FROM scope)
    AND (p_volume_number IS NULL OR tb.volume_number = p_volume_number)
    AND (p_printed_page_from IS NULL OR pg.printed_page_number >= p_printed_page_from)
    AND (p_printed_page_to IS NULL OR pg.printed_page_number <= p_printed_page_to)
  ORDER BY e.embedding <=> p_query_embedding
  LIMIT p_candidates
),
sem AS (
  SELECT id, dist, (row_number() OVER (ORDER BY dist))::int AS rnk FROM sem_raw
),
fused AS (
  SELECT
    COALESCE(kw.id, sem.id) AS id,
    kw.rnk AS keyword_rank,
    sem.rnk AS semantic_rank,
    sem.dist,
    COALESCE(1.0 / (p_rrf_k + kw.rnk), 0) + COALESCE(1.0 / (p_rrf_k + sem.rnk), 0) AS score
  FROM kw
  FULL OUTER JOIN sem ON sem.id = kw.id
)
SELECT
  f.id,
  b.id,
  b.slug,
  b.title_ar,
  (
    SELECT a.name_ar
    FROM public.book_authors ba
    JOIN public.authors a ON a.id = ba.author_id
    WHERE ba.book_id = b.id
    ORDER BY (ba.contribution_role <> 'author'), ba.author_order
    LIMIT 1
  ),
  ed.edition_name_ar,
  tb.volume_number,
  v.volume_label,
  tb.page_number,
  pg.printed_page_number,
  s.title_ar,
  tb.original_text,
  f.keyword_rank,
  f.semantic_rank,
  f.dist,
  f.score::double precision
FROM fused f
JOIN public.text_blocks tb ON tb.id = f.id
JOIN public.books b ON b.id = tb.book_id
JOIN public.pages pg ON pg.id = tb.page_id
JOIN public.volumes v ON v.id = tb.volume_id
JOIN public.book_editions ed ON ed.id = tb.edition_id
LEFT JOIN public.book_sections s ON s.id = tb.section_id
ORDER BY f.score DESC, f.keyword_rank NULLS LAST
LIMIT LEAST(p_limit, 100)
OFFSET p_offset;
$$;

REVOKE ALL ON FUNCTION public.hybrid_search(
  text, vector, text, boolean, uuid[], uuid[], text[], uuid[],
  integer, integer, integer, text, integer, integer, integer, integer
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.hybrid_search(
  text, vector, text, boolean, uuid[], uuid[], text[], uuid[],
  integer, integer, integer, text, integer, integer, integer, integer
) TO authenticated;

CREATE OR REPLACE FUNCTION public.search_catalog(p_query text, p_limit integer DEFAULT 20)
RETURNS TABLE (
  kind text,
  id uuid,
  slug text,
  name_ar text,
  name_en text,
  similarity real
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, extensions
AS $$
  WITH q AS (SELECT public.normalize_arabic_text(p_query) AS nq)
  SELECT * FROM (
    SELECT
      'book'::text,
      b.id,
      b.slug,
      b.title_ar,
      b.title_en,
      similarity(public.normalize_arabic_text(b.title_ar), q.nq)
    FROM public.books b, q
    WHERE public.normalize_arabic_text(b.title_ar) ILIKE '%' || q.nq || '%'
    UNION ALL
    SELECT
      'author'::text,
      a.id,
      ''::text,
      a.name_ar,
      a.name_en,
      similarity(public.normalize_arabic_text(a.name_ar), q.nq)
    FROM public.authors a, q
    WHERE public.normalize_arabic_text(a.name_ar) ILIKE '%' || q.nq || '%'
  ) r
  ORDER BY 6 DESC
  LIMIT LEAST(p_limit, 50);
$$;

GRANT EXECUTE ON FUNCTION public.search_catalog(text, integer) TO authenticated;

CREATE TABLE IF NOT EXISTS public.rate_limit_buckets (
  bucket_key text PRIMARY KEY,
  window_start timestamptz NOT NULL,
  request_count integer NOT NULL
);

ALTER TABLE public.rate_limit_buckets ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.consume_rate_limit(
  p_scope text,
  p_limit integer,
  p_window_seconds integer
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  k text;
  allowed boolean;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN false;
  END IF;
  k := p_scope || ':' || auth.uid()::text;
  INSERT INTO public.rate_limit_buckets AS r (bucket_key, window_start, request_count)
  VALUES (k, now(), 1)
  ON CONFLICT (bucket_key) DO UPDATE SET
    window_start = CASE
      WHEN r.window_start < now() - make_interval(secs => p_window_seconds)
      THEN now()
      ELSE r.window_start
    END,
    request_count = CASE
      WHEN r.window_start < now() - make_interval(secs => p_window_seconds)
      THEN 1
      ELSE r.request_count + 1
    END
  RETURNING request_count <= p_limit INTO allowed;
  RETURN allowed;
END;
$$;

GRANT EXECUTE ON FUNCTION public.consume_rate_limit(text, integer, integer) TO authenticated;

