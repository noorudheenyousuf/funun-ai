import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Password sign-in throttle, kept in `rate_limit_buckets` (service role only).
 * User IDs are sequential (FN-10001, FN-10002, ...), so anyone can guess one and try passwords on it.
 *
 * Two counters per account: a strict one per network address, and a looser one across all addresses.
 * A single stranger therefore blocks only themselves, not the account's owner.
 */
export const LOGIN_BLOCK_MINUTES = 15;
const BLOCK_MS = LOGIN_BLOCK_MINUTES * 60_000;
export const MAX_ATTEMPTS_PER_ADDRESS = 5;
export const MAX_ATTEMPTS_PER_ACCOUNT = 20;
const KEY_PREFIX = 'login:';
const TABLE = 'rate_limit_buckets';

/** Hashed, so no email or IP address is stored. */
function bucketKeys(account: string, ip: string) {
  const hash = (value: string) => createHash('sha256').update(value).digest('hex');
  const id = account.trim().toLowerCase();
  return {
    address: `${KEY_PREFIX}ip:${hash(`${id}|${ip}`)}`,
    account: `${KEY_PREFIX}acc:${hash(id)}`,
  };
}

/**
 * Counts one attempt; false when the limit is already used up. `window_start` holds the time of the
 * last counted attempt, so a block lasts the full period. Each write only succeeds if the row is
 * unchanged since it was read, so parallel requests cannot slip past the limit.
 */
async function consume(db: SupabaseClient, key: string, limit: number): Promise<boolean> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const { data: row, error } = await db
      .from(TABLE)
      .select('window_start, request_count')
      .eq('bucket_key', key)
      .maybeSingle();
    if (error) throw new Error(error.message);

    const now = Date.now();
    const next = { window_start: new Date(now).toISOString(), request_count: 1 };

    if (!row) {
      const { error: insertError } = await db.from(TABLE).insert({ bucket_key: key, ...next });
      if (!insertError) return true;
      if (insertError.code !== '23505') throw new Error(insertError.message);
      continue; // another request created the row first
    }

    if (now - new Date(row.window_start).getTime() < BLOCK_MS) {
      if (row.request_count >= limit) return false;
      next.request_count = row.request_count + 1;
    }

    const { data: updated, error: updateError } = await db
      .from(TABLE)
      .update(next)
      .eq('bucket_key', key)
      .eq('request_count', row.request_count)
      .eq('window_start', row.window_start)
      .select('bucket_key');
    if (updateError) throw new Error(updateError.message);
    if (updated?.length) return true;
  }
  return false; // many simultaneous attempts on one account
}

/** Call before checking the password. A database failure lets the sign-in go on rather than locking everyone out. */
export async function consumeLoginAttempt(db: SupabaseClient, account: string, ip: string): Promise<boolean> {
  const keys = bucketKeys(account, ip);
  try {
    return (
      (await consume(db, keys.address, MAX_ATTEMPTS_PER_ADDRESS)) &&
      (await consume(db, keys.account, MAX_ATTEMPTS_PER_ACCOUNT))
    );
  } catch (err) {
    console.error('[login throttle] unavailable:', err instanceof Error ? err.message : err);
    return true;
  }
}

/** Call after a correct password, so earlier typos are forgotten. */
export async function clearLoginAttempts(db: SupabaseClient, account: string, ip: string): Promise<void> {
  const keys = bucketKeys(account, ip);
  const { error } = await db.from(TABLE).delete().in('bucket_key', [keys.address, keys.account]);
  if (error) console.error('[login throttle] could not clear:', error.message);
}

/** Daily cleanup (keep-alive cron): drops counters that no longer block anyone. */
export async function purgeOldLoginAttempts(db: SupabaseClient): Promise<void> {
  await db
    .from(TABLE)
    .delete()
    .like('bucket_key', `${KEY_PREFIX}%`)
    .lt('window_start', new Date(Date.now() - BLOCK_MS).toISOString());
}
