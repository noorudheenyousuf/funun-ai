// What the app keeps in the browser belongs to one account. When another account signs in on the
// same device, set the previous one's aside and bring back the new one's.

const OWNER_KEY = 'funun_owner';
const STASH = 'funun_stash:';
const PERSONAL = ['funun_recent_books', 'funun_pinned_chats', 'funun_phrase_highlights_'];
const DROP = ['funun_header_cache', 'funun_paid_plan'];

/** `isNew`: the account was only just made, so history with no recorded owner cannot be theirs. */
export function claimDevice(store: Storage, userId: string, isNew: boolean): boolean {
  const owner = store.getItem(OWNER_KEY) ?? (isNew ? 'earlier' : userId);
  if (owner !== userId) {
    const keys = Array.from({ length: store.length }, (_, i) => store.key(i) ?? '');
    for (const key of keys) {
      if (!PERSONAL.some((p) => key.startsWith(p))) continue;
      store.setItem(`${STASH}${owner}:${key}`, store.getItem(key) ?? '');
      store.removeItem(key);
    }
    const mine = `${STASH}${userId}:`;
    for (const key of keys.filter((k) => k.startsWith(mine))) {
      store.setItem(key.slice(mine.length), store.getItem(key) ?? '');
      store.removeItem(key);
    }
    DROP.forEach((key) => store.removeItem(key));
  }
  store.setItem(OWNER_KEY, userId);
  return owner !== userId;
}
