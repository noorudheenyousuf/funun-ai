'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { matchesBookSearchQuery } from '@/lib/arabic/transliterate';
import {
  ArrowLeft,
  AudioLines,
  Camera,
  BarChart3,
  BookOpen,
  BookText,
  Check,
  ClipboardList,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  GitFork,
  HelpCircle,
  Layers,
  Loader2,
  Lock,
  Mic,
  MoreVertical,
  NotebookPen,
  Pencil,
  Play,
  Plus,
  Presentation,
  Printer,
  RefreshCw,
  Save,
  Search,
  Send,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Video,
} from 'lucide-react';
import {
  StudioNoteViewerModal,
  type StudioNoteItem,
} from '@/components/gister/StudioNoteViewerModal';

import { AddSourceSheet, type AddSourceView } from '@/components/gister/AddSourceSheet';
import { NotebookSheet } from '@/components/gister/NotebookSheet';
import {
  menuItemClass,
  SourceIcon,
  SourceMenuSheet,
  SourcePreviewSheet,
  UploadRow,
  type PreviewTarget,
} from '@/components/gister/SourceViews';
import { useNotebookSources } from '@/components/gister/useNotebookSources';

interface CatalogBookOption {
  id: string;
  slug: string;
  title_ar: string;
  title_en: string;
  category_name_en?: string;
  author_name_ar?: string;
}

interface GisterCitation {
  text_block_id: string;
  book_id: string;
  book_slug: string;
  book_title_ar: string;
  author_name_ar?: string;
  volume_number: number;
  volume_label: string | null;
  page_number: number;
  printed_page_number: number | null;
  section_title_ar: string | null;
  readerUrl: string;
  original_arabic_passage?: string;
  /** Number used in the answer text, e.g. [3] */
  ref?: number;
  /** Set when the passage comes from a source the user added */
  upload_id?: string;
  chunk_index?: number;
  locator_label?: string;
}

const REF_RE = /\[(\d{1,3}(?:\s*,\s*\d{1,3})*)\]/g;

/** The sources the answer really cites; older answers without numbers show the first few. */
function shownCitations(turn: GisterTurn): GisterCitation[] {
  const all = turn.citations || [];
  const refs = new Set([...turn.content.matchAll(REF_RE)].flatMap((m) => m[1].split(',').map(Number)));
  const cited = all.filter((c) => c.ref !== undefined && refs.has(c.ref));
  return cited.length > 0 ? cited : all.slice(0, 8);
}

function citationPlace(c: GisterCitation): string {
  return c.locator_label || `ص ${c.printed_page_number || c.page_number}`;
}

interface GisterTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  stage1Model?: string;
  stage2Model?: string;
  citationsCount?: number;
  citations?: GisterCitation[];
}

interface SavedNotebookItem {
  id: string;
  title: string;
  overview_summary?: string;
  overview_topics?: string[];
  suggested_questions?: string[];
  user_edited?: boolean;
  output_language?: 'ml' | 'ar' | 'en';
  bookIds: string[];
  updated_at?: string;
}

const QUICK_PROMPTS = [
  { label: 'Summary', prompt: 'Provide a structured summary of the selected sources.' },
  { label: 'Key points', prompt: 'List the main points and key rulings from the selected sources.' },
  { label: 'Suggest questions', prompt: 'Suggest 5 deep scholarly questions based on these selected sources.' },
];

const MODEL_CHOICES = [
  { id: 'gemini', label: 'Gemini', pro: false },
  { id: 'claude', label: 'Claude', pro: true },
  { id: 'chatgpt', label: 'ChatGPT', pro: true },
] as const;

function safeParseResponseJson(raw: string): Record<string, unknown> {
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return {};
  }
}

async function readJsonSafe(res: Response): Promise<{ ok: boolean; status: number; data: Record<string, unknown>; rawText: string }> {
  const rawText = await res.text().catch(() => '');
  const data = safeParseResponseJson(rawText);
  return { ok: res.ok, status: res.status, data, rawText };
}

function renderInlineMarkdown(text: string, onRef: (ref: number) => void): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\[\d{1,3}(?:\s*,\s*\d{1,3})*\])/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold text-foreground">
          {renderInlineMarkdown(part.slice(2, -2), onRef)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code key={idx} className="px-1.5 py-0.5 rounded bg-muted font-mono text-xs">
          {part.slice(1, -1)}
        </code>
      );
    }
    if (/^\[\d/.test(part)) {
      return part
        .slice(1, -1)
        .split(',')
        .map((n) => (
          <button
            key={`${idx}-${n}`}
            type="button"
            onClick={() => onRef(Number(n))}
            aria-label={`Source ${n.trim()}`}
            className="inline-flex items-center justify-center min-w-[1.25rem] h-5 px-1 mx-0.5 rounded-full bg-primary-soft text-foreground text-[11px] font-bold align-middle"
          >
            {n.trim()}
          </button>
        ));
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function DossierMarkdown({ content, onRef }: { content: string; onRef: (ref: number) => void }) {
  const renderInline = (text: string) => renderInlineMarkdown(text, onRef);
  const lines = content.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Markdown table block
    if (line.trim().startsWith('|') && i + 1 < lines.length && lines[i + 1].trim().startsWith('|')) {
      const tableLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        tableLines.push(lines[i].trim());
        i++;
      }
      const rows = tableLines
        .filter((l) => !/^\|[\s:-]+\|/.test(l))
        .map((l) =>
          l
            .replace(/^\|/, '')
            .replace(/\|$/, '')
            .split('|')
            .map((c) => c.trim())
        );

      if (rows.length > 0) {
        const [header, ...body] = rows;
        blocks.push(
          <div key={`tbl-${i}`} className="my-4 overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-xs sm:text-sm text-start border-collapse">
              <thead className="bg-primary/10 text-foreground">
                <tr>
                  {header.map((cell, ci) => (
                    <th key={ci} className="px-3 py-2.5 font-semibold border-b border-border text-start">
                      {renderInline(cell)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border bg-background/60">
                {body.map((row, ri) => (
                  <tr key={ri} className="hover:bg-muted/40">
                    {row.map((cell, ci) => (
                      <td key={ci} className="px-3 py-2.5 align-top leading-relaxed">
                        {renderInline(cell)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      }
      continue;
    }

    if (line.startsWith('### ')) {
      blocks.push(
        <h3 key={`h3-${i}`} className="text-base font-bold text-primary-strong mt-5 mb-2">
          {renderInline(line.slice(4))}
        </h3>
      );
      i++;
      continue;
    }

    if (line.startsWith('## ') || line.startsWith('# ')) {
      const text = line.replace(/^#+\s*/, '');
      blocks.push(
        <h2 key={`h2-${i}`} className="text-lg font-bold text-foreground mt-6 mb-2.5 border-b border-border pb-1.5">
          {renderInline(text)}
        </h2>
      );
      i++;
      continue;
    }

    if (line.trim().startsWith('- ') || line.trim().startsWith('* ')) {
      const items: string[] = [];
      while (i < lines.length && (lines[i].trim().startsWith('- ') || lines[i].trim().startsWith('* '))) {
        items.push(lines[i].trim().slice(2));
        i++;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="list-disc ps-5 my-2 space-y-1.5 text-sm leading-relaxed">
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ul>
      );
      continue;
    }

    if (!line.trim()) {
      i++;
      continue;
    }

    const isArabicLine = /[\u0600-\u06FF]/.test(line) && !/[a-zA-Z\u0D00-\u0D7F]/.test(line);
    blocks.push(
      <p
        key={`p-${i}`}
        dir={isArabicLine ? 'rtl' : 'auto'}
        className={`text-sm leading-7 my-2 ${isArabicLine ? 'font-arabic text-base' : ''}`}
      >
        {renderInline(line)}
      </p>
    );
    i++;
  }

  return <div className="space-y-1 text-foreground">{blocks}</div>;
}

export function GisterStudio({ isAdmin, allSources }: { isAdmin: boolean; allSources: boolean }) {
  const [books, setBooks] = useState<CatalogBookOption[]>([]);
  const [questions, setQuestions] = useState<{ left: number; limit: number } | null>(null);

  const [notebooks, setNotebooks] = useState<SavedNotebookItem[]>([]);
  const [activeNotebookId, setActiveNotebookId] = useState<string | null>(null);
  const [maxBooks, setMaxBooks] = useState(5);
  const [isPremium, setIsPremium] = useState(false);
  const [modelChoice, setModelChoice] = useState<'gemini' | 'claude' | 'chatgpt'>('gemini');
  const [outputLanguage, setOutputLanguage] = useState<'ml' | 'ar' | 'en'>('ml');
  const [startingNotebook, setStartingNotebook] = useState(false);
  const [generatingOverview, setGeneratingOverview] = useState(false);
  const [sourcesChangedPrompt, setSourcesChangedPrompt] = useState(false);
  const [editingOverview, setEditingOverview] = useState(false);
  const [editTitleInput, setEditTitleInput] = useState('');
  const [editSummaryInput, setEditSummaryInput] = useState('');
  const [savingOverviewEdit, setSavingOverviewEdit] = useState(false);

  const [scopeMode, setScopeMode] = useState<'all' | 'selected'>('selected');
  const [selectedBookIds, setSelectedBookIds] = useState<string[]>([]);
  const [bookFilterText, setBookFilterText] = useState('');
  const [showAllBooks, setShowAllBooks] = useState(false);

  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [turns, setTurns] = useState<GisterTurn[]>([]);
  const [citations, setCitations] = useState<GisterCitation[]>([]);
  const [mobileTab, setMobileTab] = useState<'sources' | 'dossier' | 'actions'>('sources');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [studioNotes, setStudioNotes] = useState<StudioNoteItem[]>([]);
  const [generatingTool, setGeneratingTool] = useState<string | null>(null);
  const [activeStudioNote, setActiveStudioNote] = useState<StudioNoteItem | null>(null);
  const [addView, setAddView] = useState<AddSourceView | null>(null);
  const [menuSourceId, setMenuSourceId] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewTarget | null>(null);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [notebookMenu, setNotebookMenu] = useState<'menu' | 'delete' | null>(null);
  const activeIdRef = useRef<string | null>(null);
  const creatingRef = useRef<Promise<string> | null>(null);
  const threadRef = useRef<HTMLDivElement>(null);

  const {
    sources: uploads,
    migrationRequired,
    uploadingIds,
    stalled,
    addUrl,
    addFile,
    remove: removeUpload,
    rename: renameUpload,
    resume: resumeUpload,
  } = useNotebookSources(activeNotebookId, (notebookId) => {
    const nb = notebooks.find((n) => n.id === notebookId);
    if (nb?.overview_summary || generatingOverview) setSourcesChangedPrompt(true);
    else void generateNotebookOverview(notebookId);
  });
  const menuSource = uploads.find((u) => u.id === menuSourceId) || null;

  /** Opens or closes a notebook and keeps it in the address, so Back and reload work on phones. */
  function showNotebook(id: string | null) {
    activeIdRef.current = id;
    setActiveNotebookId(id);
    const url = id ? `/gister?nb=${encodeURIComponent(id)}` : '/gister';
    if (id && !new URLSearchParams(window.location.search).has('nb')) window.history.pushState(null, '', url);
    else window.history.replaceState(null, '', url);
  }

  useEffect(() => {
    const onPop = () => {
      if (!new URLSearchParams(window.location.search).has('nb')) {
        activeIdRef.current = null;
        setActiveNotebookId(null);
        setSelectedBookIds([]);
        setTurns([]);
        setCitations([]);
        setStudioNotes([]);
        setMobileTab('sources');
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    const el = threadRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns.length, mobileTab]);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch('/api/v1/gister').then((r) => (r.ok ? r.json() : null)),
      fetch('/api/v1/notebooks').then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([gisterData, nbData]) => {
        if (!active) return;
        if (gisterData) {
          if (Array.isArray(gisterData.books)) setBooks(gisterData.books);
          if (gisterData.isAdmin && !nbData?.limits?.maxBooks) {
            setMaxBooks(50);
          }
        }
        if (nbData) {
          if (Array.isArray(nbData.notebooks)) {
            setNotebooks(nbData.notebooks);
            const wanted = new URLSearchParams(window.location.search).get('nb');
            const found = (nbData.notebooks as SavedNotebookItem[]).find((n) => n.id === wanted);
            if (found) void handleSelectNotebook(found);
            else if (wanted) window.history.replaceState(null, '', '/gister');
          }
          if (nbData.limits?.maxBooks) setMaxBooks(nbData.limits.maxBooks);
          setIsPremium(Boolean(nbData.limits?.isPremium || nbData.limits?.isAdmin));
          if (typeof nbData.limits?.questionsLeft === 'number') {
            setQuestions({ left: nbData.limits.questionsLeft, limit: nbData.limits.questionLimit });
          }
        }
      })
      .catch(() => {
        // Ignore initial load error
      });
    return () => {
      active = false;
    };
    // Runs once: opens the notebook named in the address
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filteredBooks = useMemo(() => {
    const q = bookFilterText.trim().toLowerCase();
    if (!q) return showAllBooks ? books : books.slice(0, 120);
    return books.filter((b) =>
      matchesBookSearchQuery(q, {
        titleAr: b.title_ar,
        titleEn: b.title_en,
        authorAr: b.author_name_ar,
      })
    );
  }, [books, bookFilterText, showAllBooks]);

  const toggleBook = (id: string) => {
    setError(null);
    setSelectedBookIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= maxBooks) {
        setError(`Maximum ${maxBooks} books allowed per notebook on your current plan.`);
        return prev;
      }
      return [...prev, id];
    });
  };

  function handleNewNotebook() {
    showNotebook(null);
    setStudioNotes([]);
    setMobileTab('sources');
    setSelectedBookIds([]);
    setTurns([]);
    setCitations([]);
    setError(null);
    setSavedNotice(null);
    setSourcesChangedPrompt(false);
    setEditingOverview(false);
    setScopeMode('selected');
  }

  async function handleSelectNotebook(nb: SavedNotebookItem) {
    setError(null);
    setSourcesChangedPrompt(false);
    setEditingOverview(false);
    showNotebook(nb.id);
    setTurns([]);
    setCitations([]);
    setStudioNotes([]);
    setSelectedBookIds(nb.bookIds || []);
    setScopeMode((nb.bookIds || []).length > 0 ? 'selected' : 'all');
    setMobileTab('dossier');
    try {
      const res = await fetch(`/api/v1/notebooks/${encodeURIComponent(nb.id)}`);
      if (res.ok) {
        const data = await res.json();
        if (activeIdRef.current !== nb.id) return;
        if (data.notebook) {
          setNotebooks((prev) =>
            prev.map((n) => (n.id === nb.id ? { ...n, ...data.notebook } : n))
          );
        }
        if (Array.isArray(data.notes)) {
          setStudioNotes(data.notes as StudioNoteItem[]);
        }
        if (Array.isArray(data.messages)) {
          setTurns(
            data.messages.map((m: { id: string; role: 'user' | 'assistant'; content: string; model_used?: string; citations?: GisterCitation[] }) => ({
              id: m.id,
              role: m.role,
              content: m.content,
              stage2Model: m.model_used,
              citations: Array.isArray(m.citations) ? m.citations : [],
            }))
          );
        }
      }
    } catch {
      // Keep basic selection
    }
  }

  async function generateNotebookOverview(notebookId: string) {
    setGeneratingOverview(true);
    setSourcesChangedPrompt(false);
    try {
      const res = await fetch(`/api/v1/notebooks/${encodeURIComponent(notebookId)}/overview`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const parsed = await readJsonSafe(res);
      if (!parsed.ok) {
        const msg =
          (typeof parsed.data.error === 'string' && parsed.data.error) ||
          parsed.rawText.slice(0, 180) ||
          `Overview failed (${parsed.status}).`;
        throw new Error(msg);
      }
      if (parsed.data.notebook) {
        const nb = parsed.data.notebook as SavedNotebookItem;
        setNotebooks((prev) => prev.map((n) => (n.id === notebookId ? { ...n, ...nb } : n)));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Overview generation failed.');
    } finally {
      setGeneratingOverview(false);
    }
  }

  /** The open notebook, or a new one when the first source is added before any notebook exists. */
  function ensureNotebook(): Promise<string> {
    if (activeIdRef.current) return Promise.resolve(activeIdRef.current);
    creatingRef.current ??= (async () => {
      const res = await fetch('/api/v1/notebooks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'New notebook', bookIds: selectedBookIds, allowEmpty: true }),
      });
      const parsed = await readJsonSafe(res);
      if (!parsed.ok || !parsed.data.notebook) {
        throw new Error((parsed.data.error as string) || 'Could not create notebook.');
      }
      const created = parsed.data.notebook as SavedNotebookItem;
      setNotebooks((prev) => [created, ...prev]);
      setTurns([]);
      setStudioNotes([]);
      setMobileTab('sources');
      showNotebook(created.id);
      return created.id;
    })().finally(() => {
      creatingRef.current = null;
    });
    return creatingRef.current;
  }

  async function handleSetBooks(ids: string[]) {
    const id = await ensureNotebook();
    const res = await fetch(`/api/v1/notebooks/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bookIds: ids }),
    });
    const parsed = await readJsonSafe(res);
    if (!parsed.ok) throw new Error((parsed.data.error as string) || 'Could not update the books.');
    setSelectedBookIds(ids);
    setNotebooks((prev) => prev.map((n) => (n.id === id ? { ...n, bookIds: ids } : n)));
    if (ids.length === 0) return;
    if (activeNotebook?.overview_summary) setSourcesChangedPrompt(true);
    else void generateNotebookOverview(id);
  }

  async function handleSearchWeb(query: string) {
    const id = await ensureNotebook();
    const res = await fetch(`/api/v1/notebooks/${encodeURIComponent(id)}/sources/discover`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query }),
    });
    const parsed = await readJsonSafe(res);
    if (!parsed.ok) throw new Error((parsed.data.error as string) || 'Web search failed.');
    return {
      results: (parsed.data.results || []) as Array<{ title: string; url: string }>,
      wikipediaOnly: Boolean(parsed.data.wikipediaOnly),
    };
  }

  async function handleDeleteNotebook() {
    const id = activeNotebookId;
    if (!id) return;
    const res = await fetch(`/api/v1/notebooks/${encodeURIComponent(id)}`, { method: 'DELETE' });
    setNotebookMenu(null);
    if (!res.ok) {
      setError('The notebook could not be deleted. Please try again.');
      return;
    }
    setNotebooks((prev) => prev.filter((n) => n.id !== id));
    handleNewNotebook();
  }

  async function copyText(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setSavedNotice('Copied');
    } catch {
      setError('Could not copy the text.');
    }
  }

  async function handleShare() {
    const text = [activeNotebook?.overview_summary, latestAssistantTurn?.content].filter(Boolean).join('\n\n');
    const title = activeNotebook?.title || 'FUNOON NOTEBOOK';
    if (!navigator.share) return copyText(`${title}\n\n${text}`);
    await navigator.share({ title, text: `${title}\n\n${text}` }).catch(() => undefined);
  }

  function openCitation(c: GisterCitation) {
    if (c.upload_id && activeNotebookId) {
      setPreview({
        notebookId: activeNotebookId,
        sourceId: c.upload_id,
        title: c.book_title_ar,
        chunkIndex: c.chunk_index,
        url: c.readerUrl || undefined,
      });
    } else if (c.readerUrl) window.open(c.readerUrl, '_blank', 'noopener');
  }

  useEffect(() => {
    if (!savedNotice) return;
    const timer = setTimeout(() => setSavedNotice(null), 2500);
    return () => clearTimeout(timer);
  }, [savedNotice]);

  async function handleStartNotebook() {
    if (selectedBookIds.length === 0 && !(activeNotebookId && uploads.length > 0)) {
      setError('Please select at least 1 book before pressing Start.');
      return;
    }
    setError(null);
    setStartingNotebook(true);
    try {
      const firstBook = books.find((b) => b.id === selectedBookIds[0]);
      const defaultTitle = firstBook
        ? `${firstBook.title_ar.slice(0, 40)}${selectedBookIds.length > 1 ? ` (+${selectedBookIds.length - 1})` : ''}`
        : 'Research Notebook';

      if (activeNotebookId) {
        const existingNb = notebooks.find((n) => n.id === activeNotebookId);
        const prevHash = [...(existingNb?.bookIds || [])].sort().join(',');
        const nextHash = [...selectedBookIds].sort().join(',');

        const res = await fetch(`/api/v1/notebooks/${encodeURIComponent(activeNotebookId)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ bookIds: selectedBookIds }),
        });
        const parsed = await readJsonSafe(res);
        if (!parsed.ok) {
          throw new Error(
            (typeof parsed.data.error === 'string' && parsed.data.error) ||
              parsed.rawText.slice(0, 180) ||
              'Could not update notebook sources.'
          );
        }
        setNotebooks((prev) =>
          prev.map((n) => (n.id === activeNotebookId ? { ...n, bookIds: selectedBookIds } : n))
        );
        setMobileTab('dossier');

        if (!existingNb?.overview_summary) {
          await generateNotebookOverview(activeNotebookId);
        } else if (prevHash !== nextHash) {
          setSourcesChangedPrompt(true);
        }
      } else {
        const res = await fetch('/api/v1/notebooks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: defaultTitle, bookIds: selectedBookIds }),
        });
        const parsed = await readJsonSafe(res);
        if (!parsed.ok) {
          throw new Error(
            (typeof parsed.data.error === 'string' && parsed.data.error) ||
              parsed.rawText.slice(0, 180) ||
              'Could not create notebook.'
          );
        }
        if (parsed.data.notebook) {
          const created = parsed.data.notebook as SavedNotebookItem;
          showNotebook(created.id);
          setNotebooks((prev) => [created, ...prev]);
          setMobileTab('dossier');
          await generateNotebookOverview(created.id);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start notebook.');
    } finally {
      setStartingNotebook(false);
    }
  }

  async function handleSaveOverviewEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeNotebookId || savingOverviewEdit) return;
    setSavingOverviewEdit(true);
    try {
      const res = await fetch(`/api/v1/notebooks/${encodeURIComponent(activeNotebookId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: editTitleInput.trim(),
          overview_summary: editSummaryInput.trim(),
          user_edited: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save edits.');
      if (data.notebook) {
        setNotebooks((prev) =>
          prev.map((n) => (n.id === activeNotebookId ? { ...n, ...data.notebook } : n))
        );
      }
      setEditingOverview(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save overview.');
    } finally {
      setSavingOverviewEdit(false);
    }
  }

  const activeNotebook = useMemo(
    () => notebooks.find((n) => n.id === activeNotebookId) || null,
    [notebooks, activeNotebookId]
  );

  const latestAssistantTurn = useMemo(
    () => [...turns].reverse().find((t) => t.role === 'assistant') || null,
    [turns]
  );

  const latestUserTurn = useMemo(
    () => [...turns].reverse().find((t) => t.role === 'user') || null,
    [turns]
  );

  async function sendNotebookQuestion(rawText: string) {
    const trimmed = rawText.trim();
    if (trimmed.length < 2 || loading) return;

    if (!activeNotebookId) {
      setError('Please add a source first.');
      setMobileTab('sources');
      return;
    }

    setError(null);
    setSavedNotice(null);
    setLoading(true);
    setMobileTab('dossier');

    const userTurn: GisterTurn = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
    };
    const assistantId = `a-${Date.now()}`;
    const placeholderAssistant: GisterTurn = {
      id: assistantId,
      role: 'assistant',
      content: '',
      stage2Model: modelChoice,
      citations: [],
    };
    setTurns((prev) => [...prev, userTurn, placeholderAssistant]);
    setQuestion('');

    try {
      const res = await fetch(`/api/v1/notebooks/${encodeURIComponent(activeNotebookId)}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: trimmed,
          modelChoice,
          outputLanguage,
        }),
      });

      if (!res.ok) {
        const rawErr = await res.text().catch(() => '');
        let errMsg = `Request failed (${res.status}).`;
        try {
          const parsed = JSON.parse(rawErr) as { error?: string };
          if (parsed.error) errMsg = parsed.error;
        } catch {
          if (rawErr.trim()) errMsg = rawErr.trim().slice(0, 180);
        }
        throw new Error(errMsg);
      }

      const reader = res.body?.getReader();
      if (!reader) throw new Error('Streaming is not supported in this browser.');

      const decoder = new TextDecoder();
      let buffer = '';
      let turnCitations: GisterCitation[] = [];

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          const t = line.trim();
          if (!t.startsWith('data:')) continue;
          const payloadStr = t.slice(5).trim();
          if (!payloadStr) continue;
          try {
            const evt = JSON.parse(payloadStr) as {
              type?: string;
              citations?: GisterCitation[];
              delta?: string;
              model?: string;
              error?: string;
              quota?: { remaining_total?: number; total_limit?: number };
            };
            if (evt.type === 'meta' && evt.quota?.total_limit) {
              setQuestions({ left: evt.quota.remaining_total ?? 0, limit: evt.quota.total_limit });
            }
            if (evt.type === 'meta' && Array.isArray(evt.citations)) {
              turnCitations = evt.citations;
              setCitations(evt.citations);
              setTurns((prev) =>
                prev.map((turn) =>
                  turn.id === assistantId
                    ? { ...turn, citations: turnCitations, citationsCount: turnCitations.length }
                    : turn
                )
              );
            } else if (evt.type === 'delta' && evt.delta) {
              setTurns((prev) =>
                prev.map((turn) =>
                  turn.id === assistantId
                    ? {
                        ...turn,
                        content: turn.content + evt.delta,
                        stage2Model: evt.model || turn.stage2Model,
                      }
                    : turn
                )
              );
            } else if (evt.type === 'error') {
              throw new Error(evt.error || 'Streaming failed.');
            }
          } catch (parseErr) {
            if (parseErr instanceof Error && parseErr.message !== 'Unexpected end of JSON input') {
              throw parseErr;
            }
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
      setTurns((prev) => prev.filter((t) => t.id !== assistantId || t.content.length > 0));
    } finally {
      setLoading(false);
    }
  }

  async function handleSaveAnswerToNotebookNotes(turn: GisterTurn) {
    if (!activeNotebookId || !turn.content) return;
    setSavedNotice(null);
    const res = await fetch(`/api/v1/notebooks/${encodeURIComponent(activeNotebookId)}/notes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: turn.content.slice(0, 60),
        content: turn.content,
        note_type: 'saved_answer',
        output_language: outputLanguage,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data.note) setStudioNotes((prev) => [data.note as StudioNoteItem, ...prev]);
      setSavedNotice('Answer saved to Notebook Studio Notes!');
    } else {
      const d = await res.json().catch(() => ({}));
      setError(d.error || 'Could not save answer to notes.');
    }
  }

  async function handleRunStudioTool(tool: string) {
    if (!activeNotebookId) {
      setError('Please add a source first.');
      setMobileTab('sources');
      return;
    }
    if (generatingTool) return;
    setError(null);
    setSavedNotice(null);
    setGeneratingTool(tool);
    try {
      const res = await fetch(`/api/v1/notebooks/${encodeURIComponent(activeNotebookId)}/studio`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tool, outputLanguage }),
      });
      const parsed = await readJsonSafe(res);
      if (!parsed.ok) {
        throw new Error(
          (typeof parsed.data.error === 'string' && parsed.data.error) ||
            parsed.rawText.slice(0, 180) ||
            'Studio generation failed.'
        );
      }
      if (parsed.data.note) {
        const created = parsed.data.note as StudioNoteItem;
        setStudioNotes((prev) => [created, ...prev]);
        setActiveStudioNote(created);
        setQuestions((q) => q && { ...q, left: Math.max(0, q.left - 1) });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Studio generation failed.');
    } finally {
      setGeneratingTool(null);
    }
  }

  async function handleDeleteStudioNote(noteId: string) {
    if (!activeNotebookId) return;
    const res = await fetch(
      `/api/v1/notebooks/${encodeURIComponent(activeNotebookId)}/notes?noteId=${encodeURIComponent(noteId)}`,
      { method: 'DELETE' }
    );
    if (res.ok) {
      setStudioNotes((prev) => prev.filter((n) => n.id !== noteId));
    }
  }

  function handleExportWordDoc(noteOrTitle?: StudioNoteItem) {
    const title = noteOrTitle?.title || activeNotebook?.title || 'FUNOON NOTEBOOK';
    const bodyText = noteOrTitle
      ? noteOrTitle.content
      : [
          activeNotebook?.overview_summary ? `Overview:\n${activeNotebook.overview_summary}` : '',
          ...turns.map((t) => `${t.role === 'user' ? 'Question' : 'Answer'}:\n${t.content}`),
        ]
          .filter(Boolean)
          .join('\n\n---\n\n');

    const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" dir="auto"><head><meta charset="utf-8"><title>${title}</title></head><body style="font-family: Arial, sans-serif; line-height: 1.6;"><h1>${title}</h1><pre style="white-space: pre-wrap; font-family: inherit;">${bodyText.replace(/</g, '&lt;')}</pre></body></html>`;
    const blob = new Blob(['\ufeff', html], { type: 'application/msword;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `funun-notebook-${Date.now()}.doc`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    await sendNotebookQuestion(question);
  }

  function handleExportMarkdown() {
    if (!latestAssistantTurn) return;
    const md = `# Funoon AI — Gister Deep Research Dossier\n\n**Question:** ${latestUserTurn?.content || ''}\n\n---\n\n${latestAssistantTurn.content}`;
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `funun-gister-dossier-${Date.now()}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div
      className={
        activeNotebookId
          ? 'fixed inset-0 z-[1100] bg-background flex flex-col pt-[env(safe-area-inset-top)] xl:pt-0 xl:static xl:z-auto xl:bg-transparent xl:block xl:max-w-[1440px] xl:mx-auto xl:space-y-4 print:static print:block'
          : 'max-w-[1440px] mx-auto xl:px-6 xl:py-6 space-y-4'
      }
    >
      {/* Phone and tablet: the open notebook fills the screen with its own bar and tabs.
          On tablets the chat is always open and the tabs switch the panel beside it. */}
      {activeNotebookId && (
        <div className="xl:hidden shrink-0 px-3 pt-2 pb-2 space-y-2 md:space-y-0 md:flex md:items-center md:gap-4 md:border-b md:border-border print:hidden">
          <div className="flex items-center gap-1 md:flex-1 md:min-w-0">
            <button type="button" onClick={handleNewNotebook} aria-label="Back to notebooks" className="w-11 h-11 rounded-full flex items-center justify-center hover:bg-muted shrink-0">
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h1 dir="auto" className="flex-1 min-w-0 truncate text-lg font-semibold font-arabic">
              {activeNotebook?.title || 'New notebook'}
            </h1>
            <button type="button" onClick={() => void handleShare()} aria-label="Share" className="w-11 h-11 rounded-full flex items-center justify-center hover:bg-muted shrink-0">
              <Share2 className="w-5 h-5" />
            </button>
            <button type="button" onClick={() => setNotebookMenu('menu')} aria-label="Notebook options" className="w-11 h-11 rounded-full flex items-center justify-center hover:bg-muted shrink-0">
              <MoreVertical className="w-5 h-5" />
            </button>
          </div>
          <div role="tablist" className="grid grid-cols-3 md:grid-cols-2 md:w-64 md:shrink-0 md:-order-1 p-1 rounded-full bg-muted">
            {(
              [
                ['sources', 'Sources'],
                ['dossier', 'Chat'],
                ['actions', 'Studio'],
              ] as const
            ).map(([tab, label]) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={mobileTab === tab}
                onClick={() => setMobileTab(tab)}
                className={`h-11 rounded-full text-sm font-medium transition-colors ${
                  mobileTab === tab ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'
                } ${tab === 'dossier' ? 'md:hidden' : ''} ${
                  tab === 'sources' && mobileTab === 'dossier' ? 'md:bg-primary md:text-primary-foreground' : ''
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Header */}
      <div className={`rounded-2xl border border-border bg-surface p-4 sm:p-5 flex-col sm:flex-row sm:items-center sm:justify-between gap-3 print:hidden ${activeNotebookId ? 'hidden xl:flex' : 'flex'}`}>
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-foreground flex items-center gap-2">
              <span>FUNOON NOTEBOOK</span>
            </h1>
            <p className="text-xs text-muted-foreground">
              {allSources ? 'Add books, files, links and recordings, then ask and study from them' : 'Add library books and your own files, then ask and study from them'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {(isAdmin || questions) && (
            <span className="text-xs font-medium px-3 py-1.5 rounded-xl border border-border bg-background text-muted-foreground">
              {isAdmin
                ? 'Admin • Unlimited'
                : `${questions?.left} of ${questions?.limit} questions left this month`}
            </span>
          )}
          <Link
            href="/"
            className="text-xs font-semibold px-3 py-1.5 rounded-xl border border-border bg-background hover:bg-muted text-foreground transition-colors"
          >
            Free Fast Search
          </Link>
        </div>
      </div>

      {/* 3-Panel NotebookLM-Inspired Split Pane */}
      <div className={`xl:grid xl:grid-cols-12 xl:gap-4 xl:items-start ${activeNotebookId ? 'flex-1 min-h-0 flex flex-col md:max-xl:flex-row print:block' : ''}`}>
        {/* LEFT PANEL: Saved Notebooks, Book Checkboxes & Start */}
        <aside
          className={`xl:col-span-3 xl:rounded-2xl xl:border border-border xl:bg-surface xl:p-4 space-y-4 xl:sticky xl:top-20 xl:max-h-[80vh] overflow-y-auto print:hidden ${
            activeNotebookId ? 'flex-1 min-h-0 px-4 pb-4 md:max-xl:flex-none md:max-xl:w-[19rem] md:max-xl:border-e' : ''
          } ${
            mobileTab === 'sources' ? 'block' : mobileTab === 'dossier' && activeNotebookId ? 'hidden md:block' : 'hidden xl:block'
          }`}
        >
          {/* Saved Notebooks + New Notebook */}
          <div className={`space-y-2 ${activeNotebookId ? 'hidden xl:block' : ''}`}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <FolderOpen className="w-3.5 h-3.5 text-primary" />
                Notebooks ({notebooks.length})
              </h2>
              <button
                type="button"
                onClick={() => {
                  handleNewNotebook();
                  setAddView('home');
                }}
                className="inline-flex items-center gap-1 px-3.5 py-2.5 xl:px-2.5 xl:py-1 rounded-lg bg-primary/15 hover:bg-primary/25 text-primary-strong text-[11px] font-semibold transition-colors"
              >
                <Plus className="w-3 h-3" />
                <span>New notebook</span>
              </button>
            </div>

            {notebooks.length > 0 && (
              <div className="xl:max-h-32 overflow-y-auto space-y-2 xl:space-y-1 xl:pe-1">
                {notebooks.map((nb) => {
                  const isActive = nb.id === activeNotebookId;
                  return (
                    <button
                      key={nb.id}
                      type="button"
                      onClick={() => void handleSelectNotebook(nb)}
                      className={`w-full text-start px-4 py-4 xl:px-2.5 xl:py-2 rounded-xl border text-sm xl:text-xs flex items-center justify-between gap-2 transition-colors ${
                        isActive
                          ? 'border-primary bg-primary/12 text-foreground font-semibold'
                          : 'border-border/70 bg-background/60 hover:border-primary/50 text-muted-foreground'
                      }`}
                    >
                      <span dir="auto" className="truncate font-arabic">
                        {nb.title}
                      </span>
                      <span className="text-[10px] shrink-0 opacity-75">
                        {nb.bookIds?.length ? `${nb.bookIds.length} ${nb.bookIds.length === 1 ? 'book' : 'books'}` : ''}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Every source of the open notebook: added files and links, then library books */}
          {activeNotebookId && (
            <div className="space-y-1 xl:border-t xl:border-border xl:pt-3">
              <div className="flex items-center justify-between gap-2 py-2 xl:py-0">
                <h2 className="text-base xl:text-xs font-semibold xl:font-bold xl:uppercase xl:tracking-wider xl:text-muted-foreground">
                  Sources ({uploads.length + (activeNotebook?.bookIds?.length || 0)})
                </h2>
                <button
                  type="button"
                  onClick={() => setAddView('home')}
                  className="hidden md:inline-flex items-center gap-1 px-3.5 py-2.5 xl:px-2.5 xl:py-1 rounded-lg bg-primary text-primary-foreground text-xs xl:text-[11px] font-semibold"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add source</span>
                </button>
              </div>
              {migrationRequired && (
                <p className="rounded-xl bg-amber-500/15 px-3 py-2.5 text-xs text-foreground">
                  Run supabase/migrations/0024_notebook_uploads.sql in the Supabase SQL Editor to turn on added sources.
                </p>
              )}
              {error && mobileTab === 'sources' && (
                <p role="alert" className="xl:hidden rounded-xl bg-red-500/10 px-3 py-2.5 text-xs text-red-700 dark:text-red-300">{error}</p>
              )}
              {uploads.map((u) => (
                <UploadRow
                  key={u.id}
                  source={u}
                  uploading={uploadingIds.includes(u.id)}
                  stalled={stalled}
                  onOpen={() => setPreview({ notebookId: u.notebook_id, sourceId: u.id, title: u.title })}
                  onMenu={() => setMenuSourceId(u.id)}
                />
              ))}
              {(activeNotebook?.bookIds || []).map((bookId) => {
                const book = books.find((b) => b.id === bookId);
                if (!book) return null;
                return (
                  <Link
                    key={bookId}
                    href={`/library/books/${book.slug}`}
                    className="flex items-center gap-3 px-2 py-3 xl:py-2 rounded-xl hover:bg-muted"
                  >
                    <SourceIcon kind="book" />
                    <span dir="rtl" className="min-w-0 flex-1 truncate text-start text-[15px] xl:text-xs font-arabic">
                      {book.title_ar}
                    </span>
                  </Link>
                );
              })}
              {uploads.length === 0 && !activeNotebook?.bookIds?.length && (
                <p className="py-10 xl:py-3 text-center text-sm xl:text-xs text-muted-foreground">
                  Add a PDF, photo, link, recording or library book to begin.
                </p>
              )}
            </div>
          )}

          {/* Book Sources Picker (phones use the Library view of the Add source sheet) */}
          <div className="hidden xl:block border-t border-border pt-3 space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-primary" />
                Library books ({selectedBookIds.length}/{maxBooks})
              </h2>
              {selectedBookIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedBookIds([])}
                  className="text-[11px] text-primary hover:underline"
                >
                  Clear
                </button>
              )}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute start-2.5 top-2.5" />
              <input
                type="text"
                value={bookFilterText}
                onChange={(e) => setBookFilterText(e.target.value)}
                placeholder="Search library books..."
                className="w-full rounded-xl border border-border bg-background ps-8 pe-3 py-1.5 text-xs text-foreground"
              />
            </div>

            <div className="max-h-52 overflow-y-auto space-y-1 pe-1">
              {filteredBooks.map((b) => {
                const checked = selectedBookIds.includes(b.id);
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => toggleBook(b.id)}
                    className={`w-full text-start px-2.5 py-2 rounded-xl border text-xs flex items-start gap-2 transition-colors ${
                      checked
                        ? 'border-primary bg-primary/10 text-foreground'
                        : 'border-transparent hover:bg-muted text-muted-foreground'
                    }`}
                  >
                    <span
                      className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                        checked
                          ? 'bg-primary border-primary text-primary-foreground'
                          : 'border-border'
                      }`}
                    >
                      {checked && <Check className="w-3 h-3" />}
                    </span>
                    <span dir="rtl" className="font-arabic leading-snug line-clamp-2">
                      {b.title_ar}
                    </span>
                  </button>
                );
              })}
              {!bookFilterText.trim() && !showAllBooks && books.length > 120 && (
                <button
                  type="button"
                  onClick={() => setShowAllBooks(true)}
                  className="w-full py-2 text-center text-[11px] font-semibold text-primary hover:underline"
                >
                  Show all {books.length} books
                </button>
              )}
            </div>

            <button
              type="button"
              disabled={startingNotebook || (selectedBookIds.length === 0 && !(activeNotebookId && uploads.length > 0))}
              onClick={() => void handleStartNotebook()}
              className="w-full rounded-xl bg-primary hover:bg-primary-hover disabled:opacity-50 text-primary-foreground py-2.5 px-3 text-xs font-bold flex items-center justify-center gap-2 shadow-xs transition-colors"
            >
              {startingNotebook ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Play className="w-3.5 h-3.5" />
              )}
              <span>{activeNotebookId ? 'Update Sources & Start' : 'Start Notebook'}</span>
            </button>
          </div>

          <div className="hidden xl:block border-t border-border pt-3 space-y-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-primary" />
              Loaded Sources ({citations.length})
            </h2>
            {citations.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Passages used for the latest answer appear here.
              </p>
            ) : (
              <div className="space-y-1.5">
                {citations.map((c, idx) => (
                  <button
                    type="button"
                    key={`${c.text_block_id}-${idx}`}
                    onClick={() => openCitation(c)}
                    className="block w-full text-start rounded-xl border border-border bg-background/70 hover:border-primary/50 p-2.5 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span dir="rtl" className="font-arabic text-xs font-semibold text-foreground line-clamp-1">
                        {c.book_title_ar}
                      </span>
                      <ExternalLink className="w-3 h-3 text-muted-foreground shrink-0 mt-0.5" />
                    </div>
                    <div className="text-[11px] text-muted-foreground mt-0.5">
                      {c.locator_label || `Vol ${c.volume_number} • Page ${c.printed_page_number || c.page_number}`}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </aside>

        {/* CENTER PANEL: Deep Research Dossier Thread */}
        <section
          className={`xl:col-span-6 xl:rounded-2xl xl:border border-border xl:bg-surface flex-col flex-1 min-h-0 xl:min-h-[70vh] print:flex ${
            !activeNotebookId ? 'hidden xl:flex' : mobileTab === 'dossier' ? 'flex' : 'hidden md:flex'
          }`}
        >
          <div ref={threadRef} className="flex-1 min-h-0 p-4 sm:p-6 overflow-y-auto space-y-5">
            {/* Refresh Overview Prompt when sources are updated */}
            {sourcesChangedPrompt && activeNotebookId && (
              <div className="rounded-xl border border-primary/40 bg-primary/10 px-4 py-3 flex items-center justify-between gap-3 flex-wrap print:hidden">
                <p className="text-xs font-medium text-foreground">
                  Sources updated. Keep your existing overview or refresh topics &amp; questions?
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSourcesChangedPrompt(false)}
                    className="text-xs text-muted-foreground hover:text-foreground px-2 py-1"
                  >
                    Dismiss
                  </button>
                  <button
                    type="button"
                    disabled={generatingOverview}
                    onClick={() => void generateNotebookOverview(activeNotebookId)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold"
                  >
                    <RefreshCw className={`w-3 h-3 ${generatingOverview ? 'animate-spin' : ''}`} />
                    <span>Refresh overview?</span>
                  </button>
                </div>
              </div>
            )}

            {/* Notebook Overview Card */}
            {generatingOverview && (
              <div className="rounded-2xl border border-primary/30 bg-primary/5 p-5 flex items-center gap-3 text-sm text-muted-foreground">
                <Loader2 className="w-4 h-4 animate-spin text-primary shrink-0" />
                <span>Writing an overview of your sources…</span>
              </div>
            )}

            {activeNotebook && activeNotebook.overview_summary && !generatingOverview && (
              <div className="rounded-2xl border border-border bg-background/80 p-4 sm:p-5 space-y-3">
                {editingOverview ? (
                  <form onSubmit={handleSaveOverviewEdit} className="space-y-3">
                    <input
                      type="text"
                      dir="auto"
                      value={editTitleInput}
                      onChange={(e) => setEditTitleInput(e.target.value)}
                      className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm font-bold text-foreground"
                      required
                    />
                    <textarea
                      rows={4}
                      dir="auto"
                      value={editSummaryInput}
                      onChange={(e) => setEditSummaryInput(e.target.value)}
                      className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs sm:text-sm text-foreground"
                      required
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingOverview(false)}
                        className="px-3 py-1.5 rounded-lg border border-border text-xs font-semibold"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={savingOverviewEdit}
                        className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold"
                      >
                        {savingOverviewEdit ? 'Saving...' : 'Save Overview'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h2 dir="auto" className="text-base sm:text-lg font-bold text-foreground font-arabic">
                            {activeNotebook.title}
                          </h2>
                          {activeNotebook.user_edited && (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-primary/15 text-primary-strong">
                              Edited
                            </span>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setEditTitleInput(activeNotebook.title);
                          setEditSummaryInput(activeNotebook.overview_summary || '');
                          setEditingOverview(true);
                        }}
                        title="Edit title & summary"
                        className="p-1.5 rounded-lg border border-border hover:border-primary/50 text-muted-foreground hover:text-foreground shrink-0 print:hidden"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <p dir="auto" className="text-xs sm:text-sm text-muted-foreground leading-relaxed whitespace-pre-line font-arabic">
                      {activeNotebook.overview_summary}
                    </p>

                    {Array.isArray(activeNotebook.overview_topics) && activeNotebook.overview_topics.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {activeNotebook.overview_topics.map((topic, idx) => (
                          <span
                            key={idx}
                            dir="auto"
                            className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-primary/10 text-primary-strong border border-primary/20"
                          >
                            {topic}
                          </span>
                        ))}
                      </div>
                    )}

                    {Array.isArray(activeNotebook.suggested_questions) && activeNotebook.suggested_questions.length > 0 && (
                      <div className="pt-2 border-t border-border space-y-1.5 print:hidden">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                          Suggested Questions
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {activeNotebook.suggested_questions.map((sq, idx) => (
                            <button
                              key={idx}
                              type="button"
                              dir="auto"
                              onClick={() => setQuestion(sq)}
                              className="text-start text-xs px-3 py-1.5 rounded-xl border border-border bg-surface hover:border-primary/60 text-foreground transition-colors"
                            >
                              {sq}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {turns.length === 0 && !loading && !activeNotebook?.overview_summary && !generatingOverview && (
              <div className="py-12 text-center space-y-3 max-w-md mx-auto">
                <div className="w-12 h-12 rounded-2xl bg-primary/15 text-primary mx-auto flex items-center justify-center">
                  <FileText className="w-6 h-6" />
                </div>
                <h2 className="text-lg font-bold text-foreground">
                  FUNOON NOTEBOOK
                </h2>
                <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                  Add your sources, then ask in Malayalam, Arabic or English. Answers come only from your sources and show where each point was found.
                </p>
              </div>
            )}

            {turns.map((turn) => (
              <div
                key={turn.id}
                className={
                  turn.role === 'user'
                    ? 'ms-auto max-w-[85%] rounded-2xl bg-primary text-primary-foreground px-4 py-2.5 text-sm font-medium'
                    : 'rounded-2xl border border-border bg-background/80 p-4 sm:p-5 space-y-3'
                }
              >
                {turn.role === 'user' ? (
                  <p dir="auto">{turn.content}</p>
                ) : (
                  <>
                    <div className="flex items-center justify-between gap-2 flex-wrap border-b border-border pb-2 text-[11px] text-muted-foreground print:hidden">
                      <span>
                        Model: <strong className="text-foreground">{turn.stage2Model || modelChoice}</strong>
                      </span>
                      <div className="flex items-center gap-2">
                        <span>{turn.citations?.length ?? turn.citationsCount ?? 0} sources</span>
                        {activeNotebookId && turn.content && (
                          <button
                            type="button"
                            onClick={() => void copyText(turn.content)}
                            className="inline-flex items-center gap-1 px-2 py-1.5 xl:py-0.5 rounded-md border border-border hover:border-primary/60 text-foreground font-semibold transition-colors"
                          >
                            <Copy className="w-3 h-3 text-primary" />
                            <span>Copy</span>
                          </button>
                        )}
                        {activeNotebookId && turn.content && (
                          <button
                            type="button"
                            onClick={() => void handleSaveAnswerToNotebookNotes(turn)}
                            className="inline-flex items-center gap-1 px-2 py-1.5 xl:py-0.5 rounded-md border border-border hover:border-primary/60 text-foreground font-semibold transition-colors"
                          >
                            <Save className="w-3 h-3 text-primary" />
                            <span>Save to notes</span>
                          </button>
                        )}
                      </div>
                    </div>
                    <DossierMarkdown
                      content={turn.content}
                      onRef={(n) => {
                        const c = turn.citations?.find((x, i) => (x.ref ?? i + 1) === n);
                        if (c) openCitation(c);
                      }}
                    />
                    {Array.isArray(turn.citations) && turn.citations.length > 0 && (
                      <div className="pt-2 border-t border-border/70 flex flex-wrap gap-1.5 print:hidden">
                        {shownCitations(turn).map((cit, ci) => (
                          <button
                            type="button"
                            key={`${cit.text_block_id}-${ci}`}
                            onClick={() => openCitation(cit)}
                            className="inline-flex items-center gap-1 text-[11px] px-2.5 py-1.5 xl:py-1 rounded-lg border border-primary/25 bg-primary/8 hover:bg-primary/15 text-primary-strong font-medium transition-colors"
                          >
                            {cit.ref !== undefined && <strong>{cit.ref}</strong>}
                            <span dir="auto" className="font-arabic truncate max-w-[140px]">
                              {cit.book_title_ar}
                            </span>
                            <span>({citationPlace(cit)})</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            ))}

            {loading && (
              <div className="rounded-2xl border border-border bg-background/80 p-5 flex items-center gap-3 text-sm text-muted-foreground">
                <Loader2 className="w-4 h-4 animate-spin text-primary shrink-0" />
                <span>
                  Reading your sources…
                </span>
              </div>
            )}

            {error && (
              <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300">
                {error}
              </div>
            )}
          </div>

          <div className="shrink-0 xl:border-t border-border p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4 xl:bg-surface/95 rounded-b-2xl space-y-2.5 print:hidden">
            {/* Quick Action Buttons + Model Picker + Output Language */}
            <div className="hidden xl:flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 flex-wrap">
                {QUICK_PROMPTS.map((q) => (
                  <button
                    key={q.label}
                    type="button"
                    disabled={loading || !activeNotebookId}
                    onClick={() => void sendNotebookQuestion(q.prompt)}
                    className="text-[11px] font-semibold px-2.5 py-1 rounded-lg border border-border bg-background hover:border-primary/60 disabled:opacity-45 text-foreground transition-colors"
                  >
                    {q.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                <select
                  value={outputLanguage}
                  onChange={(e) => setOutputLanguage(e.target.value as 'ml' | 'ar' | 'en')}
                  aria-label="Output Language"
                  className="text-[11px] font-semibold rounded-lg border border-border bg-background px-2 py-1 text-foreground"
                >
                  <option value="ml">Malayalam</option>
                  <option value="ar">العربية</option>
                  <option value="en">English</option>
                </select>

                <div className="inline-flex rounded-lg border border-border bg-background p-0.5">
                  {MODEL_CHOICES.map((m) => {
                    const locked = m.pro && !isPremium && !isAdmin;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        disabled={locked}
                        title={locked ? 'Premium only' : m.label}
                        onClick={() => setModelChoice(m.id)}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                          modelChoice === m.id
                            ? 'bg-primary text-primary-foreground'
                            : 'text-muted-foreground hover:text-foreground disabled:opacity-45'
                        }`}
                      >
                        {locked && <Lock className="w-2.5 h-2.5" />}
                        <span>{m.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <p className="xl:hidden text-center text-[11px] text-muted-foreground">Answers can be wrong. Check the source.</p>
            <form onSubmit={handleSubmit} className="flex items-end gap-1 xl:gap-2 rounded-[1.75rem] xl:rounded-none bg-muted xl:bg-transparent p-1.5 xl:p-0">
              <button type="button" onClick={() => setOptionsOpen(true)} aria-label="Answer options" className="xl:hidden w-11 h-11 rounded-full flex items-center justify-center text-muted-foreground shrink-0">
                <SlidersHorizontal className="w-5 h-5" />
              </button>
              <textarea
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                rows={1}
                dir="auto"
                placeholder={
                  activeNotebookId
                    ? 'Ask about your sources'
                    : 'Add a source first'
                }
                className="flex-1 min-w-0 resize-none max-h-40 [field-sizing:content] xl:rounded-xl xl:border border-border bg-transparent xl:bg-background px-1 xl:px-3.5 py-2.5 text-base xl:text-sm text-foreground focus:outline-none xl:focus:ring-2 focus:ring-primary/40"
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSubmit(e);
                  }
                }}
              />
              <button
                type="submit"
                disabled={loading || question.trim().length < 2 || !activeNotebookId}
                aria-label="Ask"
                className="w-11 h-11 xl:w-auto xl:h-10 xl:px-4 rounded-full xl:rounded-xl bg-primary hover:bg-primary-hover disabled:opacity-50 text-primary-foreground text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors shrink-0"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                <span className="hidden xl:inline">Ask</span>
              </button>
            </form>
          </div>
        </section>

        {/* RIGHT PANEL: NotebookLM-style 9-Tile Studio + Saved Notes & Export */}
        <aside
          className={`xl:col-span-3 xl:rounded-2xl xl:border border-border xl:bg-surface px-4 pb-6 pt-2 xl:p-4 space-y-4 xl:sticky xl:top-20 xl:max-h-[82vh] flex-1 min-h-0 overflow-y-auto md:max-xl:flex-none md:max-xl:w-[19rem] md:max-xl:border-e md:max-xl:-order-1 print:hidden ${
            activeNotebookId && mobileTab === 'actions' ? 'block' : 'hidden xl:block'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Studio
            </h2>
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-primary/12 text-primary-strong">
              {outputLanguage === 'ar' ? 'العربية' : outputLanguage === 'en' ? 'English' : 'Malayalam'}
            </span>
          </div>

          {/* 2-Column NotebookLM-Style Studio Action Grid */}
          <div className="grid grid-cols-2 gap-2">
            {[
              { id: 'audio_overview', label: 'Audio script', icon: AudioLines, color: 'text-indigo-600' },
              { id: 'slide_deck', label: 'Slide Deck', icon: Presentation, color: 'text-pink-600' },
              { id: 'video_overview', label: 'Video script', icon: Video, color: 'text-emerald-600' },
              { id: 'mind_map', label: 'Mind Map', icon: GitFork, color: 'text-violet-600' },
              { id: 'reports', label: 'Reports', icon: ClipboardList, color: 'text-rose-600' },
              { id: 'flashcards', label: 'Flashcards', icon: Layers, color: 'text-amber-600' },
              { id: 'quiz', label: 'Quiz', icon: HelpCircle, color: 'text-sky-600' },
              { id: 'infographic', label: 'Infographic', icon: BarChart3, color: 'text-orange-600' },
              { id: 'comics', label: 'Storyboard', icon: BookText, color: 'text-fuchsia-600' },
              { id: 'timeline', label: 'Timeline', icon: Clock, color: 'text-teal-600' },
            ].map((item) => {
              const Icon = item.icon;
              const busy = generatingTool === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={!activeNotebookId || Boolean(generatingTool)}
                  onClick={() => void handleRunStudioTool(item.id)}
                  className="rounded-3xl xl:rounded-xl xl:border border-border bg-muted xl:bg-background hover:border-primary/60 hover:bg-primary/5 disabled:opacity-45 px-4 py-5 xl:px-2.5 xl:py-2.5 text-start flex items-center gap-3 xl:gap-2 transition-colors"
                >
                  {busy ? (
                    <Loader2 className="w-4 h-4 animate-spin text-primary shrink-0" />
                  ) : (
                    <Icon className={`w-5 h-5 xl:w-4 xl:h-4 shrink-0 ${item.color}`} />
                  )}
                  <span className="text-sm xl:text-[11px] font-medium xl:font-semibold text-foreground leading-tight min-w-0">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Saved Studio Notes */}
          <div className="border-t border-border pt-3 space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Saved Notes ({studioNotes.length})
            </h3>
            {studioNotes.length === 0 ? (
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                Click any Studio tool above or &quot;Save to notes&quot; on an answer to store outputs here.
              </p>
            ) : (
              <div className="xl:max-h-48 overflow-y-auto space-y-1.5 xl:pe-1">
                {studioNotes.map((n) => (
                  <div
                    key={n.id}
                    className="rounded-xl border border-border bg-background/70 hover:border-primary/50 px-2.5 py-2 flex items-center justify-between gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => setActiveStudioNote(n)}
                      className="flex-1 min-w-0 text-start"
                    >
                      <p dir="auto" className="text-xs font-semibold text-foreground truncate font-arabic">
                        {n.title}
                      </p>
                      <p className="text-[10px] text-muted-foreground uppercase">
                        {n.note_type.replace('_', ' ')}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteStudioNote(n.id)}
                      title="Delete note"
                      className="p-1 text-muted-foreground hover:text-red-600 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Export Buttons (Word & PDF) */}
          <div className="border-t border-border pt-3 space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleExportWordDoc()}
                disabled={!activeNotebookId}
                className="rounded-xl border border-border bg-background hover:bg-muted disabled:opacity-50 text-foreground py-2 px-2.5 text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors"
              >
                <Download className="w-3.5 h-3.5 text-primary" />
                <span>Word (.doc)</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                disabled={!activeNotebookId}
                className="rounded-xl border border-border bg-background hover:bg-muted disabled:opacity-50 text-foreground py-2 px-2.5 text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors"
              >
                <Printer className="w-3.5 h-3.5 text-primary" />
                <span>PDF / Print</span>
              </button>
            </div>
          </div>

        </aside>
      </div>

      {/* Phone: quick ways to add a source */}
      {activeNotebookId && mobileTab === 'sources' && (
        <div className="md:hidden shrink-0 flex items-center justify-center gap-2.5 px-4 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {allSources && (
            [
              ['Photos and camera', Camera, 'home'],
              ['Record voice', Mic, 'record'],
              ['Write a note', NotebookPen, 'text'],
            ] as const
          ).map(([label, Icon, view]) => (
            <button key={label} type="button" aria-label={label} onClick={() => setAddView(view)} className="w-14 h-14 rounded-full bg-muted flex items-center justify-center">
              <Icon className="w-5 h-5" />
            </button>
          ))}
          <button type="button" onClick={() => setAddView('home')} className="h-14 px-6 rounded-full bg-primary text-primary-foreground text-base font-semibold inline-flex items-center gap-2">
            <Plus className="w-5 h-5" /> Source
          </button>
        </div>
      )}

      {savedNotice && (
        <div role="status" className="fixed bottom-28 xl:bottom-8 inset-x-0 z-[1300] flex justify-center pointer-events-none print:hidden">
          <span className="rounded-full bg-foreground text-background px-4 py-2 text-xs font-semibold shadow-lg">{savedNotice}</span>
        </div>
      )}

      {addView && (
        <AddSourceSheet
          key={addView}
          initialView={addView}
          beta={!allSources}
          books={books}
          selectedBookIds={activeNotebook?.bookIds || selectedBookIds}
          maxBooks={maxBooks}
          onClose={() => setAddView(null)}
          onAddFile={async (file, title) => addFile(await ensureNotebook(), file, title)}
          onAddUrl={async (url, title) => addUrl(await ensureNotebook(), url, title)}
          onSetBooks={handleSetBooks}
          onSearchWeb={handleSearchWeb}
        />
      )}

      {menuSource && (
        <SourceMenuSheet
          key={menuSource.id}
          source={menuSource}
          stalled={stalled}
          onClose={() => setMenuSourceId(null)}
          onOpen={() => {
            setMenuSourceId(null);
            setPreview({ notebookId: menuSource.notebook_id, sourceId: menuSource.id, title: menuSource.title });
          }}
          onRename={(title) => renameUpload(menuSource, title)}
          onRemove={() => removeUpload(menuSource)}
          onResume={() => resumeUpload(menuSource)}
        />
      )}

      {preview && (
        <SourcePreviewSheet
          key={`${preview.sourceId}-${preview.chunkIndex}`}
          target={preview}
          onClose={() => setPreview(null)}
        />
      )}

      {optionsOpen && (
        <NotebookSheet title="Answer options" onClose={() => setOptionsOpen(false)}>
          <div className="space-y-4">
            <div>
              <p className="mb-2 text-xs font-semibold text-muted-foreground">Answer language</p>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    ['ml', 'മലയാളം'],
                    ['ar', 'العربية'],
                    ['en', 'English'],
                  ] as const
                ).map(([id, label]) => (
                  <button key={id} type="button" aria-pressed={outputLanguage === id} onClick={() => setOutputLanguage(id)} className={`rounded-xl py-3 text-sm font-semibold ${outputLanguage === id ? 'bg-primary text-primary-foreground' : 'bg-muted'}`}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-2 text-xs font-semibold text-muted-foreground">AI model</p>
              <div className="grid grid-cols-3 gap-2">
                {MODEL_CHOICES.map((m) => {
                  const locked = m.pro && !isPremium && !isAdmin;
                  return (
                    <button key={m.id} type="button" disabled={locked} aria-pressed={modelChoice === m.id} onClick={() => setModelChoice(m.id)} className={`rounded-xl py-3 text-sm font-semibold inline-flex items-center justify-center gap-1 disabled:opacity-45 ${modelChoice === m.id ? 'bg-primary text-primary-foreground' : 'bg-muted'}`}>
                      {locked && <Lock className="w-3 h-3" />}
                      {m.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <p className="mb-1 text-xs font-semibold text-muted-foreground">Quick questions</p>
              {QUICK_PROMPTS.map((q) => (
                <button key={q.label} type="button" disabled={loading} className={menuItemClass} onClick={() => { setOptionsOpen(false); void sendNotebookQuestion(q.prompt); }}>
                  <Sparkles className="w-5 h-5 text-primary" /> {q.label}
                </button>
              ))}
            </div>
          </div>
        </NotebookSheet>
      )}

      {notebookMenu && activeNotebook && (
        <NotebookSheet title={activeNotebook.title} onClose={() => setNotebookMenu(null)}>
          {notebookMenu === 'menu' ? (
            <div>
              <button
                type="button"
                className={menuItemClass}
                onClick={() => {
                  setEditTitleInput(activeNotebook.title);
                  setEditSummaryInput(activeNotebook.overview_summary || '');
                  setEditingOverview(true);
                  setNotebookMenu(null);
                  setMobileTab('dossier');
                  if (threadRef.current) threadRef.current.scrollTop = 0;
                }}
                disabled={!activeNotebook.overview_summary}
              >
                <Pencil className="w-5 h-5 text-primary" /> Edit title and overview
              </button>
              <button type="button" className={menuItemClass} disabled={generatingOverview} onClick={() => { setNotebookMenu(null); setMobileTab('dossier'); void generateNotebookOverview(activeNotebook.id); }}>
                <RefreshCw className="w-5 h-5 text-primary" /> Write the overview again
              </button>
              <button type="button" className={menuItemClass} onClick={() => { setNotebookMenu(null); handleExportWordDoc(); }}>
                <Download className="w-5 h-5 text-primary" /> Save as Word
              </button>
              <button type="button" className={`${menuItemClass} text-red-600 dark:text-red-400`} onClick={() => setNotebookMenu('delete')}>
                <Trash2 className="w-5 h-5" /> Delete notebook
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-sm">Delete this notebook with its sources, chat and notes? This cannot be undone.</p>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setNotebookMenu(null)} className="rounded-xl border border-border py-3 text-sm font-semibold">Cancel</button>
                <button type="button" onClick={() => void handleDeleteNotebook()} className="rounded-xl bg-red-600 text-white py-3 text-sm font-bold">Delete</button>
              </div>
            </div>
          )}
        </NotebookSheet>
      )}

      <StudioNoteViewerModal
        note={activeStudioNote}
        onClose={() => setActiveStudioNote(null)}
        onExportWord={(n) => handleExportWordDoc(n)}
      />
    </div>
  );
}
