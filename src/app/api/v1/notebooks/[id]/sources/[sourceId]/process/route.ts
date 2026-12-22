import { sourceAccess } from '@/lib/notebooks/access';
import { processUpload } from '@/lib/notebooks/process';

export const maxDuration = 60;

interface RouteContext {
  params: Promise<{ id: string; sourceId: string }>;
}

/** Reads the next part of a source. The browser calls it until the status is ready, paused or failed. */
export async function POST(_request: Request, context: RouteContext) {
  const { id, sourceId } = await context.params;
  const access = await sourceAccess(id);
  if (!access.ok) return access.response;
  const { upload, retryAfter } = await processUpload(access.db, sourceId, access.userId, access.isAdmin);
  if (!upload || upload.notebook_id !== id) return Response.json({ error: 'Source not found.' }, { status: 404 });
  return Response.json({ source: upload, retryAfter });
}
