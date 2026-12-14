import React from 'react';

export default function RootLoading() {
  return (
    <div
      aria-busy="true"
      className="fixed inset-0 z-[2000] flex flex-col bg-[#FFFDF7]"
    >
      <div className="w-full pt-[env(safe-area-inset-top)] h-[calc(3.5rem+env(safe-area-inset-top))] sm:h-[calc(4rem+env(safe-area-inset-top))] bg-[#C49A3A] border-b border-[#A77D24]/30 px-4 sm:px-6 flex items-center gap-2.5 shrink-0">
        <div className="w-8 h-8 rounded-lg bg-[#FFFDF7] flex items-center justify-center">
          <span className="text-lg font-bold text-[#A77D24] font-arabic leading-none" dir="rtl">
            ف
          </span>
        </div>
        <span className="text-sm font-bold tracking-wide text-[#292929]">FUNUN AI</span>
      </div>

      <div className="flex-1 flex flex-col items-center justify-center gap-4 px-6 bg-gold-hero">
        <div className="w-16 h-16 rounded-2xl bg-[#FFFDF7] border border-[#A77D24]/25 shadow-md flex items-center justify-center">
          <span className="text-3xl font-bold text-[#A77D24] font-arabic leading-none" dir="rtl">
            ف
          </span>
        </div>
        <p className="text-lg font-bold tracking-wider text-[#292929]">FUNUN AI</p>
      </div>
    </div>
  );
}
