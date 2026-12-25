/** Kinds, limits and small helpers for notebook sources. Safe for client components. */

export type UploadKind =
  | 'pdf'
  | 'md'
  | 'docx'
  | 'pptx'
  | 'epub'
  | 'mobi'
  | 'txt'
  | 'image'
  | 'audio'
  | 'web'
  | 'youtube'
  | 'podcast';

export type UploadStatus = 'pending' | 'processing' | 'paused' | 'ready' | 'failed';

export interface NotebookUpload {
  id: string;
  notebook_id: string;
  kind: UploadKind;
  title: string;
  source_url: string | null;
  status: UploadStatus;
  error: string | null;
  warning: string | null;
  progress: number;
  unit_count: number;
  char_count: number;
  created_at: string;
}

/** Columns the browser may see (never `job` or `storage_path`). */
export const UPLOAD_PUBLIC_COLUMNS =
  'id, notebook_id, kind, title, source_url, status, error, warning, progress, unit_count, char_count, created_at';

export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
export const MAX_SOURCES_PER_NOTEBOOK = 20;

/** What a reader (not an admin) may add during the beta. Everyone shares one free Gemini key. */
export const BETA_LIMITS = {
  kinds: ['pdf', 'docx'] as readonly UploadKind[],
  accept: '.pdf,.docx',
  filesPerUser: 2,
  pages: 200,
  /** About 200 full pages, for Word files and very dense PDFs */
  chars: 400_000,
  /** All readers together: ~600 of the ~1,000 free embeddings a day, the rest is for searching */
  filesPerDay: 2,
} as const;

const EXTENSION_KIND: Record<string, UploadKind> = {
  pdf: 'pdf',
  md: 'md',
  markdown: 'md',
  docx: 'docx',
  pptx: 'pptx',
  epub: 'epub',
  mobi: 'mobi',
  txt: 'txt',
  jpg: 'image',
  jpeg: 'image',
  png: 'image',
  webp: 'image',
  heic: 'image',
  heif: 'image',
  mp3: 'audio',
  m4a: 'audio',
  aac: 'audio',
  wav: 'audio',
  ogg: 'audio',
  opus: 'audio',
  flac: 'audio',
};

export const FILE_ACCEPT = Object.keys(EXTENSION_KIND)
  .map((e) => `.${e}`)
  .join(',');

export function fileExtension(name: string): string {
  const m = /\.([a-z0-9]+)$/i.exec(name.trim());
  return m ? m[1].toLowerCase() : '';
}

export function kindFromFileName(name: string): UploadKind | null {
  return EXTENSION_KIND[fileExtension(name)] ?? null;
}

export function youtubeVideoId(rawUrl: string): string | null {
  let u: URL;
  try {
    u = new URL(rawUrl);
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^(www|m|music)\./, '');
  let id = '';
  if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    id = u.searchParams.get('v') || /^\/(?:shorts|live|embed)\/([^/]+)/.exec(u.pathname)?.[1] || '';
  }
  return /^[\w-]{11}$/.test(id) ? id : null;
}

export function kindFromUrl(rawUrl: string): UploadKind | null {
  let u: URL;
  try {
    u = new URL(rawUrl);
  } catch {
    return null;
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  const host = u.hostname.toLowerCase();
  if (youtubeVideoId(rawUrl)) return 'youtube';
  if (host === 'podcasts.apple.com' || host === 'open.spotify.com') return 'podcast';
  const byExtension = kindFromFileName(u.pathname);
  return byExtension === 'pdf' || byExtension === 'audio' ? byExtension : 'web';
}

/** Splits the "Paste URLs" box: one per line, or separated by commas or spaces. */
export function parseUrlList(text: string): { valid: string[]; invalid: string[] } {
  const valid: string[] = [];
  const invalid: string[] = [];
  for (const raw of text.split(/[\s,]+(?=https?:\/\/)|[\n\r\t ]+|,\s+/i)) {
    let item = raw.trim().replace(/,+$/, '');
    if (!item) continue;
    if (!/^[a-z][a-z0-9+.-]*:/i.test(item) && /^[\w-]+(\.[\w-]+)+/.test(item)) item = `https://${item}`;
    if (kindFromUrl(item)) {
      if (!valid.includes(item)) valid.push(item);
    } else invalid.push(item);
  }
  return { valid, invalid };
}

export function unitLabel(kind: UploadKind, count: number): string {
  if (count <= 0) return '';
  if (kind === 'pdf') return `${count} page${count === 1 ? '' : 's'}`;
  if (kind === 'pptx') return `${count} slide${count === 1 ? '' : 's'}`;
  if (kind === 'audio' || kind === 'youtube' || kind === 'podcast') return `${count} min`;
  return '';
}
