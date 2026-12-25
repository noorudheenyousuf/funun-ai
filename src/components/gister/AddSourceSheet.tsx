'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft, BookOpen, Camera, Check, ClipboardList, FolderOpen, Image as ImageIcon, Link2, Loader2, Mic, Search, Square,
} from 'lucide-react';
import { NotebookSheet } from '@/components/gister/NotebookSheet';
import { matchesBookSearchQuery } from '@/lib/arabic/transliterate';
import { recordingToWav, shrinkPhoto } from '@/lib/notebooks/recording';
import { BETA_LIMITS, FILE_ACCEPT, kindFromFileName, MAX_UPLOAD_BYTES, parseUrlList } from '@/lib/notebooks/sourceTypes';

export type AddSourceView = 'home' | 'links' | 'text' | 'library' | 'record' | 'web';

interface LibraryBook {
  id: string;
  title_ar: string;
  title_en: string;
  author_name_ar?: string;
}

interface AddSourceSheetProps {
  initialView: AddSourceView;
  /** A reader during the beta: PDF, Word and library books only */
  beta: boolean;
  books: LibraryBook[];
  selectedBookIds: string[];
  maxBooks: number;
  onClose: () => void;
  onAddFile: (file: File, title?: string) => Promise<void>;
  onAddUrl: (url: string, title?: string) => Promise<void>;
  onSetBooks: (ids: string[]) => Promise<void>;
  onSearchWeb: (query: string) => Promise<{
    results: Array<{ title: string; url: string }>;
    wikipediaOnly: boolean;
  }>;
}

const MAX_RECORD_SECONDS = 20 * 60;
const primary = 'w-full rounded-xl bg-primary text-primary-foreground py-3 text-sm font-bold disabled:opacity-50 flex items-center justify-center gap-2';
const field = 'w-full rounded-xl border border-border bg-surface px-3.5 py-3 text-base text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40';
const message = (err: unknown) => (err instanceof Error && err.message) || 'Something went wrong.';

const TITLES: Record<AddSourceView, string> = {
  home: 'Add source',
  links: 'Add links',
  text: 'Copied text or note',
  library: 'Library books',
  record: 'Record voice',
  web: 'Find sources from the web',
};

export function AddSourceSheet(props: AddSourceSheetProps) {
  const { books, beta, onClose, onAddFile, onAddUrl } = props;
  const [view, setView] = useState<AddSourceView>(props.initialView);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [links, setLinks] = useState('');
  const [noteTitle, setNoteTitle] = useState('');
  const [noteText, setNoteText] = useState('');
  const [picked, setPicked] = useState<string[]>(props.selectedBookIds);
  const [filter, setFilter] = useState('');
  const [results, setResults] = useState<Array<{ title: string; url: string }>>([]);
  const [wikipediaOnly, setWikipediaOnly] = useState(false);
  const [chosen, setChosen] = useState<string[]>([]);
  const filesRef = useRef<HTMLInputElement>(null);
  const photosRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);

  const run = async (job: () => Promise<void>, closeAfter = true) => {
    setBusy(true);
    setError('');
    try {
      await job();
      if (closeAfter) onClose();
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  };

  /** Adds what it can and names what it could not, instead of stopping at the first problem. */
  const addEach = async <T,>(items: T[], add: (item: T) => Promise<void>) => {
    const problems: string[] = [];
    for (const item of items) {
      try {
        await add(item);
      } catch (err) {
        problems.push(message(err));
      }
    }
    if (problems.length > 0) throw new Error([...new Set(problems)].join(' '));
  };

  const pickFiles = (list: FileList | null, photos = false) => {
    const files = Array.from(list || []);
    if (files.length === 0) return;
    void run(() =>
      addEach(files, async (original) => {
        const isImage = photos || kindFromFileName(original.name) === 'image';
        const file = isImage ? await shrinkPhoto(original) : original;
        if (!kindFromFileName(file.name)) throw new Error(`${file.name}: this file type is not supported.`);
        if (beta && !BETA_LIMITS.kinds.includes(kindFromFileName(file.name)!)) throw new Error('Only PDF and Word (.docx) files can be added during the beta.');
        if (file.size > MAX_UPLOAD_BYTES) throw new Error(`${file.name} is larger than 50 MB.`);
        await onAddFile(file);
      })
    );
  };

  const parsed = parseUrlList(links);
  const shownBooks = filter.trim()
    ? books.filter((b) => matchesBookSearchQuery(filter.trim().toLowerCase(), { titleAr: b.title_ar, titleEn: b.title_en, authorAr: b.author_name_ar }))
    : books;

  const library = { label: 'Library books', hint: 'Books of the Funoon library', icon: BookOpen, onClick: () => setView('library') };
  const options: Array<{ label: string; hint: string; icon: typeof Mic; onClick: () => void }> = beta ? [
    library,
    { label: 'Files', hint: `PDF with real text, or Word (.docx), up to ${BETA_LIMITS.pages} pages`, icon: FolderOpen, onClick: () => filesRef.current?.click() },
  ] : [
    { label: 'Files', hint: 'PDF, Word, PowerPoint, EPUB, MOBI, TXT, MD, audio', icon: FolderOpen, onClick: () => filesRef.current?.click() },
    { label: 'Photos', hint: 'Pages of a book, notes', icon: ImageIcon, onClick: () => photosRef.current?.click() },
    { label: 'Camera', hint: 'Take a photo of a page', icon: Camera, onClick: () => cameraRef.current?.click() },
    { label: 'Links', hint: 'YouTube, podcast, web page, PDF link', icon: Link2, onClick: () => setView('links') },
    { label: 'Copied text', hint: 'Paste or write a note', icon: ClipboardList, onClick: () => setView('text') },
    { label: 'Record voice', hint: 'A lesson or your own words', icon: Mic, onClick: () => setView('record') },
    library,
  ];

  const title = (
    <span className="flex items-center gap-2">
      {view !== 'home' && !busy && (
        <button type="button" onClick={() => { setView('home'); setError(''); }} aria-label="Back" className="w-9 h-9 -ms-2 rounded-full flex items-center justify-center hover:bg-muted">
          <ArrowLeft className="w-5 h-5" />
        </button>
      )}
      {TITLES[view]}
    </span>
  );

  return (
    <NotebookSheet title={title} onClose={onClose} tall={view === 'library' || view === 'web'}>
      <input ref={filesRef} type="file" multiple hidden accept={beta ? BETA_LIMITS.accept : FILE_ACCEPT} onChange={(e) => { pickFiles(e.target.files); e.target.value = ''; }} />
      <input ref={photosRef} type="file" multiple hidden accept="image/*" onChange={(e) => { pickFiles(e.target.files, true); e.target.value = ''; }} />
      <input ref={cameraRef} type="file" hidden accept="image/*" capture="environment" onChange={(e) => { pickFiles(e.target.files, true); e.target.value = ''; }} />

      {error && <p role="alert" className="mb-3 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2.5 text-xs text-red-700 dark:text-red-300">{error}</p>}

      {view === 'home' && (
        <div className="space-y-4">
          {!beta && <form
            className="relative"
            onSubmit={(e) => {
              e.preventDefault();
              if (query.trim().length < 2) return;
              setView('web');
              setResults([]);
              setChosen([]);
              void run(async () => {
                const found = await props.onSearchWeb(query.trim());
                setResults(found.results);
                setWikipediaOnly(found.wikipediaOnly);
              }, false);
            }}
          >
            <Search className="w-5 h-5 text-primary absolute start-4 top-1/2 -translate-y-1/2" />
            <input type="search" dir="auto" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find sources from the web" enterKeyHint="search" className={`${field} rounded-full ps-12`} />
          </form>}
          {busy ? (
            <p className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground"><Loader2 className="w-5 h-5 animate-spin text-primary" /> Uploading…</p>
          ) : (
            <div className="space-y-2">
              {options.map((o) => (
                <button key={o.label} type="button" onClick={o.onClick} className="w-full rounded-2xl bg-muted hover:bg-primary/10 px-4 py-3 flex items-center gap-3.5 text-start transition-colors">
                  <o.icon className="w-5 h-5 text-primary shrink-0" />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold">{o.label}</span>
                    <span className="block text-xs text-muted-foreground">{o.hint}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
          <p className="text-xs text-muted-foreground text-center">{beta ? `Beta: you can keep ${BETA_LIMITS.filesPerUser} files. Scanned PDFs cannot be read yet.` : 'Up to 50 MB per file.'} Only the text is kept; the file is deleted after reading.</p>
        </div>
      )}

      {view === 'links' && (
        <form className="space-y-3" onSubmit={(e) => {
          e.preventDefault();
          void run(() => addEach(parsed.valid, (u) => onAddUrl(u)));
        }}>
          <textarea autoFocus dir="ltr" rows={5} value={links} onChange={(e) => setLinks(e.target.value)} placeholder="Paste links, one per line or separated by commas" aria-label="Links" className={field} />
          {parsed.invalid.length > 0 && <p dir="auto" className="text-xs text-red-600 dark:text-red-400 break-all">Not a link: {parsed.invalid.join(', ')}</p>}
          <ul className="text-xs text-muted-foreground space-y-1 list-disc ps-4">
            <li>YouTube, Apple and Spotify podcast episodes, web pages, PDF links</li>
            <li>Private or paid pages cannot be added</li>
          </ul>
          <button type="submit" disabled={busy || parsed.valid.length === 0} className={primary}>
            {busy && <Loader2 className="w-4 h-4 animate-spin" />} Add {parsed.valid.length > 1 ? `${parsed.valid.length} links` : 'link'}
          </button>
        </form>
      )}

      {view === 'text' && (
        <form className="space-y-3" onSubmit={(e) => {
          e.preventDefault();
          const name = noteTitle.trim() || noteText.trim().split('\n')[0].slice(0, 60);
          void run(() => onAddFile(new File([noteText], 'note.txt', { type: 'text/plain' }), name));
        }}>
          <input dir="auto" value={noteTitle} onChange={(e) => setNoteTitle(e.target.value)} placeholder="Title (optional)" aria-label="Title" className={field} />
          <textarea autoFocus dir="auto" rows={9} value={noteText} onChange={(e) => setNoteText(e.target.value)} placeholder="Paste or write the text here" aria-label="Text" className={field} />
          <button type="submit" disabled={busy || noteText.trim().length < 10} className={primary}>
            {busy && <Loader2 className="w-4 h-4 animate-spin" />} Add text
          </button>
        </form>
      )}

      {view === 'library' && (
        <div className="space-y-3">
          <input type="search" dir="auto" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Search library books" className={field} />
          <div className="space-y-1">
            {shownBooks.slice(0, 150).map((b) => {
              const on = picked.includes(b.id);
              return (
                <button key={b.id} type="button" aria-pressed={on}
                  onClick={() => {
                    if (!on && picked.length >= props.maxBooks) return setError(`Up to ${props.maxBooks} library books in one notebook.`);
                    setError('');
                    setPicked(on ? picked.filter((x) => x !== b.id) : [...picked, b.id]);
                  }}
                  className={`w-full rounded-xl px-3 py-2.5 flex items-center gap-3 text-start ${on ? 'bg-primary-soft' : 'hover:bg-muted'}`}>
                  <span className={`w-5 h-5 rounded border flex items-center justify-center shrink-0 ${on ? 'bg-primary border-primary text-primary-foreground' : 'border-border'}`}>{on && <Check className="w-3.5 h-3.5" />}</span>
                  <span dir="rtl" className="flex-1 min-w-0 font-arabic text-sm">{b.title_ar}</span>
                </button>
              );
            })}
            {shownBooks.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">No book found.</p>}
            {shownBooks.length > 150 && <p className="py-2 text-center text-xs text-muted-foreground">Type a name to see more of the {shownBooks.length} books.</p>}
          </div>
          <div className="sticky bottom-0 bg-background py-2">
            <button type="button" disabled={busy} onClick={() => void run(() => props.onSetBooks(picked))} className={primary}>
              {busy && <Loader2 className="w-4 h-4 animate-spin" />} Use {picked.length} {picked.length === 1 ? 'book' : 'books'}
            </button>
          </div>
        </div>
      )}

      {view === 'web' && (
        <div className="space-y-3">
          <p dir="auto" className="text-sm text-muted-foreground">{query}</p>
          {busy && results.length === 0 && <p className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground"><Loader2 className="w-5 h-5 animate-spin text-primary" /> Searching the web…</p>}
          {!busy && !error && results.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">Nothing was found. Try other words.</p>}
          {wikipediaOnly && results.length > 0 && <p className="rounded-xl bg-muted px-3 py-2.5 text-xs">Showing Wikipedia only. Full web search needs a paid Gemini plan.</p>}
          {results.map((r) => {
            const on = chosen.includes(r.url);
            return (
              <button key={r.url} type="button" aria-pressed={on} onClick={() => setChosen(on ? chosen.filter((u) => u !== r.url) : [...chosen, r.url])} className={`w-full rounded-xl px-3 py-3 flex items-center gap-3 text-start ${on ? 'bg-primary-soft' : 'bg-muted'}`}>
                <span className={`w-5 h-5 rounded border flex items-center justify-center shrink-0 ${on ? 'bg-primary border-primary text-primary-foreground' : 'border-border'}`}>{on && <Check className="w-3.5 h-3.5" />}</span>
                <span dir="auto" className="min-w-0 flex-1 text-sm break-words">{r.title}</span>
              </button>
            );
          })}
          {results.length > 0 && (
            <div className="sticky bottom-0 bg-background py-2">
              <button type="button" disabled={busy || chosen.length === 0} onClick={() => void run(() => addEach(results.filter((r) => chosen.includes(r.url)), (r) => onAddUrl(r.url, r.title)))} className={primary}>
                {busy && <Loader2 className="w-4 h-4 animate-spin" />} Add {chosen.length || ''} selected
              </button>
            </div>
          )}
        </div>
      )}

      {view === 'record' && <Recorder disabled={busy} onDone={(file, name) => void run(() => onAddFile(file, name))} onError={setError} />}
    </NotebookSheet>
  );
}

function Recorder({ disabled, onDone, onError }: { disabled: boolean; onDone: (file: File, title: string) => void; onError: (m: string) => void }) {
  const [seconds, setSeconds] = useState(0);
  const [state, setState] = useState<'idle' | 'recording' | 'preparing'>('idle');
  const recorder = useRef<MediaRecorder | null>(null);
  const discard = useRef(false);

  useEffect(() => {
    if (state !== 'recording') return;
    const started = Date.now();
    const timer = setInterval(() => {
      const s = Math.floor((Date.now() - started) / 1000);
      setSeconds(s);
      if (s >= MAX_RECORD_SECONDS && recorder.current?.state === 'recording') recorder.current.stop();
    }, 500);
    return () => clearInterval(timer);
  }, [state]);

  // Closing the sheet turns the microphone off
  useEffect(() => {
    discard.current = false;
    return () => {
      discard.current = true;
      const r = recorder.current;
      if (r && r.state !== 'inactive') r.stop();
    };
  }, []);

  const start = async () => {
    onError('');
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      return onError('The microphone is not available. Please allow it in the browser settings.');
    }
    if (discard.current) return stream.getTracks().forEach((t) => t.stop());
    const parts: Blob[] = [];
    const r = new MediaRecorder(stream);
    recorder.current = r;
    r.ondataavailable = (e) => parts.push(e.data);
    r.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      if (discard.current) return;
      setState('preparing');
      try {
        const name = `Voice note ${new Date().toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`;
        onDone(await recordingToWav(new Blob(parts, { type: r.mimeType }), 'voice-note'), name);
      } catch {
        onError('The recording could not be prepared. Please try again.');
      }
      setState('idle');
      setSeconds(0);
    };
    r.start(1000);
    setState('recording');
  };

  const busy = disabled || state === 'preparing';
  return (
    <div className="flex flex-col items-center gap-4 py-6">
      <p className="text-3xl font-bold tabular-nums">{String(Math.floor(seconds / 60)).padStart(2, '0')}:{String(seconds % 60).padStart(2, '0')}</p>
      <button type="button" disabled={busy} aria-label={state === 'recording' ? 'Stop and add' : 'Start recording'}
        onClick={() => (state === 'recording' ? recorder.current?.stop() : void start())}
        className={`w-20 h-20 rounded-full flex items-center justify-center text-white disabled:opacity-60 ${state === 'recording' ? 'bg-red-600' : 'bg-primary'}`}>
        {busy ? <Loader2 className="w-8 h-8 animate-spin" /> : state === 'recording' ? <Square className="w-7 h-7 fill-current" /> : <Mic className="w-8 h-8" />}
      </button>
      <p className="text-xs text-muted-foreground">{busy ? 'Adding…' : state === 'recording' ? 'Tap to stop and add' : 'Tap to start. Up to 20 minutes.'}</p>
    </div>
  );
}
