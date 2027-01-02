// ============================================================================
// FUNUN AI (فنون AI) — Complete TypeScript Schema Definitions (All 20 Tables)
// ============================================================================

export type UserRole = 'ADMIN' | 'USER';
export type AuthProviderType = 'email' | 'google' | 'linked';
export type MadhhabType = 'Shafii' | 'Hanafi' | 'Maliki' | 'Hanbali' | 'General' | 'Other';
export type BookSourceType = 'shamela' | 'pdf' | 'txt' | 'docx' | 'manual';
export type CopyrightStatus = 'public_domain' | 'authorized' | 'open_waqf' | 'restricted';
export type PublicationStatus = 'draft' | 'published' | 'archived';
export type AIProviderKey = 'gemini' | 'groq' | 'anthropic';
export type ImportJobStatus = 'queued' | 'validating' | 'running' | 'completed' | 'failed' | 'cancelled';

export interface RecentBookPreference {
  slug: string;
  title_ar: string;
  author_name_ar?: string;
  volume_label?: string;
  page_number: number;
  openedAt: number;
}

export interface ReadingPreferences {
  fontFamily: 'amiri' | 'scheherazade' | 'naskh';
  fontSize: number;
  lineHeight: number;
  showHarakat: boolean;
  readerTheme: 'light' | 'parchment' | 'dark';
  zoom?: number;
  pageMode?: 'single' | 'scrollable';
  /** Reader font per style (digital, book), shared between devices */
  readerFonts?: import('@/lib/reader/typography').ReaderFonts;
  recentBooks?: RecentBookPreference[];
  /** The first-visit welcome cards were closed. */
  welcomeSeen?: boolean;
  /** The reader's fiqh madhhab for AI answers; absent = none, so answers cover all four. */
  madhhab?: 'shafii' | 'hanafi' | 'maliki' | 'hanbali';
}

// 1. profiles
export interface ProfileRecord {
  id: string;
  user_code: string; // e.g., FN-10001
  email: string;
  full_name: string;
  arabic_name: string;
  avatar_url: string | null;
  auth_provider: AuthProviderType;
  is_active: boolean;
  subscription_tier?: 'free' | 'premium';
  subscription_expires_at?: string | null;
  reading_preferences: ReadingPreferences;
  created_at: string;
  updated_at: string;
}

// 2. user_roles
export interface UserRoleRecord {
  id: string;
  user_id: string;
  role: UserRole;
  assigned_by: string | null;
  created_at: string;
}

// 3. categories
export interface CategoryRecord {
  id: string;
  slug: string;
  name_ar: string;
  name_en: string;
  description_ar: string;
  description_en: string;
  parent_id: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

// 4. authors
export interface AuthorRecord {
  id: string;
  name_ar: string;
  name_en: string;
  kunya_ar: string;
  laqab_ar: string;
  death_year_hijri: number | null;
  death_year_gregorian: number | null;
  madhhab: MadhhabType;
  biography_ar: string;
  biography_en: string;
  created_at: string;
  updated_at: string;
}

// 5. books
export interface BookRecord {
  id: string;
  slug: string;
  title_ar: string;
  title_en: string;
  category_id: string;
  madhhab: MadhhabType;
  subject: string;
  language: 'ar' | 'en' | 'multilingual';
  original_source: BookSourceType;
  external_source_id: string | null;
  copyright_status: CopyrightStatus;
  publication_status: PublicationStatus;
  total_volumes: number;
  is_indexed_in_qdrant?: boolean;
  description_ar: string;
  description_en: string;
  cover_image_url: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

// 6. book_authors
export interface BookAuthorRecord {
  id: string;
  book_id: string;
  author_id: string;
  contribution_role: 'author' | 'commentator' | 'investigator' | 'abridger' | 'translator';
  author_order: number;
}

// 7. book_editions
export interface BookEditionRecord {
  id: string;
  book_id: string;
  edition_name_ar: string;
  edition_name_en: string;
  publisher_ar: string;
  publisher_en: string;
  investigator_ar: string;
  edition_number: string;
  publication_year_hijri: number | null;
  publication_year_gregorian: number | null;
  is_default: boolean;
  total_volumes: number;
  source_file_path: string | null;
  created_at: string;
}

// 8. volumes
export interface VolumeRecord {
  id: string;
  book_id: string;
  edition_id: string;
  volume_number: number;
  title_ar: string;
  title_en: string;
  start_page: number;
  end_page: number;
  total_pages: number;
  created_at: string;
}

// 9. pages
export interface PageRecord {
  id: string;
  book_id: string;
  edition_id: string;
  volume_id: string;
  volume_number: number;
  page_number: number;
  printed_page_number: number | null;
  original_pdf_page_ref: string | null;
  processing_status: 'verified' | 'raw_import' | 'ocr_pending_review';
  created_at: string;
}

// 10. book_sections
export interface BookSectionRecord {
  id: string;
  book_id: string;
  edition_id: string;
  volume_id: string | null;
  parent_section_id: string | null;
  title_ar: string;
  title_en: string;
  section_level: number;
  sort_order: number;
  start_page_number: number;
  created_at: string;
}

// 11. text_blocks
export interface TextBlockRecord {
  id: string;
  book_id: string;
  edition_id: string;
  volume_id: string;
  page_id: string;
  section_id: string | null;
  volume_number: number;
  page_number: number;
  block_position: number;
  original_text: string;
  normalized_text: string;
  block_type: 'body' | 'heading' | 'footnote' | 'poetry' | 'hadith_matn' | 'quran_ayah';
  processing_status: 'verified' | 'raw_import' | 'ocr_unverified';
  created_at: string;
}

// 12. embeddings
export interface EmbeddingRecord {
  id: string;
  text_block_id: string;
  book_id: string;
  page_id: string;
  model_name: string;
  dimensions: number;
  embedding: number[];
  created_at: string;
}

// 13. conversations
export interface ConversationRecord {
  id: string;
  user_id: string;
  title: string;
  selected_provider: AIProviderKey;
  selected_model: string;
  search_scope: 'all' | 'category' | 'book' | 'selected_books';
  scope_filter_ids: string[];
  created_at: string;
  updated_at: string;
}

// 14. messages
export interface ScholarlyCitation {
  book_id: string;
  book_title_ar: string;
  author_name_ar: string;
  edition_name_ar?: string;
  volume_number: number;
  page_number: number;
  text_block_id: string;
  original_arabic_passage: string;
}

export interface MessageRecord {
  id: string;
  conversation_id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  provider: AIProviderKey | null;
  model: string | null;
  citations: ScholarlyCitation[];
  created_at: string;
}

// 15. bookmarks
export interface BookmarkRecord {
  id: string;
  user_id: string;
  book_id: string;
  edition_id: string | null;
  volume_id: string | null;
  page_id: string;
  text_block_id: string | null;
  bookmark_type: 'page' | 'quotation';
  quoted_original_text: string | null;
  label: string;
  created_at: string;
}

// 16. personal_notes
export interface PersonalNoteRecord {
  id: string;
  user_id: string;
  book_id: string | null;
  page_id: string | null;
  text_block_id: string | null;
  title: string;
  content: string;
  tags: string[];
  created_at: string;
  updated_at: string;
}

// 17. search_history
export interface SearchHistoryRecord {
  id: string;
  user_id: string;
  query_text: string;
  search_type: 'exact' | 'keyword' | 'normalized' | 'semantic' | 'hybrid';
  filters: Record<string, unknown>;
  results_count: number;
  created_at: string;
}

// 18. import_jobs
export interface ImportJobRecord {
  id: string;
  initiated_by: string | null;
  source_type: 'shamela' | 'pdf' | 'txt' | 'docx';
  source_name: string;
  status: ImportJobStatus;
  total_items: number;
  processed_items: number;
  failed_items: number;
  error_report: Array<{ item?: string; message: string }>;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
}

// 19. ai_provider_settings
export interface AIProviderSettingRecord {
  id: string;
  provider_key: AIProviderKey;
  display_name: string;
  display_name_ar: string;
  is_enabled: boolean;
  default_model: string;
  available_models: string[];
  temperature: number;
  max_tokens: number;
  updated_by: string | null;
  updated_at: string;
}

// 20. audit_logs
export interface AuditLogRecord {
  id: string;
  actor_user_id: string | null;
  action: string;
  target_table: string;
  target_record_id: string | null;
  metadata: Record<string, unknown>;
  ip_address: string | null;
  created_at: string;
}

// 21. notebooks (Funoon AI LLM / Notebook Workspace)
export type NotebookOutputLanguage = 'ml' | 'ar' | 'en';
export type NotebookNoteType =
  | 'saved_answer'
  | 'summary'
  | 'study_notes'
  | 'quiz'
  | 'flashcards'
  | 'mind_map'
  | 'timeline';

export interface NotebookRecord {
  id: string;
  user_id: string;
  title: string;
  overview_summary: string;
  overview_topics: string[];
  suggested_questions: string[];
  user_edited: boolean;
  output_language: NotebookOutputLanguage;
  last_sources_hash: string;
  created_at: string;
  updated_at: string;
}

export interface NotebookSourceRecord {
  id: string;
  notebook_id: string;
  user_id: string;
  book_id: string;
  created_at: string;
}

export interface NotebookNoteRecord {
  id: string;
  notebook_id: string;
  user_id: string;
  note_type: NotebookNoteType;
  title: string;
  content: string;
  structured_data: unknown | null;
  output_language: NotebookOutputLanguage;
  created_at: string;
  updated_at: string;
}

export interface BookSummaryRecord {
  book_id: string;
  summary_ar: string;
  key_topics: string[];
  model_used: string;
  created_at: string;
  updated_at: string;
}

export interface NotebookMessageRecord {
  id: string;
  notebook_id: string;
  user_id: string;
  role: 'user' | 'assistant';
  content: string;
  model_used: string;
  citations: ScholarlyCitation[];
  created_at: string;
}
