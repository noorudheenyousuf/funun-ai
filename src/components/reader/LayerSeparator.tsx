// One separator for every book: used where a Hashiyah / Sharh layer starts after the main text.
// - digital style: gold full-width line with a small centered name
// - book style: a plain single thin line, no name (like a printed kitab)

export type ReaderStyle = 'digital' | 'book';

interface LayerSeparatorProps {
  readerStyle: ReaderStyle;
  /** Name shown in the middle (digital style only). */
  label: string;
}

export function LayerSeparator({ readerStyle, label }: LayerSeparatorProps) {
  if (readerStyle === 'book') {
    return (
      <div
        role="separator"
        aria-label={label}
        className="my-5 select-none"
      >
        <div className="h-px w-full bg-current opacity-60" />
      </div>
    );
  }

  return (
    <div
      role="separator"
      aria-label={label}
      className="flex items-center gap-2.5 my-5 select-none"
    >
      <span className="h-[1.5px] flex-1 bg-[#C49A3A]/55" />
      <span className="w-1.5 h-1.5 rotate-45 bg-[#C49A3A]/75 shrink-0" />
      <span className="text-[0.62em] leading-none font-medium tracking-wide text-primary-strong/90 px-0.5 shrink-0">
        {label}
      </span>
      <span className="w-1.5 h-1.5 rotate-45 bg-[#C49A3A]/75 shrink-0" />
      <span className="h-[1.5px] flex-1 bg-[#C49A3A]/55" />
    </div>
  );
}
