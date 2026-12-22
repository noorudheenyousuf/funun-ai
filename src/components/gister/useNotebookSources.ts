'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import type { NotebookUpload } from '@/lib/notebooks/sourceTypes';

const base = (notebookId: string) => `/api/v1/notebooks/${encodeURIComponent(notebookId)}/sources`;

async function callJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status}).`);
  return data;
}

const postJson = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

const isWaiting = (s: NotebookUpload) => s.status === 'pending' || s.status === 'processing';

/**
 * Sources the user added to the open notebook. The server reads a source in short steps, so while
 * this page is open it keeps asking for the next step, one source at a time.
 */
export function useNotebookSources(notebookId: string | null, onAllRead: (notebookId: string) => void) {
  const [sources, setSources] = useState<NotebookUpload[]>([]);
  const [migrationRequired, setMigrationRequired] = useState(false);
  const [uploadingIds, setUploadingIds] = useState<string[]>([]);
  const [stalled, setStalled] = useState(false);
  const openId = useRef<string | null>(notebookId);
  const onAllReadRef = useRef(onAllRead);
  useEffect(() => {
    onAllReadRef.current = onAllRead;
  });

  const replace = useCallback((next: NotebookUpload) => {
    if (openId.current !== next.notebook_id) return;
    setSources((prev) => prev.map((s) => (s.id === next.id ? next : s)));
  }, []);

  useEffect(() => {
    openId.current = notebookId;
    setSources([]);
    setStalled(false);
    if (!notebookId) return;
    let active = true;
    callJson<{ sources: NotebookUpload[]; migrationRequired?: boolean }>(base(notebookId))
      .then((d) => {
        if (!active) return;
        // Keep a source that was added while this list was loading
        setSources((prev) => [...d.sources, ...prev.filter((p) => !d.sources.some((s) => s.id === p.id))]);
        setMigrationRequired(Boolean(d.migrationRequired));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [notebookId]);

  const nextId = sources.find((s) => isWaiting(s) && !uploadingIds.includes(s.id))?.id ?? null;

  useEffect(() => {
    if (!notebookId || !nextId || stalled) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    const step = async () => {
      let wait = 0;
      try {
        const d = await callJson<{ source: NotebookUpload; retryAfter: number }>(
          `${base(notebookId)}/${nextId}/process`,
          { method: 'POST' }
        );
        if (!active) return;
        failures = 0;
        wait = d.retryAfter * 1000;
        replace(d.source);
        if (!isWaiting(d.source)) {
          if (d.source.status === 'ready') onAllReadRef.current(notebookId);
          return;
        }
      } catch {
        if (!active) return;
        failures++;
        wait = 8000 * failures;
        if (failures >= 5) {
          setStalled(true);
          return;
        }
      }
      timer = setTimeout(() => void step(), Math.max(wait, 300));
    };
    void step();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [notebookId, nextId, stalled, replace]);

  const addUrl = useCallback(async (id: string, url: string, title?: string) => {
    const d = await callJson<{ source: NotebookUpload }>(base(id), postJson({ url, title }));
    setStalled(false);
    setSources((prev) => (openId.current === id && !prev.some((s) => s.id === d.source.id) ? [...prev, d.source] : prev));
  }, []);

  const addFile = useCallback(async (id: string, file: File, title?: string) => {
    const d = await callJson<{ source: NotebookUpload; upload: { bucket: string; path: string; token: string } }>(
      base(id),
      postJson({ fileName: file.name, size: file.size, title })
    );
    setUploadingIds((prev) => [...prev, d.source.id]);
    setStalled(false);
    setSources((prev) => (openId.current === id && !prev.some((s) => s.id === d.source.id) ? [...prev, d.source] : prev));
    try {
      const { error } = await createClient()
        .storage.from(d.upload.bucket)
        .uploadToSignedUrl(d.upload.path, d.upload.token, file, {
          contentType: file.type || 'application/octet-stream',
        });
      if (error) throw new Error(`${file.name}: the upload failed. Please try again.`);
    } catch (err) {
      await fetch(`${base(id)}/${d.source.id}`, { method: 'DELETE' }).catch(() => undefined);
      setSources((prev) => prev.filter((s) => s.id !== d.source.id));
      throw err;
    } finally {
      setUploadingIds((prev) => prev.filter((x) => x !== d.source.id));
    }
  }, []);

  const remove = useCallback(async (source: NotebookUpload) => {
    await callJson(`${base(source.notebook_id)}/${source.id}`, { method: 'DELETE' });
    setSources((prev) => prev.filter((s) => s.id !== source.id));
  }, []);

  const rename = useCallback(
    async (source: NotebookUpload, title: string) => {
      const d = await callJson<{ source: NotebookUpload }>(`${base(source.notebook_id)}/${source.id}`, {
        ...postJson({ title }),
        method: 'PATCH',
      });
      replace(d.source);
    },
    [replace]
  );

  const resume = useCallback((source: NotebookUpload) => {
    setStalled(false);
    setSources((prev) => prev.map((s) => (s.id === source.id ? { ...s, status: 'processing', error: null } : s)));
  }, []);

  return { sources, migrationRequired, uploadingIds, stalled, addUrl, addFile, remove, rename, resume };
}
