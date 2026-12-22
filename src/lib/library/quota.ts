import { getPerUserStorageMap } from '@/lib/admin/telemetry';

/** Per-reader space for saved items. Change USER_STORAGE_LIMIT_MB in Vercel (default 5). */
export function getUserStorageLimitBytes(): number {
  return Math.max(1, Number(process.env.USER_STORAGE_LIMIT_MB || 5) || 5) * 1024 * 1024;
}

/**
 * Returns an error message when the reader is over their space limit, otherwise null.
 * Fails open (returns null) if usage cannot be measured, so a monitoring hiccup never blocks saving.
 */
export async function checkStorageQuota(userId: string, isAdmin: boolean): Promise<string | null> {
  if (isAdmin) return null;
  try {
    const map = await getPerUserStorageMap([userId], new Map());
    const used = map[userId]?.totalBytes ?? 0;
    if (used >= getUserStorageLimitBytes()) {
      const mb = Math.round(getUserStorageLimitBytes() / 1024 / 1024);
      return `You have used all your ${mb} MB of saved space. Delete old notes, chats or bookmarks to save more.`;
    }
  } catch {
    return null;
  }
  return null;
}
