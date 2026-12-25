import { aiPausedResponse } from '@/lib/ai/pause';
import { sourceAccess } from '@/lib/notebooks/access';
import { findWebSources } from '@/lib/notebooks/geminiMedia';
import { searchWikipedia } from '@/lib/notebooks/remoteMedia';

export const maxDuration = 60;

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** "Find sources from the web": real search results the user can tick and add. */
export async function POST(request: Request, context: RouteContext) {
  const { id } = await context.params;
  const access = await sourceAccess(id);
  if (!access.ok) return access.response;
  if (!access.allSources) return Response.json({ error: 'Web search is not open yet.' }, { status: 403 });
  const paused = await aiPausedResponse(access);
  if (paused) return paused;
  const body = (await request.json().catch(() => ({}))) as { query?: string };
  const query = typeof body.query === 'string' ? body.query.trim().slice(0, 300) : '';
  if (query.length < 2) return Response.json({ error: 'Please type what you are looking for.' }, { status: 400 });
  try {
    return Response.json({ results: await findWebSources(access.isAdmin, query) });
  } catch {
    // Google Search needs a paid Gemini plan; Wikipedia is open to everyone
  }
  try {
    return Response.json({ results: await searchWikipedia(query), wikipediaOnly: true });
  } catch {
    return Response.json({ error: 'Web search is busy right now. Please try again in a minute.' }, { status: 503 });
  }
}
