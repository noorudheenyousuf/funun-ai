'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Menu,
  X,
  BookOpen,
  Users,
  Sparkles,
  SlidersHorizontal,
  ArrowUp,
  Loader2,
  Plus,
  Copy,
  Check,
  ArrowUpRight,
  Trash2,
  AlertCircle,
  ChevronDown,
  Crown,
  MessageSquare,
  Search,
} from 'lucide-react';
import { useUI } from '@/components/layout/UIProvider';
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

function renderFormattedParagraphs(
  content: string,
  citations: CitationItem[],
  onOpenCitation: (refNumber: number, citation: CitationItem) => void
): React.ReactNode {
  const lines = content.split('\n');

  const renderCitationsInChunk = (text: string, keyPrefix: string): React.ReactNode => {
    const parts = text.split(/(\[\s*\d+(?:\s*[,،]\s*\d+)*\s*\])/g);
    return parts.map((part, idx) => {
      const match = part.match(/^\[\s*(\d+(?:\s*[,،]\s*\d+)*)\s*\]$/);
      if (!match) {
        return <React.Fragment key={`${keyPrefix}-${idx}`}>{part}</React.Fragment>;
      }
      const nums = match[1]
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
        <h4 key={idx} className="text-[15px] font-bold text-[#171717] pt-2">
          {renderInline(trimmed.slice(4), idx)}
        </h4>
      );
    }
    if (trimmed.startsWith('## ')) {
      return (
        <h3 key={idx} className="text-base font-bold text-[#171717] pt-2">
          {renderInline(trimmed.slice(3), idx)}
        </h3>
      );
    }
    if (trimmed.startsWith('- ') || trimmed.startsWith('* ') || trimmed.startsWith('• ')) {
      return (
        <div key={idx} className="flex items-start gap-2.5 ps-2">
          <span className="text-[#C49A3A] font-bold mt-0.5 shrink-0">•</span>
          <p className="flex-1 text-[#171717] leading-[1.95]">
            {renderInline(trimmed.slice(2), idx)}
          </p>
        </div>
      );
    }
    return (
      <p key={idx} className="text-[#171717] leading-[1.95]">
        {renderInline(trimmed, idx)}
      </p>
    );
  });
}

export function ResearchWorkspace({ conversations: initialConversations }: ResearchWorkspaceProps) {
  const searchParams = useSearchParams();
  const { locale, sidebarExpanded, haptic } = useUI();

  const urlQuery = searchParams.get('q') || '';
  const urlProvider = searchParams.get('provider') as AIProviderKey | null;
  const urlConversationId = searchParams.get('conversation');

  const [provider, setProvider] = useState<AIProviderKey>(
    urlProvider && ['gemini', 'openai', 'anthropic', 'groq'].includes(urlProvider)
      ? urlProvider
      : 'gemini'
  );
  const [selectedBookIds, setSelectedBookIds] = useState<string[]>([]);
  const [selectedAuthorIds, setSelectedAuthorIds] = useState<string[]>([]);

  const [providerList, setProviderList] = useState<ProviderStatus[]>([
    {
      key: 'gemini',
      label: 'Gemini',
      vendor: 'Google',
      configured: true,
      requiresPremium: false,
      defaultModel: 'gemini-3.5-flash-lite',
      models: [],
    },
    {
      key: 'openai',
      label: 'ChatGPT',
      vendor: 'OpenAI',
      configured: false,
      requiresPremium: false,
      defaultModel: 'gpt-4o-mini',
      models: [],
    },
    {
      key: 'anthropic',
      label: 'Claude',
      vendor: 'Anthropic',
      configured: false,
      requiresPremium: true,
      defaultModel: 'claude-3-5-haiku-latest',
      models: [],
    },
    {
      key: 'groq',
      label: 'Groq',
      vendor: 'Groq',
      configured: false,
      requiresPremium: false,
      defaultModel: 'llama-3.3-70b-versatile',
      models: [],
    },
  ]);
  const [books, setBooks] = useState<ScopeBookOption[]>([]);
  const [authors, setAuthors] = useState<ScopeAuthorOption[]>([]);
  const [canUseClaude, setCanUseClaude] = useState(false);
  const [claudePremiumModalOpen, setClaudePremiumModalOpen] = useState(false);

  // Left Slide-Over Drawer & Dropdown states
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [booksDropdownOpen, setBooksDropdownOpen] = useState(false);
  const [authorsDropdownOpen, setAuthorsDropdownOpen] = useState(false);
  const [bookSearch, setBookSearch] = useState('');
  const [authorSearch, setAuthorSearch] = useState('');

  const [conversations, setConversations] = useState<ConversationRecord[]>(initialConversations);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(
    urlConversationId || null
  );
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingConv, setLoadingConv] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [activeCitationModal, setActiveCitationModal] = useState<ActiveCitationModalState | null>(
    null
  );

  const autoRanQueryRef = useRef<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Fetch provider statuses + published books & authors for filter dropdowns
  useEffect(() => {
    let mounted = true;
    fetch('/api/v1/research/providers')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!mounted || !data) return;
        if (Array.isArray(data.providers) && data.providers.length > 0) {
          setProviderList(data.providers);
        }
        if (Array.isArray(data.books)) setBooks(data.books);
        if (Array.isArray(data.authors)) setAuthors(data.authors);
        if (typeof data.canUseClaude === 'boolean') {
          setCanUseClaude(data.canUseClaude);
          if (!data.canUseClaude && urlProvider === 'anthropic') {
            setProvider('gemini');
            setClaudePremiumModalOpen(true);
          }
        }
      })
      .catch(() => {
        // Non-blocking
      });
    return () => {
      mounted = false;
    };
  }, [urlProvider]);

  // Combine selected Books + all Books belonging to selected Authors
  const effectiveBookIds = useMemo(() => {
    const idSet = new Set<string>(selectedBookIds);
    for (const authorId of selectedAuthorIds) {
      const author = authors.find((a) => a.id === authorId);
      if (author) {
        for (const bid of author.bookIds) {
          idSet.add(bid);
        }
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

  const loadConversation = useCallback(async (convId: string) => {
    setLoadingConv(true);
    setError(null);
    setDrawerOpen(false);
    try {
      const res = await fetch(`/api/v1/research/conversations/${encodeURIComponent(convId)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load conversation.');

      setActiveConversationId(convId);
      setMessages(Array.isArray(data.messages) ? data.messages : []);
      if (data.conversation?.selected_provider) {
        setProvider(data.conversation.selected_provider as AIProviderKey);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load conversation.');
    } finally {
      setLoadingConv(false);
    }
  }, []);

  const sendQuestion = useCallback(
    async (rawQuestion: string, overrideConvId?: string | null) => {
      const trimmed = rawQuestion.trim();
      if (trimmed.length < 2 || loading) return;

      const convIdToUse = overrideConvId !== undefined ? overrideConvId : activeConversationId;
      const optimisticId = `temp-user-${Date.now()}`;
      setMessages((prev) => [
        ...prev,
        {
          id: optimisticId,
          role: 'user',
          content: trimmed,
          provider,
          model: null,
          citations: [],
          created_at: new Date().toISOString(),
        },
      ]);
      setPrompt('');
      setLoading(true);
      setError(null);

      const resolvedScope = effectiveBookIds.length > 0 ? 'selected_books' : 'all';

      try {
        const res = await fetch('/api/v1/research/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            question: trimmed,
            conversationId: convIdToUse,
            provider,
            scope: resolvedScope,
            categoryIds: [],
            bookIds: effectiveBookIds,
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'AI research request failed.');
        }

        const newConvId = data.conversationId as string;
        setActiveConversationId(newConvId);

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
        setError(err instanceof Error ? err.message : 'AI request failed.');
      } finally {
        setLoading(false);
      }
    },
    [activeConversationId, loading, provider, effectiveBookIds]
  );

  // Load conversation if ?conversation=... is in URL
  useEffect(() => {
    if (urlConversationId) {
      void loadConversation(urlConversationId);
    }
  }, [urlConversationId, loadConversation]);

  // Auto-run incoming ?q=... from Home page AI Search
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
    setActiveConversationId(null);
    setMessages([]);
    setError(null);
    setPrompt('');
    setDrawerOpen(false);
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
    setSelectedBookIds((prev) =>
      prev.includes(bookId) ? prev.filter((id) => id !== bookId) : [...prev, bookId]
    );
  };

  const toggleAuthorSelection = (authorId: string) => {
    setSelectedAuthorIds((prev) =>
      prev.includes(authorId) ? prev.filter((id) => id !== authorId) : [...prev, authorId]
    );
  };

  const openFilterDrawer = () => {
    setBooksDropdownOpen(true);
    setAuthorsDropdownOpen(true);
    setDrawerOpen(true);
  };

  const activeProviderMeta = providerList.find((p) => p.key === provider);

  return (
    <div className="min-h-[calc(100dvh-7.5rem)] lg:min-h-[calc(100dvh-4rem)] bg-[#FFFDF7] text-[#171717] flex flex-col">
      {/* Light Background Sub-Header: Left 3-line Menu Button + Black "AI Search" Heading Only */}
      <div className="sticky top-14 sm:top-16 z-20 bg-[#FFFDF7]/95 backdrop-blur-md border-b border-[#E8DFC8]">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-13 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              data-haptic="selection"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open filters and AI models"
              className="relative w-9 h-9 rounded-xl border border-[#E8DFC8] bg-white hover:border-[#C49A3A] text-[#171717] flex items-center justify-center transition-colors shrink-0"
            >
              <Menu className="w-5 h-5" />
              {activeFilterCount > 0 && (
                <span className="absolute -top-1 -end-1 w-4 h-4 rounded-full bg-[#C49A3A] text-white text-[10px] font-bold flex items-center justify-center">
                  {activeFilterCount}
                </span>
              )}
            </button>

            <h1 className="text-base sm:text-lg font-bold tracking-tight text-[#171717] truncate">
              AI Search
            </h1>
          </div>

          {messages.length > 0 && (
            <button
              type="button"
              data-haptic="light"
              onClick={handleNewSession}
              title={locale === 'ar' ? 'بحث جديد' : 'New Chat'}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[#E8DFC8] bg-white hover:border-[#C49A3A] text-xs font-semibold text-[#171717] transition-colors shrink-0"
            >
              <Plus className="w-3.5 h-3.5 text-[#C49A3A]" />
              <span className="hidden sm:inline">{locale === 'ar' ? 'جديد' : 'New'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Left Slide-Over Drawer: Filter Books, Filter Authors (tick dropdowns), Change AI Model, Recent Chats */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex" role="dialog" aria-modal="true" aria-label="AI Search Filters">
          {/* Backdrop */}
          <div
            onClick={() => setDrawerOpen(false)}
            className="fixed inset-0 bg-black/40 backdrop-blur-[2px] transition-opacity"
          />

          {/* Slide-over Panel from Left */}
          <aside className="relative z-10 w-[300px] sm:w-[340px] max-w-[86vw] h-full bg-[#FFFDF7] border-r border-[#E8DFC8] shadow-2xl flex flex-col overflow-hidden">
            {/* Drawer Header */}
            <div className="px-4 py-3.5 border-b border-[#E8DFC8] flex items-center justify-between gap-2 bg-white">
              <span className="text-sm font-bold text-[#171717]">AI Search</span>
              <button
                type="button"
                data-haptic="light"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close drawer"
                className="w-8 h-8 rounded-lg border border-[#E8DFC8] bg-[#FFFDF7] hover:border-[#C49A3A] text-[#171717] flex items-center justify-center transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Drawer Scrollable Content */}
            <div className="flex-1 overflow-y-auto p-4 space-y-5">
              {/* 1. AI Model Switcher */}
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#171717]">
                  <Sparkles className="w-3.5 h-3.5 text-[#C49A3A]" />
                  <span>{locale === 'ar' ? 'نموذج الذكاء الاصطناعي' : 'AI Model'}</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {providerList.map((m) => {
                    const selected = provider === m.key;
                    return (
                      <button
                        key={m.key}
                        type="button"
                        data-haptic="selection"
                        onClick={() => {
                          if (m.key === 'anthropic' && !canUseClaude) {
                            setClaudePremiumModalOpen(true);
                            return;
                          }
                          setProvider(m.key);
                        }}
                        className={`flex items-center justify-between gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition-all ${
                          selected
                            ? 'border-[#C49A3A] bg-[#C49A3A] text-white shadow-xs'
                            : 'border-[#E8DFC8] bg-white text-[#171717] hover:border-[#C49A3A]/70'
                        }`}
                      >
                        <span className="truncate">{m.label}</span>
                        {selected ? (
                          <Check className="w-3.5 h-3.5 shrink-0" />
                        ) : m.key === 'anthropic' && !canUseClaude ? (
                          <Crown className="w-3 h-3 text-[#C49A3A] shrink-0" />
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. Books Multi-Select Dropdown with Tick */}
              <div className="space-y-2">
                <button
                  type="button"
                  data-haptic="selection"
                  onClick={() => setBooksDropdownOpen((v) => !v)}
                  className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border border-[#E8DFC8] bg-white hover:border-[#C49A3A] text-xs font-bold text-[#171717] transition-colors"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <BookOpen className="w-4 h-4 text-[#C49A3A] shrink-0" />
                    <span className="truncate">{locale === 'ar' ? 'تصفية الكتب' : 'Filter Books'}</span>
                    {selectedBookIds.length > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-[#C49A3A] text-white text-[10px] font-bold">
                        {selectedBookIds.length}
                      </span>
                    )}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-[#737373] transition-transform shrink-0 ${
                      booksDropdownOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {booksDropdownOpen && (
                  <div className="rounded-xl border border-[#E8DFC8] bg-white p-2.5 space-y-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-[#737373] absolute start-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={bookSearch}
                        onChange={(e) => setBookSearch(e.target.value)}
                        placeholder={locale === 'ar' ? 'ابحث عن كتاب...' : 'Search books...'}
                        className="w-full rounded-lg border border-[#E8DFC8] bg-[#FFFDF7] ps-8 pe-2.5 py-1.5 text-xs text-[#171717] placeholder:text-[#737373] focus:outline-none focus:border-[#C49A3A]"
                      />
                    </div>
                    <div className="max-h-48 overflow-y-auto space-y-1 pe-0.5">
                      {filteredBooks.length > 0 ? (
                        filteredBooks.map((book) => {
                          const checked = selectedBookIds.includes(book.id);
                          return (
                            <button
                              key={book.id}
                              type="button"
                              data-haptic="selection"
                              onClick={() => toggleBookSelection(book.id)}
                              className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs text-start transition-colors ${
                                checked
                                  ? 'bg-[#C49A3A]/15 text-[#171717] font-semibold'
                                  : 'hover:bg-[#F5F1E6] text-[#171717]'
                              }`}
                            >
                              <span dir="rtl" className="font-arabic truncate flex-1 text-end">
                                {book.title_ar}
                              </span>
                              <span
                                className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 transition-colors ${
                                  checked
                                    ? 'bg-[#C49A3A] border-[#C49A3A] text-white'
                                    : 'border-[#D6C9A8] bg-white'
                                }`}
                              >
                                {checked && <Check className="w-3 h-3" />}
                              </span>
                            </button>
                          );
                        })
                      ) : (
                        <p className="text-[11px] text-[#737373] text-center py-2">
                          {locale === 'ar' ? 'لا توجد كتب مطابقة' : 'No matching books'}
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* 3. Authors Multi-Select Dropdown with Tick */}
              <div className="space-y-2">
                <button
                  type="button"
                  data-haptic="selection"
                  onClick={() => setAuthorsDropdownOpen((v) => !v)}
                  className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border border-[#E8DFC8] bg-white hover:border-[#C49A3A] text-xs font-bold text-[#171717] transition-colors"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Users className="w-4 h-4 text-[#C49A3A] shrink-0" />
                    <span className="truncate">{locale === 'ar' ? 'تصفية المؤلفين' : 'Filter Authors'}</span>
                    {selectedAuthorIds.length > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-[#C49A3A] text-white text-[10px] font-bold">
                        {selectedAuthorIds.length}
                      </span>
                    )}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-[#737373] transition-transform shrink-0 ${
                      authorsDropdownOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {authorsDropdownOpen && (
                  <div className="rounded-xl border border-[#E8DFC8] bg-white p-2.5 space-y-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-[#737373] absolute start-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={authorSearch}
                        onChange={(e) => setAuthorSearch(e.target.value)}
                        placeholder={locale === 'ar' ? 'ابحث عن مؤلف...' : 'Search authors...'}
                        className="w-full rounded-lg border border-[#E8DFC8] bg-[#FFFDF7] ps-8 pe-2.5 py-1.5 text-xs text-[#171717] placeholder:text-[#737373] focus:outline-none focus:border-[#C49A3A]"
                      />
                    </div>
                    <div className="max-h-48 overflow-y-auto space-y-1 pe-0.5">
                      {filteredAuthors.length > 0 ? (
                        filteredAuthors.map((author) => {
                          const checked = selectedAuthorIds.includes(author.id);
                          return (
                            <button
                              key={author.id}
                              type="button"
                              data-haptic="selection"
                              onClick={() => toggleAuthorSelection(author.id)}
                              className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs text-start transition-colors ${
                                checked
                                  ? 'bg-[#C49A3A]/15 text-[#171717] font-semibold'
                                  : 'hover:bg-[#F5F1E6] text-[#171717]'
                              }`}
                            >
                              <span dir="rtl" className="font-arabic truncate flex-1 text-end">
                                {author.name_ar}
                              </span>
                              <span
                                className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 transition-colors ${
                                  checked
                                    ? 'bg-[#C49A3A] border-[#C49A3A] text-white'
                                    : 'border-[#D6C9A8] bg-white'
                                }`}
                              >
                                {checked && <Check className="w-3 h-3" />}
                              </span>
                            </button>
                          );
                        })
                      ) : (
                        <p className="text-[11px] text-[#737373] text-center py-2">
                          {locale === 'ar' ? 'لا يوجد مؤلفون مطابقون' : 'No matching authors'}
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {activeFilterCount > 0 && (
                <button
                  type="button"
                  data-haptic="light"
                  onClick={() => {
                    setSelectedBookIds([]);
                    setSelectedAuthorIds([]);
                  }}
                  className="w-full py-2 rounded-xl border border-[#C49A3A]/40 bg-[#C49A3A]/10 hover:bg-[#C49A3A]/20 text-xs font-semibold text-[#84611B] transition-colors"
                >
                  {locale === 'ar'
                    ? `مسح التصفية (${activeFilterCount})`
                    : `Clear Filters (${activeFilterCount})`}
                </button>
              )}

              {/* 4. Recent Conversations */}
              {conversations.length > 0 && (
                <div className="pt-3 border-t border-[#E8DFC8] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-xs font-bold text-[#171717]">
                      <MessageSquare className="w-3.5 h-3.5 text-[#C49A3A]" />
                      <span>{locale === 'ar' ? 'الأبحاث السابقة' : 'Recent Chats'}</span>
                    </span>
                    <button
                      type="button"
                      data-haptic="light"
                      onClick={handleNewSession}
                      className="text-[11px] font-semibold text-[#A77D24] hover:underline"
                    >
                      + {locale === 'ar' ? 'جديد' : 'New'}
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    {conversations.map((conv) => {
                      const isActive = conv.id === activeConversationId;
                      return (
                        <div
                          key={conv.id}
                          onClick={() => void loadConversation(conv.id)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void loadConversation(conv.id);
                          }}
                          className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                            isActive
                              ? 'border-[#C49A3A] bg-[#C49A3A]/10'
                              : 'border-[#E8DFC8] bg-white hover:border-[#C49A3A]/60'
                          }`}
                        >
                          <p dir="auto" className="text-xs font-medium text-[#171717] truncate">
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
                    })}
                  </div>
                </div>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Main Clean Light-Theme Content Area */}
      <div className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 pt-5 pb-48 lg:pb-36 space-y-6">
        {/* Provider Key Warning (only if unconfigured) */}
        {activeProviderMeta && !activeProviderMeta.configured && provider !== 'anthropic' && (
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
            <Loader2 className="w-6 h-6 animate-spin text-[#C49A3A]" />
          </div>
        ) : (
          <div className="space-y-6">
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              const citations = Array.isArray(msg.citations) ? msg.citations : [];

              if (isUser) {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div
                      dir="auto"
                      className="max-w-[88%] rounded-2xl rounded-ee-sm bg-[#C49A3A] text-white px-4 py-3 text-sm font-arabic leading-relaxed shadow-sm"
                    >
                      {msg.content}
                    </div>
                  </div>
                );
              }

              return (
                <div key={msg.id} className="space-y-3">
                  {/* Direct Scholarly Answer in Clean Black Font (No Verbatim Sources block, No extra headings) */}
                  <div
                    dir="auto"
                    className="text-[15px] text-[#171717] space-y-2 font-arabic"
                  >
                    {renderFormattedParagraphs(msg.content, citations, (refNum, cit) =>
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

            {loading && (
              <div className="flex items-center gap-2.5 py-2 text-xs text-[#525252]">
                <Loader2 className="w-4 h-4 animate-spin text-[#C49A3A] shrink-0" />
                <span>
                  {locale === 'ar'
                    ? 'جارٍ البحث في المصادر وتحرير الجواب...'
                    : 'Searching sources & preparing scholarly answer…'}
                </span>
              </div>
            )}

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

      {/* Bottom-Docked AI Search Input (Directly above Mobile Bottom Navbar) */}
      <div
        className={`fixed bottom-16 lg:bottom-0 inset-x-0 z-30 bg-gradient-to-t from-[#FFFDF7] via-[#FFFDF7]/95 to-transparent pt-4 pb-3 px-4 sm:px-6 transition-[padding] duration-200 ${
          sidebarExpanded ? 'lg:ps-[15rem]' : 'lg:ps-[5.5rem]'
        }`}
      >
        <form
          onSubmit={handleSubmit}
          className="max-w-3xl mx-auto rounded-2xl border border-[#A77D24]/30 bg-white px-3.5 py-2.5 shadow-md focus-within:border-[#A77D24] transition-colors"
        >
          <div className="flex items-end gap-2">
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
              className="flex-1 resize-none bg-transparent text-sm sm:text-[15px] text-[#171717] placeholder:text-[#737373] focus:outline-none leading-relaxed font-arabic py-1"
            />

            {/* Right-Side Filter Icon (Books & Authors) + Send Button */}
            <div className="flex items-center gap-1.5 shrink-0 pb-0.5">
              <button
                type="button"
                data-haptic="selection"
                onClick={openFilterDrawer}
                aria-label="Filter by Books and Authors"
                title={locale === 'ar' ? 'تصفية الكتب والمؤلفين' : 'Filter Books & Authors'}
                className={`relative w-9 h-9 rounded-xl border flex items-center justify-center transition-colors ${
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

              <button
                type="submit"
                data-haptic="medium"
                disabled={loading || prompt.trim().length < 2}
                aria-label="Send AI Search"
                className="w-9 h-9 rounded-xl bg-[#C49A3A] hover:bg-[#A77D24] text-white flex items-center justify-center transition-colors disabled:opacity-45 shrink-0"
              >
                {loading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ArrowUp className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* Reference Preview Modal (opens when clicking inline [1], [4] badges) */}
      <GoldGlassModal
        open={Boolean(activeCitationModal)}
        onClose={() => setActiveCitationModal(null)}
        maxWidthClass="max-w-2xl"
        icon={<BookOpen className="w-4 h-4 text-primary" />}
        title={
          activeCitationModal ? (
            <span className="flex items-center gap-2 text-sm">
              <span className="px-1.5 py-0.5 rounded bg-primary/20 text-primary-strong font-bold text-xs">
                [{activeCitationModal.refNumber}]
              </span>
              <span dir="rtl" className="font-arabic truncate">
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
                className="text-base sm:text-lg font-arabic text-foreground leading-[2.15] whitespace-pre-line"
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
                  <span>{locale === 'ar' ? 'الانتقال إلى النص' : 'Go to Text'}</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
              )}
            </div>
          </div>
        )}
      </GoldGlassModal>

      {/* Claude Premium Modal */}
      <GoldGlassModal
        open={claudePremiumModalOpen}
        onClose={() => setClaudePremiumModalOpen(false)}
        maxWidthClass="max-w-md"
        icon={<Crown className="w-4 h-4 text-primary" />}
        title={<span>Claude • Funun AI Premium</span>}
      >
        <div className="space-y-4">
          <div className="rounded-xl border border-primary/30 bg-primary/10 p-4 space-y-1.5">
            <p className="text-sm font-bold text-foreground">
              {locale === 'ar'
                ? 'نموذج Claude متاح في النسخة المميزة (Premium)'
                : 'Claude is available in Funun AI Premium'}
            </p>
            <p className="text-xs text-muted-foreground leading-relaxed">
              {locale === 'ar'
                ? 'قم بالترقية لتفعيل نموذج Claude للتحليل الفقهي العميق للنصوص الطويلة والحواشي، بينما تبقى نماذج Gemini وChatGPT وGroq مجانية.'
                : 'Upgrade to activate Claude for deep classical Arabic & multi-Hashiyah analysis. Gemini, ChatGPT, and Groq remain free.'}
            </p>
          </div>

          <ul className="space-y-2 text-xs text-muted-foreground">
            <li className="flex items-center gap-2">
              <Check className="w-4 h-4 text-primary shrink-0" />
              <span>Claude AI grounded in your verified classical Islamic library</span>
            </li>
            <li className="flex items-center gap-2">
              <Check className="w-4 h-4 text-primary shrink-0" />
              <span>Instant UPI QR activation starting at ₹499 (3 Months)</span>
            </li>
          </ul>

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => setClaudePremiumModalOpen(false)}
              className="px-3.5 py-2 rounded-xl border border-border bg-surface text-xs font-semibold text-muted-foreground hover:text-foreground"
            >
              {locale === 'ar' ? 'لاحقاً' : 'Maybe Later'}
            </button>
            <Link
              href="/premium"
              onClick={() => setClaudePremiumModalOpen(false)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-bold shadow-sm transition-colors"
            >
              <Crown className="w-3.5 h-3.5" />
              <span>{locale === 'ar' ? 'تفعيل النسخة المميزة' : 'Upgrade & Activate'}</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </GoldGlassModal>
    </div>
  );
}
