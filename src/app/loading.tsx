import React from 'react';

// Same white + ف emblem as the launch splash (no header, text or dots), so
// there is no extra "loading page" between the splash and the app.
export default function RootLoading() {
  return (
    <div
      aria-busy="true"
      className="fixed inset-0 z-[2000] flex items-center justify-center bg-[#FFFDF7] dark:bg-[#1C1A16]"
    >
      <div className="w-16 h-16 rounded-2xl bg-[#FFFDF7] border border-[#A77D24]/25 shadow-md flex items-center justify-center">
        <span className="text-3xl font-bold text-[#A77D24] font-arabic leading-none" dir="rtl">
          ف
        </span>
      </div>
    </div>
  );
}
