/**
 * Server-only Query Embedding Helper (768 dimensions)
 * Uses Google Gemini (`gemini-embedding-001`).
 * NEVER import this module in client components.
 */

export interface QueryEmbeddingResult {
  vector: number[] | null;
  model: string;
  provider: 'gemini' | 'none';
}

export async function embedSearchQuery(query: string): Promise<QueryEmbeddingResult> {
  const geminiKey = (process.env.GEMINI_API_KEY || '').trim();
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
    } catch {
      // Keyword-only fallback
    }
  }

  return { vector: null, model: 'gemini-embedding-001', provider: 'none' };
}
