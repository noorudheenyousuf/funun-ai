import type { createServerSupabaseClient } from '@/lib/supabase/server';
import { loadPageBlocksFromStorage } from '@/lib/library/compressedStorage';

type ServerSupabase = Awaited<ReturnType<typeof createServerSupabaseClient>>;

/**
 * Loads the stored (raw, markup-bearing) text of ONE page, in the same priority the reader uses:
 *   1. admin correction (page_text_overrides)
 *   2. compressed volume file (volumes.storage_path -> HuggingFace / Storage)
 *   3. legacy text_blocks rows
 * Server-only. Returns null when the page cannot be found.
 */
export async function loadRawPageText(
  supabase: ServerSupabase,
  bookId: string,
  volumeNumber: number,
  pageNumber: number
): Promise<string | null> {
  const { data: override } = await supabase
    .from('page_text_overrides')
    .select('text')
    .eq('book_id', bookId)
    .eq('volume_number', volumeNumber)
    .eq('page_number', pageNumber)
    .maybeSingle();
  if (override?.text) return override.text as string;

  const { data: volume } = await supabase
    .from('volumes')
    .select('storage_path')
    .eq('book_id', bookId)
    .eq('volume_number', volumeNumber)
    .not('storage_path', 'is', null)
    .limit(1)
    .maybeSingle();

  if (volume?.storage_path) {
    const blocks = await loadPageBlocksFromStorage(volume.storage_path as string, pageNumber);
    if (blocks.length > 0) return blocks.map((b) => b.original_text).join('\n');
  }

  const { data: rows } = await supabase
    .from('text_blocks')
    .select('original_text, block_position')
    .eq('book_id', bookId)
    .eq('volume_number', volumeNumber)
    .eq('page_number', pageNumber)
    .order('block_position', { ascending: true });
  if (rows && rows.length > 0) {
    return rows.map((r) => r.original_text as string).join('\n');
  }
  return null;
}
