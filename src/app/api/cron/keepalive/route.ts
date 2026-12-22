import { NextResponse } from 'next/server';
import { createServiceRoleClient } from '@/lib/supabase/admin';
import { purgeOldLoginAttempts } from '@/lib/auth/loginThrottle';
import { getQdrantCollectionStatus, isQdrantConfigured } from '@/lib/search/qdrant';

export const maxDuration = 30;
export const dynamic = 'force-dynamic';

/**
 * GET /api/cron/keepalive
 * Called once a day by Vercel Cron (see vercel.json). A tiny read on Supabase and Qdrant counts as
 * activity, so the free-tier projects are not paused/suspended for inactivity.
 *
 * Vercel sends `Authorization: Bearer <CRON_SECRET>`; anything else is rejected, and without a
 * configured CRON_SECRET the route stays closed. Returns only ok/failed flags, never data or keys.
 */
export async function GET(request: Request) {
  const secret = (process.env.CRON_SECRET || '').trim();
  if (!secret) {
    return NextResponse.json({ error: 'CRON_SECRET is not configured.' }, { status: 503 });
  }
  if (request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }

  let supabaseOk = false;
  try {
    const db = createServiceRoleClient();
    if (db) {
      const { error } = await db.from('app_settings').select('key').limit(1);
      supabaseOk = !error;
      if (supabaseOk) await purgeOldLoginAttempts(db);
    }
  } catch {
    supabaseOk = false;
  }

  let qdrantOk: boolean | null = null; // null = not configured
  if (isQdrantConfigured()) {
    try {
      qdrantOk = (await getQdrantCollectionStatus()).reachable;
    } catch {
      qdrantOk = false;
    }
  }

  return NextResponse.json(
    { ok: supabaseOk && qdrantOk !== false, supabase: supabaseOk, qdrant: qdrantOk },
    { status: supabaseOk ? 200 : 502 }
  );
}
