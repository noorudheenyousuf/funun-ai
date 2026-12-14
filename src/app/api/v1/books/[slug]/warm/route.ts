import { NextResponse } from 'next/server';
import { getCachedBookStaticBundle } from '@/lib/library/bookCache';
import { loadCompressedVolume } from '@/lib/library/compressedStorage';

/**
 * GET /api/v1/books/[slug]/warm
 * Pre-warms the book's first compressed HuggingFace volume in server RAM LRU cache
 * when the user lands on Book Details, making "Start Reading" open near-instantly.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const bundle = await getCachedBookStaticBundle(slug);
  const firstStoragePath = bundle?.volumes.find((v) => Boolean(v.storage_path))?.storage_path;

  if (!firstStoragePath) {
    return NextResponse.json({ warmed: false });
  }

  const vol = await loadCompressedVolume(firstStoragePath);
  return NextResponse.json({ warmed: Boolean(vol) });
}
