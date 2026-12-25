/** Cover colours an admin can give a discipline (Admin > Disciplines). */
export const DISCIPLINE_PALETTE = [
  { name: 'Gold', colour: '#B8922E' },
  { name: 'Emerald', colour: '#0F5B4C' },
  { name: 'Plum', colour: '#6B2D4F' },
  { name: 'Indigo', colour: '#3D4F92' },
  { name: 'Maroon', colour: '#7A2E2E' },
  { name: 'Teal', colour: '#2C6E68' },
  { name: 'Brown', colour: '#7C5A2E' },
  { name: 'Slate', colour: '#4A5568' },
] as const;

/** Chosen colours by category slug; a discipline without one gets an automatic colour. */
export type DisciplineColours = Record<string, string>;

const AUTOMATIC = ['#2F7655', '#3F5F9A', '#A07C2C', '#8A4B6B', '#7A4A2B', '#2F6F7A'];

export function isPaletteColour(value: unknown): value is string {
  return DISCIPLINE_PALETTE.some((p) => p.colour === value);
}

/** Reads the stored JSON, dropping anything that is not a palette colour. */
export function parseDisciplineColours(value: unknown): DisciplineColours {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([, c]) => isPaletteColour(c)));
}

/** The chosen colour of a discipline, or an automatic one that is always the same for the same key. */
export function disciplineColour(key: string, chosen: DisciplineColours): string {
  if (Object.hasOwn(chosen, key)) return chosen[key];
  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) | 0;
  return AUTOMATIC[Math.abs(hash) % AUTOMATIC.length];
}
