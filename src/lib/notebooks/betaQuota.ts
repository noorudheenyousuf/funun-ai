/** Server-only: how many files readers may add during the beta. */
import type { SupabaseClient } from '@supabase/supabase-js';
import { BETA_LIMITS } from './sourceTypes';

/**
 * Counts a file that was just registered. Returns the reason when it goes over a limit; the caller
 * then removes the file again. Counting after the insert keeps parallel requests inside the limit.
 */
export async function countBetaUpload(db: SupabaseClient, uploadId: string, userId: string): Promise<string | null> {
  const { error } = await db.from('notebook_upload_usage').insert({ upload_id: uploadId, user_id: userId });
  if (error) return 'Adding files is not open yet.';
  const dayAgo = new Date(Date.now() - 24 * 3600_000).toISOString();
  const [mine, today] = await Promise.all([
    db.from('notebook_uploads').select('id', { count: 'exact', head: true }).eq('user_id', userId).neq('status', 'failed'),
    db.from('notebook_upload_usage').select('upload_id', { count: 'exact', head: true }).gte('created_at', dayAgo),
  ]);
  if (mine.error || today.error) return 'The file could not be added. Please try again.';
  if ((mine.count || 0) > BETA_LIMITS.filesPerUser) {
    return `You can keep ${BETA_LIMITS.filesPerUser} files during the beta. Delete one to add another.`;
  }
  if ((today.count || 0) > BETA_LIMITS.filesPerDay) {
    return "Today's limit for new files is used up for all readers. Please try again tomorrow.";
  }
  return null;
}

/** The file used no AI quota (refused, or removed before it was read), so it does not count. */
export async function refundBetaUpload(db: SupabaseClient, uploadId: string): Promise<void> {
  await db.from('notebook_upload_usage').delete().eq('upload_id', uploadId);
}
