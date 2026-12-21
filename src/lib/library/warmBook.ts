const warmed = new Set<string>();

/** Fire-and-forget: asks the server to load a book's volume into its RAM cache (once per slug per session). */
export function warmBookFromHref(href: string): void {
  const m = href.match(/\/library\/books\/([^/?#]+)/);
  if (!m || warmed.has(m[1])) return;
  warmed.add(m[1]);
  void fetch(`/api/v1/books/${m[1]}/warm`).catch(() => {});
}
