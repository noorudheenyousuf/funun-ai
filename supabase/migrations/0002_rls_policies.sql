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
