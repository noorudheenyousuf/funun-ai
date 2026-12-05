'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Sparkles,
  BookOpen,
  ShieldCheck,
  Layers,
  Send,
  Search,
  MessageSquare,
  Loader2,
  Plus,
  Copy,
  Check,
  ArrowUpRight,
  Trash2,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Crown,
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
  total_pages: number;
}

interface ScopeCategoryOption {
  id: string;
  slug: string;
  name_ar: string;
  name_en: string;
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
    // Match [1], [2], [1, 2], [1، 2]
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
        <span key={`${keyPrefix}-${idx}`} className="inline-flex items-center gap-0.5 mx-0.5 align-baseline">
          {nums.map((num, nIdx) => {
            const cit = citations[num - 1];
            if (!cit) {
              return (
                <span
                  key={nIdx}
                  className="inline-flex items-center justify-center px-1.5 py-0.5 rounded-md text-[11px] font-bold bg-muted text-muted-foreground"
                >
                  [{num}]
                </span>
              );
            }
            return (
              <button
                key={nIdx}
                type="button"
                onClick={() => onOpenCitation(num, cit)}
                title={`${cit.book_title_ar} — ج ${cit.volume_number} ص ${cit.printed_page_number || cit.page_number}`}
                className="inline-flex items-center justify-center px-1.5 py-0.5 rounded-md text-[11px] font-bold bg-primary/15 hover:bg-primary text-primary-strong hover:text-primary-foreground border border-primary/40 transition-colors cursor-pointer"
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
          <strong key={pIdx} className="font-bold text-foreground">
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

    if (trimmed.startsWith('### ')) {
      return (
        <h4 key={idx} className="text-sm font-bold text-primary-strong pt-2">
          {renderInline(trimmed.slice(4), idx)}
        </h4>
      );
    }
    if (trimmed.startsWith('## ')) {
      return (
        <h3 key={idx} className="text-base font-bold text-foreground pt-2">
          {renderInline(trimmed.slice(3), idx)}
        </h3>
      );
    }
    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      return (
        <div key={idx} className="flex items-start gap-2 ps-2">
          <span className="text-primary font-bold mt-0.5">•</span>
          <p className="flex-1 leading-relaxed">{renderInline(trimmed.slice(2), idx)}</p>
        </div>
      );
    }
    return (
      <p key={idx} className="leading-relaxed">
        {renderInline(trimmed, idx)}
      </p>
    );
  });
}

export function ResearchWorkspace({ conversations: initialConversations }: ResearchWorkspaceProps) {
  const searchParams = useSearchParams();
  const { dict, locale } = useUI();

  const urlQuery = searchParams.get('q') || '';
  const urlProvider = searchParams.get('provider') as AIProviderKey | null;
  const urlScope = searchParams.get('scope');
  const urlConversationId = searchParams.get('conversation');

  const [provider, setProvider] = useState<AIProviderKey>(
    urlProvider && ['gemini', 'openai', 'anthropic', 'groq'].includes(urlProvider)
      ? urlProvider
      : 'gemini'
  );
  const [scope, setScope] = useState<'all' | 'category' | 'selected_books'>(
    urlScope === 'category'
      ? 'category'
      : urlScope === 'books' || urlScope === 'selected_books'
        ? 'selected_books'
        : 'all'
  );
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>([]);
  const [selectedBookIds, setSelectedBookIds] = useState<string[]>([]);

  const [providerList, setProviderList] = useState<ProviderStatus[]>([
    { key: 'gemini', label: 'Gemini', vendor: 'Google', configured: true, requiresPremium: false, defaultModel: 'gemini-3.5-flash-lite', models: [] },
    { key: 'openai', label: 'ChatGPT', vendor: 'OpenAI', configured: false, requiresPremium: false, defaultModel: 'gpt-4o-mini', models: [] },
    { key: 'anthropic', label: 'Claude', vendor: 'Anthropic', configured: false, requiresPremium: true, defaultModel: 'claude-3-5-haiku-latest', models: [] },
    { key: 'groq', label: 'Groq', vendor: 'Groq', configured: false, requiresPremium: false, defaultModel: 'llama-3.3-70b-versatile', models: [] },
  ]);
  const [books, setBooks] = useState<ScopeBookOption[]>([]);
  const [categories, setCategories] = useState<ScopeCategoryOption[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [canUseClaude, setCanUseClaude] = useState(false);
  const [claudePremiumModalOpen, setClaudePremiumModalOpen] = useState(false);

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
  const [expandedCitations, setExpandedCitations] = useState<Record<string, boolean>>({});
  const [activeCitationModal, setActiveCitationModal] = useState<ActiveCitationModalState | null>(
    null
  );

  const autoRanQueryRef = useRef<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Fetch provider statuses + published books/categories for scope selection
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
        if (Array.isArray(data.categories)) setCategories(data.categories);
        if (typeof data.isAdmin === 'boolean') setIsAdmin(data.isAdmin);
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
  }, []);

  const loadConversation = useCallback(async (convId: string) => {
    setLoadingConv(true);
    setError(null);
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

      try {
        const res = await fetch('/api/v1/research/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            question: trimmed,
            conversationId: convIdToUse,
            provider,
            scope,
            categoryIds: scope === 'category' ? selectedCategoryIds : [],
            bookIds: scope === 'selected_books' ? selectedBookIds : [],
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

        // Refresh conversation list in sidebar
        setConversations((prev) => {
          const updatedEntry: ConversationRecord = {
            id: newConvId,
            user_id: '',
            title: data.title || trimmed.slice(0, 90),
            selected_provider: data.provider || provider,
            selected_model: data.model || '',
            search_scope: scope,
            scope_filter_ids: [],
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
    [activeConversationId, loading, provider, scope, selectedBookIds, selectedCategoryIds]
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

  const toggleCategorySelection = (catId: string) => {
    setSelectedCategoryIds((prev) =>
      prev.includes(catId) ? prev.filter((id) => id !== catId) : [...prev, catId]
    );
  };

  const activeProviderMeta = providerList.find((p) => p.key === provider);

  return (
    <div className="space-y-6">
      {/* Header + Model Selector */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-border pb-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-primary-strong">
              {dict.researchPage.eyebrow}
            </span>
            {isAdmin && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-primary/15 text-primary-strong border border-primary/30">
                Admin • Unlimited
              </span>
            )}
          </div>
          <h1 className="text-2xl font-bold text-foreground">{dict.researchPage.title}</h1>
          <p className="text-xs text-muted-foreground">{dict.researchPage.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleNewSession}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-border bg-surface hover:border-primary/60 text-xs font-semibold text-foreground transition-colors"
          >
            <Plus className="w-3.5 h-3.5 text-primary" />
            <span>{locale === 'ar' ? 'بحث جديد' : 'New Chat'}</span>
          </button>

          <div className="inline-flex flex-wrap rounded-xl border border-border bg-surface p-1 text-xs font-semibold">
            {providerList.map((m) => (
              <button
                key={m.key}
                type="button"
                onClick={() => {
                  if (m.key === 'anthropic' && !canUseClaude) {
                    setClaudePremiumModalOpen(true);
                    return;
                  }
                  setProvider(m.key);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors ${
                  provider === m.key
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    m.key === 'anthropic'
                      ? canUseClaude
                        ? 'bg-emerald-500'
                        : 'bg-amber-400'
                      : m.configured
                        ? provider === m.key
                          ? 'bg-emerald-300'
                          : 'bg-emerald-500'
                        : 'bg-amber-400/70'
                  }`}
                />
                <span>{m.label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Warning if selected provider key isn't configured yet (non-Claude) */}
      {activeProviderMeta && !activeProviderMeta.configured && provider !== 'anthropic' && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-foreground flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
          <div>
            <strong className="font-bold">{activeProviderMeta.label} API Key not configured yet.</strong>{' '}
            <span className="text-muted-foreground">
              Add{' '}
              <code className="px-1 py-0.5 rounded bg-background border border-border">
                {provider === 'gemini'
                  ? 'GEMINI_API_KEY'
                  : provider === 'openai'
                    ? 'GITHUB_MODELS_TOKEN'
                    : 'GROQ_API_KEY'}
              </code>{' '}
              in your server environment variables (.env.local / Vercel) to activate this model.
            </span>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Main Research Chat Column */}
        <div className="lg:col-span-2 space-y-5">
          {/* Scope Selector */}
          <div className="rounded-2xl border border-border bg-surface p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-foreground inline-flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-primary" />
                <span>{dict.researchPage.scopeLabel}:</span>
              </span>
              {(
                [
                  { id: 'all', label: dict.researchPage.scopeAll },
                  { id: 'category', label: dict.researchPage.scopeCategory },
                  { id: 'selected_books', label: dict.researchPage.scopeBooks },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setScope(opt.id)}
                  className={`px-3 py-1 rounded-lg font-semibold border transition-colors ${
                    scope === opt.id
                      ? 'border-primary bg-primary/15 text-primary-strong'
                      : 'border-border bg-background text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Category multi-select chips */}
            {scope === 'category' && categories.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {categories.map((cat) => {
                  const selected = selectedCategoryIds.includes(cat.id);
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => toggleCategorySelection(cat.id)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-arabic border transition-colors ${
                        selected
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-background text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {locale === 'ar' ? cat.name_ar : cat.name_en || cat.name_ar}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Specific Books multi-select chips */}
            {scope === 'selected_books' && books.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {books.map((book) => {
                  const selected = selectedBookIds.includes(book.id);
                  return (
                    <button
                      key={book.id}
                      type="button"
                      dir="rtl"
                      onClick={() => toggleBookSelection(book.id)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-arabic border transition-colors ${
                        selected
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-background text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {book.title_ar}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Chat Thread */}
          <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5 space-y-5 min-h-[340px]">
            {loadingConv ? (
              <div className="py-16 flex flex-col items-center justify-center gap-2 text-muted-foreground">
                <Loader2 className="w-6 h-6 animate-spin text-primary" />
                <span className="text-xs">Loading research session…</span>
              </div>
            ) : messages.length === 0 ? (
              <div className="py-10 text-center space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-primary/15 text-primary mx-auto flex items-center justify-center">
                  <Sparkles className="w-6 h-6" />
                </div>
                <div className="space-y-1 max-w-md mx-auto">
                  <h2 className="text-base font-bold text-foreground">
                    {locale === 'ar'
                      ? 'ابحث في التراث الإسلامي بذكاء موثّق'
                      : 'Grounded Islamic Scholarly Research'}
                  </h2>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {locale === 'ar'
                      ? 'اسأل بالعربية أو الإنجليزية أو المالايالامية — سيستخرج النظام النصوص الحرفية من الكتب المعتمدة مع رابط الصفحة المباشر.'
                      : 'Ask in Malayalam, Arabic, or English. Funun AI retrieves verbatim classical Arabic passages from your published library with exact page links.'}
                  </p>
                </div>

                {/* Quick Example Prompts */}
                <div className="flex flex-wrap justify-center gap-2 pt-2">
                  {[
                    'ما فروض الوضوء في تحفة المحتاج؟',
                    'ശാഫിഈ മദ്ഹബിൽ വുളൂഇന്റെ ഫർളുകൾ എന്തെല്ലാം?',
                    'شروط صحة الصلاة في مغني المحتاج',
                  ].map((example) => (
                    <button
                      key={example}
                      type="button"
                      onClick={() => setPrompt(example)}
                      className="text-xs px-3 py-1.5 rounded-xl border border-border bg-background hover:border-primary/60 text-foreground font-arabic transition-colors"
                    >
                      {example}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-6">
                {messages.map((msg) => {
                  const isUser = msg.role === 'user';
                  const citations = Array.isArray(msg.citations) ? msg.citations : [];
                  const showAllCitations = Boolean(expandedCitations[msg.id]);
                  const visibleCitations = showAllCitations ? citations : citations.slice(0, 3);

                  return (
                    <div
                      key={msg.id}
                      className={`space-y-3 ${isUser ? 'flex flex-col items-end' : ''}`}
                    >
                      {isUser ? (
                        <div
                          dir="auto"
                          className="max-w-[88%] rounded-2xl rounded-ee-sm bg-primary text-primary-foreground px-4 py-3 text-sm font-arabic leading-relaxed shadow-sm"
                        >
                          {msg.content}
                        </div>
                      ) : (
                        <div className="rounded-2xl border border-border bg-background p-4 sm:p-5 space-y-4">
                          {/* Assistant Meta Bar */}
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-2.5">
                            <div className="flex items-center gap-2 text-xs">
                              <Sparkles className="w-3.5 h-3.5 text-primary" />
                              <span className="font-bold text-foreground uppercase">
                                {msg.provider || provider}
                              </span>
                              {msg.model && (
                                <span className="text-[11px] text-muted-foreground">
                                  ({msg.model})
                                </span>
                              )}
                              {msg.searchTermsUsed && (
                                <span
                                  dir="rtl"
                                  className="text-[11px] font-arabic px-2 py-0.5 rounded-md bg-primary/10 text-primary-strong"
                                >
                                  البحث: {msg.searchTermsUsed}
                                </span>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={() => handleCopy(msg.id, msg.content)}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
                            >
                              {copiedId === msg.id ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                                  <span>Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" />
                                  <span>Copy</span>
                                </>
                              )}
                            </button>
                          </div>

                          {/* Scholarly Answer Body (with clickable [1], [2] reference modal badges) */}
                          <div
                            dir="auto"
                            className="text-sm text-foreground space-y-1.5 font-arabic"
                          >
                            {renderFormattedParagraphs(msg.content, citations, (refNum, cit) =>
                              setActiveCitationModal({ refNumber: refNum, citation: cit })
                            )}
                          </div>

                          {/* Verbatim Arabic Source Quotations */}
                          {citations.length > 0 && (
                            <div className="pt-3 border-t border-border/70 space-y-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-primary-strong flex items-center gap-1.5">
                                  <BookOpen className="w-3.5 h-3.5 text-primary" />
                                  <span>
                                    {locale === 'ar'
                                      ? `النصوص المنقولة من المصادر (${citations.length})`
                                      : `Verbatim Arabic Sources (${citations.length})`}
                                  </span>
                                </span>

                                {citations.length > 3 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedCitations((prev) => ({
                                        ...prev,
                                        [msg.id]: !prev[msg.id],
                                      }))
                                    }
                                    className="inline-flex items-center gap-1 text-xs font-semibold text-primary-strong hover:underline"
                                  >
                                    {showAllCitations ? (
                                      <>
                                        <span>Show fewer</span>
                                        <ChevronUp className="w-3.5 h-3.5" />
                                      </>
                                    ) : (
                                      <>
                                        <span>Show all {citations.length}</span>
                                        <ChevronDown className="w-3.5 h-3.5" />
                                      </>
                                    )}
                                  </button>
                                )}
                              </div>

                              <div className="space-y-2.5">
                                {visibleCitations.map((cit, cIdx) => {
                                  const readerHref =
                                    cit.readerUrl ||
                                    (cit.book_slug
                                      ? `/read/${cit.book_slug}/${cit.page_number}#tb-${cit.text_block_id}`
                                      : null);
                                  const citCopyId = `${msg.id}-cit-${cIdx}`;

                                  return (
                                    <div
                                      key={cit.text_block_id || cIdx}
                                      className="rounded-xl border border-border bg-surface p-3.5 space-y-2"
                                    >
                                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                        <div
                                          dir="rtl"
                                          className="flex flex-wrap items-center gap-1.5 font-arabic"
                                        >
                                          <span className="px-1.5 py-0.5 rounded bg-primary/15 text-primary-strong font-bold text-[11px]">
                                            [{cIdx + 1}]
                                          </span>
                                          <span className="font-bold text-foreground">
                                            {cit.book_title_ar}
                                          </span>
                                          <span className="text-muted-foreground">
                                            • ج {cit.volume_number} • ص{' '}
                                            {cit.printed_page_number || cit.page_number}
                                          </span>
                                        </div>

                                        <div className="flex items-center gap-2 shrink-0">
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleCopy(
                                                citCopyId,
                                                `${cit.original_arabic_passage}\n— ${cit.book_title_ar} (ج ${cit.volume_number}، ص ${cit.printed_page_number || cit.page_number})`
                                              )
                                            }
                                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
                                          >
                                            {copiedId === citCopyId ? (
                                              <Check className="w-3 h-3 text-emerald-500" />
                                            ) : (
                                              <Copy className="w-3 h-3" />
                                            )}
                                            <span>Quote</span>
                                          </button>

                                          <button
                                            type="button"
                                            onClick={() =>
                                              setActiveCitationModal({
                                                refNumber: cIdx + 1,
                                                citation: cit,
                                              })
                                            }
                                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary-strong hover:underline"
                                          >
                                            <span>Preview</span>
                                          </button>

                                          {readerHref && (
                                            <Link
                                              href={readerHref}
                                              className="inline-flex items-center gap-1 text-[11px] font-bold text-primary-strong hover:underline"
                                            >
                                              <span>Go to Text</span>
                                              <ArrowUpRight className="w-3 h-3" />
                                            </Link>
                                          )}
                                        </div>
                                      </div>

                                      <p
                                        dir="rtl"
                                        className="text-sm font-arabic text-foreground/90 leading-loose line-clamp-5"
                                      >
                                        {cit.original_arabic_passage}
                                      </p>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}

                {loading && (
                  <div className="rounded-2xl border border-primary/30 bg-primary/5 p-4 flex items-center gap-3 text-xs text-foreground">
                    <Loader2 className="w-4 h-4 animate-spin text-primary shrink-0" />
                    <span>
                      Searching classical Arabic books &amp; synthesizing grounded scholarly answer…
                    </span>
                  </div>
                )}

                <div ref={chatEndRef} />
              </div>
            )}

            {/* Error Banner */}
            {error && (
              <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-600 dark:text-red-400 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}
          </div>

          {/* Question Input Box */}
          <form
            onSubmit={handleSubmit}
            className="rounded-2xl border border-border bg-surface p-4 space-y-3"
          >
            <textarea
              rows={3}
              dir="auto"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void sendQuestion(prompt);
                }
              }}
              placeholder={dict.researchPage.askPlaceholder}
              disabled={loading}
              className="w-full rounded-xl border border-border bg-background px-4 py-3 text-sm font-arabic text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary resize-none"
            />
            <div className="flex items-center justify-between gap-3">
              <Link
                href={prompt.trim() ? `/search?q=${encodeURIComponent(prompt.trim())}` : '/search'}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary-strong hover:underline"
              >
                <Search className="w-3.5 h-3.5" />
                <span>{dict.researchPage.tryTextSearch}</span>
              </Link>

              <button
                type="submit"
                disabled={loading || prompt.trim().length < 2}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover disabled:opacity-50 text-primary-foreground text-xs font-semibold transition-colors"
              >
                {loading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>{dict.researchPage.send}</span>
              </button>
            </div>
          </form>
        </div>

        {/* Right Sidebar: Recent Sessions + Scholarly Rules */}
        <div className="space-y-5">
          {/* Saved Conversations */}
          <div className="rounded-2xl border border-border bg-surface p-5 space-y-3">
            <h2 className="text-sm font-bold text-foreground flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-primary" />
              <span>{dict.researchPage.recentSessions}</span>
            </h2>
            {conversations.length > 0 ? (
              <div className="space-y-2 max-h-[360px] overflow-y-auto pe-1">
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
                      className={`rounded-xl border p-3 flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                        isActive
                          ? 'border-primary bg-primary/10'
                          : 'border-border bg-background hover:border-primary/50'
                      }`}
                    >
                      <div className="min-w-0">
                        <p dir="auto" className="text-xs font-semibold text-foreground truncate">
                          {conv.title}
                        </p>
                        <p className="text-[10px] text-muted-foreground uppercase">
                          {conv.selected_provider} •{' '}
                          {new Date(conv.updated_at).toLocaleDateString()}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => void handleDeleteConversation(conv.id, e)}
                        title="Delete session"
                        className="p-1 text-muted-foreground hover:text-red-500 transition-colors shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">{dict.researchPage.noSessions}</p>
            )}
          </div>

          {/* Scholarly Standards Card */}
          <div className="rounded-2xl border border-border bg-surface p-5 space-y-4">
            <div className="flex items-center gap-2 text-primary-strong font-bold text-sm">
              <ShieldCheck className="w-4 h-4 text-primary" />
              <span>{dict.researchPage.rulesTitle}</span>
            </div>
            <ul className="text-xs text-muted-foreground space-y-3 leading-relaxed">
              <li className="flex items-start gap-2.5">
                <BookOpen className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                <div>
                  <strong className="text-foreground block">
                    {dict.researchPage.ruleZeroHallucination}
                  </strong>
                  <span>{dict.researchPage.ruleZeroHallucinationDesc}</span>
                </div>
              </li>
              <li className="flex items-start gap-2.5">
                <BookOpen className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                <div>
                  <strong className="text-foreground block">
                    {dict.researchPage.ruleSeparation}
                  </strong>
                  <span>{dict.researchPage.ruleSeparationDesc}</span>
                </div>
              </li>
            </ul>
          </div>
        </div>
      </div>

      {/* Reference Preview Modal (opens when clicking inline [1], [2] or Preview) */}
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
            {/* Provenance Metadata */}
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

            {/* Verbatim Arabic Passage */}
            <div className="max-h-[50vh] overflow-y-auto rounded-xl border border-border bg-background/80 p-4">
              <p
                dir="rtl"
                className="text-base sm:text-lg font-arabic text-foreground leading-[2.15] whitespace-pre-line"
              >
                {activeCitationModal.citation.original_arabic_passage}
              </p>
            </div>

            {/* Modal Footer: Copy Quote + Go to Text */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <button
                type="button"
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
      {/* Claude Premium Custom Centered Modal */}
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
