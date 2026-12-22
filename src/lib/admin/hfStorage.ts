// Server-only: how much of the Hugging Face dataset (the book files) is used.
// Read-only calls to the Hugging Face API with HF_TOKEN; cached 10 minutes. Returns null when it can't be read.

export interface HfStorageStats {
  repo: string;
  isPrivate: boolean;
  usedBytes: number;
  limitBytes: number;
  books: number;
  files: number;
  avgBookBytes: number;
  /** Rough count of further books of average size that still fit under the limit. */
  booksCanAdd: number;
  largest: { slug: string; bytes: number; files: number }[];
  measuredAt: string;
}

const DEFAULT_CDN = 'https://huggingface.co/datasets/noorudheenmuzammil09/funun-library/resolve/main';

function repoFromCdn(): string | null {
  const cdn = (process.env.BOOK_STORAGE_CDN_URL || DEFAULT_CDN).trim();
  const m = cdn.match(/^https:\/\/huggingface\.co\/datasets\/([^/]+\/[^/]+)\//);
  return m ? m[1] : null;
}

export function hfLimitBytes(): number {
  const gb = Number(process.env.HF_STORAGE_LIMIT_GB);
  return (Number.isFinite(gb) && gb > 0 ? gb : 100) * 1024 ** 3;
}

interface TreeEntry {
  type: 'file' | 'directory';
  path: string;
  size?: number;
}

export async function getHfStorageStats(): Promise<HfStorageStats | null> {
  const repo = repoFromCdn();
  if (!repo) return null;
  const token = (process.env.HF_TOKEN || '').trim();
  const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
  const opts = { headers, next: { revalidate: 600 }, signal: AbortSignal.timeout(20000) } as RequestInit;

  try {
    const infoRes = await fetch(
      `https://huggingface.co/api/datasets/${repo}?expand[]=usedStorage&expand[]=private`,
      opts
    );
    if (!infoRes.ok) return null;
    const info = (await infoRes.json()) as { usedStorage?: number; private?: boolean };

    // List every file (1000 per page, next page in the Link header).
    const perBook = new Map<string, { bytes: number; files: number }>();
    let files = 0;
    let listedBytes = 0;
    let url: string | null = `https://huggingface.co/api/datasets/${repo}/tree/main?recursive=true&limit=1000`;
    for (let page = 0; url && page < 50; page++) {
      const res: Response = await fetch(url, opts);
      if (!res.ok) return null;
      for (const e of (await res.json()) as TreeEntry[]) {
        if (e.type !== 'file') continue;
        files += 1;
        listedBytes += e.size || 0;
        const parts = e.path.split('/');
        if (parts[0] === 'books' && parts.length > 2) {
          const cur = perBook.get(parts[1]) || { bytes: 0, files: 0 };
          cur.bytes += e.size || 0;
          cur.files += 1;
          perBook.set(parts[1], cur);
        }
      }
      const next: RegExpMatchArray | null = (res.headers.get('link') || '').match(/<([^>]+)>;\s*rel="next"/);
      url = next ? next[1] : null;
    }

    const usedBytes = typeof info.usedStorage === 'number' ? info.usedStorage : listedBytes;
    const limitBytes = hfLimitBytes();
    const books = perBook.size;
    const bookBytes = Array.from(perBook.values()).reduce((s, b) => s + b.bytes, 0);
    const avgBookBytes = books > 0 ? bookBytes / books : 0;
    const free = Math.max(0, limitBytes - usedBytes);
    return {
      repo,
      isPrivate: Boolean(info.private),
      usedBytes,
      limitBytes,
      books,
      files,
      avgBookBytes,
      booksCanAdd: avgBookBytes > 0 ? Math.floor(free / avgBookBytes) : 0,
      largest: Array.from(perBook.entries())
        .map(([slug, v]) => ({ slug, ...v }))
        .sort((a, b) => b.bytes - a.bytes)
        .slice(0, 5),
      measuredAt: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}
