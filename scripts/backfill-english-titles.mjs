#!/usr/bin/env node
/**
 * Backfills scholarly English transliterations (`books.title_en` and `authors.name_en`)
 * for all existing records whose English field is empty or still contains raw Arabic.
 *
 * Uses optional Gemini free-tier batching if `GEMINI_API_KEY` is available, and
 * automatically falls back to our 100% offline zero-credit transliteration engine
 * (`src/lib/arabic/transliterate.ts`).
 */

import fs from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import {
  hasLatinText,
  transliterateArabicToLatin,
} from '../src/lib/arabic/transliterate.ts';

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
const GEMINI_KEY = (process.env.GEMINI_API_KEY || '').trim();

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error('Missing Supabase credentials in .env.local');
  process.exit(1);
}

const sb = createClient(SUPABASE_URL, SUPABASE_KEY);

async function geminiBatchTransliterate(items) {
  if (!GEMINI_KEY || items.length === 0) return null;
  const prompt = [
    'Transliterate each classical Arabic Islamic book title or scholar name into clean scholarly Latin script (e.g. "Tuhfat al-Muhtaj fi Sharh al-Minhaj", "Ibn Hajar al-Haytami").',
    'Return ONLY a JSON array of strings in the exact same order and length as the input array.',
    'Input:',
    JSON.stringify(items.map((x) => x.ar)),
  ].join('\n');

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(GEMINI_KEY)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.1 },
        }),
      }
    );
    if (!res.ok) return null;
    const json = await res.json();
    const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) return null;
    const parsed = JSON.parse(rawText);
    if (!Array.isArray(parsed) || parsed.length !== items.length) return null;
    return parsed.map((v, i) =>
      typeof v === 'string' && hasLatinText(v) ? v.trim() : transliterateArabicToLatin(items[i].ar)
    );
  } catch {
    return null;
  }
}

async function backfillTable(table, arCol, enCol) {
  const { data: rows, error } = await sb
    .from(table)
    .select(`id, ${arCol}, ${enCol}`)
    .limit(5000);

  if (error) {
    console.error(`Failed to read ${table}:`, error.message);
    return;
  }

  const todo = (rows || []).filter((r) => r[arCol] && !hasLatinText(r[enCol]));
  console.log(`[${table}] total=${rows?.length || 0}, needs_english=${todo.length}`);

  const BATCH_SIZE = 40;
  let updated = 0;

  for (let i = 0; i < todo.length; i += BATCH_SIZE) {
    const slice = todo.slice(i, i + BATCH_SIZE).map((r) => ({ id: r.id, ar: r[arCol] }));
    const aiResults = await geminiBatchTransliterate(slice);
    const translations =
      aiResults || slice.map((item) => transliterateArabicToLatin(item.ar));

    for (let j = 0; j < slice.length; j++) {
      const enVal = translations[j];
      if (!enVal) continue;
      const { error: upErr } = await sb
        .from(table)
        .update({ [enCol]: enVal })
        .eq('id', slice[j].id);
      if (!upErr) updated++;
    }
    console.log(
      `[${table}] batch ${Math.floor(i / BATCH_SIZE) + 1}: updated ${Math.min(i + BATCH_SIZE, todo.length)}/${todo.length} (${aiResults ? 'Gemini' : 'Offline Lexicon'})`
    );
  }

  console.log(`[${table}] Done. Updated ${updated} rows.`);
}

async function main() {
  await backfillTable('authors', 'name_ar', 'name_en');
  await backfillTable('books', 'title_ar', 'title_en');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
