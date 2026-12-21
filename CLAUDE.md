# CLAUDE.md — Funun AI (فنون AI)

## What this is
An Islamic scholarly research platform and classical Arabic digital library. Users read books page by page (Turathi-style reader), run exact Arabic text search, and ask an AI that answers from retrieved book passages (RAG) with citations. UI and queries are multilingual (Arabic, Malayalam, English). It is a mobile-first PWA with an admin back office. The beta is limited to 20 free users.

## Stack
- Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 3, lucide-react
- Supabase: Postgres, Auth, RLS, Storage (`@supabase/ssr` and `supabase-js`)
- Qdrant Cloud: semantic vectors plus a full-text payload index, accessed over plain `fetch` REST
- AI: Gemini (primary and secondary models), then Groq, with OpenRouter optional. Embeddings use `gemini-embedding-001`.
- Python 3 workers (stdlib only) for importing and indexing; book volumes are stored as `.json.gz` on HuggingFace and in Supabase Storage

## Folder map (`src/`)
- Reader: `components/reader/TurathiReader.tsx` (large), `app/(user)/read/[slug]/[page]`, `app/(user)/library/*`, `app/api/v1/books/[slug]/pages` and `/warm`, `lib/library/` (book and catalog cache, compressed storage), `lib/arabic/shamelaMarkup.ts`. Reader look = style (`digital` | `book`, plain printed look with an unnamed single line) x tone (`auto` | `light` | `dark`, independent of the app theme), saved in the reader prefs in localStorage; the Hashiyah/Sharh divider is one component, `components/reader/LayerSeparator.tsx`. Tailwind variant `rdark:` follows the reader tone (use it, not `dark:`, inside the reader).
- Search: `lib/search/qdrant.ts` (semantic, keyword and phrase queries), `lib/search/embed.ts` (query embedding), `lib/arabic/normalize.ts`, `app/api/v1/search/route.ts`, `app/(user)/search`, `components/search/*`. Postgres `hybrid_search` and `search_books_grouped` are the DB-side fallbacks.
- AI answering: `lib/ai/rag.ts` (planner, retrieval, evidence prompt, streaming), `lib/ai/providers.ts` (model fallback chain), `lib/ai/constitution.ts` and `safety.ts` (rules and guardrails), `app/api/v1/research/*` (chat, conversations, providers), `app/api/v1/notebooks/*` and `gister` (workspace and deep research)
- AI answer format: the model cites ONLY by passage number (`[1]`, `[2][5]`, matching "ഉദ്ധരണി N" in the evidence). The chat route strips numbers that don't exist (`stripInvalidRefNumbers`); `ResearchWorkspace` shows numbered badges, a collapsible References panel (book + volume) and highlights the cited «quote» in red in the preview modal. Free-tier retrieval pulls 20 candidates, an LLM re-ranker (`rerankPassages`) keeps 12, and results are cached 8 min per question and scope. A page with Hashiyahs is split into separate numbered sources, one per layer (main text vs each Hashiyah, max 3 per page, `layer_label` on the citation), so the model can't credit a commentator's words to the author; the prompt also forbids inventing "objected/corrected" claims. Saved citations keep only a ~1400-char window around the cited quote (`compactCitationsForStorage`, helpers in `lib/arabic/quoteMatch.ts`) so reopening a chat stays fast. The system prompt (`lib/ai/constitution.ts`) includes the mu'tamad weight-term rules from سلم المتعلم المحتاج (sections 7-8; the Groq compact prompt has a short version) and enforces book-by-book stance labels, one-source quotes with no `…` stitching, and an Arabic discourse-marker glossary; retrieval rewards the exact compound term from the question (adjacent query words). Before answering, `extractStanceMap` (rag.ts, free tier only) makes one utility-model call that reads every source and returns a verified who-says-what map (speaker, stance, quote checked to exist in the source); it is passed to the answer prompt as `<ANALYSIS>` (skipped silently if it fails or times out). SSE `status` events (`analyzing`, `retrieving`, `writing`) drive the loading text.
- Auth and roles: `lib/auth/guards.ts` (`requireAuthenticatedUser`, `requireAdminUser`), `lib/supabase/{client,server,admin}.ts`. Auth uses `getClaims()` (local JWT check, no network) in `middleware.ts` and `getAuthContext`; admin role is enforced in the `(admin)` layout and API routes, not in middleware.
- Admin: `app/(admin)/admin/*` (books, import, qdrant, ai-config, users, categories, statistics and more), `components/admin/*`, `app/api/v1/admin/*`, `lib/admin/`
- Other: `lib/i18n/` (dictionaries), `components/ui` and `components/layout` (shared UI), `types/database.ts`, `app/api/v1/feedback`
- Feedback and text corrections: AI answer 👍/👎 (`components/research/AnswerFeedbackModal.tsx`, `app/api/v1/feedback/ai`), reader "Report error" (`components/reader/TextReportModal.tsx`, `app/api/v1/reports/text`, matching in `lib/arabic/textMatch.ts`), admin review page `app/(admin)/admin/feedback` with routes `app/api/v1/admin/text-reports/[id]/{,accept,reject,retry}`. Accepting a report goes through `lib/admin/textCorrections.ts`: old page saved to `page_text_versions`, corrected page saved to `page_text_overrides`, then the page's Qdrant points are rebuilt by `lib/admin/reindex/reindexPage.ts` (status `pending_reindex` plus a retry if Qdrant fails).
- Region: Supabase is in Singapore (ap-southeast-1) and Qdrant in Seoul, so `vercel.json` pins functions to `sin1` (the Vercel default `iad1` made every DB call cross the ocean).
- Keep-alive: `vercel.json` runs `app/api/cron/keepalive` daily (reads Supabase and pings Qdrant so the free tiers don't pause). It only answers `Authorization: Bearer $CRON_SECRET`.
- Indexing and import: `workers/importer/*.py` (`index_qdrant_vectors.py`, `backfill_qdrant_text.py`, `sync_qdrant_volume_status.py`, `shamela_importer.py`, `bulk_shamela_to_hf.py`), `scripts/*.mjs`, and the `index_qdrant.bat` and `Import_Shamela_Books.bat` launchers

## Supabase
Migrations are in `supabase/migrations/` (0001–0019). Apply them in order; never edit an applied one, add a new file instead.
- Library: `books`, `authors`, `book_authors`, `book_editions`, `volumes`, `pages`, `text_blocks`, `book_sections`, `categories`, `book_summaries`, `embeddings`, `page_text_overrides`, `page_text_versions`
- Users: `profiles`, `user_roles`, `bookmarks`, `notes`, `personal_notes`, `search_history`, `conversations`, `messages`, `beta_invites`
- Workspace and AI: `notebooks`, `notebook_sources`, `notebook_messages`, `notebook_monthly_usage`, `gister_credits`, `ai_provider_settings`, `ai_feedback`, `text_reports`
- Ops: `app_settings`, `audit_logs`, `import_jobs`, `import_source_catalog`, `rate_limit_buckets`, `payment_orders`
- Key RPCs: `is_admin`, `hybrid_search`, `search_books_grouped`, `search_catalog`, `consume_rate_limit`, `consume_beta_invite`, `consume_gister_credit`, `consume_notebook_quota`, `claim_import_job`

## Qdrant (collection from `QDRANT_COLLECTION`)
- Vector: 768 dimensions, int8 scalar quantization, one point per sub-page chunk. The point id is a uuid5 of slug, volume, page and chunk index, so re-indexing is idempotent.
- Payload written by the indexer: `text_block_id` (`gz-<slug>-v<vol>-p<page>`), `book_id`, `book_slug`, `category_id`, `volume_number`, `page_number`, `chunk_index`, `layer` (matn or hashiya), `text` (normalized Arabic)
- Payload added by `backfill_qdrant_text.py`: `original_text` (keeps harakat), `book_title_ar`, `author_name_ar`, `volume_label`, `printed_page_number`, `section_title_ar`, `madhhab`
- Payload indexes: keyword on `book_id`, `category_id`, `book_slug` and `madhhab`; integer on `volume_number`; full-text on `text`

## Chunking and embedding
- Pages are cleaned of Shamela HTML and split by layer (matn and hawashi). Each layer is cut into ~1800-character chunks with 200 characters of overlap. Chunks under 10 normalized characters are skipped.
- The embedded input is `<Arabic book title> — <chunk text>`. Queries are embedded with the same model, `gemini-embedding-001` at 768 dimensions (`lib/search/embed.ts`).
- The `text` payload is diacritic-free and alif-normalized. Keep `lib/arabic/normalize.ts` and the Python `normalize_arabic_for_qdrant` in sync, or keyword matches will break.
- Indexing is resumable (`--resume`) and supports a daily chunk budget (`--max-chunks`).

## Env vars (names only; the template is `.env.example`, real values live in `.env.local`)
`NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `GEMINI_ADMIN_API_KEY`, `INDEXING_GEMINI_API_KEY` (or `INDEX`; indexer only), `GEMINI_PRIMARY_MODEL`, `GEMINI_SECONDARY_MODEL`, `GEMINI_DEEP_MODEL`, `GEMINI_UTILITY_MODEL`, `GEMINI_FALLBACK_MODELS`, `GEMINI_FIRST_TOKEN_MS`, `GEMINI_DEEP_FIRST_TOKEN_MS`, `GISTER_PRIMARY_MODEL`, `GISTER_ENFORCE_CREDITS`, `GROQ_API_KEY`, `GROQ_MODEL`, `OPENROUTER_ENABLED`, `OPENROUTER_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `QDRANT_URL`, `QDRANT_API_KEY`, `QDRANT_COLLECTION`, `HF_TOKEN`, `BOOK_STORAGE_CDN_URL`, `MAX_BETA_USERS`, `FREE_DAILY_AI_LIMIT`, `CRON_SECRET`, `BETA_INVITE_ONLY`, `BETA_INVITE_CODE`

## Commands (PowerShell, from the project root)
- `npm run dev` starts the dev server
- `npm run typecheck` runs `tsc --noEmit`; it must pass before any commit
- `npm run lint` and `npm run build` run the linter and the production build
- `npm test` runs the Arabic normalization tests (`node --test`)
- `npm run backup` exports Supabase tables to `backups/<time>/*.json` (git-ignored, holds user data); add `-- --all` for the big text tables, `-- --dry` to only count rows. Free Supabase has no automatic backups, so run it regularly. `npm run restore -- --from latest` is a dry run; add `--yes` to write (upsert, never deletes), `--env <file>` to target another project, `--with-auth` to re-create login accounts.
- `add_book.bat` (or `python workers/importer/add_book.py <shamela link | slug | id>`) is the one-book flow: imports the book from the local Shamela folder if it is missing, indexes only what is not in Qdrant yet within a daily chunk budget (`--budget`, default 900), then prints per-volume progress. Run it again after the Gemini quota resets (midnight Pacific) to continue. `--status` only reports.
- `python workers/importer/index_qdrant_vectors.py --book <slug> --resume` indexes a book (add `--all` for everything). `--resume` asks Qdrant which deterministic point ids already exist and embeds only the missing chunks, so a volume bigger than one day's quota finishes over several days. `volumes.is_indexed_in_qdrant` is only a hint (the status sync marks a volume "indexed" after a single point); trust Qdrant counts.
- `python workers/importer/backfill_qdrant_text.py` fills the text payloads and creates the payload indexes
- `python workers/importer/sync_qdrant_volume_status.py` syncs per-volume index status into Supabase

## Rules
- **Don't touch the fixed prev/next bar in the reader** (`TurathiReader.tsx`, the `fixed bottom-… inset-x-0 z-30` page navigation, class `reader-chrome-pager`). Its position, size and z-index stay as they are and no new elements go over it. The owner approved reader auto-hide (`html[data-reader-chrome='hidden']` in `globals.css`): the header, sub-header and mobile bottom nav slide away while reading, and in flip mode the pager (a raised gold capsule with arrows and the page number, `reader-pager-capsule`) fades out with them, so nothing is shown over the text while reading. The reader opens with the bars hidden, a tap on the text toggles them (scrolling never does) and they are overlays only: while the reader is open (`html[data-reader-mode]`) the text always starts at the very top and fills the screen, so toggling the bars never moves the text. `html[data-reader-paper]` paints the whole page with the reader's paper colour (book = pure white/black, digital = cream/dark).
- **API keys come from server env only.** Never use `NEXT_PUBLIC_` for secrets, never import `lib/supabase/admin.ts` or the AI, Qdrant and embed helpers into client components, and never send keys to the browser or into logs.
- **Book text is corrected through overrides, never by editing the HuggingFace files.** `page_text_overrides` is merged into each volume in `lib/library/compressedStorage.ts` (`applyPageOverrides`, re-checked every 30 s), so the reader, pages API, RAG and keyword search all see the correction. The server cannot write to HuggingFace.
- **Keep `lib/admin/reindex/chunker.ts` in sync with `workers/importer/index_qdrant_vectors.py`** (chunk size, overlap, layer split, normalization, point id). `npm test` checks the TypeScript version against the Python outputs.
- **Indexing, import and Qdrant management routes are admin-only.** Guard them with `requireAdminUser()` or `ctx.isAdmin`, and rely on RLS and `is_admin`, never on UI hiding alone.
- **Three separate Gemini keys in three Google accounts:** `GEMINI_API_KEY` (users), `GEMINI_ADMIN_API_KEY` (admin testing and admin re-index), `INDEXING_GEMINI_API_KEY` (batch indexing). The Python indexer must never fall back to `GEMINI_API_KEY`; with no indexing key it stops with an error. `FREE_DAILY_AI_LIMIT` is read from the Vercel env first (the code default is only used when it is unset), so change it in Vercel and redeploy.
- **Match the existing UI style.** Reuse `components/ui` and the current Tailwind tokens, gold accent, cream and dark surfaces, RTL support and the mobile-first layout. Don't introduce new UI libraries or a new look.
- **Keep this file current, in the same commit as the change.** When you add a feature, folder or route, a table or migration, an RPC, an env var name, a Qdrant payload or chunking change, a command, or a rule or gotcha that cost time, update the matching section here. Don't record bug fixes, UI tweaks or anything obvious from the code, and keep it short.
- Never commit `.env*`, `hf_staging/`, `__pycache__/` or `.next/`. Stage only the relevant source files.
- Remind the user to revisit the free-beta limits (20 users, `FREE_DAILY_AI_LIMIT`) when the beta ends.
