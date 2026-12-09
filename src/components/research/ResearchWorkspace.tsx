'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Menu,
  X,
  BookOpen,
  Users,
  Sparkles,
  SlidersHorizontal,
  ArrowUp,
  Plus,
  Copy,
  Check,
  ArrowUpRight,
  Trash2,
  AlertCircle,
  ChevronDown,
  Search,
  Loader2,
} from 'lucide-react';
import { useUI } from '@/components/layout/UIProvider';
import { useTabState } from '@/components/layout/TabStateProvider';
import { GoldGlassModal } from '@/components/ui/GoldGlassModal';
import type { AIProviderKey, ConversationRecord, ScholarlyCitation } from '@/types/database';

interface ProviderStatus {
  key: AIProviderKey;
  label: string;
  vendor: string;
  configured: boolean;
  requiresPremium?: boolean;
  defaultModel: string;
  models: Array<{ id: string; label: string; tier: 'fast' | 'deep' }>;
}

interface ScopeBookOption {
  id: string;
  slug: string;
  title_ar: string;
  title_en: string;
  category_id: string | null;
  madhhab: string | null;
}

interface ScopeAuthorOption {
  id: string;
  name_ar: string;
  name_en: string;
  bookIds: string[];
}

interface CitationItem extends ScholarlyCitation {
  book_slug?: string;
  printed_page_number?: number | null;
  volume_label?: string | null;
  section_title_ar?: string | null;
  readerUrl?: string;
}

interface ChatMessageItem {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  provider: AIProviderKey | null;
  model: string | null;
  citations: CitationItem[];
  created_at: string;
  searchTermsUsed?: string;
}

interface ResearchWorkspaceProps {
  conversations: ConversationRecord[];
}

interface ActiveCitationModalState {
  refNumber: number;
  citation: CitationItem;
}

const DROPDOWN_INITIAL_LIMIT = 6;
const ARABIC_CHAR_GLOBAL_RE = /[\u0600-\u06FF]/g;
const LTR_CHAR_GLOBAL_RE = /[A-Za-z\u0D00-\u0D7F]/g;

/**
 * Strictly determines whether a scholarly response or question is predominantly Arabic (RTL)
 * vs. Malayalam/English (LTR), so Arabic text is ALWAYS right-aligned (even on numbered
 * `1.`, `2.` and `•` bullet lines) and Malayalam/English is ALWAYS left-aligned.
 */
function isPredominantlyArabic(text: string): boolean {
  const arCount = (text.match(ARABIC_CHAR_GLOBAL_RE) || []).length;
  const ltrCount = (text.match(LTR_CHAR_GLOBAL_RE) || []).length;
  if (arCount === 0) return false;
  return arCount >= ltrCount;
}

function normalizeRefText(input: string): string {
  return input
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .toLowerCase()
    .trim();
}

function findMatchingCitation(
  inner: string,
  citations: CitationItem[]
): { refNumber: number; citation: CitationItem } | null {
  if (citations.length === 0) return null;

  // 1. Check explicit index like "ഉദ്ധരണി 3" or "Ref 3"
  const explicitIdxMatch = inner.match(/(?:ഉദ്ധരണി|المرجع|Ref(?:erence)?)\s*[:#]?\s*(\d+)/i);
  if (explicitIdxMatch) {
    const idx = Number.parseInt(explicitIdxMatch[1], 10);
    if (!Number.isNaN(idx) && citations[idx - 1]) {
      return { refNumber: idx, citation: citations[idx - 1] };
    }
  }

  // 2. Extract page and volume numbers from Malayalam/Arabic/English citation format
  const pageMatch = inner.match(/(?:പേജ്|ص|صفحة|page|p\.?)\s*[:.]?\s*(\d+)/i);
  const volMatch = inner.match(/(?:വാല്യം|ج|جزء|vol(?:ume)?\.?)\s*[:.]?\s*(\d+)/i);
  const targetPage = pageMatch ? Number.parseInt(pageMatch[1], 10) : null;
  const targetVol = volMatch ? Number.parseInt(volMatch[1], 10) : null;
  const normInner = normalizeRefText(inner);

  let bestMatch: { refNumber: number; citation: CitationItem; score: number } | null = null;

  for (let idx = 0; idx < citations.length; idx++) {
    const cit = citations[idx];
    let score = 0;
    const normTitle = normalizeRefText(cit.book_title_ar || '');
    const titleWords = normTitle.split(/\s+/).filter((w) => w.length >= 3);

    if (normTitle && normInner.includes(normTitle)) {
      score += 10;
    } else if (titleWords.length > 0) {
      const matchedWords = titleWords.filter((w) => normInner.includes(w)).length;
      if (matchedWords >= Math.min(2, titleWords.length)) {
        score += 5 + matchedWords;
      } else if (matchedWords === 1 && titleWords[0].length >= 4) {
        score += 2;
      }
    }

    if (targetPage !== null) {
      const citPage = cit.printed_page_number || cit.page_number;
      if (citPage === targetPage || cit.page_number === targetPage) {
        score += 8;
      } else if (score > 0) {
        score -= 2;
      }
    }

    if (targetVol !== null && cit.volume_number === targetVol) {
      score += 3;
    }

    // Also allow matching Hashiyah references like [الشرواني، ج: 9، ص: 4215] when page matches
    if (score >= 5 && (!bestMatch || score > bestMatch.score)) {
      bestMatch = { refNumber: idx + 1, citation: cit, score };
    }
  }

  return bestMatch ? { refNumber: bestMatch.refNumber, citation: bestMatch.citation } : null;
}

function renderFormattedParagraphs(
  content: string,
  citations: CitationItem[],
  isRtl: boolean,
  onOpenCitation: (refNumber: number, citation: CitationItem) => void
): React.ReactNode {
  const lines = content.split('\n');
  const alignClass = isRtl ? 'text-right' : 'text-left';
  const dirAttr = isRtl ? 'rtl' : 'ltr';

  const renderCitationsInChunk = (text: string, keyPrefix: string): React.ReactNode => {
    const parts = text.split(/(\[[^\[\]\n]{1,160}\]|\([^()\n]{2,160}\))/g);
    return parts.map((part, idx) => {
      const isSquare = part.startsWith('[') && part.endsWith(']');
      const isParen = part.startsWith('(') && part.endsWith(')');
      if (!isSquare && !isParen) {
        return <React.Fragment key={`${keyPrefix}-${idx}`}>{part}</React.Fragment>;
      }

      const inner = part.slice(1, -1).trim();

      // Case A: Numeric citation(s) like [1] or [1, 2]
      const numericMatch = isSquare ? inner.match(/^(\d+(?:\s*[,،]\s*\d+)*)$/) : null;
      if (numericMatch) {
        const nums = numericMatch[1]
          .split(/[,،]/)
          .map((s) => Number.parseInt(s.trim(), 10))
          .filter((n) => !Number.isNaN(n) && n >= 1);

        return (
          <span key={`${keyPrefix}-${idx}`} className="inline mx-0.5 align-baseline">
            {nums.map((num, nIdx) => {
              const cit = citations[num - 1];
              if (!cit) {
                return (
                  <span
                    key={nIdx}
                    className="inline-block px-1.5 py-0.5 mx-0.5 rounded-md text-[11px] font-bold bg-[#F5F1E6] text-[#525252]"
                  >
                    [{num}]
                  </span>
                );
              }
              return (
                <button
                  key={nIdx}
                  type="button"
                  data-haptic="selection"
                  onClick={() => onOpenCitation(num, cit)}
                  title={`${cit.book_title_ar} — ج ${cit.volume_number} ص ${cit.printed_page_number || cit.page_number}`}
                  className="inline-block px-1.5 py-0.5 mx-0.5 rounded-md text-[11px] font-bold bg-[#C49A3A]/15 hover:bg-[#C49A3A] text-[#84611B] hover:text-white border border-[#C49A3A]/40 transition-colors cursor-pointer"
                >
                  [{num}]
                </button>
              );
            })}
          </span>
        );
      }

      // Case B: Named book/volume/page citation in [...] or citation-like (...)
      const hasVolOrPageMarker = /(?:പേജ്|ص|صفحة|page|p\.?|വാല്യം|ج|جزء|vol)/i.test(inner);
      if (isParen && !hasVolOrPageMarker) {
        return <React.Fragment key={`${keyPrefix}-${idx}`}>{part}</React.Fragment>;
      }

      const matched = findMatchingCitation(inner, citations);
      if (matched) {
        return (
          <button
            key={`${keyPrefix}-${idx}`}
            type="button"
            data-haptic="selection"
            onClick={() => onOpenCitation(matched.refNumber, matched.citation)}
            title={`${matched.citation.book_title_ar} — ج ${matched.citation.volume_number} ص ${matched.citation.printed_page_number || matched.citation.page_number}`}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 mx-0.5 rounded-md text-[11px] font-bold bg-[#C49A3A]/15 hover:bg-[#C49A3A] text-[#84611B] hover:text-white border border-[#C49A3A]/40 transition-colors cursor-pointer align-baseline"
          >
            <span>{isParen ? `(${inner})` : `[${inner}]`}</span>
          </button>
        );
      }

      return <React.Fragment key={`${keyPrefix}-${idx}`}>{part}</React.Fragment>;
    });
  };

  const renderInline = (text: string, lineIdx: number) => {
    const parts = text.split(/(\*\*[^*]+\*\*)/g);
    return parts.map((part, pIdx) => {
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        return (
          <strong key={pIdx} className="font-bold text-[#171717]">
            {renderCitationsInChunk(part.slice(2, -2), `b-${lineIdx}-${pIdx}`)}
          </strong>
        );
      }
      return (
        <React.Fragment key={pIdx}>
          {renderCitationsInChunk(part, `t-${lineIdx}-${pIdx}`)}
        </React.Fragment>
      );
    });
  };

  return lines.map((line, idx) => {
    const trimmed = line.trim();
    if (!trimmed) {
      return <div key={idx} className="h-2" />;
    }

    if (/^-{3,}$/.test(trimmed) || /^\*{3,}$/.test(trimmed)) {
      return <hr key={idx} className="my-4 border-[#E8DFC8]" />;
    }

    if (trimmed.startsWith('### ')) {
      return (
        <h4 key={idx} dir={dirAttr} className={`text-[15px] font-bold text-[#171717] pt-2 ${alignClass}`}>
          {renderInline(trimmed.slice(4), idx)}
        </h4>
      );
    }
    if (trimmed.startsWith('## ')) {
      return (
        <h3 key={idx} dir={dirAttr} className={`text-base font-bold text-[#171717] pt-2 ${alignClass}`}>
          {renderInline(trimmed.slice(3), idx)}
        </h3>
      );
    }
    if (trimmed.startsWith('- ') || trimmed.startsWith('* ') || trimmed.startsWith('• ')) {
      return (
        <div key={idx} dir={dirAttr} className={`flex items-start gap-2.5 ps-2 ${alignClass}`}>
          <span className="text-[#C49A3A] font-bold mt-0.5 shrink-0">•</span>
          <p className={`flex-1 text-[#171717] leading-[1.95] ${alignClass}`}>
            {renderInline(trimmed.slice(2), idx)}
          </p>
        </div>
      );
    }
    return (
      <p key={idx} dir={dirAttr} className={`text-[#171717] leading-[1.95] ${alignClass}`}>
        {renderInline(trimmed, idx)}
      </p>
    );
  });
}

function ThreeSquareDotsLoader() {
  return (
    <div role="status" aria-label="Loading" className="flex items-center gap-2 py-3 px-1">
      <span
        className="w-2.5 h-2.5 rounded-[3px] bg-[#C49A3A] funun-square-dot"
        style={{ animationDelay: '0ms' }}
      />
      <span
        className="w-2.5 h-2.5 rounded-[3px] bg-[#C49A3A] funun-square-dot"
        style={{ animationDelay: '160ms' }}
      />
      <span
        className="w-2.5 h-2.5 rounded-[3px] bg-[#C49A3A] funun-square-dot"
        style={{ animationDelay: '320ms' }}
      />
    </div>
  );
}

export function ResearchWorkspace({ conversations: initialConversations }: ResearchWorkspaceProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const newSessionRequestedRef = useRef(false);
  const { locale, haptic, dict } = useUI();
  const {
    researchState: savedResearch,
    setResearchState: setSavedResearch,
    responseLength,
    setResponseLength,
    setTabRoute,
  } = useTabState();

  const urlQuery = searchParams.get('q') || '';
  const urlModel = searchParams.get('model') || '';
  const urlConversationId = searchParams.get('id') || searchParams.get('conversation');
  const urlDrawer = searchParams.get('drawer');
  const urlBooksParam = searchParams.get('books') || '';

  const initialBookIdsFromUrl = useMemo(
    () =>
      urlBooksParam
        ? urlBooksParam
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : [],
    [urlBooksParam]
  );

  const [provider, setProvider] = useState<AIProviderKey>('gemini');
  const [selectedModel, setSelectedModel] = useState<string>(urlModel || 'gemini-3.8-flash');
  const [selectedBookIds, setSelectedBookIds] = useState<string[]>(initialBookIdsFromUrl);
  const [selectedAuthorIds, setSelectedAuthorIds] = useState<string[]>([]);

  const [providerList, setProviderList] = useState<ProviderStatus[]>([
    {
      key: 'gemini',
      label: 'Gemini Flash',
      vendor: 'Google',
      configured: true,
      requiresPremium: false,
      defaultModel: 'gemini-3.8-flash',
      models: [
        { id: 'gemini-3.8-flash', label: 'Gemini Flash', tier: 'fast' },
        { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen', tier: 'deep' },
      ],
    },
  ]);
  const [books, setBooks] = useState<ScopeBookOption[]>([]);
  const [authors, setAuthors] = useState<ScopeAuthorOption[]>([]);
  const [catalogLoaded, setCatalogLoaded] = useState(false);

  // Left Slide-Over Drawer (Recent Chats ONLY)
  const [drawerOpen, setDrawerOpen] = useState(urlDrawer === 'recents');

  // Input Bar Custom Modals (AI Model Picker & Books/Authors Filter)
  const [openInputModal, setOpenInputModal] = useState<'model' | 'filter' | null>(null);
  const [booksOpen, setBooksOpen] = useState(true);
  const [authorsOpen, setAuthorsOpen] = useState(false);
  const [showAllBooks, setShowAllBooks] = useState(false);
  const [showAllAuthors, setShowAllAuthors] = useState(false);
  const [bookSearch, setBookSearch] = useState('');
  const [authorSearch, setAuthorSearch] = useState('');

  const canRestoreSavedChat =
    !urlQuery &&
    Boolean(savedResearch?.conversationId) &&
    (!urlConversationId || urlConversationId === savedResearch?.conversationId);

  const [conversations, setConversations] = useState<ConversationRecord[]>(initialConversations);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(
    urlConversationId || (canRestoreSavedChat ? savedResearch?.conversationId ?? null : null)
  );
  const [messages, setMessages] = useState<ChatMessageItem[]>(
    canRestoreSavedChat && Array.isArray(savedResearch?.messages)
      ? (savedResearch.messages as ChatMessageItem[])
      : []
  );
  const [prompt, setPrompt] = useState(
    canRestoreSavedChat ? savedResearch?.prompt || '' : ''
  );
  const [loading, setLoading] = useState(false);
  const [loadingConv, setLoadingConv] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bookSelectionWarning, setBookSelectionWarning] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [activeCitationModal, setActiveCitationModal] = useState<ActiveCitationModalState | null>(
    null
  );

  const autoRanQueryRef = useRef<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (urlDrawer === 'recents') {
      setDrawerOpen(true);
    }
  }, [urlDrawer]);

  // Fetch provider statuses + published books & authors for filter modal
  useEffect(() => {
    let mounted = true;
    fetch('/api/v1/research/providers')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!mounted || !data) return;
        if (Array.isArray(data.providers) && data.providers.length > 0) {
          setProviderList(data.providers);
          const geminiModels = data.providers[0]?.models || [];
          if (
            geminiModels.length > 0 &&
            !geminiModels.some((m: { id: string }) => m.id === selectedModel)
          ) {
            setSelectedModel(data.providers[0].defaultModel || geminiModels[0].id);
          }
        }
        if (Array.isArray(data.books)) setBooks(data.books);
        if (Array.isArray(data.authors)) setAuthors(data.authors);
        setCatalogLoaded(true);
      })
      .catch(() => {
        setCatalogLoaded(true);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const effectiveBookIds = useMemo(() => {
    const idSet = new Set<string>(selectedBookIds);
    for (const authorId of selectedAuthorIds) {
      const author = authors.find((a) => a.id === authorId);
      if (author) {
        for (const bid of author.bookIds) idSet.add(bid);
      }
    }
    return Array.from(idSet);
  }, [selectedBookIds, selectedAuthorIds, authors]);

  const activeFilterCount = selectedBookIds.length + selectedAuthorIds.length;

  const filteredBooks = useMemo(() => {
    const q = bookSearch.trim().toLowerCase();
    if (!q) return books;
    return books.filter(
      (b) => b.title_ar.toLowerCase().includes(q) || (b.title_en || '').toLowerCase().includes(q)
    );
  }, [books, bookSearch]);

  const filteredAuthors = useMemo(() => {
    const q = authorSearch.trim().toLowerCase();
    if (!q) return authors;
    return authors.filter(
      (a) => a.name_ar.toLowerCase().includes(q) || (a.name_en || '').toLowerCase().includes(q)
    );
  }, [authors, authorSearch]);

  const visibleBooks =
    showAllBooks || bookSearch.trim().length > 0
      ? filteredBooks
      : filteredBooks.slice(0, DROPDOWN_INITIAL_LIMIT);

  const visibleAuthors =
    showAllAuthors || authorSearch.trim().length > 0
      ? filteredAuthors
      : filteredAuthors.slice(0, DROPDOWN_INITIAL_LIMIT);

  // Persist active AI research chat in TabStateProvider so returning via Bottom Nav never reloads
  useEffect(() => {
    setSavedResearch({
      conversationId: activeConversationId,
      messages,
      prompt,
      selectedBookIds,
      selectedAuthorIds,
      selectedModel,
    });
  }, [
    activeConversationId,
    messages,
    prompt,
    selectedBookIds,
    selectedAuthorIds,
    selectedModel,
    setSavedResearch,
  ]);

  const loadConversation = useCallback(
    async (convId: string) => {
      newSessionRequestedRef.current = false;
      setDrawerOpen(false);
      setError(null);
      if (typeof window !== 'undefined' && convId) {
        const nextUrl = `/research?id=${encodeURIComponent(convId)}`;
        window.history.replaceState(null, '', nextUrl);
        setTabRoute('search', nextUrl);
      }

      // If this exact conversation is already hydrated in memory, skip re-fetching
      if (activeConversationId === convId && messages.length > 0) {
        return;
      }

      setLoadingConv(true);
      try {
        const res = await fetch(`/api/v1/research/conversations/${encodeURIComponent(convId)}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to load conversation.');
        if (newSessionRequestedRef.current) return;

        setActiveConversationId(convId);
        setMessages(Array.isArray(data.messages) ? data.messages : []);
        setProvider('gemini');

        const convModel = data.conversation?.selected_model;
        if (typeof convModel === 'string' && convModel.trim()) {
          setSelectedModel(convModel.trim());
        }

        const convScope = data.conversation?.search_scope;
        const convBookIds = Array.isArray(data.conversation?.scope_filter_ids)
          ? data.conversation.scope_filter_ids.filter(Boolean)
          : [];
        if ((convScope === 'selected_books' || convScope === 'book') && convBookIds.length > 0) {
          setSelectedBookIds(convBookIds);
          setSelectedAuthorIds([]);
          setBookSelectionWarning(false);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load conversation.');
      } finally {
        setLoadingConv(false);
      }
    },
    [activeConversationId, messages.length, setTabRoute]
  );

  const handleStopAsk = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setLoading(false);
  }, []);

  const sendQuestion = useCallback(
    async (rawQuestion: string, overrideConvId?: string | null) => {
      const trimmed = rawQuestion.trim();
      if (trimmed.length < 2 || loading) return;

      if (effectiveBookIds.length === 0) {
        setBookSelectionWarning(true);
        return;
      }
      setBookSelectionWarning(false);

      const convIdToUse = overrideConvId !== undefined ? overrideConvId : activeConversationId;
      const optimisticId = `temp-user-${Date.now()}`;
      setMessages((prev) => [
        ...prev,
        {
          id: optimisticId,
          role: 'user',
          content: trimmed,
          provider,
          model: selectedModel,
          citations: [],
          created_at: new Date().toISOString(),
        },
      ]);
      setPrompt('');
      setLoading(true);
      setError(null);

      const resolvedScope = effectiveBookIds.length > 0 ? 'selected_books' : 'all';
      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        const res = await fetch('/api/v1/research/chat', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'text/event-stream',
          },
          signal: controller.signal,
          body: JSON.stringify({
            question: trimmed,
            conversationId: convIdToUse,
            provider,
            model: selectedModel,
            responseLength,
            scope: resolvedScope,
            categoryIds: [],
            bookIds: effectiveBookIds,
            stream: true,
          }),
        });

        const contentType = res.headers.get('content-type') || '';
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || 'AI research request failed.');
        }

        if (contentType.includes('text/event-stream') && res.body) {
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';
          const streamingId = `stream-${Date.now()}`;
          let streamCitations: ScholarlyCitation[] = [];
          let streamSearchTerms: string | undefined;

          const handleEvent = (eventName: string, payload: Record<string, unknown>) => {
            if (eventName === 'meta') {
              const newConvId = payload.conversationId as string;
              setActiveConversationId(newConvId);
              if (typeof window !== 'undefined' && newConvId) {
                const nextUrl = `/research?id=${encodeURIComponent(newConvId)}`;
                window.history.replaceState(null, '', nextUrl);
                setTabRoute('search', nextUrl);
              }
              streamCitations = Array.isArray(payload.citations)
                ? (payload.citations as ScholarlyCitation[])
                : [];
              streamSearchTerms = payload.searchTermsUsed as string | undefined;

              const streamingAssistant: ChatMessageItem = {
                id: streamingId,
                role: 'assistant',
                content: '',
                provider: (payload.provider as AIProviderKey) || provider,
                model: (payload.model as string) || selectedModel,
                citations: streamCitations,
                searchTermsUsed: streamSearchTerms,
                created_at: new Date().toISOString(),
              };

              setMessages((prev) => [
                ...prev.filter((m) => m.id !== optimisticId),
                payload.userMessage as ChatMessageItem,
                streamingAssistant,
              ]);

              setConversations((prev) => {
                const updatedEntry: ConversationRecord = {
                  id: newConvId,
                  user_id: '',
                  title: (payload.title as string) || trimmed.slice(0, 90),
                  selected_provider: (payload.provider as AIProviderKey) || provider,
                  selected_model: (payload.model as string) || selectedModel,
                  search_scope: resolvedScope,
                  scope_filter_ids: effectiveBookIds,
                  created_at: new Date().toISOString(),
                  updated_at: new Date().toISOString(),
                };
                const filtered = prev.filter((c) => c.id !== newConvId);
                return [updatedEntry, ...filtered].slice(0, 20);
              });
            } else if (eventName === 'chunk') {
              const delta = String(payload.delta || '');
              if (!delta) return;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === streamingId ? { ...m, content: `${m.content}${delta}` } : m
                )
              );
            } else if (eventName === 'done') {
              const finalMsg = payload.assistantMessage as ChatMessageItem;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === streamingId
                    ? {
                        ...finalMsg,
                        citations: streamCitations,
                        searchTermsUsed: streamSearchTerms,
                      }
                    : m
                )
              );
            } else if (eventName === 'error') {
              throw new Error(String(payload.error || 'AI streaming failed.'));
            }
          };

          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const blocks = buffer.split('\n\n');
            buffer = blocks.pop() || '';
            for (const block of blocks) {
              const lines = block.split('\n');
              let ev = 'message';
              let dataStr = '';
              for (const line of lines) {
                if (line.startsWith('event:')) ev = line.slice(6).trim();
                else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
              }
              if (dataStr) {
                const parsed = JSON.parse(dataStr) as Record<string, unknown>;
                handleEvent(ev, parsed);
              }
            }
          }
          return;
        }

        const data = await res.json();
        const newConvId = data.conversationId as string;
        setActiveConversationId(newConvId);
        if (typeof window !== 'undefined' && newConvId) {
          const nextUrl = `/research?id=${encodeURIComponent(newConvId)}`;
          window.history.replaceState(null, '', nextUrl);
          setTabRoute('search', nextUrl);
        }

        const assistantItem: ChatMessageItem = {
          ...(data.assistantMessage as ChatMessageItem),
          citations: Array.isArray(data.citations) ? data.citations : [],
          searchTermsUsed: data.searchTermsUsed,
        };

        setMessages((prev) => [
          ...prev.filter((m) => m.id !== optimisticId),
          data.userMessage as ChatMessageItem,
          assistantItem,
        ]);

        setConversations((prev) => {
          const updatedEntry: ConversationRecord = {
            id: newConvId,
            user_id: '',
            title: data.title || trimmed.slice(0, 90),
            selected_provider: data.provider || provider,
            selected_model: data.model || '',
            search_scope: resolvedScope,
            scope_filter_ids: effectiveBookIds,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          };
          const filtered = prev.filter((c) => c.id !== newConvId);
          return [updatedEntry, ...filtered].slice(0, 20);
        });
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return;
        }
        setError(err instanceof Error ? err.message : 'AI request failed.');
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        setLoading(false);
      }
    },
    [activeConversationId, loading, provider, selectedModel, responseLength, effectiveBookIds, setTabRoute]
  );

  useEffect(() => {
    if (urlConversationId) {
      void loadConversation(urlConversationId);
    }
  }, [urlConversationId, loadConversation]);

  useEffect(() => {
    if (urlQuery.trim().length >= 2 && !urlConversationId && autoRanQueryRef.current !== urlQuery) {
      autoRanQueryRef.current = urlQuery;
      void sendQuestion(urlQuery, null);
    }
  }, [urlQuery, urlConversationId, sendQuestion]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages, loading]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendQuestion(prompt);
  };

  const handleNewSession = () => {
    newSessionRequestedRef.current = true;
    setActiveConversationId(null);
    setMessages([]);
    setError(null);
    setPrompt('');
    setDrawerOpen(false);
    setSavedResearch({
      conversationId: null,
      messages: [],
      prompt: '',
      selectedBookIds,
      selectedAuthorIds,
      selectedModel,
    });
    if (typeof window !== 'undefined') {
      setTabRoute('search', '/research');
      router.replace('/research');
    }
  };

  const handleDeleteConversation = async (convId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      const res = await fetch(`/api/v1/research/conversations/${encodeURIComponent(convId)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setConversations((prev) => prev.filter((c) => c.id !== convId));
        if (activeConversationId === convId) {
          handleNewSession();
        }
      }
    } catch {
      // Ignore
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      haptic('success');
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const toggleBookSelection = (bookId: string) => {
    setSelectedBookIds((prev) => {
      if (prev.includes(bookId)) {
        return prev.filter((id) => id !== bookId);
      }
      return [...prev, bookId];
    });
  };

  const toggleAuthorSelection = (authorId: string) => {
    setSelectedAuthorIds((prev) =>
      prev.includes(authorId) ? prev.filter((id) => id !== authorId) : [...prev, authorId]
    );
  };

  const activeProviderMeta = providerList.find((p) => p.key === provider);
  const geminiModels = activeProviderMeta?.models || [
    { id: 'gemini-3.8-flash', label: 'Gemini Flash', tier: 'fast' as const },
    { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen', tier: 'deep' as const },
  ];
  const activeModelMeta = geminiModels.find((m) => m.id === selectedModel) || geminiModels[0];

  return (
    <div className="min-h-[calc(100dvh-7.5rem)] lg:h-[calc(100dvh-4rem)] bg-[#FFFDF7] text-[#171717] flex flex-col lg:flex-row lg:overflow-hidden">
      {/* Desktop Persistent Recent Chats Sidebar */}
      <aside
        aria-label="Recent Chats"
        className="hidden lg:flex lg:flex-col w-72 xl:w-80 shrink-0 h-full bg-[#FFFDF7] border-e border-[#E8DFC8] overflow-hidden"
      >
        <div className="px-4 py-3.5 border-b border-[#E8DFC8] flex items-center justify-between gap-2 bg-white shrink-0">
          <h2 className="text-base font-bold text-[#C49A3A] tracking-tight truncate">
            {locale === 'ar' ? 'الأبحاث السابقة' : 'Recent Chats'}
          </h2>
          <button
            type="button"
            data-haptic="medium"
            onClick={handleNewSession}
            title={locale === 'ar' ? 'بحث جديد' : 'New Chat'}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#C49A3A] hover:bg-[#A77D24] text-white text-xs font-semibold transition-colors shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{locale === 'ar' ? 'جديد' : 'New'}</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
          {conversations.length > 0 ? (
            conversations.map((conv) => {
              const isActive = conv.id === activeConversationId;
              const isAr = isPredominantlyArabic(conv.title);
              return (
                <div
                  key={conv.id}
                  onClick={() => void loadConversation(conv.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void loadConversation(conv.id);
                  }}
                  className={`rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                    isActive
                      ? 'border-[#C49A3A] bg-[#C49A3A]/12'
                      : 'border-[#E8DFC8] bg-white hover:border-[#C49A3A]/60'
                  }`}
                >
                  <p
                    dir={isAr ? 'rtl' : 'ltr'}
                    className={`flex-1 min-w-0 text-xs font-medium text-[#171717] truncate ${
                      isAr ? 'text-right font-arabic' : 'text-left'
                    }`}
                  >
                    {conv.title}
                  </p>
                  <button
                    type="button"
                    data-haptic="warning"
                    onClick={(e) => void handleDeleteConversation(conv.id, e)}
                    title="Delete"
                    className="p-1 text-[#737373] hover:text-red-600 transition-colors shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })
          ) : (
            <p className="text-xs text-[#737373] text-center py-8">
              {locale === 'ar' ? 'لا توجد أبحاث سابقة بعد' : 'No recent chats yet.'}
            </p>
          )}
        </div>
      </aside>

      {/* Mobile Minimal Light Sub-Header: Only Left 3-line Menu Button */}
      <div className="lg:hidden sticky top-[calc(3.5rem+env(safe-area-inset-top))] sm:top-[calc(4rem+env(safe-area-inset-top))] z-20 bg-[#FFFDF7]/95 backdrop-blur-md border-b border-[#E8DFC8]">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-2.5 flex items-center justify-between gap-3">
          <button
            type="button"
            data-haptic="selection"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open Recent Chats"
            className="w-9 h-9 rounded-xl border border-[#E8DFC8] bg-white hover:border-[#C49A3A] text-[#171717] flex items-center justify-center transition-colors shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Left Slide-Over Drawer: Opens strictly BELOW the top golden FUNUN AI header bar */}
      {drawerOpen && (
        <div
          className="fixed inset-x-0 bottom-0 top-[calc(3.5rem+env(safe-area-inset-top))] sm:top-[calc(4rem+env(safe-area-inset-top))] z-50 flex"
          role="dialog"
          aria-modal="true"
          aria-label="Recent Chats"
        >
          <div
            onClick={() => setDrawerOpen(false)}
            className="fixed inset-x-0 bottom-0 top-[calc(3.5rem+env(safe-area-inset-top))] sm:top-[calc(4rem+env(safe-area-inset-top))] bg-black/40 backdrop-blur-[2px] transition-opacity"
          />

          <aside className="relative z-10 w-[300px] sm:w-[340px] max-w-[86vw] h-full bg-[#FFFDF7] border-r border-[#E8DFC8] shadow-2xl flex flex-col overflow-hidden">
            {/* Drawer Header: Prominent Theme-Gold "Recent Chats" Heading + Close */}
            <div className="px-4 py-3.5 border-b border-[#E8DFC8] flex items-center justify-between gap-2 bg-white shrink-0">
              <h2 className="text-lg font-bold text-[#C49A3A] tracking-tight truncate">
                {locale === 'ar' ? 'الأبحاث السابقة' : 'Recent Chats'}
              </h2>
              <button
                type="button"
                data-haptic="light"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close drawer"
                className="w-8 h-8 rounded-lg border border-[#E8DFC8] bg-[#FFFDF7] hover:border-[#C49A3A] text-[#171717] flex items-center justify-center transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Recent Chats List (Arabic right-aligned) */}
            <div className="flex-1 overflow-y-auto p-3.5 space-y-2">
              {conversations.length > 0 ? (
                conversations.map((conv) => {
                  const isActive = conv.id === activeConversationId;
                  const isAr = isPredominantlyArabic(conv.title);
                  return (
                    <div
                      key={conv.id}
                      onClick={() => void loadConversation(conv.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void loadConversation(conv.id);
                      }}
                      className={`rounded-xl border px-3 py-2.5 flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                        isActive
                          ? 'border-[#C49A3A] bg-[#C49A3A]/12'
                          : 'border-[#E8DFC8] bg-white hover:border-[#C49A3A]/60'
                      }`}
                    >
                      <p
                        dir={isAr ? 'rtl' : 'ltr'}
                        className={`flex-1 min-w-0 text-xs font-medium text-[#171717] truncate ${
                          isAr ? 'text-right font-arabic' : 'text-left'
                        }`}
                      >
                        {conv.title}
                      </p>
                      <button
                        type="button"
                        data-haptic="warning"
                        onClick={(e) => void handleDeleteConversation(conv.id, e)}
                        title="Delete"
                        className="p-1 text-[#737373] hover:text-red-600 transition-colors shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })
              ) : (
                <p className="text-xs text-[#737373] text-center py-8">
                  {locale === 'ar' ? 'لا توجد أبحاث سابقة بعد' : 'No recent chats yet.'}
                </p>
              )}
            </div>

            {/* Theme-Colored New Chat Button Pinned at Drawer Bottom */}
            <div className="px-3.5 pt-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] border-t border-[#E8DFC8] bg-white shrink-0">
              <button
                type="button"
                data-haptic="medium"
                onClick={handleNewSession}
                className="w-full py-2.5 px-4 rounded-xl bg-[#C49A3A] hover:bg-[#A77D24] text-white text-xs font-bold flex items-center justify-center gap-2 shadow-xs transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>{locale === 'ar' ? 'بحث جديد' : 'New Chat'}</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Clean Light-Theme Q&A Column (Scrollable independently on desktop) */}
      <div className="flex-1 min-w-0 flex flex-col lg:h-full lg:overflow-hidden">
        <div className="flex-1 w-full lg:overflow-y-auto">
          <div className="w-full max-w-3xl lg:max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-52 lg:pb-8 space-y-6">
        {activeProviderMeta && !activeProviderMeta.configured && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-50 px-4 py-3 text-xs text-[#171717] flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>
              <strong>{activeProviderMeta.label}</strong> API key is not configured yet on the
              server.
            </span>
          </div>
        )}

        {loadingConv ? (
          <div className="py-16 flex justify-center">
            <ThreeSquareDotsLoader />
          </div>
        ) : (
          <div className="space-y-6">
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              const citations = Array.isArray(msg.citations) ? msg.citations : [];
              const isArabicMsg = isPredominantlyArabic(msg.content);

              if (isUser) {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div
                      dir={isArabicMsg ? 'rtl' : 'ltr'}
                      className={`max-w-[88%] rounded-2xl rounded-ee-sm bg-[#C49A3A] text-white px-4 py-3 text-sm font-arabic leading-relaxed shadow-sm ${
                        isArabicMsg ? 'text-right' : 'text-left'
                      }`}
                    >
                      {msg.content}
                    </div>
                  </div>
                );
              }

              return (
                <div key={msg.id} className="space-y-3">
                  {/* Direct Scholarly Answer: Strict RTL Right-Aligned for Arabic, Strict LTR Left-Aligned for Malayalam/English */}
                  <div
                    dir={isArabicMsg ? 'rtl' : 'ltr'}
                    className={`text-[15px] text-[#171717] space-y-2 font-arabic ${
                      isArabicMsg ? 'text-right' : 'text-left'
                    }`}
                  >
                    {renderFormattedParagraphs(msg.content, citations, isArabicMsg, (refNum, cit) =>
                      setActiveCitationModal({ refNumber: refNum, citation: cit })
                    )}
                  </div>

                  {/* Subtle Copy Action */}
                  <div className="flex items-center justify-end pt-1">
                    <button
                      type="button"
                      data-haptic="success"
                      onClick={() => handleCopy(msg.id, msg.content)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium text-[#737373] hover:text-[#171717] hover:bg-[#F5F1E6] transition-colors"
                    >
                      {copiedId === msg.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          <span>{locale === 'ar' ? 'تم النسخ' : 'Copied'}</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>{locale === 'ar' ? 'نسخ' : 'Copy'}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}

            {/* 3 Theme-Colored Square Dots Loading Animation (No Text) */}
            {loading && <ThreeSquareDotsLoader />}

            {error && (
              <div className="rounded-xl border border-red-500/30 bg-red-50 px-4 py-3 text-xs text-red-700 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div ref={chatEndRef} />
          </div>
        )}
          </div>
        </div>

        {/* Bottom-Docked Unified AI Search Input (Fixed on Mobile, Docked Non-Overlapping Footer on Desktop) */}
        <div className="fixed bottom-16 inset-x-0 z-30 bg-gradient-to-t from-[#FFFDF7] via-[#FFFDF7]/95 to-transparent pt-4 pb-3 px-4 sm:px-6 lg:static lg:inset-auto lg:z-auto lg:bg-none lg:bg-[#FFFDF7] lg:border-t lg:border-[#E8DFC8]/70 lg:pt-3 lg:pb-4 lg:px-8 shrink-0">
          {bookSelectionWarning && effectiveBookIds.length === 0 && (
            <div className="max-w-3xl lg:max-w-4xl mx-auto mb-2.5 rounded-xl border border-[#A77D24]/40 bg-white px-4 py-2.5 text-xs text-[#171717] flex flex-wrap items-center justify-between gap-2 shadow-sm animate-gold-glass-in">
            <span className="font-medium">
              {locale === 'ar'
                ? 'يرجى اختيار كتاب واحد على الأقل للبحث الذكي'
                : 'Please select at least 1 book for AI Search'}
            </span>
            <button
              type="button"
              onClick={() => setOpenInputModal('filter')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#C49A3A] hover:bg-[#A77D24] text-white px-3 py-1.5 font-semibold transition-colors shrink-0"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>{locale === 'ar' ? 'اختر الكتب' : 'Select Books'}</span>
            </button>
          </div>
        )}
        <form
          onSubmit={handleSubmit}
          className="max-w-3xl lg:max-w-4xl mx-auto rounded-2xl border border-[#A77D24]/30 bg-white px-3.5 py-2.5 space-y-2.5 shadow-md focus-within:border-[#A77D24] transition-colors"
        >
          <textarea
            rows={2}
            dir="auto"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void sendQuestion(prompt);
              }
            }}
            placeholder={
              locale === 'ar'
                ? 'اطرح سؤالك العلمي بالعربية أو المالايالامية أو الإنجليزية...'
                : 'Ask a scholarly question in Arabic, Malayalam, or English...'
            }
            disabled={loading}
            className="w-full resize-none bg-transparent text-sm sm:text-[15px] text-[#171717] placeholder:text-[#737373] focus:outline-none leading-relaxed font-arabic"
          />

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E8DFC8]">
            {/* Left: AI Model Selector Dropdown Trigger */}
            <button
              type="button"
              data-haptic="selection"
              onClick={() => setOpenInputModal('model')}
              aria-label={dict.researchPage.modelLabel}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E8DFC8] bg-[#FFFDF7] hover:border-[#C49A3A] px-2.5 py-1.5 text-xs font-semibold text-[#171717] transition-colors shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#C49A3A] shrink-0" />
              <span>{activeModelMeta?.label || 'Gemini 4 Hydrogen'}</span>
              <ChevronDown className="w-3 h-3 text-[#737373] shrink-0" />
            </button>

            {/* Right: Books & Authors Filter Icon + Send Arrow */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                data-haptic="selection"
                onClick={() => setOpenInputModal('filter')}
                aria-label="Filter by Books and Authors"
                title={locale === 'ar' ? 'تصفية الكتب والمؤلفين' : 'Filter Books & Authors'}
                className={`relative w-9 h-9 rounded-xl border flex items-center justify-center transition-colors shrink-0 ${
                  activeFilterCount > 0
                    ? 'border-[#C49A3A] bg-[#C49A3A]/15 text-[#84611B]'
                    : 'border-[#E8DFC8] bg-[#FFFDF7] hover:border-[#C49A3A] text-[#171717]'
                }`}
              >
                <SlidersHorizontal className="w-4 h-4" />
                {activeFilterCount > 0 && (
                  <span className="absolute -top-1 -end-1 w-4 h-4 rounded-full bg-[#C49A3A] text-white text-[10px] font-bold flex items-center justify-center">
                    {activeFilterCount}
                  </span>
                )}
              </button>

              {loading ? (
                <button
                  type="button"
                  data-haptic="medium"
                  onClick={handleStopAsk}
                  aria-label="Stop AI Search"
                  title={locale === 'ar' ? 'إيقاف البحث' : 'Stop'}
                  className="w-9 h-9 rounded-xl bg-[#C49A3A] hover:bg-[#A77D24] text-white flex items-center justify-center transition-colors shrink-0 cursor-pointer"
                >
                  <span className="w-3 h-3 rounded-[2px] bg-white block" />
                </button>
              ) : (
                <button
                  type="submit"
                  data-haptic="medium"
                  disabled={prompt.trim().length < 2}
                  aria-label="Send AI Search"
                  className="w-9 h-9 rounded-xl bg-[#C49A3A] hover:bg-[#A77D24] text-white flex items-center justify-center transition-colors disabled:opacity-45 shrink-0"
                >
                  <ArrowUp className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </form>
        </div>
      </div>

      {/* Custom Gold Glass Modal for AI Model & Books/Authors Filter */}
      <GoldGlassModal
        open={Boolean(openInputModal)}
        onClose={() => setOpenInputModal(null)}
        title={
          openInputModal === 'model'
            ? dict.researchPage.modelLabel
            : locale === 'ar'
              ? 'تصفية الكتب والمؤلفين'
              : 'Filter Books & Authors'
        }
        icon={
          openInputModal === 'model' ? (
            <Sparkles className="w-4 h-4 text-primary" />
          ) : (
            <SlidersHorizontal className="w-4 h-4 text-primary" />
          )
        }
      >
        {openInputModal === 'model' ? (
          <div className="space-y-1.5">
            {geminiModels.map((m) => {
              const selected = selectedModel === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  data-haptic="selection"
                  onClick={() => {
                    setProvider('gemini');
                    setSelectedModel(m.id);
                    setOpenInputModal(null);
                  }}
                  className={`w-full text-start rounded-xl px-3.5 py-3 flex items-center justify-between gap-3 ${
                    selected ? 'gold-glass-item-active' : 'gold-glass-item'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-sm font-bold">{m.label}</div>
                    <div className="text-[11px] opacity-75">
                      {m.tier === 'deep'
                        ? locale === 'ar'
                          ? 'تحليل فقهي معمق (الافتراضي)'
                          : 'Deep Fiqh Research (Default)'
                        : locale === 'ar'
                          ? 'سريع ومناسب لمتابعة المحادثة'
                          : 'Fast & Follow-Up Chat Analysis'}
                    </div>
                  </div>
                  {selected && <Check className="w-4 h-4 text-primary-strong shrink-0" />}
                </button>
              );
            })}

            <div className="pt-3 mt-2 border-t border-border/70 space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wide opacity-75 px-0.5">
                {locale === 'ar' ? 'طول الإجابة' : 'Response Length'}
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    {
                      id: 'short' as const,
                      label: locale === 'ar' ? 'مختصر' : 'Short',
                    },
                    {
                      id: 'medium' as const,
                      label: locale === 'ar' ? 'متوسط' : 'Medium',
                    },
                    {
                      id: 'long' as const,
                      label: locale === 'ar' ? 'مفصّل' : 'Long',
                    },
                  ] as const
                ).map((lenOpt) => {
                  const isLenActive = responseLength === lenOpt.id;
                  return (
                    <button
                      key={lenOpt.id}
                      type="button"
                      data-haptic="selection"
                      onClick={() => setResponseLength(lenOpt.id)}
                      className={`px-2.5 py-2 rounded-xl text-xs font-bold transition-colors ${
                        isLenActive ? 'gold-glass-item-active' : 'gold-glass-item'
                      }`}
                    >
                      {lenOpt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {/* Books Filter Dropdown */}
            <div className="space-y-2">
              <button
                type="button"
                data-haptic="selection"
                onClick={() => setBooksOpen((v) => !v)}
                className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl gold-glass-item text-xs font-bold"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <BookOpen className="w-4 h-4 text-primary shrink-0" />
                  <span>{locale === 'ar' ? 'تصفية الكتب' : 'Filter Books'}</span>
                  {selectedBookIds.length > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-primary text-primary-foreground text-[10px] font-bold">
                      {selectedBookIds.length}
                    </span>
                  )}
                </span>
                <ChevronDown
                  className={`w-4 h-4 transition-transform shrink-0 ${
                    booksOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {booksOpen && (
                <div className="rounded-xl border border-border bg-background/80 p-2.5 space-y-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-muted-foreground absolute start-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={bookSearch}
                      onChange={(e) => setBookSearch(e.target.value)}
                      placeholder={locale === 'ar' ? 'ابحث عن كتاب...' : 'Search books...'}
                      className="w-full rounded-lg border border-border bg-surface ps-8 pe-2.5 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary"
                    />
                  </div>
                  <div className="max-h-44 overflow-y-auto space-y-1">
                    {!catalogLoaded ? (
                      <div className="py-3 flex justify-center">
                        <Loader2 className="w-4 h-4 animate-spin text-primary" />
                      </div>
                    ) : visibleBooks.length > 0 ? (
                      visibleBooks.map((book) => {
                        const checked = selectedBookIds.includes(book.id);
                        return (
                          <button
                            key={book.id}
                            type="button"
                            data-haptic="selection"
                            onClick={() => toggleBookSelection(book.id)}
                            className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs transition-colors ${
                              checked
                                ? 'bg-primary/15 text-foreground font-semibold'
                                : 'hover:bg-muted text-foreground'
                            }`}
                          >
                            <span dir="rtl" className="font-arabic truncate flex-1 text-right">
                              {book.title_ar}
                            </span>
                            <span
                              className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                                checked
                                  ? 'bg-primary border-primary text-primary-foreground'
                                  : 'border-border bg-background'
                              }`}
                            >
                              {checked && <Check className="w-3 h-3" />}
                            </span>
                          </button>
                        );
                      })
                    ) : (
                      <p className="text-[11px] text-muted-foreground text-center py-2">
                        {locale === 'ar' ? 'لا توجد كتب مطابقة' : 'No matching books'}
                      </p>
                    )}
                  </div>
                  {!bookSearch.trim() && filteredBooks.length > DROPDOWN_INITIAL_LIMIT && (
                    <button
                      type="button"
                      data-haptic="light"
                      onClick={() => setShowAllBooks((v) => !v)}
                      className="w-full pt-1.5 border-t border-border text-[11px] font-semibold text-primary-strong hover:underline text-center"
                    >
                      {showAllBooks
                        ? locale === 'ar'
                          ? 'عرض أقل'
                          : 'Show fewer'
                        : locale === 'ar'
                          ? `عرض المزيد (${filteredBooks.length - DROPDOWN_INITIAL_LIMIT})`
                          : `Show more (${filteredBooks.length - DROPDOWN_INITIAL_LIMIT})`}
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Authors Filter Dropdown */}
            <div className="space-y-2">
              <button
                type="button"
                data-haptic="selection"
                onClick={() => setAuthorsOpen((v) => !v)}
                className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl gold-glass-item text-xs font-bold"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Users className="w-4 h-4 text-primary shrink-0" />
                  <span>{locale === 'ar' ? 'تصفية المؤلفين' : 'Filter Authors'}</span>
                  {selectedAuthorIds.length > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-primary text-primary-foreground text-[10px] font-bold">
                      {selectedAuthorIds.length}
                    </span>
                  )}
                </span>
                <ChevronDown
                  className={`w-4 h-4 transition-transform shrink-0 ${
                    authorsOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {authorsOpen && (
                <div className="rounded-xl border border-border bg-background/80 p-2.5 space-y-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-muted-foreground absolute start-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={authorSearch}
                      onChange={(e) => setAuthorSearch(e.target.value)}
                      placeholder={locale === 'ar' ? 'ابحث عن مؤلف...' : 'Search authors...'}
                      className="w-full rounded-lg border border-border bg-surface ps-8 pe-2.5 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary"
                    />
                  </div>
                  <div className="max-h-44 overflow-y-auto space-y-1">
                    {!catalogLoaded ? (
                      <div className="py-3 flex justify-center">
                        <Loader2 className="w-4 h-4 animate-spin text-primary" />
                      </div>
                    ) : visibleAuthors.length > 0 ? (
                      visibleAuthors.map((author) => {
                        const checked = selectedAuthorIds.includes(author.id);
                        return (
                          <button
                            key={author.id}
                            type="button"
                            data-haptic="selection"
                            onClick={() => toggleAuthorSelection(author.id)}
                            className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs transition-colors ${
                              checked
                                ? 'bg-primary/15 text-foreground font-semibold'
                                : 'hover:bg-muted text-foreground'
                            }`}
                          >
                            <span dir="rtl" className="font-arabic truncate flex-1 text-right">
                              {author.name_ar}
                            </span>
                            <span
                              className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                                checked
                                  ? 'bg-primary border-primary text-primary-foreground'
                                  : 'border-border bg-background'
                              }`}
                            >
                              {checked && <Check className="w-3 h-3" />}
                            </span>
                          </button>
                        );
                      })
                    ) : (
                      <p className="text-[11px] text-muted-foreground text-center py-2">
                        {locale === 'ar' ? 'لا يوجد مؤلفون مطابقون' : 'No matching authors'}
                      </p>
                    )}
                  </div>
                  {!authorSearch.trim() && filteredAuthors.length > DROPDOWN_INITIAL_LIMIT && (
                    <button
                      type="button"
                      data-haptic="light"
                      onClick={() => setShowAllAuthors((v) => !v)}
                      className="w-full pt-1.5 border-t border-border text-[11px] font-semibold text-primary-strong hover:underline text-center"
                    >
                      {showAllAuthors
                        ? locale === 'ar'
                          ? 'عرض أقل'
                          : 'Show fewer'
                        : locale === 'ar'
                          ? `عرض المزيد (${filteredAuthors.length - DROPDOWN_INITIAL_LIMIT})`
                          : `Show more (${filteredAuthors.length - DROPDOWN_INITIAL_LIMIT})`}
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              {activeFilterCount > 0 ? (
                <button
                  type="button"
                  data-haptic="light"
                  onClick={() => {
                    setSelectedBookIds([]);
                    setSelectedAuthorIds([]);
                  }}
                  className="px-3 py-2 rounded-xl border border-border bg-surface text-xs font-semibold text-muted-foreground hover:text-foreground"
                >
                  {locale === 'ar' ? 'مسح الكل' : 'Clear All'}
                </button>
              ) : (
                <span />
              )}

              <button
                type="button"
                data-haptic="medium"
                onClick={() => setOpenInputModal(null)}
                className="px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-bold transition-colors"
              >
                {locale === 'ar' ? 'تطبيق' : 'Apply'}
              </button>
            </div>
          </div>
        )}
      </GoldGlassModal>

      {/* Reference Preview Modal (Truncated Arabic Title + Always-Visible Close Button on Right) */}
      <GoldGlassModal
        open={Boolean(activeCitationModal)}
        onClose={() => setActiveCitationModal(null)}
        maxWidthClass="max-w-2xl"
        icon={<BookOpen className="w-4 h-4 text-primary" />}
        title={
          activeCitationModal ? (
            <span className="flex items-center gap-2 text-sm min-w-0">
              <span className="px-1.5 py-0.5 rounded bg-primary/20 text-primary-strong font-bold text-xs shrink-0">
                [{activeCitationModal.refNumber}]
              </span>
              <span dir="rtl" className="font-arabic truncate min-w-0">
                {activeCitationModal.citation.book_title_ar}
              </span>
            </span>
          ) : (
            ''
          )
        }
      >
        {activeCitationModal && (
          <div className="space-y-4">
            <div
              dir="rtl"
              className="flex flex-wrap items-center gap-2 text-xs font-arabic text-muted-foreground border-b border-border/70 pb-3"
            >
              <span className="font-bold text-foreground">
                {activeCitationModal.citation.book_title_ar}
              </span>
              <span>• ج {activeCitationModal.citation.volume_number}</span>
              <span>
                • ص{' '}
                {activeCitationModal.citation.printed_page_number ||
                  activeCitationModal.citation.page_number}
              </span>
              {activeCitationModal.citation.section_title_ar && (
                <span className="px-2 py-0.5 rounded-md bg-primary/10 text-primary-strong">
                  {activeCitationModal.citation.section_title_ar}
                </span>
              )}
            </div>

            <div className="max-h-[50vh] overflow-y-auto rounded-xl border border-border bg-background/80 p-4">
              <p
                dir="rtl"
                className="text-base sm:text-lg font-arabic text-foreground leading-[2.15] whitespace-pre-line text-right"
              >
                {activeCitationModal.citation.original_arabic_passage}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <button
                type="button"
                data-haptic="success"
                onClick={() =>
                  handleCopy(
                    `modal-cit-${activeCitationModal.refNumber}`,
                    `${activeCitationModal.citation.original_arabic_passage}\n— ${activeCitationModal.citation.book_title_ar} (ج ${activeCitationModal.citation.volume_number}، ص ${activeCitationModal.citation.printed_page_number || activeCitationModal.citation.page_number})`
                  )
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-border bg-surface hover:border-primary/60 text-xs font-semibold text-foreground transition-colors"
              >
                {copiedId === `modal-cit-${activeCitationModal.refNumber}` ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Copied Quote</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-primary" />
                    <span>Copy Quote</span>
                  </>
                )}
              </button>

              {(activeCitationModal.citation.readerUrl ||
                activeCitationModal.citation.book_slug) && (
                <Link
                  href={
                    activeCitationModal.citation.readerUrl ||
                    `/read/${activeCitationModal.citation.book_slug}/${activeCitationModal.citation.page_number}#tb-${activeCitationModal.citation.text_block_id}`
                  }
                  onClick={() => setActiveCitationModal(null)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-bold shadow-sm transition-colors"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>{locale === 'ar' ? 'الانتقال إلى الصفحة' : 'Jump to Page'}</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
              )}
            </div>
          </div>
        )}
      </GoldGlassModal>
    </div>
  );
}
