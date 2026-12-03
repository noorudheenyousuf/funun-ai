/**
 * Server-only Query Embedding Helper (768 dimensions)
 * Supports Google Gemini (gemini-embedding-001) and OpenAI (text-embedding-3-small).
 * NEVER import this module in client components.
 */

export interface QueryEmbeddingResult {
  vector: number[] | null;
  model: string;
  provider: 'gemini' | 'openai' | 'none';
}

export async function embedSearchQuery(query: string): Promise<QueryEmbeddingResult> {
  const geminiKey = process.env.GEMINI_API_KEY;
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
      // Fall through to OpenAI or keyword-only fallback
    }
  }

  const openaiKey = process.env.OPENAI_API_KEY;
  if (openaiKey && !openaiKey.includes('your-')) {
    try {
      const res = await fetch('https://api.openai.com/v1/embeddings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({
          model: 'text-embedding-3-small',
          input: query,
          dimensions: 768,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { data?: Array<{ embedding?: number[] }> };
        const vec = data.data?.[0]?.embedding;
        if (vec && vec.length === 768) {
          return {
            vector: vec,
            model: 'text-embedding-3-small',
            provider: 'openai',
          };
        }
      }
    } catch {
      // Keyword-only fallback
    }
  }

  return { vector: null, model: 'gemini-embedding-001', provider: 'none' };
}
