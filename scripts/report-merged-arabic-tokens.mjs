#!/usr/bin/env node
/**
 * REPORT-ONLY script (NO database writes).
 * Scans compressed book volumes (or Supabase text_blocks if populated) for
 * suspiciously merged Arabic tokens (>= 12 base letters) or HTML-tag-glued words
 * so they can be reviewed manually.
 */

import fs from 'node:fs';
import zlib from 'node:zlib';
import { createClient } from '@supabase/supabase-js';

function loadEnvLocal() {
  if (!fs.existsSync('.env.local')) return;
  const raw = fs.readFileSync('.env.local', 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.+)$/);
    if (!m) continue;
    const key = m[1];
    const val = m[2].trim().replace(/^["']|["']$/g, '');
    if (!process.env[key]) process.env[key] = val;
  }
}

loadEnvLocal();

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const CDN_BASE = (
  process.env.BOOK_STORAGE_CDN_URL ||
  'https://huggingface.co/datasets/noorudheenmuzammil09/funun-library/resolve/main'
).replace(/\/+$/, '');
const HF_TOKEN = (process.env.HF_TOKEN || '').trim();

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL or Supabase key in .env.local');
  process.exit(1);
}

const sb = createClient(SUPABASE_URL, SUPABASE_KEY);

const HARAKAT_OR_PUNCT_RE = /[\u064B-\u065F\u0670\u06D6-\u06ED\u0640\p{P}«»()[\]{}]/gu;
const TAG_GLUE_RE = /[\u0621-\u064A\u064B-\u065F]<[^>]+>[\u0621-\u064A]/g;

function inspectPageText(sourceLabel, pageNumber, rawText, findings) {
  if (typeof rawText !== 'string' || !rawText) return;

  const glued = rawText.match(TAG_GLUE_RE);
  if (glued) {
    for (const sample of glued.slice(0, 5)) {
      findings.tagGlued.push({ source: sourceLabel, page: pageNumber, sample });
    }
  }

  const stripped = rawText.replace(/<[^>]+>/g, ' ');
  for (const token of stripped.split(/\s+/)) {
    const base = token.replace(HARAKAT_OR_PUNCT_RE, '');
    if (base.length >= 12 && /^[\u0621-\u064A]+$/.test(base)) {
      findings.longTokens.push({
        source: sourceLabel,
        page: pageNumber,
        token,
        baseLength: base.length,
      });
    }
  }
}

async function main() {
  const maxVolumes = Number.parseInt(process.argv[2] || '5', 10);
  const findings = { tagGlued: [], longTokens: [] };

  const { data: volumes, error } = await sb
    .from('volumes')
    .select('storage_path, volume_number')
    .not('storage_path', 'is', null)
    .limit(maxVolumes);

  if (error) {
    console.error('Failed to query volumes:', error.message);
    process.exit(1);
  }

  const headers = HF_TOKEN ? { Authorization: `Bearer ${HF_TOKEN}` } : {};

  for (const vol of volumes || []) {
    const url = `${CDN_BASE}/${vol.storage_path.replace(/^\/+/, '')}`;
    const res = await fetch(url, { headers });
    if (!res.ok) {
      console.warn(`Skipped ${vol.storage_path} (HTTP ${res.status})`);
      continue;
    }
    const buf = Buffer.from(await res.arrayBuffer());
    const payload = JSON.parse(zlib.gunzipSync(buf).toString('utf8'));
    for (const [pageNum, text] of Object.entries(payload.pages || {})) {
      inspectPageText(vol.storage_path, pageNum, text, findings);
    }
  }

  console.log(`Scanned ${(volumes || []).length} volume(s) [REPORT-ONLY, NO DB WRITES].`);
  console.log(`- HTML-tag-glued boundaries: ${findings.tagGlued.length}`);
  if (findings.tagGlued.length > 0) {
    console.table(findings.tagGlued.slice(0, 20));
  }
  console.log(`- Suspiciously long Arabic tokens (>= 12 base letters): ${findings.longTokens.length}`);
  if (findings.longTokens.length > 0) {
    console.table(findings.longTokens.slice(0, 30));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
