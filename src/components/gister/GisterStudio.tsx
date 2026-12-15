'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { matchesBookSearchQuery } from '@/lib/arabic/transliterate';
import {
  AudioLines,
  BarChart3,
  BookOpen,
  BookText,
  Check,
  ClipboardList,
  Clock,
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  GitFork,
  HelpCircle,
  Layers,
  Loader2,
  Lock,
  Pencil,
  Play,
  Plus,
  Presentation,
  Printer,
  RefreshCw,
  Save,
  Search,
  Send,
  Sparkles,
  Trash2,
  Video,
} from 'lucide-react';
import { saveAiNoteAction } from '@/lib/library/actions';
import {
  StudioNoteViewerModal,
  type StudioNoteItem,
} from '@/components/gister/StudioNoteViewerModal';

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

interface GisterCreditsInfo {
  plan_tier: string;
  monthly_gister_credits: number;
  used_gister_credits: number;
  remaining: number;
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

function renderInlineMarkdown(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold text-foreground">
          {part.slice(2, -2)}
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
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function DossierMarkdown({ content }: { content: string }) {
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
                      {renderInlineMarkdown(cell)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border bg-background/60">
                {body.map((row, ri) => (
                  <tr key={ri} className="hover:bg-muted/40">
                    {row.map((cell, ci) => (
                      <td key={ci} className="px-3 py-2.5 align-top leading-relaxed">
                        {renderInlineMarkdown(cell)}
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
          {renderInlineMarkdown(line.slice(4))}
        </h3>
      );
      i++;
      continue;
    }

    if (line.startsWith('## ') || line.startsWith('# ')) {
      const text = line.replace(/^#+\s*/, '');
      blocks.push(
        <h2 key={`h2-${i}`} className="text-lg font-bold text-foreground mt-6 mb-2.5 border-b border-border pb-1.5">
          {renderInlineMarkdown(text)}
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
            <li key={idx}>{renderInlineMarkdown(item)}</li>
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
        {renderInlineMarkdown(line)}
      </p>
    );
    i++;
  }

  return <div className="space-y-1 text-foreground">{blocks}</div>;
}

export function GisterStudio() {
  const [books, setBooks] = useState<CatalogBookOption[]>([]);
  const [credits, setCredits] = useState<GisterCreditsInfo | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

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
  const [savingNote, setSavingNote] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [studioNotes, setStudioNotes] = useState<StudioNoteItem[]>([]);
  const [generatingTool, setGeneratingTool] = useState<string | null>(null);
  const [activeStudioNote, setActiveStudioNote] = useState<StudioNoteItem | null>(null);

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
          if (gisterData.credits) setCredits(gisterData.credits);
          setIsAdmin(Boolean(gisterData.isAdmin));
          if (gisterData.isAdmin && !nbData?.limits?.maxBooks) {
            setMaxBooks(50);
          }
        }
        if (nbData) {
          if (Array.isArray(nbData.notebooks)) setNotebooks(nbData.notebooks);
          if (nbData.limits?.maxBooks) setMaxBooks(nbData.limits.maxBooks);
          setIsPremium(Boolean(nbData.limits?.isPremium || nbData.limits?.isAdmin));
        }
      })
      .catch(() => {
        // Ignore initial load error
      });
    return () => {
      active = false;
    };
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
    setActiveNotebookId(null);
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
    setActiveNotebookId(nb.id);
    setSelectedBookIds(nb.bookIds || []);
    setScopeMode((nb.bookIds || []).length > 0 ? 'selected' : 'all');
    setMobileTab('dossier');
    try {
      const res = await fetch(`/api/v1/notebooks/${encodeURIComponent(nb.id)}`);
      if (res.ok) {
        const data = await res.json();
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

  async function handleStartNotebook() {
    if (selectedBookIds.length === 0) {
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
          setActiveNotebookId(created.id);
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
      setError('Please select books in the Left Panel and press "Start Notebook" first.');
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
            };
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
      setError('Please select books and press "Start Notebook" first.');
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
    const title = noteOrTitle?.title || activeNotebook?.title || 'Funun AI Notebook';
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

  async function handleSaveNote() {
    if (!latestAssistantTurn || savingNote) return;
    setSavingNote(true);
    setSavedNotice(null);
    const res = await saveAiNoteAction({
      question: `[Gister] ${latestUserTurn?.content || 'Deep Research Dossier'}`,
      answer: latestAssistantTurn.content,
      model: latestAssistantTurn.stage2Model || 'gister',
    });
    setSavingNote(false);
    if (res.ok) {
      setSavedNotice('Saved to Workspace → Personal Notes');
    } else {
      setError(res.error || 'Could not save note.');
    }
  }

  function handleExportMarkdown() {
    if (!latestAssistantTurn) return;
    const md = `# Funun AI — Gister Deep Research Dossier\n\n**Question:** ${latestUserTurn?.content || ''}\n\n---\n\n${latestAssistantTurn.content}`;
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `funun-gister-dossier-${Date.now()}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="max-w-[1440px] mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-4">
      {/* Header */}
      <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 print:hidden">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-foreground flex items-center gap-2">
              <span>Funun AI LLM</span>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-primary/15 text-primary-strong">
                Notebook Workspace
              </span>
            </h1>
            <p className="text-xs text-muted-foreground">
              35-chunk deep classical retrieval + two-stage scholarly synthesis & comparison matrix
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {credits && (
            <span className="text-xs font-medium px-3 py-1.5 rounded-xl border border-border bg-background text-muted-foreground">
              {isAdmin
                ? 'Admin • Unlimited'
                : `Credits: ${credits.remaining}/${credits.monthly_gister_credits} (${credits.plan_tier.toUpperCase()})`}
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

      {/* Mobile Tab Switcher */}
      <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl border border-border bg-surface lg:hidden print:hidden">
        {(['sources', 'dossier', 'actions'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setMobileTab(tab)}
            className={`py-2 text-xs font-semibold rounded-lg capitalize transition-colors ${
              mobileTab === tab
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {tab === 'sources'
              ? `Sources (${citations.length})`
              : tab === 'dossier'
                ? 'Dossier'
                : 'Notes & Export'}
          </button>
        ))}
      </div>

      {/* 3-Panel NotebookLM-Inspired Split Pane */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* LEFT PANEL: Saved Notebooks, Book Checkboxes & Start */}
        <aside
          className={`lg:col-span-3 rounded-2xl border border-border bg-surface p-4 space-y-4 lg:sticky lg:top-20 max-h-[80vh] overflow-y-auto print:hidden ${
            mobileTab === 'sources' ? 'block' : 'hidden lg:block'
          }`}
        >
          {/* Saved Notebooks + New Notebook */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <FolderOpen className="w-3.5 h-3.5 text-primary" />
                Notebooks ({notebooks.length})
              </h2>
              <button
                type="button"
                onClick={handleNewNotebook}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-primary/15 hover:bg-primary/25 text-primary-strong text-[11px] font-semibold transition-colors"
              >
                <Plus className="w-3 h-3" />
                <span>New notebook</span>
              </button>
            </div>

            {notebooks.length > 0 && (
              <div className="max-h-32 overflow-y-auto space-y-1 pe-1">
                {notebooks.map((nb) => {
                  const isActive = nb.id === activeNotebookId;
                  return (
                    <button
                      key={nb.id}
                      type="button"
                      onClick={() => void handleSelectNotebook(nb)}
                      className={`w-full text-start px-2.5 py-2 rounded-xl border text-xs flex items-center justify-between gap-2 transition-colors ${
                        isActive
                          ? 'border-primary bg-primary/12 text-foreground font-semibold'
                          : 'border-border/70 bg-background/60 hover:border-primary/50 text-muted-foreground'
                      }`}
                    >
                      <span dir="auto" className="truncate font-arabic">
                        {nb.title}
                      </span>
                      <span className="text-[10px] shrink-0 opacity-75">
                        {nb.bookIds?.length || 0} books
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Book Sources Picker */}
          <div className="border-t border-border pt-3 space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-primary" />
                Sources ({selectedBookIds.length}/{maxBooks})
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
              disabled={startingNotebook || selectedBookIds.length === 0}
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

          <div className="border-t border-border pt-3 space-y-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-primary" />
              Loaded Sources ({citations.length})
            </h2>
            {citations.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                Ask a Fiqh question to load up to 35 classical passages with direct reader links.
              </p>
            ) : (
              <div className="space-y-1.5">
                {citations.map((c, idx) => (
                  <Link
                    key={`${c.text_block_id}-${idx}`}
                    href={c.readerUrl}
                    target="_blank"
                    className="block rounded-xl border border-border bg-background/70 hover:border-primary/50 p-2.5 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span dir="rtl" className="font-arabic text-xs font-semibold text-foreground line-clamp-1">
                        {c.book_title_ar}
                      </span>
                      <ExternalLink className="w-3 h-3 text-muted-foreground shrink-0 mt-0.5" />
                    </div>
                    <div className="text-[11px] text-muted-foreground mt-0.5">
                      Vol {c.volume_number} • Page {c.printed_page_number || c.page_number}
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </aside>

        {/* CENTER PANEL: Deep Research Dossier Thread */}
        <section
          className={`lg:col-span-6 rounded-2xl border border-border bg-surface flex flex-col min-h-[70vh] ${
            mobileTab === 'dossier' ? 'flex' : 'hidden lg:flex'
          }`}
        >
          <div className="flex-1 p-4 sm:p-6 overflow-y-auto space-y-5">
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
                <span>Generating Notebook Overview from selected books...</span>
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
                  Gister Deep Fiqh Research
                </h2>
                <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                  Ask a complex Fiqh question in Arabic, Malayalam, or English. Gister scans up to 35 classical passages (including Hashiyahs) and compiles a structured dossier with a Comparison Matrix.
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
                            onClick={() => void handleSaveAnswerToNotebookNotes(turn)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-border hover:border-primary/60 text-foreground font-semibold transition-colors"
                          >
                            <Save className="w-3 h-3 text-primary" />
                            <span>Save to notes</span>
                          </button>
                        )}
                      </div>
                    </div>
                    <DossierMarkdown content={turn.content} />
                    {Array.isArray(turn.citations) && turn.citations.length > 0 && (
                      <div className="pt-2 border-t border-border/70 flex flex-wrap gap-1.5 print:hidden">
                        {turn.citations.slice(0, 8).map((cit, ci) => (
                          <Link
                            key={`${cit.text_block_id}-${ci}`}
                            href={cit.readerUrl}
                            target="_blank"
                            className="inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-lg border border-primary/25 bg-primary/8 hover:bg-primary/15 text-primary-strong font-medium transition-colors"
                          >
                            <span dir="rtl" className="font-arabic truncate max-w-[140px]">
                              {cit.book_title_ar}
                            </span>
                            <span>
                              (ص {cit.printed_page_number || cit.page_number})
                            </span>
                            <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                          </Link>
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
                  Scanning up to 35 classical chunks & compiling scholarly comparison dossier...
                </span>
              </div>
            )}

            {error && (
              <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300">
                {error}
              </div>
            )}
          </div>

          <div className="border-t border-border p-3 sm:p-4 bg-surface/95 rounded-b-2xl space-y-2.5 print:hidden">
            {/* Quick Action Buttons + Model Picker + Output Language */}
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 flex-wrap">
                {[
                  { label: 'Summary', prompt: 'Provide a structured summary of the selected books.' },
                  { label: 'Key points', prompt: 'List the key Fiqh rulings and main points from the selected books.' },
                  { label: 'Suggest questions', prompt: 'Suggest 5 deep scholarly questions based on these selected books.' },
                ].map((q) => (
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
                  {(
                    [
                      { id: 'gemini', label: 'Gemini', pro: false },
                      { id: 'claude', label: 'Claude', pro: true },
                      { id: 'chatgpt', label: 'ChatGPT', pro: true },
                    ] as const
                  ).map((m) => {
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

            <form onSubmit={handleSubmit} className="flex items-end gap-2">
              <textarea
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                rows={2}
                placeholder={
                  activeNotebookId
                    ? 'Ask a question over your selected books...'
                    : 'Select books on the left & click Start Notebook first...'
                }
                className="flex-1 resize-none rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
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
                className="h-10 px-4 rounded-xl bg-primary hover:bg-primary-hover disabled:opacity-50 text-primary-foreground text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors shrink-0"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                <span>Ask</span>
              </button>
            </form>
          </div>
        </section>

        {/* RIGHT PANEL: NotebookLM-style 9-Tile Studio + Saved Notes & Export */}
        <aside
          className={`lg:col-span-3 rounded-2xl border border-border bg-surface p-4 space-y-4 lg:sticky lg:top-20 max-h-[82vh] overflow-y-auto print:hidden ${
            mobileTab === 'actions' ? 'block' : 'hidden lg:block'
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
              { id: 'audio_overview', label: 'Audio Overview', icon: AudioLines, color: 'text-indigo-600' },
              { id: 'slide_deck', label: 'Slide Deck', icon: Presentation, color: 'text-pink-600' },
              { id: 'video_overview', label: 'Video Overview', icon: Video, color: 'text-emerald-600' },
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
                  className="rounded-xl border border-border bg-background hover:border-primary/60 hover:bg-primary/5 disabled:opacity-45 px-2.5 py-2.5 text-start flex items-center gap-2 transition-colors"
                >
                  {busy ? (
                    <Loader2 className="w-4 h-4 animate-spin text-primary shrink-0" />
                  ) : (
                    <Icon className={`w-4 h-4 shrink-0 ${item.color}`} />
                  )}
                  <span className="text-[11px] font-semibold text-foreground leading-tight truncate">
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
              <div className="max-h-48 overflow-y-auto space-y-1.5 pe-1">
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
            <button
              type="button"
              onClick={handleSaveNote}
              disabled={!latestAssistantTurn || savingNote}
              className="w-full rounded-xl bg-primary/15 hover:bg-primary/25 disabled:opacity-50 text-primary-strong py-2 px-3 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              {savingNote ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>Copy to Workspace Notes</span>
            </button>
          </div>

          {savedNotice && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-xs text-emerald-700 dark:text-emerald-300">
              {savedNotice}
            </div>
          )}
        </aside>
      </div>

      <StudioNoteViewerModal
        note={activeStudioNote}
        onClose={() => setActiveStudioNote(null)}
        onExportWord={(n) => handleExportWordDoc(n)}
      />
    </div>
  );
}
