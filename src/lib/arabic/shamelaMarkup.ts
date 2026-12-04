// ============================================================================
// FUNUN AI (فنون AI) — Display-Only Shamela 4/5 Markup & Multi-Hashiyah Parser
// CRITICAL RULE: Strictly display-time parsing. Never mutates original_text.
// ============================================================================

export interface ParsedSegment {
  type: 'title' | 'text';
  text: string;
}

export interface ParsedBookLayer {
  /** 'matn' for the main book, or 's0', 's1', 's2' for Hashiyahs / Marginalia */
  key: string;
  /** Classical Arabic label (e.g., 'تحفة المحتاج — المتن والشرح', 'حاشية الشرواني') */
  labelAr: string;
  isHashiyah: boolean;
  segments: ParsedSegment[];
  plainText: string;
}

const TITLE_SPAN_RE = /<span\s+data-type=["']title["'][^>]*>([\s\S]*?)<\/span>/gi;
const ANY_HTML_TAG_RE = /<[^>]+>/g;
const LAYER_SPLIT_RE = /<hr\s*\/?>\s*(?:<s(\d+)>)?|<s(\d+)>/gi;

function cleanLabel(raw: string): string {
  return raw.replace(/^\[|\]$/g, '').trim();
}

function parseTitleSegments(rawChunk: string): ParsedSegment[] {
  const segments: ParsedSegment[] = [];
  let lastIndex = 0;

  TITLE_SPAN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = TITLE_SPAN_RE.exec(rawChunk)) !== null) {
    const before = rawChunk
      .slice(lastIndex, match.index)
      .replace(ANY_HTML_TAG_RE, '')
      .replace(/\r/g, '\n')
      .trim();
    if (before) {
      segments.push({ type: 'text', text: before });
    }
    const headingText = match[1].replace(ANY_HTML_TAG_RE, '').trim();
    if (headingText) {
      segments.push({ type: 'title', text: headingText });
    }
    lastIndex = match.index + match[0].length;
  }

  const tail = rawChunk
    .slice(lastIndex)
    .replace(ANY_HTML_TAG_RE, '')
    .replace(/\r/g, '\n')
    .trim();
  if (tail) {
    segments.push({ type: 'text', text: tail });
  }

  return segments;
}

/**
 * Parses a single Shamela page string into clearly separated book layers:
 * - Main Matn / Sharh (before <hr>)
 * - Hashiyah 0 (<hr><s0>, e.g., حاشية الشرواني)
 * - Hashiyah 1 (<hr><s1>, e.g., حاشية ابن قاسم العبادي)
 */
export function parseShamelaPage(
  rawText: string,
  mainBookLabelAr: string,
  shorts?: Record<string, string> | null
): ParsedBookLayer[] {
  if (!rawText) return [];

  const layers: ParsedBookLayer[] = [];
  let currentKey = 'matn';
  let lastIndex = 0;

  const pushLayer = (key: string, chunk: string) => {
    const segments = parseTitleSegments(chunk);
    if (segments.length === 0) return;

    const plainText = segments.map((s) => s.text).join('\n').trim();
    const isHashiyah = key !== 'matn';
    let labelAr = mainBookLabelAr;

    if (isHashiyah) {
      const idx = key.replace(/^s/, '');
      const fromShorts = shorts?.[idx];
      labelAr = fromShorts
        ? cleanLabel(fromShorts)
        : idx === '0'
        ? 'الحاشية الأولى'
        : idx === '1'
        ? 'الحاشية الثانية'
        : `حاشية ${Number(idx) + 1}`;
    }

    // Merge if same layer appears consecutively
    const prev = layers[layers.length - 1];
    if (prev && prev.key === key) {
      prev.segments.push(...segments);
      prev.plainText = `${prev.plainText}\n${plainText}`.trim();
    } else {
      layers.push({ key, labelAr, isHashiyah, segments, plainText });
    }
  };

  LAYER_SPLIT_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = LAYER_SPLIT_RE.exec(rawText)) !== null) {
    const chunk = rawText.slice(lastIndex, match.index);
    if (chunk.trim()) {
      pushLayer(currentKey, chunk);
    }
    const shortIdx = match[1] ?? match[2] ?? '0';
    currentKey = `s${shortIdx}`;
    lastIndex = match.index + match[0].length;
  }

  const remaining = rawText.slice(lastIndex);
  if (remaining.trim()) {
    pushLayer(currentKey, remaining);
  }

  return layers;
}

/**
 * Strips all raw Shamela HTML markup (<span ...>, <hr>, <s0>, <s1>) cleanly
 * while preserving 100% of original Arabic letters and Harakat (diacritics).
 */
export function cleanShamelaPlainText(rawText: string): string {
  if (!rawText) return '';
  return rawText
    .replace(/<hr\s*\/?>\s*(?:<s\d+>)?/gi, '\n──────────\n')
    .replace(ANY_HTML_TAG_RE, '')
    .replace(/\r\n?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
