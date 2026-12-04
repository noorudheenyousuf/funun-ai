'use client';

import React, { useState } from 'react';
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
} from 'lucide-react';
import { useUI } from '@/components/layout/UIProvider';
import type { AIProviderKey, ConversationRecord } from '@/types/database';

interface ResearchWorkspaceProps {
  conversations: ConversationRecord[];
}

export function ResearchWorkspace({ conversations }: ResearchWorkspaceProps) {
  const searchParams = useSearchParams();
  const { dict } = useUI();

  const initialQ = searchParams.get('q') || '';
  const initialProvider = (searchParams.get('provider') as AIProviderKey) || 'gemini';

  const [provider, setProvider] = useState<AIProviderKey>(
    ['gemini', 'openai', 'anthropic'].includes(initialProvider) ? initialProvider : 'gemini'
  );
  const [scope, setScope] = useState<'all' | 'category' | 'books'>('all');
  const [prompt, setPrompt] = useState(initialQ);
  const [submittedNotice, setSubmittedNotice] = useState(false);

  const models: Array<{ key: AIProviderKey; label: string }> = [
    { key: 'gemini', label: 'Gemini' },
    { key: 'openai', label: 'ChatGPT' },
    { key: 'anthropic', label: 'Claude' },
  ];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;
    setSubmittedNotice(true);
  };

  return (
    <div className="space-y-6">
      {/* Header + Model Selector */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-border pb-5">
        <div className="space-y-1">
          <span className="text-xs font-semibold uppercase tracking-wider text-primary-strong">
            {dict.researchPage.eyebrow}
          </span>
          <h1 className="text-2xl font-bold text-foreground">{dict.researchPage.title}</h1>
          <p className="text-xs text-muted-foreground">{dict.researchPage.subtitle}</p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-muted-foreground">
            {dict.researchPage.modelLabel}:
          </span>
          <div className="inline-flex rounded-xl border border-border bg-surface p-1 text-xs font-semibold">
            {models.map((m) => (
              <button
                key={m.key}
                type="button"
                onClick={() => setProvider(m.key)}
                className={`px-3 py-1.5 rounded-lg transition-colors ${
                  provider === m.key
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Main Research Panel */}
        <div className="lg:col-span-2 space-y-5">
          {/* Scope Selector */}
          <div className="rounded-2xl border border-border bg-surface p-5 space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-foreground inline-flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-primary" />
                <span>{dict.researchPage.scopeLabel}:</span>
              </span>
              {(
                [
                  { id: 'all', label: dict.researchPage.scopeAll },
                  { id: 'category', label: dict.researchPage.scopeCategory },
                  { id: 'books', label: dict.researchPage.scopeBooks },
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

            {/* Question Input */}
            <form onSubmit={handleSubmit} className="space-y-3">
              <textarea
                rows={3}
                value={prompt}
                onChange={(e) => {
                  setPrompt(e.target.value);
                  setSubmittedNotice(false);
                }}
                placeholder={dict.researchPage.askPlaceholder}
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
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold transition-colors"
                >
                  <Send className="w-3.5 h-3.5 text-primary" />
                  <span>{dict.researchPage.send}</span>
                </button>
              </div>
            </form>

            {/* Honest Phase 4 Notice (zero fake citations) */}
            <div
              className={`rounded-xl border p-5 space-y-2.5 transition-colors ${
                submittedNotice
                  ? 'border-primary bg-primary/10'
                  : 'border-dashed border-border bg-background'
              }`}
            >
              <div className="flex items-center gap-2 text-primary-strong font-bold text-sm">
                <Sparkles className="w-4 h-4 text-primary" />
                <span>{dict.researchPage.ragNoticeTitle}</span>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {dict.researchPage.ragNoticeBody}
              </p>
            </div>
          </div>

          {/* Saved Conversations */}
          <div className="rounded-2xl border border-border bg-surface p-5 space-y-3">
            <h2 className="text-sm font-bold text-foreground flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-primary" />
              <span>{dict.researchPage.recentSessions}</span>
            </h2>
            {conversations.length > 0 ? (
              <div className="space-y-2">
                {conversations.map((conv) => (
                  <div
                    key={conv.id}
                    className="rounded-xl border border-border bg-background p-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-foreground truncate">{conv.title}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {conv.selected_provider} • {conv.selected_model}
                      </p>
                    </div>
                    <span className="text-[11px] text-muted-foreground shrink-0">
                      {new Date(conv.updated_at).toLocaleDateString()}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">{dict.researchPage.noSessions}</p>
            )}
          </div>
        </div>

        {/* Scholarly Standards Sidebar */}
        <div className="rounded-2xl border border-border bg-surface p-5 space-y-4 h-fit">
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
  );
}
