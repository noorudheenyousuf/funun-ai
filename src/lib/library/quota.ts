import { getPerUserStorageMap } from '@/lib/admin/telemetry';
import { getUserPlan } from '@/lib/ai/planStore';

/**
 * Space for saved items (bookmarks, notes, highlights, favourite books). AI chats are not counted:
 * only the latest 30 are kept. Admins have no limit.
 * Free readers: FREE_STORAGE_LIMIT_KB (default 500). Paid plan: USER_STORAGE_LIMIT_MB (default 5).
 */
export function getUserStorageLimitBytes(hasPlan: boolean): number {
  return hasPlan
    ? Math.max(1, Number(process.env.USER_STORAGE_LIMIT_MB || 5) || 5) * 1024 * 1024
    : Math.max(1, Number(process.env.FREE_STORAGE_LIMIT_KB || 500) || 500) * 1024;
}

/**
 * Returns an error message when the reader is over their space limit, otherwise null.
 * Fails open (returns null) if usage cannot be measured, so a monitoring hiccup never blocks saving.
 */
export async function checkStorageQuota(userId: string, isAdmin: boolean): Promise<string | null> {
  if (isAdmin) return null;
  try {
    const [map, plan] = await Promise.all([getPerUserStorageMap([userId], new Map()), getUserPlan(userId)]);
    const saved = map[userId];
    const used = saved ? saved.bookmarksBytes + saved.annotationsBytes : 0;
    if (used >= getUserStorageLimitBytes(Boolean(plan))) {
      return 'Your saved space is full. Delete old notes or bookmarks to save more.';
    }
  } catch {
    return null;
  }
  return null;
}
