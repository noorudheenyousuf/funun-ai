'use client';

import React from 'react';
import { History, Plus, Trash2, X } from 'lucide-react';

export interface RecentChatItem {
  id: string;
  title: string;
}

interface RecentChatsModalProps {
  open: boolean;
  onClose: () => void;
  conversations: RecentChatItem[];
  activeConversationId: string | null;
  onSelectConversation: (id: string) => void;
  onDeleteConversation: (id: string, e: React.MouseEvent) => void;
  onNewChat: () => void;
  locale: string;
  isPredominantlyArabic: (text: string) => boolean;
}

export function RecentChatsModal({
  open,
  onClose,
  conversations,
  activeConversationId,
  onSelectConversation,
  onDeleteConversation,
  onNewChat,
  locale,
  isPredominantlyArabic,
}: RecentChatsModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={locale === 'ar' ? 'الأبحاث السابقة' : 'Recent Chats'}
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
              {locale === 'ar' ? 'الأبحاث السابقة' : 'Recent Chats'}
            </h2>
          </div>

          <button
            type="button"
            data-haptic="light"
            onClick={onClose}
            aria-label="Close recent chats"
            className="w-8 h-8 rounded-xl border border-[#E8DFC8] dark:border-[#383838] bg-white dark:bg-[#262626] hover:border-[#C49A3A] text-[#171717] dark:text-[#F5F5F5] flex items-center justify-center transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Recent Chats List */}
        <div className="flex-1 overflow-y-auto px-5 py-3.5 space-y-2">
          {conversations.length > 0 ? (
            conversations.map((conv) => {
              const isActive = conv.id === activeConversationId;
              const isAr = isPredominantlyArabic(conv.title);
              return (
                <div
                  key={conv.id}
                  onClick={() => onSelectConversation(conv.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') onSelectConversation(conv.id);
                  }}
                  className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                    isActive
                      ? 'border-[#C49A3A] bg-[#C49A3A]/12'
                      : 'border-[#E8DFC8] dark:border-[#383838] bg-white dark:bg-[#262626] hover:border-[#C49A3A]/60'
                  }`}
                >
                  <p
                    dir={isAr ? 'rtl' : 'ltr'}
                    className={`flex-1 min-w-0 text-xs sm:text-sm font-medium text-[#171717] dark:text-[#F5F5F5] truncate ${
                      isAr ? 'text-right font-arabic' : 'text-left'
                    }`}
                  >
                    {conv.title}
                  </p>
                  <button
                    type="button"
                    data-haptic="warning"
                    onClick={(e) => onDeleteConversation(conv.id, e)}
                    title="Delete"
                    className="p-1.5 text-[#737373] hover:text-red-600 transition-colors shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-center py-8">
              <History className="w-8 h-8 text-[#C49A3A]/50 mb-2" />
              <p className="text-xs sm:text-sm text-[#737373] dark:text-[#A3A3A3]">
                {locale === 'ar' ? 'لا توجد أبحاث سابقة بعد' : 'No recent chats yet.'}
              </p>
            </div>
          )}
        </div>

        {/* Fixed Footer: New Chat Button */}
        <div className="px-5 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] border-t border-[#E8DFC8] dark:border-[#383838] bg-white/80 dark:bg-[#1E1E1E] shrink-0">
          <button
            type="button"
            data-haptic="medium"
            onClick={onNewChat}
            className="w-full py-2.5 px-4 rounded-xl bg-[#C49A3A] hover:bg-[#A77D24] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shadow-xs transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>{locale === 'ar' ? 'بحث جديد' : 'New Chat'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
