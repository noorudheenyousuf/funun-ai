/**
 * Fetches all rows from a Supabase table by paginating in 1,000-row chunks,
 * bypassing PostgREST's default 1,000-row response cap.
 *
 * Callers MUST apply a deterministic ORDER BY ending in a unique column (e.g. `id`),
 * otherwise rows can be skipped/duplicated between pages.
 *
 * A failing page is retried and, if it keeps failing, this THROWS. It never returns
 * a silently truncated list (which used to get cached for an hour and make books vanish).
 */
export async function fetchAllRows<T>(
  fetchPage: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>,
  pageSize = 1000
): Promise<T[]> {
  const all: T[] = [];
  let from = 0;

  while (true) {
    const to = from + pageSize - 1;
    let data: unknown[] | null = null;
    let lastError: unknown = null;

    for (let attempt = 1; attempt <= 3; attempt++) {
      const res = await fetchPage(from, to);
      if (!res.error && res.data) {
        data = res.data;
        lastError = null;
        break;
      }
      lastError = res.error ?? new Error('Empty response');
      await new Promise((r) => setTimeout(r, 250 * attempt));
    }

    if (!data) {
      const msg =
        lastError && typeof lastError === 'object' && 'message' in lastError
          ? String((lastError as { message: unknown }).message)
          : String(lastError);
      throw new Error(`fetchAllRows failed at rows ${from}-${to}: ${msg}`);
    }

    if (data.length === 0) break;
    all.push(...(data as T[]));
    if (data.length < pageSize) break;
    from += pageSize;
  }

  return all;
}
