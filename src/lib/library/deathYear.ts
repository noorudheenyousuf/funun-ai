/** Shamela writes 99999 where an author's death year is unknown (or they are still alive) */
export function knownDeathYear(year: number | null | undefined): number | null {
  return year && year < 2000 ? year : null;
}
