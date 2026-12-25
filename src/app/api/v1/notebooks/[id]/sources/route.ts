import { randomUUID } from 'node:crypto';
import { sourceAccess } from '@/lib/notebooks/access';
import { countBetaUpload, refundBetaUpload } from '@/lib/notebooks/betaQuota';
import { SOURCE_BUCKET } from '@/lib/notebooks/process';
import {
  BETA_LIMITS,
  fileExtension,
  kindFromFileName,
  kindFromUrl,
  MAX_SOURCES_PER_NOTEBOOK,
  MAX_UPLOAD_BYTES,
  UPLOAD_PUBLIC_COLUMNS,
} from '@/lib/notebooks/sourceTypes';

interface RouteContext {
  params: Promise<{ id: string }>;
}

const needsMigration = (msg: string) => /schema cache|does not exist/i.test(msg);

export async function GET(_request: Request, context: RouteContext) {
  const { id } = await context.params;
  const access = await sourceAccess(id);
  if (!access.ok) return access.response;
  const { data, error } = await access.db
    .from('notebook_uploads')
    .select(UPLOAD_PUBLIC_COLUMNS)
    .eq('notebook_id', id)
    .eq('user_id', access.userId)
    .order('created_at');
  if (error) {
    if (needsMigration(error.message)) return Response.json({ sources: [], migrationRequired: true });
    return Response.json({ error: error.message }, { status: 500 });
  }
  return Response.json({ sources: data || [] });
}

/** Registers one link, or one file and returns a one-time link the browser uploads it to. */
export async function POST(request: Request, context: RouteContext) {
  const { id } = await context.params;
  const access = await sourceAccess(id);
  if (!access.ok) return access.response;
  const { db, userId } = access;

  let body: { url?: string; title?: string; fileName?: string; size?: number };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const url = typeof body.url === 'string' ? body.url.trim() : '';
  const fileName = typeof body.fileName === 'string' ? body.fileName.trim() : '';
  const kind = url ? kindFromUrl(url) : kindFromFileName(fileName);
  if (!kind || url.length > 2000) {
    return Response.json({ error: 'This file type or link is not supported.' }, { status: 400 });
  }
  if (!access.allSources && (url || !BETA_LIMITS.kinds.includes(kind))) {
    return Response.json({ error: 'Only PDF and Word (.docx) files can be added during the beta.' }, { status: 403 });
  }
  if (!url && !(Number(body.size) > 0 && Number(body.size) <= MAX_UPLOAD_BYTES)) {
    return Response.json({ error: 'The file is empty or larger than 50 MB.' }, { status: 400 });
  }

  const { count, error: countError } = await db
    .from('notebook_uploads')
    .select('id', { count: 'exact', head: true })
    .eq('notebook_id', id);
  if (countError) {
    return Response.json(
      { error: 'Run supabase/migrations/0024_notebook_uploads.sql in the Supabase SQL Editor first.' },
      { status: 503 }
    );
  }
  if ((count || 0) >= MAX_SOURCES_PER_NOTEBOOK) {
    return Response.json({ error: `A notebook can hold ${MAX_SOURCES_PER_NOTEBOOK} added sources.` }, { status: 400 });
  }

  const sourceId = randomUUID();
  const storagePath = url ? null : `${userId}/${sourceId}/source.${fileExtension(fileName)}`;
  const { data: source, error } = await db
    .from('notebook_uploads')
    .insert({
      id: sourceId,
      notebook_id: id,
      user_id: userId,
      kind,
      title: ((typeof body.title === 'string' && body.title.trim()) || fileName || url).slice(0, 200),
      source_url: url || null,
      storage_path: storagePath,
    })
    .select(UPLOAD_PUBLIC_COLUMNS)
    .single();
  if (error || !source) return Response.json({ error: error?.message || 'Could not add the source.' }, { status: 500 });
  if (!access.allSources) {
    const reason = await countBetaUpload(db, sourceId, userId);
    if (reason) {
      await db.from('notebook_uploads').delete().eq('id', sourceId);
      await refundBetaUpload(db, sourceId);
      return Response.json({ error: reason }, { status: 429 });
    }
  }
  if (!storagePath) return Response.json({ source });

  const { data: signed, error: signError } = await db.storage.from(SOURCE_BUCKET).createSignedUploadUrl(storagePath);
  if (signError || !signed) {
    await db.from('notebook_uploads').delete().eq('id', sourceId);
    await refundBetaUpload(db, sourceId);
    return Response.json({ error: 'The upload could not be started. Please try again.' }, { status: 500 });
  }
  return Response.json({ source, upload: { bucket: SOURCE_BUCKET, path: signed.path, token: signed.token } });
}
