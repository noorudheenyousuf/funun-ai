/**
 * Server-only Query Embedding Helper (768 dimensions)
 * Uses Google Gemini (`gemini-embedding-001`).
 * NEVER import this module in client components.
 */

import { aiTier, paidGeminiKey } from '@/lib/ai/tier';

export interface QueryEmbeddingResult {
  vector: number[] | null;
  model: string;
  provider: 'gemini' | 'none';
}

export async function embedSearchQuery(
  query: string,
  isAdmin = false
): Promise<QueryEmbeddingResult> {
  // Admins use their own key (separate Google project) so testing never eats the users' quota.
  const paidKey = aiTier().paid ? paidGeminiKey() : '';
  const adminKey = isAdmin ? (process.env.GEMINI_ADMIN_API_KEY || '').trim() : '';
  const geminiKey =
    paidKey ||
    (adminKey && !adminKey.includes('your-') ? adminKey : (process.env.GEMINI_API_KEY || '').trim());
  if (geminiKey && !geminiKey.includes('your-')) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:embedContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: 'models/gemini-embedding-001',
            content: { parts: [{ text: query }] },
            taskType: 'RETRIEVAL_QUERY',
            outputDimensionality: 768,
          }),
        }
      );
      if (!res.ok) {
        console.error(`[Embed] gemini-embedding-001 HTTP ${res.status}`);
      }
      if (res.ok) {
        const data = (await res.json()) as { embedding?: { values?: number[] } };
        if (data.embedding?.values && data.embedding.values.length === 768) {
          return {
            vector: data.embedding.values,
            model: 'gemini-embedding-001',
            provider: 'gemini',
          };
        }
      }
    } catch (err) {
      console.error('[Embed] failed, using keyword-only retrieval:', err instanceof Error ? err.message : err);
    }
  }

  return { vector: null, model: 'gemini-embedding-001', provider: 'none' };
}
