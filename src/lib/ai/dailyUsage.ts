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
