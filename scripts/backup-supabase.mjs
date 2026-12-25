#!/usr/bin/env node
// ============================================================================
// FUNUN AI — Supabase data backup (no installs needed, Node 18+).
//
//   node scripts/backup-supabase.mjs           user data + library catalog  -> backups/<time>/
//   node scripts/backup-supabase.mjs --all     also the big text tables (pages, text_blocks, ...)
//   node scripts/backup-supabase.mjs --dry     only count rows, write nothing
//
// Reads NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from .env.local (never printed).
// Writes one JSON file per table plus auth-users.json (ids, emails, metadata; NO password hashes)
// and manifest.json. The backups/ folder is git-ignored: it contains user data, keep it private.
// The database schema itself is in supabase/migrations (0001-0019), so it is not exported here.
// ============================================================================

import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = new Set(process.argv.slice(2));
const DRY = args.has('--dry');
const ALL = args.has('--all');

// Users' own data + settings + the small library catalog
const CORE_TABLES = [
  'profiles', 'user_roles', 'beta_invites',
  'bookmarks', 'notes', 'personal_notes', 'search_history',
  'conversations', 'messages',
  'notebooks', 'notebook_sources', 'notebook_messages', 'notebook_monthly_usage', 'notebook_testers', 'gister_credits',
  'ai_feedback', 'text_reports', 'book_requests', 'ai_usage', 'beta_members', 'beta_usage', 'book_opens', 'page_text_overrides', 'page_text_versions',
  'ai_provider_settings', 'app_settings', 'audit_logs', 'payment_orders',
  'categories', 'authors', 'books', 'book_authors', 'book_editions', 'volumes', 'book_summaries',
];
// Large, re-importable book content
const BIG_TABLES = ['pages', 'text_blocks', 'book_sections', 'embeddings', 'import_jobs', 'import_source_catalog'];

function loadEnv() {
  const env = { ...process.env };
  for (const file of ['.env.local', '.env']) {
    const path = join(ROOT, file);
    if (!existsSync(path)) continue;
    for (const raw of readFileSync(path, 'utf8').split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line.startsWith('#') || !line.includes('=')) continue;
      const i = line.indexOf('=');
      const key = line.slice(0, i).trim();
      const val = line.slice(i + 1).trim().replace(/^["']|["']$/g, '');
      if (key && env[key] === undefined) env[key] = val;
    }
  }
  return env;
}

const env = loadEnv();
const SB_URL = (env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '');
const SB_KEY = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
if (!SB_URL || !SB_KEY) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local');
  process.exit(1);
}

const headers = { apikey: SB_KEY, Accept: 'application/json' };
if (!SB_KEY.startsWith('sb_secret_')) headers.Authorization = `Bearer ${SB_KEY}`;

// Network blips (timeouts) are retried a few times instead of aborting the whole run
async function fetchRetry(url, init, tries = 5) {
  let last;
  for (let attempt = 1; attempt <= tries; attempt += 1) {
    try {
      return await fetch(url, init);
    } catch (err) {
      last = err;
      await new Promise((r) => setTimeout(r, 1500 * attempt));
    }
  }
  throw new Error('Network error after ' + tries + ' tries: ' + (last && last.cause && last.cause.code ? last.cause.code : last));
}

async function countRows(table) {
  const res = await fetchRetry(`${SB_URL}/rest/v1/${table}?select=*&limit=1`, {
    headers: { ...headers, Prefer: 'count=exact', Range: '0-0' },
  });
  if (!res.ok) return { error: `HTTP ${res.status}` };
  const range = res.headers.get('content-range') || '';
  const total = Number(range.split('/')[1]);
  return { count: Number.isFinite(total) ? total : null };
}

async function fetchPage(table, from, to, ordered) {
  const order = ordered ? '&order=id.asc' : '';
  return fetchRetry(`${SB_URL}/rest/v1/${table}?select=*${order}`, {
    headers: { ...headers, Range: `${from}-${to}`, 'Range-Unit': 'items' },
  });
}

async function exportTable(table) {
  const rows = [];
  const PAGE = 1000;
  let ordered = true;
  for (let from = 0; ; from += PAGE) {
    let res = await fetchPage(table, from, from + PAGE - 1, ordered);
    if (res.status === 400 && ordered) {
      ordered = false; // table has no "id" column
      res = await fetchPage(table, from, from + PAGE - 1, false);
    }
    if (!res.ok && res.status !== 206) return { error: `HTTP ${res.status}` };
    const batch = await res.json();
    rows.push(...batch);
    if (batch.length < PAGE) break;
  }
  return { rows };
}

async function exportAuthUsers() {
  const users = [];
  for (let page = 1; ; page += 1) {
    const res = await fetchRetry(`${SB_URL}/auth/v1/admin/users?page=${page}&per_page=1000`, { headers });
    if (!res.ok) return { error: `HTTP ${res.status}` };
    const data = await res.json();
    const batch = data.users || [];
    users.push(...batch);
    if (batch.length < 1000) break;
  }
  // keep identity info only; password hashes are not exposed by this API anyway
  return {
    rows: users.map((u) => ({
      id: u.id,
      email: u.email,
      phone: u.phone,
      created_at: u.created_at,
      last_sign_in_at: u.last_sign_in_at,
      email_confirmed_at: u.email_confirmed_at,
      app_metadata: u.app_metadata,
      user_metadata: u.user_metadata,
    })),
  };
}

const tables = ALL ? [...CORE_TABLES, ...BIG_TABLES] : CORE_TABLES;
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const outDir = join(ROOT, 'backups', stamp);
if (!DRY) mkdirSync(outDir, { recursive: true });

console.log(DRY ? 'DRY RUN (counting only)\n' : `Backing up to backups/${stamp}/\n`);
const manifest = { created_at: new Date().toISOString(), tables: {}, skipped: {} };

for (const table of tables) {
  if (DRY) {
    const r = await countRows(table);
    if (r.error) {
      manifest.skipped[table] = r.error;
      console.log(`  - ${table.padEnd(26)} skipped (${r.error})`);
    } else {
      console.log(`  ✓ ${table.padEnd(26)} ${r.count ?? '?'} rows`);
    }
    continue;
  }
  const r = await exportTable(table);
  if (r.error) {
    manifest.skipped[table] = r.error;
    console.log(`  - ${table.padEnd(26)} skipped (${r.error})`);
    continue;
  }
  writeFileSync(join(outDir, `${table}.json`), JSON.stringify(r.rows, null, 1), 'utf8');
  manifest.tables[table] = r.rows.length;
  console.log(`  ✓ ${table.padEnd(26)} ${r.rows.length} rows`);
}

if (!DRY) {
  const auth = await exportAuthUsers();
  if (auth.error) {
    manifest.skipped['auth-users'] = auth.error;
    console.log(`  - auth-users                 skipped (${auth.error})`);
  } else {
    writeFileSync(join(outDir, 'auth-users.json'), JSON.stringify(auth.rows, null, 1), 'utf8');
    manifest.tables['auth-users'] = auth.rows.length;
    console.log(`  ✓ auth-users                 ${auth.rows.length} users`);
  }
  writeFileSync(join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
  console.log(`\nDone. Keep this folder private (it holds user data): backups/${stamp}/`);
}
