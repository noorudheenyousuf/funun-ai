#!/usr/bin/env node
// ============================================================================
// FUNUN AI — Restore a backup made by scripts/backup-supabase.mjs (no installs, Node 18+).
//
//   node scripts/restore-supabase.mjs --from latest                 DRY RUN: shows what would happen
//   node scripts/restore-supabase.mjs --from backups/<folder> --yes  really writes
//
// Options
//   --from <folder|latest>   backup folder (required)
//   --env <file>             read the TARGET project from this env file instead of .env.local
//                            (use it to restore into a NEW Supabase project, see below)
//   --with-auth              also re-create missing login accounts from auth-users.json
//   --only a,b,c             restore only these tables
//   --yes                    actually write (without it nothing is changed)
//
// How it writes: "upsert" — rows that exist are overwritten with the backup values, missing rows
// are added. Nothing is ever deleted, so restoring into the live project cannot remove newer data
// (it can overwrite a newer edit of the SAME row with the older backup value).
//
// Restoring into a NEW empty project: 1) run supabase/migrations 0001-0019 in its SQL editor,
// 2) put its URL + service key in e.g. .env.restore, 3) run with --env .env.restore --with-auth --yes.
// Re-created accounts get a random password: Google sign-in works at once, e-mail/password users
// must use "forgot password" (password hashes are not part of the backup).
// ============================================================================

import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const flag = (name) => argv.includes(name);
const opt = (name) => {
  const i = argv.indexOf(name);
  return i !== -1 ? argv[i + 1] : undefined;
};

const WRITE = flag('--yes');
const WITH_AUTH = flag('--with-auth');
const ONLY = opt('--only') ? new Set(opt('--only').split(',').map((s) => s.trim())) : null;

// Parents before children (foreign keys)
const ORDER = [
  'categories', 'authors', 'books', 'book_authors', 'book_editions', 'volumes', 'book_summaries',
  'book_sections', 'pages', 'text_blocks', 'embeddings',
  'profiles', 'user_roles', 'beta_invites',
  'conversations', 'messages',
  'bookmarks', 'notes', 'personal_notes', 'search_history',
  'notebooks', 'notebook_sources', 'notebook_messages', 'notebook_monthly_usage', 'notebook_testers', 'gister_credits',
  'ai_feedback', 'text_reports', 'book_requests', 'ai_usage', 'beta_members', 'beta_usage', 'book_opens', 'page_text_overrides', 'page_text_versions',
  'ai_provider_settings', 'app_settings', 'audit_logs', 'payment_orders',
  'import_source_catalog', 'import_jobs',
];

function loadEnv(file) {
  const env = { ...process.env };
  const path = file ? resolve(ROOT, file) : join(ROOT, '.env.local');
  if (!existsSync(path)) {
    console.error(`Env file not found: ${path}`);
    process.exit(1);
  }
  for (const raw of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#') || !line.includes('=')) continue;
    const i = line.indexOf('=');
    const key = line.slice(0, i).trim();
    const val = line.slice(i + 1).trim().replace(/^["']|["']$/g, '');
    // a file given with --env must win over variables already in the shell
    if (key && (file || env[key] === undefined)) env[key] = val;
  }
  return env;
}

const env = loadEnv(opt('--env'));
const SB_URL = (env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '');
const SB_KEY = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
if (!SB_URL || !SB_KEY) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in the env file.');
  process.exit(1);
}
const headers = { apikey: SB_KEY, 'Content-Type': 'application/json' };
if (!SB_KEY.startsWith('sb_secret_')) headers.Authorization = `Bearer ${SB_KEY}`;

// ---- locate the backup folder ----
let from = opt('--from');
if (!from) {
  console.error('Give a backup folder: --from latest  or  --from backups/<folder>');
  process.exit(1);
}
const backupsRoot = join(ROOT, 'backups');
if (from === 'latest') {
  if (!existsSync(backupsRoot)) {
    console.error('No backups/ folder yet. Run: npm run backup');
    process.exit(1);
  }
  const dirs = readdirSync(backupsRoot).filter((d) => statSync(join(backupsRoot, d)).isDirectory()).sort();
  if (dirs.length === 0) {
    console.error('backups/ is empty. Run: npm run backup');
    process.exit(1);
  }
  from = join(backupsRoot, dirs[dirs.length - 1]);
} else {
  from = resolve(ROOT, from);
}
if (!existsSync(from)) {
  console.error(`Backup folder not found: ${from}`);
  process.exit(1);
}

const readJson = (name) => {
  const p = join(from, name);
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null;
};

const host = new URL(SB_URL).host;
console.log(`Backup : ${from}`);
console.log(`Target : ${host}`);
console.log(WRITE ? 'Mode   : WRITE (upsert, nothing is deleted)\n' : 'Mode   : DRY RUN (nothing is changed; add --yes to write)\n');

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

async function targetCount(table) {
  const res = await fetchRetry(`${SB_URL}/rest/v1/${table}?select=*&limit=1`, {
    headers: { ...headers, Prefer: 'count=exact', Range: '0-0' },
  });
  if (!res.ok) return null;
  const total = Number((res.headers.get('content-range') || '').split('/')[1]);
  return Number.isFinite(total) ? total : 0;
}

// ---- 1. login accounts ----
if (WITH_AUTH) {
  const users = readJson('auth-users.json') || [];
  let created = 0;
  let existing = 0;
  let failed = 0;
  for (const u of users) {
    if (!u.email) continue;
    if (!WRITE) {
      existing += 1;
      continue;
    }
    const check = await fetchRetry(`${SB_URL}/auth/v1/admin/users/${u.id}`, { headers });
    if (check.ok) {
      existing += 1;
      continue;
    }
    const res = await fetchRetry(`${SB_URL}/auth/v1/admin/users`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        id: u.id,
        email: u.email,
        email_confirm: true,
        password: randomBytes(24).toString('base64url'),
        user_metadata: u.user_metadata || {},
        app_metadata: u.app_metadata || {},
      }),
    });
    if (res.ok) created += 1;
    else {
      failed += 1;
      console.log(`  ! account ${u.email}: HTTP ${res.status}`);
    }
  }
  console.log(
    WRITE
      ? `Accounts: ${created} created, ${existing} already existed, ${failed} failed\n`
      : `Accounts: ${users.length} in the backup (would be created if missing)\n`
  );
}

// ---- 2. tables ----
async function upsertChunk(table, rows) {
  const res = await fetchRetry(`${SB_URL}/rest/v1/${table}`, {
    method: 'POST',
    headers: { ...headers, Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify(rows),
  });
  if (res.ok) return null;
  const text = await res.text().catch(() => '');
  return `HTTP ${res.status} ${text.slice(0, 160).replace(/\s+/g, ' ')}`;
}

const CHUNK = 500;
const retry = []; // chunks that failed once (e.g. a parent row restored later)
let totalRows = 0;

for (const table of ORDER) {
  if (ONLY && !ONLY.has(table)) continue;
  const rows = readJson(`${table}.json`);
  if (!rows) continue;

  if (!WRITE) {
    const now = await targetCount(table);
    console.log(
      `  ${table.padEnd(26)} backup ${String(rows.length).padStart(6)} rows | target now ${
        now === null ? 'table missing!' : now
      }`
    );
    continue;
  }

  let ok = 0;
  let lastError = null;
  for (let i = 0; i < rows.length; i += CHUNK) {
    const chunk = rows.slice(i, i + CHUNK);
    const err = await upsertChunk(table, chunk);
    if (err) {
      retry.push({ table, chunk });
      lastError = err;
    } else ok += chunk.length;
  }
  totalRows += ok;
  console.log(
    `  ${table.padEnd(26)} ${ok}/${rows.length} rows${lastError ? `  (retrying later: ${lastError})` : ''}`
  );
}

if (WRITE && retry.length > 0) {
  console.log('\nRetrying chunks that failed (their parent rows should exist now)…');
  let stillFailed = 0;
  for (const { table, chunk } of retry) {
    const err = await upsertChunk(table, chunk);
    if (err) {
      // last resort: row by row so one bad row does not block the rest
      for (const row of chunk) {
        const e = await upsertChunk(table, [row]);
        if (e) {
          stillFailed += 1;
          console.log(`  ! ${table}: ${e}`);
        } else totalRows += 1;
      }
    } else totalRows += chunk.length;
  }
  if (stillFailed > 0) console.log(`\n${stillFailed} row(s) could NOT be restored (see lines above).`);
}

console.log(WRITE ? `\nDone. ${totalRows} rows restored.` : '\nDry run finished. Nothing was changed.');
