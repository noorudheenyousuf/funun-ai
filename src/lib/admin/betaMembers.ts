// Server-only: data for the admin Beta 20 page.

import { createServiceRoleClient } from '@/lib/supabase/admin';
import { getBetaLimit, pacificDay } from '@/lib/ai/beta';
import { envKey } from '@/lib/ai/keys';

export interface BetaPerson {
  id: string;
  name: string;
  code: string;
  email: string;
}

export interface BetaMember extends BetaPerson {
  /** Questions per day for the last 7 days, today last */
  days: number[];
}

export interface BetaOverview {
  members: BetaMember[];
  /** Accounts that can still be added */
  others: BetaPerson[];
  limit: number;
  /** ok | missing | same (as the readers' key, which will be billed) */
  key: 'ok' | 'missing' | 'same';
  state: 'ok' | 'failed' | 'no-table';
}

const DAY = 86_400_000;

export async function getBetaOverview(): Promise<BetaOverview> {
  const betaKey = envKey('GEMINI_BETA_API_KEY');
  const out: BetaOverview = {
    members: [],
    others: [],
    limit: 0,
    key: !betaKey ? 'missing' : betaKey === envKey('GEMINI_API_KEY') ? 'same' : 'ok',
    state: 'failed',
  };
  const db = createServiceRoleClient();
  if (!db) return out;

  // Noon keeps "n days ago" on the right date when the clocks change
  const noon = Date.parse(`${pacificDay()}T12:00:00Z`);
  const days = Array.from({ length: 7 }, (_, i) => new Date(noon - (6 - i) * DAY).toISOString().slice(0, 10));

  const [limit, members, usage, profiles, admins] = await Promise.all([
    getBetaLimit(),
    db.from('beta_members').select('user_id').order('created_at'),
    db.from('beta_usage').select('user_id, day, questions').gte('day', days[0]),
    db.from('profiles').select('id, full_name, user_code, email, is_active').order('created_at', { ascending: false }).limit(1000),
    db.from('user_roles').select('user_id').eq('role', 'ADMIN'),
  ]);
  out.limit = limit;
  const error = members.error || usage.error || profiles.error || admins.error;
  if (error) {
    out.state = error.code === '42P01' || error.code === 'PGRST205' ? 'no-table' : 'failed';
    return out;
  }

  const person = (p: { id: string; full_name: string | null; user_code: string; email: string }): BetaPerson => ({
    id: p.id,
    name: p.full_name || 'Reader',
    code: p.user_code,
    email: p.email,
  });
  const memberIds = (members.data || []).map((m) => m.user_id as string);
  const known = new Map((profiles.data || []).map((p) => [p.id as string, person(p)]));
  // A member older than the newest 1000 accounts
  const missing = memberIds.filter((id) => !known.has(id));
  if (missing.length > 0) {
    const { data } = await db.from('profiles').select('id, full_name, user_code, email').in('id', missing);
    for (const p of data || []) known.set(p.id, person(p));
  }

  out.members = memberIds.flatMap((id) => {
    const p = known.get(id);
    if (!p) return [];
    const mine = new Map((usage.data || []).filter((u) => u.user_id === id).map((u) => [u.day as string, Number(u.questions)]));
    return [{ ...p, days: days.map((d) => mine.get(d) || 0) }];
  });
  const skip = new Set([...memberIds, ...(admins.data || []).map((a) => a.user_id as string)]);
  out.others = (profiles.data || []).filter((p) => p.is_active && !skip.has(p.id)).map(person);
  out.state = 'ok';
  return out;
}
