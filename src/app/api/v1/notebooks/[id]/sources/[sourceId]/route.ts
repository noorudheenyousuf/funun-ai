import { sourceAccess } from '@/lib/notebooks/access';
import { refundBetaUpload } from '@/lib/notebooks/betaQuota';
import { removeSourceFiles } from '@/lib/notebooks/process';
import { UPLOAD_PUBLIC_COLUMNS } from '@/lib/notebooks/sourceTypes';

interface RouteContext {
  params: Promise<{ id: string; sourceId: string }>;
}

const PAGE = 40;

/** The text that was read from the source, 40 chunks at a time (`?from=` is a chunk index). */
export async function GET(request: Request, context: RouteContext) {
  const { id, sourceId } = await context.params;
  const access = await sourceAccess(id);
  if (!access.ok) return access.response;
  const from = Math.max(0, Number(new URL(request.url).searchParams.get('from')) || 0);
  const [{ data: source }, { data: chunks }] = await Promise.all([
    access.db
      .from('notebook_uploads')
      .select(UPLOAD_PUBLIC_COLUMNS)
      .eq('id', sourceId)
      .eq('notebook_id', id)
      .eq('user_id', access.userId)
      .maybeSingle(),
    access.db
      .from('notebook_upload_chunks')
      .select('chunk_index, locator_label, content')
      .eq('upload_id', sourceId)
      .eq('user_id', access.userId)
      .gte('chunk_index', from)
      .order('chunk_index')
      .limit(PAGE + 1),
  ]);
  if (!source) return Response.json({ error: 'Source not found.' }, { status: 404 });
  const rows = chunks || [];
  return Response.json({
    source,
    chunks: rows.slice(0, PAGE),
    next: rows.length > PAGE ? rows[PAGE].chunk_index : null,
  });
}

export async function PATCH(request: Request, context: RouteContext) {
  const { id, sourceId } = await context.params;
  const access = await sourceAccess(id);
  if (!access.ok) return access.response;
  const body = (await request.json().catch(() => ({}))) as { title?: string };
  const title = typeof body.title === 'string' ? body.title.trim().slice(0, 200) : '';
  if (!title) return Response.json({ error: 'Please enter a name.' }, { status: 400 });
  const { data } = await access.db
    .from('notebook_uploads')
    .update({ title })
    .eq('id', sourceId)
    .eq('notebook_id', id)
    .eq('user_id', access.userId)
    .select(UPLOAD_PUBLIC_COLUMNS)
    .maybeSingle();
  if (!data) return Response.json({ error: 'Source not found.' }, { status: 404 });
  return Response.json({ source: data });
}

export async function DELETE(_request: Request, context: RouteContext) {
  const { id, sourceId } = await context.params;
  const access = await sourceAccess(id);
  if (!access.ok) return access.response;
  const { data, error } = await access.db
    .from('notebook_uploads')
    .delete()
    .eq('id', sourceId)
    .eq('notebook_id', id)
    .eq('user_id', access.userId)
    .select('id, progress');
  if (error) return Response.json({ error: error.message }, { status: 500 });
  if (data && data.length > 0) {
    await removeSourceFiles(access.db, `${access.userId}/${sourceId}`);
    // Embedding starts at 80%; before that a reader's file has used no AI quota
    if (data[0].progress < 80) await refundBetaUpload(access.db, sourceId);
  }
  return Response.json({ deleted: true });
}
