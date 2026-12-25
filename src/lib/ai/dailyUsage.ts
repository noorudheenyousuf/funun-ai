import { createServiceRoleClient } from '@/lib/supabase/admin';
import { getFreeDailyAiLimit } from '@/lib/ai/providers';

/** AI questions a reader has left today, from the counter the chat route keeps. Null when unknown. */
export async function getDailyAiUsage(userId: string): Promise<{ limit: number; left: number } | null> {
  const db = createServiceRoleClient();
  if (!db) return null;
  const { data, error } = await db
    .from('rate_limit_buckets')
    .select('window_start, request_count')
    .eq('bucket_key', `ai_chat_daily:${userId}`)
    .maybeSingle();
  if (error) return null;
  const limit = getFreeDailyAiLimit();
  const current = data && Date.now() - new Date(data.window_start as string).getTime() < 86_400_000;
  return { limit, left: Math.max(0, limit - (current ? Number(data.request_count) : 0)) };
}

/** True while a free reader still has a deep-model answer for today. Unknown counts as no. */
export async function hasFreeDeepLeft(userId: string, limit: number): Promise<boolean> {
  const db = createServiceRoleClient();
  if (!db || limit <= 0) return false;
  const { data, error } = await db
    .from('rate_limit_buckets')
    .select('window_start, request_count')
    .eq('bucket_key', `ai_deep_daily:${userId}`)
    .maybeSingle();
  if (error) return false;
  const current = data && Date.now() - new Date(data.window_start as string).getTime() < 86_400_000;
  return !current || Number(data.request_count) < limit;
}
