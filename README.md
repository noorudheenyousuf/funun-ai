# Funun AI (فنون AI)

An AI-powered Islamic scholarly research and classical Arabic digital library platform inspired by the research precision of Usul AI and the traditional Arabic reading experience of Turathi.

## Architecture & Tech Stack
- **Frontend:** Next.js (App Router), TypeScript, Tailwind CSS — **Mobile-First PWA** (installable via Add to Home Screen) scaling seamlessly to desktop.
- **Database & Auth:** Supabase PostgreSQL + `pgvector` (20 normalized tables + strict Row-Level Security).
- **Dual Search Architecture:**
  - **Text Search (`/search`):** Exact & diacritic-free normalized Arabic keyword/phrase search.
  - **AI Search (`/research`):** Semantic retrieval + multi-model scholarly synthesis (**Google Gemini**, **OpenAI ChatGPT**, **Anthropic Claude**).
- **Authentication:** Google OAuth + Internal Funun User ID (`FN-XXXXX`) or Email & Password, with strict `ADMIN` / `USER` role separation.

## Local Development

```bash
npm install
cp .env.example .env.local
# Fill in NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
npm run dev
```

## Database Migrations (Supabase)
Apply the SQL files in `supabase/migrations/` in order inside your Supabase SQL Editor (or via Supabase CLI):
1. `0001_initial_schema.sql` — 20 normalized tables, `pgvector`, FTS triggers, user ID sequence.
2. `0002_rls_policies.sql` — Row-Level Security across all 20 tables.
3. `0003_seed_categories_ai.sql` — 10 classical Islamic disciplines & 3 AI provider configs.

## Deploying as a Mobile Web App (GitHub + Vercel / Render)

### Option A: Vercel (Recommended for Next.js — Free, No Sleep Delay)
1. Push this repository to **GitHub**.
2. Go to [vercel.com](https://vercel.com) → **Add New Project** → Import your GitHub repository.
3. Add your Environment Variables (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `NEXT_PUBLIC_SITE_URL`, and server-only AI keys).
4. Click **Deploy**. Open the live URL on your phone in Chrome/Safari and tap **Install App / Add to Home Screen**.

### Option B: Render
1. Push this repository to **GitHub**.
2. Create a **New Web Service** on [render.com](https://render.com) connected to your repo.
3. Set Build Command: `npm install && npm run build`, Start Command: `npm run start`.
4. Add the same Environment Variables and deploy.

## Verification Scripts
```bash
npm run typecheck
npm test
npm run build
```
