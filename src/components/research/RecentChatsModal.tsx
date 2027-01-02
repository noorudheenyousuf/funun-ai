'use client';

import React from 'react';
import { History, Plus, X } from 'lucide-react';
import { formatDayMonth, pick, type Locale } from '@/lib/i18n/locale';

export interface RecentChatItem {
  id: string;
  title: string;
  updated_at?: string;
  created_at?: string;
}

export function formatCompactTime(dateIso: string | undefined, locale: Locale): string {
  if (!dateIso) return '';
  const ts = Date.parse(dateIso);
  if (Number.isNaN(ts)) return '';

  const diffMs = Math.max(0, Date.now() - ts);
  const diffSec = Math.floor(diffMs / 1000);
  if (diffSec < 60) return pick(locale, 'now', 'ഇപ്പോൾ', 'الآن');

  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return pick(locale, `${diffMin}m`, `${diffMin} മി.`, `${diffMin} د`);

  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return pick(locale, `${diffHr}h`, `${diffHr} മണി.`, `${diffHr} س`);

  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return pick(locale, `${diffDays}d`, `${diffDays} ദിവസം`, `${diffDays} ي`);

  return formatDayMonth(ts, locale);
}

interface RecentChatsModalProps {
  open: boolean;
  onClose: () => void;
  conversations: RecentChatItem[];
  activeConversationId: string | null;
  pinnedIds?: string[];
  onSelectConversation: (id: string) => void;
  onNewChat: () => void;
  locale: Locale;
}

export function RecentChatsModal({
  open,
  onClose,
  conversations,
  activeConversationId,
  pinnedIds = [],
  onSelectConversation,
  onNewChat,
  locale,
}: RecentChatsModalProps) {
  if (!open) return null;

  // Pinned first, then by when the chat was last used
  const midnight = new Date().setHours(0, 0, 0, 0);
  const groupOf = (c: RecentChatItem) => {
    if (pinnedIds.includes(c.id)) return 0;
    const at = Date.parse(c.updated_at || c.created_at || '');
    return at >= midnight ? 1 : at >= midnight - 86_400_000 ? 2 : 3;
  };
  const groups = [
    pick(locale, 'Pinned', 'പിൻ ചെയ്തവ', 'المثبتة'),
    pick(locale, 'Today', 'ഇന്ന്', 'اليوم'),
    pick(locale, 'Yesterday', 'ഇന്നലെ', 'أمس'),
    pick(locale, 'Earlier', 'നേരത്തെ', 'سابقاً'),
  ]
    .map((label, i) => ({ label, chats: conversations.filter((c) => groupOf(c) === i) }))
    .filter((g) => g.chats.length > 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={pick(locale, 'Recent Chats', 'മുൻ ചാറ്റുകൾ', 'المحادثات السابقة')}
    >
      <div
        onClick={onClose}
        className="fixed inset-0 bg-black/45 backdrop-blur-[2px] transition-opacity"
      />

      <div className="relative z-10 w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#211E16] border border-[#EEEEEA] dark:border-[#332F24] shadow-2xl flex flex-col h-[calc(78dvh+15px)] sm:h-[calc(72dvh+15px)] max-h-[695px] overflow-hidden animate-gold-sheet-in">
        {/* Top Drag Handle (Mobile) */}
        <div className="flex justify-center pt-2.5 pb-1 shrink-0 sm:hidden">
          <span className="w-10 h-1 rounded-full bg-[#E6E6E1] dark:bg-[#4A4535]" />
        </div>

        {/* Header */}
        <div className="px-5 pt-3 pb-3 border-b border-[#EEEEEA] dark:border-[#332F24] flex items-center justify-between gap-3 shrink-0">
          <h2 className="min-w-0 flex-1 truncate text-lg font-bold tracking-tight text-[#211C10] dark:text-[#F3EDDD]">
            {pick(locale, 'Recent Chats', 'മുൻ ചാറ്റുകൾ', 'المحادثات السابقة')}
          </h2>
          <button
            type="button"
            data-haptic="medium"
            onClick={onNewChat}
            className="flex h-[38px] shrink-0 items-center gap-1.5 rounded-[13px] bg-[linear-gradient(120deg,#7A5C19,#A98634)] ps-2.5 pe-3.5 text-[13.5px] font-bold text-white"
          >
            <Plus className="h-[17px] w-[17px]" />
            <span>{pick(locale, 'New Chat', 'പുതിയ ചാറ്റ്', 'محادثة جديدة')}</span>
          </button>

          <button
            type="button"
            data-haptic="light"
            onClick={onClose}
            aria-label={pick(locale, 'Close recent chats', 'അടയ്ക്കുക', 'إغلاق')}
            className="w-[38px] h-[38px] rounded-[13px] bg-[#F4F5F3] dark:bg-[#2A261C] text-[#6F6B60] dark:text-[#F3EDDD] flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Modern Borderless List with Hairline Dividers */}
        <div className="flex-1 overflow-y-auto px-5 py-1">
          {conversations.length > 0 ? (
            <div>
              {groups.map((group) => (
                <section key={group.label}>
                  <h3 className="px-2 pt-3 pb-1 text-[12.5px] font-semibold text-[#6F6B60] dark:text-[#ABA491]">{group.label}</h3>
                  {group.chats.map((conv) => {
                const isActive = conv.id === activeConversationId;
                const timeLabel = formatCompactTime(conv.updated_at || conv.created_at, locale);
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => onSelectConversation(conv.id)}
                    className={`w-full min-h-[44px] py-2 px-2.5 flex items-center justify-between gap-3 text-start transition-colors rounded-[13px] ${
                      isActive
                        ? 'bg-[#F6EFDD] dark:bg-[#35301F] font-semibold text-[#8C6B1F] dark:text-[#DCB95F]'
                        : 'hover:bg-[#745814]/8 text-[#211C10] dark:text-[#F3EDDD]'
                    }`}
                  >
                    <span
                      dir="auto"
                      className="flex-1 min-w-0 text-[15px] text-left rtl:text-right truncate font-arabic"
                    >
                      {conv.title}
                    </span>
                    {timeLabel && (
                      <span className="text-[11px] font-medium text-[#6F6B60] dark:text-[#ABA491] tabular-nums shrink-0">
                        {timeLabel}
                      </span>
                    )}
                  </button>
                );
              })}
                </section>
              ))}
            </div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-center py-8">
              <History className="w-8 h-8 text-[#8C6B1F]/50 mb-2" />
              <p className="text-xs sm:text-sm text-[#6F6B60] dark:text-[#ABA491]">
                {pick(locale, 'No recent chats yet.', 'ചാറ്റുകളൊന്നും ഇല്ല', 'لا توجد محادثات سابقة')}
              </p>
            </div>
          )}
        </div>

        {/* Fixed Footer: 30-day auto-clear note + New Chat Button */}
        <div className="px-5 py-2.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] border-t border-[#EEEEEA] dark:border-[#332F24] bg-white dark:bg-[#211E16] shrink-0">
          <p className="text-[11px] text-center text-[#6F6B60] dark:text-[#ABA491]">
            {pick(locale, 'Chats are automatically cleared after 30 days', '30 ദിവസം കഴിഞ്ഞാൽ ചാറ്റുകൾ താനേ മാഞ്ഞുപോകും', 'تُحذف المحادثات تلقائياً بعد 30 يوماً')}
          </p>
        </div>
      </div>
    </div>
  );
}
