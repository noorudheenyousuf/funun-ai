// Books typed from a printed copy keep every printed line break, which leaves half-empty lines on a phone.
// Join the lines of one paragraph; display only, the stored text is not changed.
const HARAKAT = /[\u064B-\u0652\u0670]/g;
const ENDS_PARAGRAPH = /[.؟!:]["»)\]]*$/;
const STARTS_BLOCK = /^(\([۰-۹٠-٩0-9]+\)|[([]?\s*(باب|فصل|كتاب|المقدمة|الخاتمة|تنبيه|فرع|فائدة|مسألة)(\s|[\])]|$)|\[)/;
const HEADING = /^([([].{0,60}[\])]|(باب|فصل)\s.{0,50})$/;

export const BOOKS_WITH_PRINTED_LINES = new Set(['tarsheeh-al-mustafidin']);

export function joinPrintedLines(text: string): string {
  const out: string[] = [];
  let open = false;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const bare = line.replace(HARAKAT, '');
    const heading = HEADING.test(bare);
    if (open && !heading && !STARTS_BLOCK.test(bare)) out[out.length - 1] += ` ${line}`;
    else out.push(line);
    open = !heading && !ENDS_PARAGRAPH.test(bare);
  }
  return out.join('\n');
}
