import React from 'react';

/** Page width and side padding shared by the band and the content under it. */
export const PAGE_WIDTH = 'max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10';

/**
 * Gold band that continues the app header's colour. The first element after it
 * takes `relative -mt-7` so that it sits half over the band's edge.
 * On desktop the band is inset, so it does not run into the white sidebar.
 */
export function PageBand({ title, subtitle, actions }: { title: string; subtitle: string; actions?: React.ReactNode }) {
  return (
    <div className="bg-gradient-to-b from-[#C49A3A] to-[#84611B] rounded-b-[30px] lg:mx-6 lg:mt-4 lg:rounded-[28px] text-[#FFFDF7] v2:bg-none v2:bg-[var(--head)] v2:text-[var(--head-ink)] v2:rounded-b-[32px]">
      <div className={`m-band ${PAGE_WIDTH} pt-5 pb-[52px] flex flex-wrap items-end justify-between gap-3`}>
        <div>
          <h1 className="text-[32px] sm:text-[36px] font-extrabold tracking-tight leading-tight">{title}</h1>
          <p className="mt-1.5 text-sm leading-normal">{subtitle}</p>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </div>
  );
}

export function SectionTitle({ id, children }: { id?: string; children: React.ReactNode }) {
  return (
    <h2 id={id} className="sec-title flex items-center gap-2 text-base font-bold text-foreground">
      <span aria-hidden="true" className="w-1 h-[18px] rounded-full bg-primary" />
      {children}
    </h2>
  );
}
