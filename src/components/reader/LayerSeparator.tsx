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
      className="flex items-center my-5 select-none"
    >
      <span className="h-[1.5px] flex-1 bg-[#C49A3A]/55" />
      {/* gold hexagon outline (outer) with the paper colour inside (inner), name in the middle */}
      <span className="layer-hex shrink-0 mx-2 bg-[#C49A3A] p-px">
        <span
          className="layer-hex block px-4 py-[3px] text-center text-[0.62em] leading-snug font-semibold text-primary-strong"
          style={{ backgroundColor: 'var(--reader-paper, #FDFCF7)' }}
        >
          {label}
        </span>
      </span>
      <span className="h-[1.5px] flex-1 bg-[#C49A3A]/55" />
    </div>
  );
}
