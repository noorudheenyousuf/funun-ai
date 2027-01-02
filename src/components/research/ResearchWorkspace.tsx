'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { DeepSwitch, usePaidPlan } from '@/components/research/DeepSwitch';
import { matchesBookSearchQuery } from '@/lib/arabic/transliterate';
import {
  extractQuotesByRef,
  getCitedRefNumbers,
  splitPassageByQuotes,
} from '@/lib/arabic/quoteMatch';
import { latinRefs } from '@/lib/arabic/quoteGuard';
import {
  History,
  PanelRight,
  Menu,
  MoreHorizontal,
  Info,
  Moon,
  Sun,
  Pin,
  Printer,
  Home,
  Pencil,
  SquarePen,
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
  ThumbsUp,
  ThumbsDown,
  Share2,
  RotateCcw,
  Bookmark,
  BookmarkCheck,
} from 'lucide-react';
import { useUI } from '@/components/layout/UIProvider';
import { useTabState } from '@/components/layout/TabStateProvider';
import { GoldGlassModal } from '@/components/ui/GoldGlassModal';
import {
  SearchScopeSheet,
  SelectedScopeBadges,
  type ScopeCategoryItem,
} from '@/components/search/SearchScopeSheet';
import { RecentChatsModal, formatCompactTime } from '@/components/research/RecentChatsModal';
import {
  AnswerFeedbackModal,
  FEEDBACK_NOTICE,
  type FeedbackReason,
} from '@/components/research/AnswerFeedbackModal';
import type { AIProviderKey, ConversationRecord, ScholarlyCitation } from '@/types/database';
import type { AnswerCost } from '@/lib/ai/pricing';
import { pick, type Locale } from '@/lib/i18n/locale';
import { AiClosedNotice } from '@/components/research/AiAccessNotice';
import { translateMessage } from '@/lib/i18n/messages';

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
  layer_label?: string;
  layer_is_hashiyah?: boolean;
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
  /** Sent to admins only */
  cost?: AnswerCost;
}

interface ResearchWorkspaceProps {
  conversations: ConversationRecord[];
  /** Admins see which AI model wrote each answer. */
  isAdmin?: boolean;
  /** Signed in, but not in Beta 20 and not paying: the question box is replaced by a notice. */
  aiClosed?: boolean;
}

interface ActiveCitationModalState {
  refNumber: number;
  citation: CitationItem;
  /** Quotes the answer cites with this reference number (highlighted red in the preview). */
  quotes?: string[];
}

interface LoadingStatus {
  stage: 'analyzing' | 'retrieving' | 'reading' | 'writing' | 'checking' | 'retrying';
  sources?: number;
  books?: number;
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

const rupees = (n: number) => `₹${n.toFixed(2)}`;

function ReferencesPanel({
  refs,
  citations,
  locale,
  onOpen,
  modelLabel,
  cost,
  showAllRead,
}: {
  refs: number[];
  citations: CitationItem[];
  locale: Locale;
  onOpen: (refNumber: number, citation: CitationItem) => void;
  /** Admin only: which AI wrote this answer. */
  modelLabel?: string;
  /** Admin only: what this answer cost. */
  cost?: AnswerCost;
  /** Admin only: also list every page the AI was given, cited or not. */
  showAllRead?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [readOpen, setReadOpen] = useState(false);
  if (refs.length === 0 && !modelLabel) return null;
  return (
    <div className="ch-refs overflow-hidden rounded-[20px] bg-[#F4F5F3]">
      <button
        type="button"
        data-haptic="selection"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full min-h-[58px] flex items-center justify-between gap-2 px-[17px] py-3 text-[15px] font-bold text-[#211C10]"
      >
        <span className="inline-flex items-center gap-1.5">
          <BookOpen className="w-[18px] h-[18px] text-[#8C6B1F]" />
          {pick(locale, 'References', 'അവലംബങ്ങൾ', 'المراجع')} ({refs.length})
        </span>
        <ChevronDown className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <ul className="divide-y divide-[#E8DFC8]/70 border-t border-[#E8DFC8]">
          {refs.map((n) => {
            const cit = citations[n - 1];
            if (!cit) return null;
            return (
              <li key={n}>
                <button
                  type="button"
                  data-haptic="selection"
                  onClick={() => onOpen(n, cit)}
                  className="w-full min-h-[56px] flex items-center gap-2.5 px-4 py-3.5 text-start hover:bg-[#C49A3A]/8 transition-colors"
                >
                  <span className="shrink-0 px-1.5 py-0.5 rounded-md text-[11px] font-bold bg-[#C49A3A]/15 text-[#84611B] border border-[#C49A3A]/40">
                    [{n}]
                  </span>
                  <span dir="rtl" className="flex-1 min-w-0 text-[13px] font-arabic text-[#171717]">
                    <span className="block truncate">{cit.book_title_ar}</span>
                    {cit.layer_label && (
                      <span
                        className={`block truncate text-[11px] ${
                          cit.layer_is_hashiyah ? 'text-[#84611B] font-semibold' : 'text-[#737373]'
                        }`}
                      >
                        {cit.layer_label}
                      </span>
                    )}
                  </span>
                  <span dir="rtl" className="shrink-0 text-[11px] font-arabic text-[#737373]">
                    ج {cit.volume_label || cit.volume_number}
                  </span>
                </button>
              </li>
            );
          })}
          {modelLabel && (
            <li dir="ltr" className="px-4 py-2.5 text-[11px] text-[#737373] bg-[#FAF3E0]/50">
              <div className="flex items-start justify-between gap-3">
                <span className="min-w-0 break-words">
                  {pick(locale, 'AI model: ', 'AI മോഡൽ: ', 'النموذج: ')}
                  <span className="font-semibold text-[#84611B]">{modelLabel}</span>
                </span>
                {cost && (
                  <span className="shrink-0 text-end font-semibold text-[#84611B]">
                    {cost.paid ? rupees(cost.total) : pick(locale, 'Free', 'സൗജന്യം', 'مجاني')}
                    {!cost.paid && (
                      <span className="block font-normal text-[#737373]">
                        {pick(locale, 'if paid: ', 'പെയ്ഡ് ആണെങ്കിൽ: ', 'لو كان مدفوعًا: ')}
                        {rupees(cost.total)}
                      </span>
                    )}
                  </span>
                )}
              </div>
              {cost && (cost.models.length > 1 || cost.models[0].rupees === null) && (
                <ul className="mt-1.5 space-y-0.5 border-t border-[#E8DFC8]/70 pt-1.5">
                  {cost.models.map((m) => (
                    <li key={m.model} className="flex justify-between gap-3">
                      <span className="min-w-0 break-words">{m.model}</span>
                      <span className="shrink-0">
                        {m.rupees === null ? pick(locale, 'no price', 'വില ചേർത്തിട്ടില്ല', 'بلا سعر') : rupees(m.rupees)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          )}
          {showAllRead && citations.length > 0 && (
            <li dir="ltr" lang="en">
              <button
                type="button"
                data-haptic="selection"
                onClick={() => setReadOpen((v) => !v)}
                aria-expanded={readOpen}
                className="w-full min-h-[44px] flex items-center justify-between gap-2 px-4 py-2.5 text-[12px] font-semibold text-[#84611B] hover:bg-[#C49A3A]/8"
              >
                <span>Pages the AI read ({citations.length})</span>
                <ChevronDown className={`w-4 h-4 transition-transform ${readOpen ? 'rotate-180' : ''}`} />
              </button>
              {readOpen && (
                <ul className="divide-y divide-[#E8DFC8]/70 border-t border-[#E8DFC8] bg-[#FAF3E0]/40">
                  {citations.map((cit, i) => (
                    <li key={i}>
                      <button
                        type="button"
                        onClick={() => onOpen(i + 1, cit)}
                        className="w-full min-h-[44px] flex items-center gap-2 px-4 py-2 text-start hover:bg-[#C49A3A]/8"
                      >
                        <span className="shrink-0 w-7 text-[11px] font-bold text-[#84611B]">{i + 1}</span>
                        <span dir="rtl" className="flex-1 min-w-0 text-[12px] font-arabic text-[#171717]">
                          <span className="block truncate">{cit.book_title_ar}</span>
                          {cit.layer_label && <span className="block truncate text-[11px] text-[#737373]">{cit.layer_label}</span>}
                        </span>
                        <span dir="rtl" className="shrink-0 text-[11px] font-arabic text-[#737373]">
                          ج {cit.volume_label || cit.volume_number} ص {cit.printed_page_number || cit.page_number}
                        </span>
                        <span className="shrink-0 w-9 text-end text-[10px] text-[#84611B]">{refs.includes(i + 1) ? 'cited' : ''}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

function loadingLabel(status: LoadingStatus | null, locale: Locale): string {
  if (!status || status.stage === 'analyzing') return pick(locale, 'Analysing your question…', 'ചോദ്യം മനസ്സിലാക്കുന്നു…', 'جارٍ تحليل السؤال…');
  if (status.stage === 'retrieving') return pick(locale, 'Searching the books…', 'കിതാബുകളിൽ തിരയുന്നു…', 'جارٍ البحث في الكتب…');
  if (status.stage === 'retrying')
    return pick(locale, 'The AI is busy, trying again…', 'AI തിരക്കിലാണ്, വീണ്ടും ശ്രമിക്കുന്നു…', 'الخادم مشغول، جارٍ إعادة المحاولة…');
  if (status.stage === 'checking')
    return pick(locale, 'Checking the answer against the books…', 'ഉത്തരം കിതാബുമായി ഒത്തുനോക്കുന്നു…', 'جارٍ مراجعة الجواب على الكتب…');
  if (status.stage === 'reading') return pick(locale, 'Reading the passages and comparing each book…', 'ഓരോ കിതാബും വായിച്ച് താരതമ്യം ചെയ്യുന്നു…', 'جارٍ قراءة النصوص وتحليل مواقف الكتب…');
  const sources = status.sources ?? 0;
  const books = status.books ?? 0;
  return pick(locale, `Found ${sources} passages in ${books} books · writing the answer…`, `${books} കിതാബുകളിൽനിന്ന് ${sources} ഭാഗങ്ങൾ കിട്ടി · ഉത്തരം എഴുതുന്നു…`, `النصوص: ${sources} · الكتب: ${books} · جارٍ كتابة الجواب…`);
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

        // [10][11] would read as 1011: put a comma between numbers that touch
        const followsNumber = parts[idx - 1] === '' && /^\[\d+(?:\s*[,،]\s*\d+)*\]$/.test(parts[idx - 2] || '');
        const comma = null;

        return (
          <span key={`${keyPrefix}-${idx}`} className="inline align-baseline">
            {followsNumber && comma}
            {nums.map((num, nIdx) => {
              const badge = (() => {
              const cit = citations[num - 1];
              if (!cit) {
                return (
                  <span
                    className="inline-block px-1.5 py-0.5 mx-0.5 rounded-md text-[11px] font-bold bg-[#F5F1E6] text-[#525252]"
                  >
                    [{num}]
                  </span>
                );
              }
              return (
                <button
                  type="button"
                  data-haptic="selection"
                  onClick={() => onOpenCitation(num, cit)}
                  title={`${cit.book_title_ar} — ج ${cit.volume_number} ص ${cit.printed_page_number || cit.page_number}`}
                  className="relative -top-[3px] mx-0.5 inline-grid h-[19px] min-w-[19px] place-items-center rounded-[6px] bg-[#F6EFDD] px-1 align-middle text-[11.5px] leading-none font-bold text-[#8C6B1F] cursor-pointer after:absolute after:-inset-2"
                >
                  {num}
                </button>
              );
                          })();
              return (
                <React.Fragment key={nIdx}>
                  {nIdx > 0 && comma}
                  {badge}
                </React.Fragment>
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
            className="relative -top-[3px] mx-0.5 inline-grid h-[19px] min-w-[19px] place-items-center rounded-[6px] bg-[#F6EFDD] px-1 align-middle text-[11.5px] leading-none font-bold text-[#8C6B1F] cursor-pointer after:absolute after:-inset-2"
          >
            <span>{matched.refNumber}</span>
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
          {renderCitationsInChunk(part.replace(/\*\*/g, ''), `t-${lineIdx}-${pIdx}`)}
        </React.Fragment>
      );
    });
  };

  const renderLine = (line: string, idx: number): React.ReactNode => {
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
    const numbered = trimmed.match(/^(\d{1,2})[.)]\s+(.*)$/);
    if (numbered) {
      return (
        <div key={idx} dir={dirAttr} className={`flex items-start gap-2.5 ps-2 ${alignClass}`}>
          <span className="text-[#C49A3A] font-bold mt-0.5 shrink-0 tabular-nums">{numbered[1]}.</span>
          <p className={`flex-1 text-[#171717] leading-[1.95] ${alignClass}`}>
            {renderInline(numbered[2], idx)}
          </p>
        </div>
      );
    }
    if (trimmed.startsWith('> ')) {
      return (
        <blockquote
          key={idx}
          dir={dirAttr}
          className={`border-s-4 border-[#C49A3A]/60 bg-[#FAF3E0]/60 rounded-e-lg ps-3 pe-2 py-1.5 text-[#171717] leading-[1.95] ${alignClass}`}
        >
          {renderInline(trimmed.slice(2), idx)}
        </blockquote>
      );
    }
    return (
      <p key={idx} dir={dirAttr} className={`text-[#171717] leading-[1.95] ${alignClass}`}>
        {renderInline(trimmed, idx)}
      </p>
    );
  };

  const out: React.ReactNode[] = [];
  for (let i = 0; i < lines.length; ) {
    if (lines[i].trim().startsWith('|')) {
      const start = i;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        const cells = lines[i].trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
        if (!cells.every((c) => /^:?-{2,}:?$/.test(c))) rows.push(cells);
        i++;
      }
      if (rows.length > 0) {
        const [head, ...body] = rows;
        out.push(
          <div key={`tbl-${start}`} className="overflow-x-auto rounded-xl border border-[#E8DFC8] bg-white">
            <table dir={dirAttr} className={`w-full text-[13px] ${alignClass}`}>
              <thead className="bg-[#FAF3E0]">
                <tr>
                  {head.map((h, c) => (
                    <th key={c} className="px-3 py-2 font-bold text-[#84611B] align-top">
                      {renderInline(h, start * 100 + c)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8DFC8]/70">
                {body.map((r, ri) => (
                  <tr key={ri}>
                    {r.map((cell, c) => (
                      <td key={c} className="px-3 py-2 leading-[1.8] align-top">
                        {renderInline(cell, start * 100 + ri * 10 + c)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      }
    } else {
      out.push(renderLine(lines[i], i));
      i++;
    }
  }
  return out;
}

function ThreeSquareDotsLoader() {
  const { locale } = useUI();
  return (
    <div role="status" aria-label={pick(locale, 'Loading', 'ലോഡ് ചെയ്യുന്നു', 'جارٍ التحميل')} className="flex items-center gap-2 py-3 px-1">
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

/** The model's whole answer is its "not found in the passages" sentence. */
function isNotFoundNote(text: string): boolean {
  const t = text.trim();
  return t.length < 160 && !t.includes('[') && /(لم أقف على|ഭാഗങ്ങളിൽ ഇത് കണ്ടില്ല|not found in the retrieved passages)/.test(t);
}

const EXAMPLE_QUESTIONS = [
  'വുളൂഇന്റെ ഫർളുകൾ എത്ര?',
  'حكم اقتناء الكلب في المذاهب الأربعة',
  'യാത്രയിൽ നിസ്കാരം ജംഅ് ചെയ്യാനുള്ള നിബന്ധനകൾ',
];

export function ResearchWorkspace({
  conversations: initialConversations,
  isAdmin = false,
  aiClosed = false,
}: ResearchWorkspaceProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const newSessionRequestedRef = useRef(false);
  const { locale, haptic, dict, theme, toggleTheme } = useUI();
  const [paidPlan, loadPlan] = usePaidPlan();
  const [deepAnswer, setDeepAnswer] = useState(false);
  // A question arriving from the first screen brings its own choice, before the state has caught up
  const deepFromUrlRef = useRef<boolean | null>(null);
  const {
    researchState: savedResearch,
    setResearchState: setSavedResearch,
    setSearchState,
    responseLength,
    setResponseLength,
    setTabRoute,
  } = useTabState();

  const urlQuery = searchParams.get('q') || '';
  const urlModel = searchParams.get('model') || '';
  const urlConversationId = searchParams.get('id') || searchParams.get('conversation');
  const urlDrawer = searchParams.get('drawer');
  const urlBooksParam = searchParams.get('books') || '';
  const urlCategoriesParam = searchParams.get('categories') || '';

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

  const initialCategoryIdsFromUrl = useMemo(
    () =>
      urlCategoriesParam
        ? urlCategoriesParam
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : [],
    [urlCategoriesParam]
  );

  const [provider, setProvider] = useState<AIProviderKey>('gemini');
  const [selectedModel, setSelectedModel] = useState<string>(urlModel || 'gemini-3.8-flash');
  const [selectedBookIds, setSelectedBookIds] = useState<string[]>(initialBookIdsFromUrl);
  const [selectedAuthorIds, setSelectedAuthorIds] = useState<string[]>([]);
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>(
    initialCategoryIdsFromUrl
  );
  const [scopeSheetOpen, setScopeSheetOpen] = useState(false);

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
  const [categories, setCategories] = useState<ScopeCategoryItem[]>([]);
  const [catalogLoaded, setCatalogLoaded] = useState(false);

  // Left Slide-Over Drawer (Recent Chats ONLY)
  const [drawerOpen, setDrawerOpen] = useState(urlDrawer === 'recents');

  // Desktop: the app header's left corner, where the topic's name is shown
  const [headerSlot, setHeaderSlot] = useState<HTMLElement | null>(null);
  useEffect(() => setHeaderSlot(document.getElementById('app-header-title')), []);

  // Desktop: the recent chats panel on the right can be put away
  const [recentsShown, setRecentsShown] = useState(true);
  useEffect(() => {
    try {
      if (localStorage.getItem('funun_recents_panel') === 'hidden') setRecentsShown(false);
    } catch {
      // Storage may be blocked: the panel just stays open
    }
  }, []);
  const toggleRecents = () => {
    setRecentsShown(!recentsShown);
    try {
      localStorage.setItem('funun_recents_panel', recentsShown ? 'hidden' : 'shown');
    } catch {
      // Ignore storage errors
    }
  };

  // Input Bar Custom Modal (AI Model Picker)
  const [openInputModal, setOpenInputModal] = useState<'model' | null>(null);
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
  const [loadingStatus, setLoadingStatus] = useState<LoadingStatus | null>(null);
  const [loadingConv, setLoadingConv] = useState(false);
  const convCacheRef = useRef<Map<string, { conversation: Record<string, unknown> | null; messages: ChatMessageItem[] }>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const promptRef = useRef<HTMLTextAreaElement>(null);
  // Nothing asked yet: a short welcome with example questions fills the page
  const isEmptyChat =
    !aiClosed && !loading && !error && messages.length === 0 && !activeConversationId && !urlConversationId && !urlQuery;
  const [bookSelectionWarning, setBookSelectionWarning] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [feedbackByMsgId, setFeedbackByMsgId] = useState<Record<string, 'up' | 'down'>>({});
  const [feedbackModalMsgId, setFeedbackModalMsgId] = useState<string | null>(null);
  const [feedbackSubmitting, setFeedbackSubmitting] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackNoticeMsgId, setFeedbackNoticeMsgId] = useState<string | null>(null);
  const [activeCitationModal, setActiveCitationModal] = useState<ActiveCitationModalState | null>(
    null
  );

  const autoRanQueryRef = useRef<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  // Id of a just-sent question that should be scrolled to the top of the screen
  const scrollToMsgRef = useRef<string | null>(null);
  // True once the user sent a question in this chat view (then we never jump to the page end)
  const sentInViewRef = useRef(false);
  const messagesRef = useRef<ChatMessageItem[]>([]);
  // Extra room below the chat only after a FOLLOW-UP question was sent (so it can sit at the top)
  const [topSpacer, setTopSpacer] = useState(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const chatMenuRef = useRef<HTMLDivElement | null>(null);

  const [chatMenuOpen, setChatMenuOpen] = useState(false);
  const [pinnedIds, setPinnedIds] = useState<string[]>([]);
  const [renameModalOpen, setRenameModalOpen] = useState(false);
  const [renameTitle, setRenameTitle] = useState('');
  const [renaming, setRenaming] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem('funun_pinned_chats');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setPinnedIds(parsed.filter((x) => typeof x === 'string'));
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (chatMenuRef.current && !chatMenuRef.current.contains(e.target as Node)) {
        setChatMenuOpen(false);
      }
    }
    if (chatMenuOpen) {
      document.addEventListener('mousedown', handleOutside);
      return () => document.removeEventListener('mousedown', handleOutside);
    }
  }, [chatMenuOpen]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) || null,
    [conversations, activeConversationId]
  );

  const activeTopicTitle =
    activeConversation?.title ||
    prompt.trim() ||
    (pick(locale, 'New Chat', 'പുതിയ ചാറ്റ്', 'محادثة جديدة'));

  const isCurrentPinned = Boolean(activeConversationId && pinnedIds.includes(activeConversationId));

  const sortedConversations = useMemo(() => {
    if (pinnedIds.length === 0) return conversations;
    const pinnedSet = new Set(pinnedIds);
    return [
      ...conversations.filter((c) => pinnedSet.has(c.id)),
      ...conversations.filter((c) => !pinnedSet.has(c.id)),
    ];
  }, [conversations, pinnedIds]);

  const handleTogglePin = () => {
    if (!activeConversationId) return;
    setPinnedIds((prev) => {
      const next = prev.includes(activeConversationId)
        ? prev.filter((id) => id !== activeConversationId)
        : [activeConversationId, ...prev];
      try {
        localStorage.setItem('funun_pinned_chats', JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
    setChatMenuOpen(false);
  };

  const handleShareActiveChat = async () => {
    setChatMenuOpen(false);
    const shareText = messages
      .map((m) => `${m.role === 'user' ? 'Q' : 'A'}: ${m.content}`)
      .join('\n\n');
    const url = typeof window !== 'undefined' ? window.location.href : '';
    try {
      if (navigator.share) {
        await navigator.share({ title: activeTopicTitle, text: shareText.slice(0, 1000), url });
        return;
      }
      await navigator.clipboard.writeText(shareText ? `${activeTopicTitle}\n\n${shareText}` : url);
    } catch {
      // Ignore share cancel
    }
  };

  const handleOpenRenameModal = () => {
    if (!activeConversationId) return;
    setRenameTitle(activeConversation?.title || '');
    setChatMenuOpen(false);
    setRenameModalOpen(true);
  };

  const handleConfirmRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConversationId || !renameTitle.trim() || renaming) return;
    setRenaming(true);
    try {
      const res = await fetch(`/api/v1/research/conversations/${encodeURIComponent(activeConversationId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: renameTitle.trim() }),
      });
      if (res.ok) {
        const data = await res.json();
        const nextTitle = data?.conversation?.title || renameTitle.trim();
        setConversations((prev) =>
          prev.map((c) => (c.id === activeConversationId ? { ...c, title: nextTitle } : c))
        );
        setRenameModalOpen(false);
      }
    } finally {
      setRenaming(false);
    }
  };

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
        if (Array.isArray(data.categories)) setCategories(data.categories);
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

  const activeFilterCount =
    selectedBookIds.length + selectedAuthorIds.length + selectedCategoryIds.length;

  const filteredBooks = useMemo(() => {
    const q = bookSearch.trim().toLowerCase();
    if (!q) return books;
    return books.filter((b) =>
      matchesBookSearchQuery(q, { titleAr: b.title_ar, titleEn: b.title_en })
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
    if (newSessionRequestedRef.current) return;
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
      sentInViewRef.current = false;
      setTopSpacer(false);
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

      const cached = convCacheRef.current.get(convId);
      setLoadingConv(!cached);
      try {
        let data: { conversation?: Record<string, unknown> | null; messages?: ChatMessageItem[] };
        if (cached) {
          data = cached;
        } else {
          const res = await fetch(`/api/v1/research/conversations/${encodeURIComponent(convId)}`);
          data = await res.json();
          if (!res.ok) throw new Error((data as { error?: string }).error || 'Failed to load conversation.');
          convCacheRef.current.set(convId, {
            conversation: data.conversation ?? null,
            messages: Array.isArray(data.messages) ? data.messages : [],
          });
        }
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

  // The server keeps writing and saves the answer even if the user left the page or switched app.
  // This picks the saved answer up from the database when the user comes back.
  const lastConvIdRef = useRef<string | null>(null);
  const lastAskedDeepRef = useRef(false);
  const recoverTokenRef = useRef(0);
  const recoverPendingAnswer = useCallback(async (convId: string, deep = false) => {
    const token = ++recoverTokenRef.current;
    setLoading(true);
    setLoadingStatus({ stage: 'writing', sources: 0, books: 0 });
    setError(null);
    // A deep answer may take a few minutes
    for (let i = 0; i < (deep ? 95 : 26); i++) {
      if (recoverTokenRef.current !== token) return; // a newer question or recovery took over
      try {
        const res = await fetch(`/api/v1/research/conversations/${encodeURIComponent(convId)}`, {
          cache: 'no-store',
        });
        const data = (await res.json()) as { messages?: ChatMessageItem[] };
        const list = Array.isArray(data.messages) ? data.messages : [];
        if (res.ok && list.length > 0 && list[list.length - 1].role === 'assistant') {
          if (recoverTokenRef.current !== token) return;
          convCacheRef.current.delete(convId);
          setMessages(list);
          setLoading(false);
          return;
        }
      } catch {
        // offline for a moment: keep trying
      }
      await new Promise((r) => setTimeout(r, 3000));
    }
    if (recoverTokenRef.current === token) {
      setLoading(false);
      setError('Response was interrupted before completion. Please tap Retry.');
    }
  }, []);

  const sendQuestion = useCallback(
    async (
      rawQuestion: string,
      overrideConvId?: string | null,
      retryOpts?: { userMsgId: string; replaceMessageId?: string }
    ) => {
      const trimmed = rawQuestion.trim();
      if (trimmed.length < 2 || loading) return;

      setBookSelectionWarning(false);
      recoverTokenRef.current++; // cancel any earlier recovery

      const convIdToUse = overrideConvId !== undefined ? overrideConvId : activeConversationId;
      const optimisticId = `temp-user-${Date.now()}`;
      {
        const before = messagesRef.current;
        const isFollowUp = retryOpts
          ? before.findIndex((m) => m.id === retryOpts.userMsgId) > 0
          : before.length > 0;
        setTopSpacer(isFollowUp);
        // The first question already starts at the top, only follow-ups are scrolled up
        scrollToMsgRef.current = isFollowUp ? (retryOpts ? retryOpts.userMsgId : optimisticId) : null;
      }
      sentInViewRef.current = true;
      if (retryOpts) {
        // Retry: keep the existing question bubble, drop only the old answer that is being redone
        if (retryOpts.replaceMessageId) {
          setMessages((prev) => prev.filter((m) => m.id !== retryOpts.replaceMessageId));
        }
      } else {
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
      }
      if (convIdToUse) convCacheRef.current.delete(convIdToUse);
      setPrompt('');
      setLoading(true);
      setLoadingStatus({ stage: 'analyzing' });
      setError(null);

      const resolvedScope =
        effectiveBookIds.length > 0
          ? 'selected_books'
          : selectedCategoryIds.length > 0
            ? 'category'
            : 'all';
      const controller = new AbortController();
      abortControllerRef.current = controller;
      const deepAsked = deepFromUrlRef.current ?? deepAnswer;
      lastAskedDeepRef.current = deepAsked;

      try {
        for (let attempt = 1; attempt <= 2; attempt++) {
        const res = await fetch('/api/v1/research/chat', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'text/event-stream',
          },
          signal: controller.signal,
          body: JSON.stringify({
            question: trimmed,
            retry: Boolean(retryOpts) || attempt > 1,
            replaceMessageId: retryOpts?.replaceMessageId,
            conversationId: convIdToUse,
            provider,
            model: selectedModel,
            responseLength,
            scope: resolvedScope,
            categoryIds: selectedCategoryIds,
            bookIds: effectiveBookIds,
            stream: true,
            deep: deepAsked,
          }),
        });

        const contentType = res.headers.get('content-type') || '';
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          const errMsg = errData.error || 'AI research request failed.';
          if (attempt === 1 && (res.status >= 500 || /busy|high demand|unavailable/i.test(errMsg))) {
            continue;
          }
          throw new Error(errMsg);
        }

        if (contentType.includes('text/event-stream') && res.body) {
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';
          const streamingId = `stream-${Date.now()}`;
          let streamCitations: ScholarlyCitation[] = [];
          let streamSearchTerms: string | undefined;
          let streamDoneReceived = false;
          let streamHasText = false;

          const handleEvent = (eventName: string, payload: Record<string, unknown>) => {
            if (eventName === 'meta') {
              const newConvId = payload.conversationId as string;
              lastConvIdRef.current = newConvId;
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
            } else if (eventName === 'status') {
              const stage = payload.stage as string;
              // Known before the answer starts, so that a long one can be fetched after leaving the app
              if (typeof payload.conversationId === 'string') lastConvIdRef.current = payload.conversationId;
              if (stage === 'analyzing' || stage === 'retrieving' || stage === 'reading' || stage === 'writing' || stage === 'checking' || stage === 'retrying') {
                setLoadingStatus({
                  stage,
                  sources: typeof payload.sources === 'number' ? payload.sources : undefined,
                  books: typeof payload.books === 'number' ? payload.books : undefined,
                });
              }
            } else if (eventName === 'chunk') {
              const delta = String(payload.delta || '');
              if (!delta) return;
              streamHasText = true;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === streamingId ? { ...m, content: `${m.content}${delta}` } : m
                )
              );
            } else if (eventName === 'done') {
              streamDoneReceived = true;
              const finalMsg = payload.assistantMessage as ChatMessageItem;
              setLoading(false);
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
          if (buffer.trim()) {
            const lines = buffer.split('\n');
            let ev = 'message';
            let dataStr = '';
            for (const line of lines) {
              if (line.startsWith('event:')) ev = line.slice(6).trim();
              else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
            }
            if (dataStr) {
              try {
                const parsed = JSON.parse(dataStr) as Record<string, unknown>;
                handleEvent(ev, parsed);
              } catch {
                // Ignore incomplete trailing JSON
              }
            }
          }
          // A deep answer is not asked for twice: the server is still working on the first
          if (!streamDoneReceived && !streamHasText && attempt === 1 && !deepAsked) {
            setMessages((prev) => prev.filter((m) => m.id !== streamingId));
            continue;
          }
          if (!streamDoneReceived) {
            const convForRecovery = lastConvIdRef.current;
            if (convForRecovery) {
              // The server is still finishing and saving the answer: fetch it instead of failing
              setTimeout(() => void recoverPendingAnswer(convForRecovery, deepAsked), 0);
            } else {
              setError('Response was interrupted before completion. Please tap Retry.');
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
        return;
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return;
        }
        const raw = err instanceof Error ? err.message : 'AI request failed.';
        const convForRecovery = lastConvIdRef.current;
        if (convForRecovery && /network error|failed to fetch|load failed|networkerror|terminated|aborted/i.test(raw)) {
          setTimeout(() => void recoverPendingAnswer(convForRecovery, lastAskedDeepRef.current), 0);
          return;
        }
        setError(
          /network error|failed to fetch|load failed|networkerror/i.test(raw)
            ? pick(locale, 'The connection was interrupted. Tap Retry.', 'കണക്ഷൻ മുറിഞ്ഞു. "വീണ്ടും" അമർത്തുക.', 'انقطع الاتصال أثناء الإجابة. اضغط إعادة المحاولة.')
            : raw
        );
      } finally {
        void loadPlan();
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        setLoading(false);
      }
    },
    [activeConversationId, loading, provider, selectedModel, responseLength, effectiveBookIds, setTabRoute, locale, recoverPendingAnswer, deepAnswer, loadPlan]
  );

  useEffect(() => {
    // After "New Chat" the URL still holds the old ?id= until router.replace('/') finishes.
    // Re-loading it here (loadConversation changes identity when the chat is cleared) brought the old chat back.
    if (urlConversationId && !newSessionRequestedRef.current) {
      void loadConversation(urlConversationId);
    }
  }, [urlConversationId, loadConversation]);

  useEffect(() => {
    if (!aiClosed && urlQuery.trim().length >= 2 && !urlConversationId && autoRanQueryRef.current !== urlQuery) {
      autoRanQueryRef.current = urlQuery;
      const deep = searchParams.get('deep') === '1';
      setDeepAnswer(deep);
      deepFromUrlRef.current = deep;
      void sendQuestion(urlQuery, null).finally(() => {
        deepFromUrlRef.current = null;
      });
    }
  }, [aiClosed, urlQuery, urlConversationId, sendQuestion, searchParams]);

  useEffect(() => {
    if (!activeCitationModal) return;
    const t = setTimeout(() => {
      document
        .querySelector('[data-cit-hit="1"]')
        ?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 120);
    return () => clearTimeout(t);
  }, [activeCitationModal]);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    if (activeConversationId) lastConvIdRef.current = activeConversationId;
  }, [activeConversationId]);

  // Back on the page (or the app) while the last question has no answer yet: fetch the saved answer
  const loadingNowRef = useRef(false);
  const errorNowRef = useRef<string | null>(null);
  useEffect(() => {
    loadingNowRef.current = loading;
  }, [loading]);
  useEffect(() => {
    errorNowRef.current = error;
  }, [error]);
  useEffect(() => {
    const checkPending = () => {
      if (document.visibilityState !== 'visible' || loadingNowRef.current || errorNowRef.current) return;
      const list = messagesRef.current;
      const convId = lastConvIdRef.current;
      if (convId && list.length > 0 && list[list.length - 1].role === 'user') {
        void recoverPendingAnswer(convId, lastAskedDeepRef.current);
      }
    };
    checkPending();
    document.addEventListener('visibilitychange', checkPending);
    return () => document.removeEventListener('visibilitychange', checkPending);
  }, [recoverPendingAnswer]);

  useEffect(() => {
    // A new question goes to the TOP of the screen (earlier chat scrolls up); the answer then fills
    // in below it without the page jumping. Reopened chats still open at the end.
    const targetId = scrollToMsgRef.current;
    if (targetId) {
      const el = document.querySelector(`[data-msg-id="${targetId}"]`);
      if (el) {
        scrollToMsgRef.current = null;
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      return;
    }
    if (!loading && !sentInViewRef.current) chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages, loading]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendQuestion(prompt);
  };

  const handleNewSession = () => {
    newSessionRequestedRef.current = true;
    sentInViewRef.current = false;
    setTopSpacer(false);
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setLoading(false);
    setActiveConversationId(null);
    setMessages([]);
    setError(null);
    setPrompt('');
    setSelectedBookIds([]);
    setSelectedAuthorIds([]);
    setSelectedCategoryIds([]);
    setDrawerOpen(false);
    setSavedResearch(null);
    setSearchState(null);
    if (typeof window !== 'undefined') {
      setTabRoute('search', '/');
      window.dispatchEvent(new Event('funun:reset-search'));
      router.replace('/');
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

  const handleShare = async (id: string, text: string) => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ text });
        haptic('success');
        return;
      } catch {
        // User cancelled or share unsupported; fall back to copy
      }
    }
    await handleCopy(id, text);
  };

  const handleRetry = (assistantIndex: number) => {
    if (loading) return;
    for (let i = assistantIndex - 1; i >= 0; i--) {
      if (messages[i]?.role === 'user' && messages[i].content.trim()) {
        haptic('medium');
        const oldId = messages[assistantIndex]?.id;
        void sendQuestion(messages[i].content, undefined, {
          userMsgId: messages[i].id,
          replaceMessageId: oldId && !oldId.startsWith('stream-') && !oldId.startsWith('temp-') ? oldId : undefined,
        });
        return;
      }
    }
  };

  const handleRetryLastQuestion = () => {
    if (loading) return;
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i]?.role === 'user' && messages[i].content.trim()) {
        haptic('medium');
        void sendQuestion(messages[i].content, undefined, { userMsgId: messages[i].id });
        return;
      }
    }
  };

  const clearLocalFeedback = (id: string) =>
    setFeedbackByMsgId((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });

  const sendFeedback = async (
    messageId: string,
    rating: 'up' | 'down',
    reason?: FeedbackReason,
    comment?: string
  ): Promise<string | null> => {
    try {
      const res = await fetch('/api/v1/feedback/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messageId, rating, reason, comment }),
      });
      if (res.ok) return null;
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      return data.error || `HTTP ${res.status}`;
    } catch {
      return pick(locale, 'Could not reach the server.', 'സെർവറുമായി ബന്ധപ്പെടാനായില്ല.', 'تعذّر الاتصال بالخادم.');
    }
  };

  const showFeedbackNotice = (id: string) => {
    setFeedbackNoticeMsgId(id);
    setTimeout(() => setFeedbackNoticeMsgId((cur) => (cur === id ? null : cur)), 4000);
  };

  const toggleFeedback = (id: string, vote: 'up' | 'down') => {
    haptic('selection');

    // The error placeholder has no saved answer to attach feedback to: UI-only state.
    if (id === 'error-response') {
      setFeedbackByMsgId((prev) => {
        if (prev[id] === vote) {
          const next = { ...prev };
          delete next[id];
          return next;
        }
        return { ...prev, [id]: vote };
      });
      return;
    }

    // Tapping the active vote again retracts the saved feedback.
    if (feedbackByMsgId[id] === vote) {
      clearLocalFeedback(id);
      void fetch('/api/v1/feedback/ai', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messageId: id }),
      }).catch(() => undefined);
      return;
    }

    if (vote === 'down') {
      // Thumbs down is saved after the user picks a reason.
      setFeedbackError(null);
      setFeedbackModalMsgId(id);
      return;
    }

    const previous = feedbackByMsgId[id];
    setFeedbackByMsgId((prev) => ({ ...prev, [id]: 'up' }));
    void sendFeedback(id, 'up').then((err) => {
      if (!err) {
        showFeedbackNotice(id);
      } else {
        setFeedbackError(err);
        setTimeout(() => setFeedbackError(null), 5000);
        setFeedbackByMsgId((prev) => {
          const next = { ...prev };
          if (previous) next[id] = previous;
          else delete next[id];
          return next;
        });
      }
    });
  };

  const handleSubmitDownFeedback = async (reason: FeedbackReason, comment: string) => {
    const id = feedbackModalMsgId;
    if (!id) return;
    setFeedbackSubmitting(true);
    setFeedbackError(null);
    const err = await sendFeedback(id, 'down', reason, comment);
    setFeedbackSubmitting(false);
    if (err) {
      setFeedbackError(err);
      return;
    }
    setFeedbackByMsgId((prev) => ({ ...prev, [id]: 'down' }));
    setFeedbackModalMsgId(null);
    showFeedbackNotice(id);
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
    <div className="m-chat min-h-[calc(100dvh-7.5rem)] md:min-h-0 md:h-[calc(100dvh-4rem-env(safe-area-inset-top))] lg:h-[calc(100dvh-4rem)] bg-[#FFFDF7] text-[#171717] flex flex-col lg:flex-row md:overflow-hidden">
      {/* Fixed-Height Recent Chats Modal (Matches Search Scope Filter Modal) */}
      <RecentChatsModal
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        conversations={sortedConversations}
        pinnedIds={pinnedIds}
        activeConversationId={activeConversationId}
        onSelectConversation={(id) => void loadConversation(id)}
        onNewChat={handleNewSession}
        locale={locale}
      />

      {/* Main Clean Light-Theme Q&A Column (Scrollable independently on desktop) */}
      <div className="flex-1 min-w-0 flex flex-col md:h-full md:overflow-hidden">
        {/* Desktop: the topic's name alone, in the left corner of the app header */}
        {headerSlot &&
          createPortal(
            <div className="flex items-center gap-1.5 min-w-0">
              {isCurrentPinned && <Pin className="w-4 h-4 shrink-0" />}
              <h1 dir="auto" className="text-base font-semibold truncate font-arabic" title={activeTopicTitle}>
                {activeTopicTitle}
              </h1>
              {activeConversationId && (
                <button
                  type="button"
                  onClick={handleOpenRenameModal}
                  aria-label={pick(locale, 'Rename', 'പേര് മാറ്റുക', 'إعادة تسمية')}
                  title={pick(locale, 'Rename', 'പേര് മാറ്റുക', 'إعادة تسمية')}
                  className="w-8 h-8 rounded-lg hover:bg-black/10 flex items-center justify-center transition-colors shrink-0"
                >
                  <Pencil className="w-4 h-4" />
                </button>
              )}
            </div>,
            headerSlot
          )}
        {/* Phone and tablet sub-header: New Chat, the topic, 3-dot menu */}
        <div className="m-chat-bar lg:hidden sticky top-[calc(3.5rem+env(safe-area-inset-top))] sm:top-[calc(4rem+env(safe-area-inset-top))] md:static md:z-auto z-20 bg-[#FFFDF7]/95 backdrop-blur-md border-b border-[#E8DFC8] px-3 sm:px-6 py-2 shrink-0 print:hidden">
          <div className="max-w-5xl xl:max-w-6xl mx-auto flex items-center justify-between gap-2">
            {/* Left: New Chat */}
            <button
              type="button"
              data-haptic="medium"
              onClick={handleNewSession}
              aria-label={pick(locale, 'New Chat', 'പുതിയ ചാറ്റ്', 'محادثة جديدة')}
              title={pick(locale, 'New Chat', 'പുതിയ ചാറ്റ്', 'محادثة جديدة')}
              className="w-9 h-9 rounded-xl border border-[#E8DFC8] bg-white hover:border-[#C49A3A] text-[#A77D24] flex items-center justify-center transition-colors shrink-0"
            >
              <SquarePen className="w-4 h-4" />
            </button>

            {/* Center: Current Topic Name + New Chat Button right beside it */}
            <div className="flex items-center justify-center gap-1.5 min-w-0 flex-1 px-1">
              {isCurrentPinned && (
                <Pin className="w-3.5 h-3.5 text-[#C49A3A] shrink-0" />
              )}
              <h1
                dir="auto"
                className="text-xs sm:text-sm font-semibold text-[#171717] truncate font-arabic max-w-[180px] sm:max-w-md"
                title={activeTopicTitle}
              >
                {activeTopicTitle}
              </h1>
              <button
                type="button"
                data-haptic="selection"
                onClick={handleOpenRenameModal}
                disabled={!activeConversationId}
                aria-label={pick(locale, 'Rename', 'പേര് മാറ്റുക', 'إعادة تسمية')}
                title={pick(locale, 'Rename', 'പേര് മാറ്റുക', 'إعادة تسمية')}
                className="w-7 h-7 rounded-lg hover:bg-[#C49A3A]/15 text-[#A77D24] flex items-center justify-center transition-colors shrink-0 disabled:opacity-40 disabled:hover:bg-transparent"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Right: the 3-dot action menu */}
            <div className="relative shrink-0" ref={chatMenuRef}>
              <button
                type="button"
                data-haptic="selection"
                onClick={() => setChatMenuOpen((v) => !v)}
                aria-label={pick(locale, 'Chat options', 'ചാറ്റ് ഓപ്ഷനുകൾ', 'خيارات المحادثة')}
                className="w-9 h-9 rounded-xl border border-[#E8DFC8] bg-white hover:border-[#C49A3A] text-[#171717] flex items-center justify-center transition-colors"
              >
                <MoreHorizontal className="w-5 h-5" />
              </button>

              {chatMenuOpen && (
                <div className="absolute end-0 mt-2 w-52 rounded-2xl border border-[#E8DFC8] bg-[#FFFDF7] shadow-xl py-1.5 z-50 animate-gold-glass-in">
                  {/* Phones have no app header on the chat, so the theme switch is here */}
                  <button
                    type="button"
                    onClick={() => {
                      setChatMenuOpen(false);
                      toggleTheme();
                    }}
                    className="md:hidden w-full px-3.5 py-2 text-xs font-medium text-[#171717] hover:bg-[#C49A3A]/10 flex items-center gap-2.5 text-start transition-colors"
                  >
                    {theme === 'dark' ? <Sun className="w-3.5 h-3.5 text-[#C49A3A]" /> : <Moon className="w-3.5 h-3.5 text-[#C49A3A]" />}
                    <span>{theme === 'dark' ? pick(locale, 'Light mode', 'ലൈറ്റ് മോഡ്', 'الوضع الفاتح') : pick(locale, 'Dark mode', 'ഡാർക്ക് മോഡ്', 'الوضع الداكن')}</span>
                  </button>

                  <button
                    type="button"
                    disabled={!activeConversationId}
                    onClick={handleTogglePin}
                    className="w-full px-3.5 py-2 text-xs font-medium text-[#171717] hover:bg-[#C49A3A]/10 disabled:opacity-40 flex items-center gap-2.5 text-start transition-colors"
                  >
                    <Pin className="w-3.5 h-3.5 text-[#C49A3A]" />
                    <span>{isCurrentPinned
                        ? pick(locale, 'Unpin Chat', 'പിൻ മാറ്റുക', 'إلغاء التثبيت')
                        : pick(locale, 'Pin Chat', 'പിൻ ചെയ്യുക', 'تثبيت')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleShareActiveChat()}
                    className="w-full px-3.5 py-2 text-xs font-medium text-[#171717] hover:bg-[#C49A3A]/10 flex items-center gap-2.5 text-start transition-colors"
                  >
                    <Share2 className="w-3.5 h-3.5 text-[#C49A3A]" />
                    <span>{pick(locale, 'Share', 'ഷെയർ', 'مشاركة')}</span>
                  </button>

                  <button
                    type="button"
                    disabled={!activeConversationId}
                    onClick={handleOpenRenameModal}
                    className="w-full px-3.5 py-2 text-xs font-medium text-[#171717] hover:bg-[#C49A3A]/10 disabled:opacity-40 flex items-center gap-2.5 text-start transition-colors"
                  >
                    <Pencil className="w-3.5 h-3.5 text-[#C49A3A]" />
                    <span>{pick(locale, 'Rename', 'പേര് മാറ്റുക', 'إعادة تسمية')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setChatMenuOpen(false);
                      window.print();
                    }}
                    className="w-full px-3.5 py-2 text-xs font-medium text-[#171717] hover:bg-[#C49A3A]/10 flex items-center gap-2.5 text-start transition-colors"
                  >
                    <Printer className="w-3.5 h-3.5 text-[#C49A3A]" />
                    <span>{pick(locale, 'Print', 'പ്രിന്റ്', 'طباعة')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setChatMenuOpen(false);
                      router.push('/');
                    }}
                    className="w-full px-3.5 py-2 text-xs font-medium text-[#171717] hover:bg-[#C49A3A]/10 flex items-center gap-2.5 text-start transition-colors"
                  >
                    <Home className="w-3.5 h-3.5 text-[#C49A3A]" />
                    <span>{pick(locale, 'Add to Home', 'ഹോമിൽ ചേർക്കുക', 'إضافة إلى الرئيسية')}</span>
                  </button>

                  <div className="my-1 border-t border-[#E8DFC8]" />

                  <button
                    type="button"
                    disabled={!activeConversationId}
                    onClick={(e) => {
                      setChatMenuOpen(false);
                      if (activeConversationId) {
                        void handleDeleteConversation(activeConversationId, e);
                      }
                    }}
                    className="w-full px-3.5 py-2 text-xs font-semibold text-red-600 hover:bg-red-500/10 disabled:opacity-40 flex items-center gap-2.5 text-start transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5 text-red-600" />
                    <span>{pick(locale, 'Delete', 'ഡിലീറ്റ്', 'حذف')}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="flex-1 w-full md:overflow-y-auto">
          <div className="w-full max-w-5xl xl:max-w-6xl mx-auto px-4 sm:px-6 lg:px-10 pt-5 pb-52 md:pb-8 space-y-6">
        {activeProviderMeta && !activeProviderMeta.configured && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-50 px-4 py-3 text-xs text-[#171717] flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>
              <strong>{activeProviderMeta.label}</strong>{' '}
              {pick(locale, 'is not available right now.', 'ഇപ്പോൾ ലഭ്യമല്ല.', 'غير متاح الآن.')}
            </span>
          </div>
        )}

        {loadingConv ? (
          <div className="py-16 flex justify-center">
            <ThreeSquareDotsLoader />
          </div>
        ) : isEmptyChat ? (
          <div className="min-h-[calc(100dvh-24rem)] md:min-h-[calc(100dvh-20rem)] flex flex-col items-center justify-center text-center">
            <h2 className="text-2xl lg:text-3xl font-bold text-[#84611B] font-arabic">
              {pick(locale, 'What would you like to know?', 'എന്താണ് അറിയേണ്ടത്?', 'ماذا تريد أن تعرف؟')}
            </h2>
            <p className="mt-2 text-sm lg:text-base text-[#737373] font-arabic">
              {pick(
                locale,
                'Answers from the classical books, with their references',
                'കിതാബുകളിൽ നിന്നുള്ള ഉത്തരം, ഉദ്ധരണി സഹിതം',
                'إجابات من كتب التراث مع ذكر المصادر'
              )}
            </p>
            {/* A tap only fills the question box; nothing is sent or counted */}
            <div className="mt-6 w-full max-w-md flex flex-col gap-2.5">
              {EXAMPLE_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  dir="auto"
                  data-haptic="selection"
                  onClick={() => {
                    setPrompt(q);
                    promptRef.current?.focus();
                  }}
                  className="m-chat-example w-full rounded-xl border border-[#E8DFC8] bg-white hover:border-[#C49A3A] px-4 py-3 text-sm text-center text-[#171717] font-arabic leading-relaxed transition-colors"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {messages.map((msg, msgIdx) => {
              const isUser = msg.role === 'user';
              const citations = Array.isArray(msg.citations) ? msg.citations : [];
              const isArabicMsg = isPredominantlyArabic(msg.content);
              // Answers saved before the server did this may still have [١١]
              const content = isUser ? msg.content : latinRefs(msg.content);
              const quoteMap = isUser ? null : extractQuotesByRef(content);
              const isBackupModel =
                !isUser && (msg.provider === 'groq' || (!!msg.model && !/^(gemini|claude)/i.test(msg.model)));
              const openCitation = (refNum: number, cit: CitationItem) =>
                setActiveCitationModal({
                  refNumber: refNum,
                  citation: cit,
                  quotes: quoteMap?.get(refNum) || [],
                });

              if (isUser) {
                return (
                  <div key={msg.id} data-msg-id={msg.id} className="flex justify-end scroll-mt-24">
                    <div
                      dir={isArabicMsg ? 'rtl' : 'ltr'}
                      className={`ch-q max-w-[84%] rounded-[19px] rounded-ee-md bg-[linear-gradient(120deg,#7A5C19,#A07C2A)] text-white px-[17px] py-[9px] text-base font-arabic leading-[1.7] ${
                        isArabicMsg ? 'text-right' : 'text-left'
                      }`}
                    >
                      {msg.content}
                    </div>
                  </div>
                );
              }

              if (!msg.content.trim()) return null;

              return (
                <div key={msg.id} className="space-y-3">
                  {/* Direct Scholarly Answer: Strict RTL Right-Aligned for Arabic, Strict LTR Left-Aligned for Malayalam/English */}
                  {isNotFoundNote(content) ? (
                    <div dir={isArabicMsg ? 'rtl' : 'ltr'} className="flex items-center gap-3 rounded-[18px] bg-[#F4F5F3] px-4 py-3 text-[15.5px] leading-[1.7] text-[#211C10] font-arabic">
                      <Info className="h-5 w-5 shrink-0 text-[#8C6B1F]" />
                      <span>{content.trim()}</span>
                    </div>
                  ) : (
                  <div
                    dir={isArabicMsg ? 'rtl' : 'ltr'}
                    className={`ch-an text-[16.5px] leading-loose text-[#211C10] space-y-2 font-arabic ${
                      isArabicMsg ? 'text-right' : 'text-left'
                    }`}
                  >
                    {renderFormattedParagraphs(content, citations, isArabicMsg, openCitation)}
                  </div>
                  )}

                  {/* Collapsible References: one numbered row per cited book + volume */}
                  {!(loading && msg.id.startsWith('stream-')) && (
                    <ReferencesPanel
                      refs={getCitedRefNumbers(content, citations.length)}
                      citations={citations}
                      locale={locale}
                      onOpen={openCitation}
                      showAllRead={isAdmin}
                      cost={isAdmin ? msg.cost : undefined}
                      modelLabel={
                        isAdmin && msg.model
                          ? `${msg.model}${isBackupModel ? ' (Groq backup)' : ''}`
                          : undefined
                      }
                    />
                  )}

                  {/* Everyone: a short note when the backup model answered (less accurate than Gemini) */}
                  {isBackupModel && !(loading && msg.id.startsWith('stream-')) && (
                    <p
                      dir={locale === 'ar' ? 'rtl' : 'ltr'}
                      className="text-[11px] leading-relaxed text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2"
                    >
                      {pick(locale, 'Because the main AI is busy, a backup model answered, so accuracy may be lower. Tap Retry in a little while for a better answer.', 'പ്രധാന AI തിരക്കിലായതിനാൽ മറ്റൊരു മോഡലാണ് ഉത്തരം തന്നത്; കൃത്യത കുറയാം. അൽപം കഴിഞ്ഞ് "വീണ്ടും" അമർത്തിയാൽ കൂടുതൽ നല്ല ഉത്തരം കിട്ടും.', 'بسبب الازدحام أجاب نموذج بديل، وقد تكون الدقة أقل. أعد المحاولة بعد قليل للحصول على جواب أفضل.')}
                    </p>
                  )}

                  {/* Compact Left-Aligned Action Bar (shown once reply finishes streaming) */}
                  {!(loading && msg.id.startsWith('stream-')) && (
                    <div dir="ltr" className="flex items-center justify-start gap-1 pt-0.5">
                      <button
                        type="button"
                        data-haptic="selection"
                        onClick={() => toggleFeedback(msg.id, 'up')}
                        title={pick(locale, 'Helpful', 'ഉപകാരപ്പെട്ടു', 'مفيد')}
                        aria-label={pick(locale, 'Thumbs up', 'ഉപകാരപ്പെട്ടു', 'مفيد')}
                        className={`grid h-[34px] w-9 place-items-center rounded-[11px] transition-colors ${
                          feedbackByMsgId[msg.id] === 'up'
                            ? 'text-emerald-600 bg-emerald-50'
                            : 'text-[#737373] hover:text-[#171717] hover:bg-[#F5F1E6]'
                        }`}
                      >
                        <ThumbsUp className="w-[18px] h-[18px]" />
                      </button>

                      <button
                        type="button"
                        data-haptic="selection"
                        onClick={() => toggleFeedback(msg.id, 'down')}
                        title={pick(locale, 'Not helpful', 'ഉപകാരപ്പെട്ടില്ല', 'غير مفيد')}
                        aria-label={pick(locale, 'Thumbs down', 'ഉപകാരപ്പെട്ടില്ല', 'غير مفيد')}
                        className={`grid h-[34px] w-9 place-items-center rounded-[11px] transition-colors ${
                          feedbackByMsgId[msg.id] === 'down'
                            ? 'text-red-600 bg-red-50'
                            : 'text-[#737373] hover:text-[#171717] hover:bg-[#F5F1E6]'
                        }`}
                      >
                        <ThumbsDown className="w-[18px] h-[18px]" />
                      </button>

                      <button
                        type="button"
                        data-haptic="success"
                        onClick={() => handleCopy(msg.id, msg.content)}
                        title={pick(locale, 'Copy', 'കോപ്പി', 'نسخ')}
                        aria-label={pick(locale, 'Copy', 'കോപ്പി', 'نسخ')}
                        className="grid h-[34px] w-9 place-items-center rounded-[11px] text-[#737373] hover:text-[#171717] hover:bg-[#F5F1E6] transition-colors"
                      >
                        {copiedId === msg.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-[18px] h-[18px]" />
                        )}
                      </button>

                      <button
                        type="button"
                        data-haptic="light"
                        onClick={() => void handleShare(msg.id, msg.content)}
                        title={pick(locale, 'Share', 'ഷെയർ', 'مشاركة')}
                        aria-label={pick(locale, 'Share', 'ഷെയർ', 'مشاركة')}
                        className="grid h-[34px] w-9 place-items-center rounded-[11px] text-[#737373] hover:text-[#171717] hover:bg-[#F5F1E6] transition-colors"
                      >
                        <Share2 className="w-[18px] h-[18px]" />
                      </button>

                      <button
                        type="button"
                        data-haptic="medium"
                        onClick={() => handleRetry(msgIdx)}
                        disabled={loading}
                        title={pick(locale, 'Retry', 'വീണ്ടും', 'إعادة المحاولة')}
                        aria-label={pick(locale, 'Retry', 'വീണ്ടും', 'إعادة المحاولة')}
                        className="grid h-[34px] w-9 place-items-center rounded-[11px] text-[#737373] hover:text-[#171717] hover:bg-[#F5F1E6] transition-colors disabled:opacity-40"
                      >
                        <RotateCcw className="w-[18px] h-[18px]" />
                      </button>
                    </div>
                  )}

                  {feedbackError && !feedbackModalMsgId && feedbackByMsgId[msg.id] !== 'down' && msgIdx === messages.length - 1 && (
                    <p role="alert" className="text-[11px] font-semibold text-red-600">
                      {feedbackError}
                    </p>
                  )}

                  {feedbackNoticeMsgId === msg.id && (
                    <p
                      dir={locale === 'ar' ? 'rtl' : 'ltr'}
                      className="text-[11px] text-[#737373] leading-relaxed"
                    >
                      {FEEDBACK_NOTICE[locale]}
                    </p>
                  )}
                </div>
              );
            })}

            {/* 3 Theme-Colored Square Dots Loading Animation (hidden once text starts streaming) */}
            {loading &&
              !messages.some((m) => m.id.startsWith('stream-') && m.content.trim().length > 0) && (
                <div className="flex items-start gap-3" role="status" aria-live="polite">
                  <span aria-hidden className="ch-mark grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[linear-gradient(145deg,#E3C46F,#8A6A22)] font-[family-name:var(--font-ruqaa)] text-[21px] font-bold leading-none text-white">
                    ف
                  </span>
                  <div className="min-w-0 flex-1 pt-1.5">
                    <p dir={locale === 'ar' ? 'rtl' : 'ltr'} className="text-sm font-semibold text-[#6F6B60]">
                      {loadingLabel(loadingStatus, locale)}
                    </p>
                    <span aria-hidden className="ch-bar mt-3 block h-2.5 rounded-md" />
                    <span aria-hidden className="ch-bar mt-3 block h-2.5 w-[86%] rounded-md" />
                    <span aria-hidden className="ch-bar mt-3 block h-2.5 w-[58%] rounded-md" />
                  </div>
                </div>
              )}

            {error && (
              <div className="space-y-2">
                <div className="rounded-xl border border-red-500/30 bg-red-50 px-4 py-3 text-xs text-red-700 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{translateMessage(error, locale)}</span>
                </div>
                {!loading && (
                  <div dir="ltr" className="flex items-center justify-start gap-1 pt-0.5">
                    <button
                      type="button"
                      data-haptic="selection"
                      onClick={() => toggleFeedback('error-response', 'up')}
                      title={pick(locale, 'Helpful', 'ഉപകാരപ്പെട്ടു', 'مفيد')}
                      aria-label={pick(locale, 'Thumbs up', 'ഉപകാരപ്പെട്ടു', 'مفيد')}
                      className={`grid h-[34px] w-9 place-items-center rounded-[11px] transition-colors ${
                        feedbackByMsgId['error-response'] === 'up'
                          ? 'text-emerald-600 bg-emerald-50'
                          : 'text-[#737373] hover:text-[#171717] hover:bg-[#F5F1E6]'
                      }`}
                    >
                      <ThumbsUp className="w-[18px] h-[18px]" />
                    </button>

                    <button
                      type="button"
                      data-haptic="selection"
                      onClick={() => toggleFeedback('error-response', 'down')}
                      title={pick(locale, 'Not helpful', 'ഉപകാരപ്പെട്ടില്ല', 'غير مفيد')}
                      aria-label={pick(locale, 'Thumbs down', 'ഉപകാരപ്പെട്ടില്ല', 'غير مفيد')}
                      className={`grid h-[34px] w-9 place-items-center rounded-[11px] transition-colors ${
                        feedbackByMsgId['error-response'] === 'down'
                          ? 'text-red-600 bg-red-50'
                          : 'text-[#737373] hover:text-[#171717] hover:bg-[#F5F1E6]'
                      }`}
                    >
                      <ThumbsDown className="w-[18px] h-[18px]" />
                    </button>

                    <button
                      type="button"
                      data-haptic="success"
                      onClick={() => handleCopy('error-response', translateMessage(error, locale))}
                      title={pick(locale, 'Copy', 'കോപ്പി', 'نسخ')}
                      aria-label={pick(locale, 'Copy', 'കോപ്പി', 'نسخ')}
                      className="grid h-[34px] w-9 place-items-center rounded-[11px] text-[#737373] hover:text-[#171717] hover:bg-[#F5F1E6] transition-colors"
                    >
                      {copiedId === 'error-response' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-[18px] h-[18px]" />
                      )}
                    </button>

                    <button
                      type="button"
                      data-haptic="light"
                      onClick={() => void handleShare('error-response', translateMessage(error, locale))}
                      title={pick(locale, 'Share', 'ഷെയർ', 'مشاركة')}
                      aria-label={pick(locale, 'Share', 'ഷെയർ', 'مشاركة')}
                      className="grid h-[34px] w-9 place-items-center rounded-[11px] text-[#737373] hover:text-[#171717] hover:bg-[#F5F1E6] transition-colors"
                    >
                      <Share2 className="w-[18px] h-[18px]" />
                    </button>

                    <button
                      type="button"
                      data-haptic="medium"
                      onClick={handleRetryLastQuestion}
                      disabled={loading}
                      title={pick(locale, 'Retry', 'വീണ്ടും', 'إعادة المحاولة')}
                      aria-label={pick(locale, 'Retry', 'വീണ്ടും', 'إعادة المحاولة')}
                      className="grid h-[34px] w-9 place-items-center rounded-[11px] text-[#737373] hover:text-[#171717] hover:bg-[#F5F1E6] transition-colors disabled:opacity-40"
                    >
                      <RotateCcw className="w-[18px] h-[18px]" />
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Room below the last answer so a new question can sit at the very top */}
            {topSpacer && <div aria-hidden className="min-h-[40vh]" />}
            <div ref={chatEndRef} />
          </div>
        )}
          </div>
        </div>

        {/* Bottom-Docked Unified AI Search Input (Fixed on Mobile with breathing gap above Bottom Nav, Docked on Desktop) */}
        <div className="fixed bottom-[74px] inset-x-0 z-30 bg-gradient-to-t from-[#FFFDF7] via-[#FFFDF7]/95 to-transparent pt-4 pb-2 px-4 sm:px-6 md:static md:inset-auto md:z-auto md:bg-none md:bg-[#FFFDF7] md:border-t md:border-[#E8DFC8]/70 md:pt-3 md:pb-[max(1rem,env(safe-area-inset-bottom))] lg:px-8 shrink-0">
        {aiClosed ? <AiClosedNotice /> : (
        <form
          onSubmit={handleSubmit}
          className="app-ask max-w-5xl xl:max-w-6xl mx-auto rounded-2xl border border-[#A77D24]/30 bg-white px-3.5 py-2.5 space-y-2.5 shadow-md focus-within:border-[#A77D24] transition-colors"
        >
          <SelectedScopeBadges
            locale={locale}
            books={books}
            authors={authors}
            categories={categories}
            selectedBookIds={selectedBookIds}
            selectedAuthorIds={selectedAuthorIds}
            selectedCategoryIds={selectedCategoryIds}
            onRemoveBook={(id) =>
              setSelectedBookIds((prev) => prev.filter((x) => x !== id))
            }
            onRemoveAuthor={(id) =>
              setSelectedAuthorIds((prev) => prev.filter((x) => x !== id))
            }
            onRemoveCategory={(id) =>
              setSelectedCategoryIds((prev) => prev.filter((x) => x !== id))
            }
          />

          <textarea
            ref={promptRef}
            rows={2}
            dir={prompt ? 'auto' : undefined}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void sendQuestion(prompt);
              }
            }}
            placeholder={
              pick(locale, 'Ask a scholarly question in Arabic, Malayalam, or English...', 'മലയാളത്തിലോ അറബിയിലോ ഇംഗ്ലീഷിലോ ചോദിക്കൂ...', 'اطرح سؤالك العلمي...')
            }
            disabled={loading}
            className="w-full resize-none bg-transparent text-sm sm:text-[15px] text-[#171717] placeholder:text-[#737373] focus:outline-none leading-relaxed font-arabic"
          />

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E8DFC8]">
            {/* Left: Compact Recent Chats Icon */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                data-haptic="selection"
                onClick={() => setDrawerOpen(true)}
                aria-label={pick(locale, 'Recent Chats', 'മുൻ ചാറ്റുകൾ', 'المحادثات السابقة')}
                title={pick(locale, 'Recent Chats', 'മുൻ ചാറ്റുകൾ', 'المحادثات السابقة')}
                className="w-9 h-9 rounded-xl border border-[#E6E6E1] bg-white hover:border-[#C49A3A] text-[#171717] flex lg:hidden items-center justify-center transition-colors shrink-0"
              >
                <History className="w-4 h-4 text-[#C49A3A]" />
              </button>
              <button
                type="button"
                onClick={toggleRecents}
                aria-pressed={recentsShown}
                aria-label={pick(locale, 'Recent Chats', 'മുൻ ചാറ്റുകൾ', 'المحادثات السابقة')}
                title={pick(locale, 'Recent Chats', 'മുൻ ചാറ്റുകൾ', 'المحادثات السابقة')}
                className={`hidden lg:flex w-9 h-9 rounded-xl border items-center justify-center transition-colors shrink-0 ${
                  recentsShown
                    ? 'border-[#C49A3A] bg-[#C49A3A]/15 text-[#84611B]'
                    : 'border-[#E6E6E1] bg-white hover:border-[#C49A3A] text-[#171717]'
                }`}
              >
                <PanelRight className="w-4 h-4 rtl:-scale-x-100" />
              </button>
              <DeepSwitch plan={paidPlan} deep={deepAnswer} onToggle={() => setDeepAnswer((v) => !v)} />
            </div>

            {/* Right: Filter Scope Button + Send / Stop Arrow */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                data-haptic="selection"
                onClick={() => setScopeSheetOpen(true)}
                aria-label={pick(locale, 'Search scope', 'തിരയേണ്ട ഇടം', 'نطاق البحث')}
                title={pick(locale, 'Search scope', 'തിരയേണ്ട ഇടം', 'نطاق البحث')}
                className={`relative w-9 h-9 rounded-xl border flex items-center justify-center transition-colors shrink-0 ${
                  activeFilterCount > 0
                    ? 'border-[#C49A3A] bg-[#C49A3A]/15 text-[#84611B]'
                    : 'border-[#E6E6E1] bg-white hover:border-[#C49A3A] text-[#171717]'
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
                  aria-label={pick(locale, 'Stop AI Search', 'നിർത്തുക', 'إيقاف البحث')}
                  title={pick(locale, 'Stop', 'നിർത്തുക', 'إيقاف البحث')}
                  className="w-9 h-9 rounded-xl bg-[linear-gradient(120deg,#5D4512,#A98634)] text-white flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <span className="w-3 h-3 rounded-[2px] bg-white block" />
                </button>
              ) : (
                <button
                  type="submit"
                  data-haptic="medium"
                  disabled={prompt.trim().length < 2}
                  aria-label={pick(locale, 'Send AI Search', 'ചോദ്യം അയക്കുക', 'إرسال السؤال')}
                  className="w-9 h-9 rounded-xl bg-[#C49A3A] hover:bg-[#A77D24] text-white flex items-center justify-center transition-colors disabled:opacity-45 shrink-0"
                >
                  <ArrowUp className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </form>
        )}
        </div>
      </div>

      {/* Desktop: recent chats, on the right */}
      <aside
        aria-label={pick(locale, 'Recent Chats', 'മുൻ ചാറ്റുകൾ', 'المحادثات السابقة')}
        className={`hidden ${recentsShown || aiClosed ? 'lg:flex' : ''} lg:flex-col w-64 xl:w-80 shrink-0 h-full bg-surface border-s border-border overflow-hidden print:!hidden`}
      >
        <div className="px-4 py-3.5 border-b border-border flex items-center justify-between gap-2 shrink-0">
          <h2 className="text-base font-bold text-[#C49A3A] tracking-tight truncate">
            {pick(locale, 'Recent Chats', 'മുൻ ചാറ്റുകൾ', 'المحادثات السابقة')}
          </h2>
          <button
            type="button"
            data-haptic="medium"
            onClick={handleNewSession}
            title={pick(locale, 'New Chat', 'പുതിയ ചാറ്റ്', 'محادثة جديدة')}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#C49A3A] hover:bg-[#A77D24] text-white text-xs font-semibold transition-colors shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{pick(locale, 'New', 'പുതിയത്', 'جديد')}</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-1">
          {conversations.length > 0 ? (
            <div className="divide-y divide-[#E8DFC8]/65">
              {conversations.map((conv) => {
                const isActive = conv.id === activeConversationId;
                const timeLabel = formatCompactTime(conv.updated_at || conv.created_at, locale);
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => void loadConversation(conv.id)}
                    className={`w-full py-3 px-2 flex items-center justify-between gap-2.5 text-start transition-colors rounded-lg ${
                      isActive
                        ? 'bg-[#C49A3A]/12 text-[#84611B]'
                        : 'hover:bg-[#C49A3A]/8 text-[#171717]'
                    }`}
                  >
                    <span
                      dir="auto"
                      className="flex-1 min-w-0 text-xs font-medium text-start truncate font-arabic"
                    >
                      {conv.title}
                    </span>
                    {timeLabel && (
                      <span className="text-[10px] font-medium text-[#737373] tabular-nums shrink-0">
                        {timeLabel}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-[#737373] text-center py-8">
              {pick(locale, 'No recent chats yet.', 'ചാറ്റുകളൊന്നും ഇല്ല', 'لا توجد محادثات سابقة')}
            </p>
          )}
        </div>
      </aside>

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
              {activeCitationModal.citation.layer_label && (
                <span className="px-2 py-0.5 rounded-md bg-primary/10 text-primary-strong">
                  {activeCitationModal.citation.layer_label}
                </span>
              )}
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
                {splitPassageByQuotes(
                  activeCitationModal.citation.original_arabic_passage,
                  activeCitationModal.quotes || []
                ).map((seg, i) =>
                  seg.hit ? (
                    <mark
                      key={i}
                      data-cit-hit="1"
                      className="bg-transparent text-red-600"
                    >
                      {seg.text}
                    </mark>
                  ) : (
                    <React.Fragment key={i}>{seg.text}</React.Fragment>
                  )
                )}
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
                    <span>{pick(locale, 'Copied', 'കോപ്പി ചെയ്തു', 'تم النسخ')}</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-primary" />
                    <span>{pick(locale, 'Copy Quote', 'കോപ്പി', 'نسخ النص')}</span>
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
                  <span>{pick(locale, 'Jump to Page', 'പേജ് തുറക്കുക', 'الانتقال إلى الصفحة')}</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
              )}
            </div>
          </div>
        )}
      </GoldGlassModal>

      <SearchScopeSheet
        open={scopeSheetOpen}
        onClose={() => setScopeSheetOpen(false)}
        locale={locale}
        loading={!catalogLoaded}
        books={books}
        authors={authors}
        categories={categories}
        selectedBookIds={selectedBookIds}
        selectedAuthorIds={selectedAuthorIds}
        selectedCategoryIds={selectedCategoryIds}
        onToggleBook={toggleBookSelection}
        onToggleAuthor={toggleAuthorSelection}
        onToggleCategory={(id) =>
          setSelectedCategoryIds((prev) =>
            prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
          )
        }
        onClearAll={() => {
          setSelectedBookIds([]);
          setSelectedAuthorIds([]);
          setSelectedCategoryIds([]);
        }}
      />

      <AnswerFeedbackModal
        open={feedbackModalMsgId !== null}
        locale={locale}
        submitting={feedbackSubmitting}
        error={feedbackError && translateMessage(feedbackError, locale)}
        onClose={() => setFeedbackModalMsgId(null)}
        onSubmit={(reason, comment) => void handleSubmitDownFeedback(reason, comment)}
      />

      <GoldGlassModal
        open={renameModalOpen}
        onClose={() => setRenameModalOpen(false)}
        maxWidthClass="max-w-md"
        icon={<Pencil className="w-4 h-4 text-primary" />}
        title={pick(locale, 'Rename Chat', 'ചാറ്റിന്റെ പേര് മാറ്റുക', 'إعادة تسمية المحادثة')}
      >
        <form onSubmit={handleConfirmRename} className="space-y-4">
          <input
            type="text"
            dir="auto"
            value={renameTitle}
            onChange={(e) => setRenameTitle(e.target.value)}
            placeholder={pick(locale, 'Enter chat title...', 'ചാറ്റിന്റെ പേര്...', 'عنوان المحادثة...')}
            required
            className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground font-arabic"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRenameModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-border text-xs font-semibold text-muted-foreground hover:text-foreground"
            >
              {pick(locale, 'Cancel', 'വേണ്ട', 'إلغاء')}
            </button>
            <button
              type="submit"
              disabled={renaming || !renameTitle.trim()}
              className="px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold disabled:opacity-50"
            >
              {renaming ? (pick(locale, 'Saving...', 'സേവ് ചെയ്യുന്നു...', 'جارٍ الحفظ…')) : pick(locale, 'Save', 'സേവ്', 'حفظ')}
            </button>
          </div>
        </form>
      </GoldGlassModal>
    </div>
  );
}
