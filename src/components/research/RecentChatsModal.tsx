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
  onSelectConversation: (id: string) => void;
  onNewChat: () => void;
  locale: Locale;
}

export function RecentChatsModal({
  open,
  onClose,
  conversations,
  activeConversationId,
  onSelectConversation,
  onNewChat,
  locale,
}: RecentChatsModalProps) {
  if (!open) return null;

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

      <div className="relative z-10 w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-[#FFFDF7] dark:bg-[#1E1E1E] border border-[#E8DFC8] dark:border-[#383838] shadow-2xl flex flex-col h-[calc(78dvh+15px)] sm:h-[calc(72dvh+15px)] max-h-[695px] overflow-hidden animate-gold-sheet-in">
        {/* Top Drag Handle (Mobile) */}
        <div className="flex justify-center pt-2.5 pb-1 shrink-0 sm:hidden">
          <span className="w-10 h-1 rounded-full bg-[#D5C9A8] dark:bg-[#4A4A4A]" />
        </div>

        {/* Header */}
        <div className="px-5 pt-3 pb-3 border-b border-[#E8DFC8] dark:border-[#383838] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <History className="w-4 h-4 text-[#C49A3A] shrink-0" />
            <h2 className="text-lg font-bold text-[#171717] dark:text-[#F5F5F5] tracking-tight truncate">
              {pick(locale, 'Recent Chats', 'മുൻ ചാറ്റുകൾ', 'المحادثات السابقة')}
            </h2>
          </div>

          <button
            type="button"
            data-haptic="light"
            onClick={onClose}
            aria-label={pick(locale, 'Close recent chats', 'അടയ്ക്കുക', 'إغلاق')}
            className="w-8 h-8 rounded-xl border border-[#E8DFC8] dark:border-[#383838] bg-white dark:bg-[#262626] hover:border-[#C49A3A] text-[#171717] dark:text-[#F5F5F5] flex items-center justify-center transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Modern Borderless List with Hairline Dividers */}
        <div className="flex-1 overflow-y-auto px-5 py-1">
          {conversations.length > 0 ? (
            <div className="divide-y divide-[#E8DFC8]/65 dark:divide-[#383838]/65">
              {conversations.map((conv) => {
                const isActive = conv.id === activeConversationId;
                const timeLabel = formatCompactTime(conv.updated_at || conv.created_at, locale);
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => onSelectConversation(conv.id)}
                    className={`w-full py-3.5 px-2.5 flex items-center justify-between gap-3 text-start transition-colors rounded-lg ${
                      isActive
                        ? 'bg-[#C49A3A]/12 text-[#84611B] dark:text-[#E5C158]'
                        : 'hover:bg-[#C49A3A]/8 text-[#171717] dark:text-[#F5F5F5]'
                    }`}
                  >
                    <span
                      dir="auto"
                      className="flex-1 min-w-0 text-sm font-medium text-start truncate font-arabic"
                    >
                      {conv.title}
                    </span>
                    {timeLabel && (
                      <span className="text-[11px] font-medium text-[#737373] dark:text-[#A3A3A3] tabular-nums shrink-0">
                        {timeLabel}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-center py-8">
              <History className="w-8 h-8 text-[#C49A3A]/50 mb-2" />
              <p className="text-xs sm:text-sm text-[#737373] dark:text-[#A3A3A3]">
                {pick(locale, 'No recent chats yet.', 'ചാറ്റുകളൊന്നും ഇല്ല', 'لا توجد محادثات سابقة')}
              </p>
            </div>
          )}
        </div>

        {/* Fixed Footer: 30-day auto-clear note + New Chat Button */}
        <div className="px-5 pt-2.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] border-t border-[#E8DFC8] dark:border-[#383838] bg-[#FFFDF7] dark:bg-[#1E1E1E] shrink-0 space-y-2">
          <p className="text-[11px] text-center text-[#737373] dark:text-[#A3A3A3]">
            {pick(locale, 'Chats are automatically cleared after 30 days', '30 ദിവസം കഴിഞ്ഞാൽ ചാറ്റുകൾ താനേ മാഞ്ഞുപോകും', 'تُحذف المحادثات تلقائياً بعد 30 يوماً')}
          </p>
          <button
            type="button"
            data-haptic="medium"
            onClick={onNewChat}
            className="w-full py-2.5 px-4 rounded-xl bg-[#C49A3A] hover:bg-[#A77D24] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shadow-xs transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>{pick(locale, 'New Chat', 'പുതിയ ചാറ്റ്', 'محادثة جديدة')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
