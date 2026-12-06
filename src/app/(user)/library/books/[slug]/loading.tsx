import React from 'react';

export default function BookDetailsLoading() {
  return (
    <div className="w-full min-h-screen bg-background pb-24 space-y-5 animate-pulse">
      <div className="h-12 bg-[#FBF4E2]/80 dark:bg-[#2C2314]/80 border-b border-border" />

      {/* Hero Skeleton */}
      <div className="w-full bg-gradient-to-b from-[#FBF4E2]/70 to-background dark:from-[#2C2314]/60 dark:to-background pt-5 pb-7 px-4 sm:px-6">
        <div className="max-w-3xl mx-auto flex flex-col items-center space-y-5">
          <div className="w-[55vw] max-w-[210px] aspect-[2/3] rounded-2xl bg-muted" />
          <div className="h-7 w-64 rounded-xl bg-muted" />
          <div className="h-9 w-40 rounded-full bg-muted" />
          <div className="flex gap-2">
            <div className="h-6 w-20 rounded-full bg-muted" />
            <div className="h-6 w-16 rounded-full bg-muted" />
          </div>
        </div>
      </div>

      {/* Stats & CTA Skeleton */}
      <div className="max-w-3xl mx-auto px-4 sm:px-6 space-y-4">
        <div className="h-16 rounded-2xl bg-muted" />
        <div className="h-13 rounded-2xl bg-muted" />
        <div className="h-12 rounded-2xl bg-muted" />
        <div className="grid grid-cols-3 gap-2.5">
          <div className="h-16 rounded-2xl bg-muted" />
          <div className="h-16 rounded-2xl bg-muted" />
          <div className="h-16 rounded-2xl bg-muted" />
        </div>
      </div>
    </div>
  );
}
