// Server-only: the admin Activity log. Merges admin changes (audit_logs) with what readers do,
// newest first, with cursor paging so every older entry can be reached.

import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/supabase/admin';

export type ActivityCategory = 'admin' | 'user' | 'library';

export interface ActivityEvent {
  id: string;
  category: ActivityCategory;
  /** Short machine-ish label, e.g. BOOK_STATUS_PUBLISHED */
  kind: string;
  /** Plain sentence shown to the admin */
  title: string;
  /** Second line: what exactly changed */
  detail: string;
  /** What it happened to (book, person, question) when `detail` holds more than that */
  subject?: string;
  actor: string;
  created_at: string;
}

export interface ActivityQuery {
  /** Return only events strictly older than this ISO time */
  before?: string;
  category?: 'all' | ActivityCategory;
  /** Only this person's events (imports have no person, so they drop out) */
  userId?: string;
  /** YYYY-MM-DD, inclusive; days are in the viewer's timezone when tzOffset is given, else UTC */
  from?: string;
  to?: string;
  /** Minutes from Date.getTimezoneOffset() in the viewer's browser */
  tzOffset?: number;
  includeSearches?: boolean;
  limit?: number;
}

export interface ActivityPage {
  events: ActivityEvent[];
  nextBefore: string | null;
}

type Row = Record<string, unknown>;
const str = (v: unknown, fallback = '') => (typeof v === 'string' && v ? v : fallback);
const short = (s: string, n = 90) => (s.length > n ? `${s.slice(0, n)}…` : s);

const AUDIT_TEXT: Record<string, (m: Row, target: string) => { title: string; detail: string }> = {
  BOOK_STATUS_PUBLISHED: (m, t) => (m.count ? { title: `Published ${Number(m.count)} books`, detail: '' } : { title: 'Published a book', detail: `${str(m.name, t)} · ${str(m.from, 'draft')} → published` }),
  BOOK_STATUS_DRAFT: (m, t) => (m.count ? { title: `Unpublished ${Number(m.count)} books`, detail: '' } : { title: 'Unpublished a book', detail: `${str(m.name, t)} · ${str(m.from, 'published')} → draft` }),
  BOOK_STATUS_ARCHIVED: (m, t) => ({ title: 'Archived a book', detail: `${str(m.name, t)} · ${str(m.from, '')} → archived` }),
  USER_ACTIVATED: (_m, t) => ({ title: 'Reactivated an account', detail: t }),
  USER_RESET: (_m, t) => ({ title: 'Reset an account', detail: t }),
  USER_DELETED: (m, t) => ({ title: 'Deleted an account', detail: [str(m.name, t), str(m.code, '')].filter(Boolean).join(' · ') }),
  AI_PRICES_CHANGED: () => ({ title: 'Changed AI prices or question tokens', detail: '' }),
  AI_USER_STOPPED: (_m, t) => ({ title: 'Stopped AI for an account', detail: t }),
  AI_USER_STARTED: (_m, t) => ({ title: 'Restarted AI for an account', detail: t }),
  USER_DEACTIVATED: (_m, t) => ({ title: 'Suspended an account', detail: t }),
  UPDATE_DISPLAY_SETTINGS: (m) => ({ title: 'Changed a display setting', detail: `${str(m.key, 'setting')} = ${String(m.value)}` }),
  ACCEPT_TEXT_REPORT: (_m, t) => ({ title: 'Accepted a text correction', detail: t }),
  REJECT_TEXT_REPORT: (m, t) => ({ title: 'Rejected a text report', detail: m.reason ? `${t} · ${str(m.reason)}` : t }),
  RETRY_TEXT_REPORT_REINDEX: (_m, t) => ({ title: 'Retried re-indexing a correction', detail: t }),
  CATEGORY_CREATED: (m) => ({ title: 'Added a discipline', detail: `${str(m.name)}${m.name_ar ? ` (${str(m.name_ar)})` : ''}` }),
  CATEGORY_UPDATED: (m) => ({ title: 'Edited a discipline', detail: m.from && m.from !== m.to ? `${str(m.from)} → ${str(m.to)}` : str(m.name) }),
  CATEGORY_DELETED: (m) => ({ title: 'Deleted a discipline', detail: `${str(m.name)}${Number(m.moved) ? ` · ${Number(m.moved)} books moved` : ''}` }),
  BOOK_REMOVED_FROM_INDEX: (m, t) => ({ title: 'Removed a book from the search index', detail: str(m.name, t) }),
  DISPLAY_SETTING_CHANGED: (m) => ({
    title:
      m.key === 'card_font' || m.key === 'category_font'
        ? `Changed the ${m.key === 'card_font' ? 'book card' : 'discipline name'} font to ${m.value === 'modern' ? 'IBM Plex Sans Arabic' : m.value === 'ruqaa' ? 'Aref Ruqaa' : 'Amiri'}`
        : `${m.value ? 'Turned on' : 'Turned off'} ${m.key === 'show_category_local_names' ? 'local names on discipline cards' : 'English names on book cards'}`,
    detail: '',
  }),
  NOTEBOOK_ACCESS_CHANGED: (m) => ({
    title: `Opened FUNOON NOTEBOOK to ${m.mode === 'everyone' ? 'everyone with AI' : m.mode === 'testers' ? 'chosen readers' : 'admins only'}`,
    detail: '',
  }),
  NOTEBOOK_TESTER_ADDED: (m, t) => ({ title: 'Gave a reader the notebook', detail: str(m.name, t) }),
  NOTEBOOK_TESTER_REMOVED: (m, t) => ({ title: 'Took the notebook from a reader', detail: str(m.name, t) }),
  CATEGORIES_REORDERED: () => ({ title: 'Reordered disciplines', detail: '' }),
  BOOKS_MOVED_CATEGORY: (m) => ({ title: `Moved ${Number(m.count) || 0} book${Number(m.count) === 1 ? '' : 's'}`, detail: `to ${str(m.to, 'another discipline')}` }),
  BOOK_TOP_RANK_SET: (m, t) => ({
    title: m.to ? `Put a book at #${Number(m.to)} in its Top 10` : 'Removed a book from its Top 10',
    detail: str(m.name, t),
  }),
  CATEGORIES_AUTO_ORGANIZED: (m) => ({ title: 'Auto-organised disciplines', detail: `${Number(m.count) || 0} books updated` }),
  FEEDBACK_REVIEWED: (m) => ({ title: m.all ? 'Marked all poor ratings reviewed' : 'Marked a poor rating reviewed', detail: '' }),
  BETA_MEMBER_ADDED: (m, t) => ({ title: 'Added someone to Beta 20', detail: str(m.name, t) }),
  BETA_MEMBER_REMOVED: (_m, t) => ({ title: 'Removed someone from Beta 20', detail: t }),
  BETA_LIMIT_CHANGED: (m) => ({ title: 'Changed the Beta 20 daily limit', detail: `${Number(m.limit) || 0} questions each` }),
  ADMIN_AI_MODE_CHANGED: (m) => ({ title: `Switched own AI questions to ${m.paid ? 'Paid' : 'Free'}`, detail: '' }),
  PLAN_TOKENS_CHANGED: () => ({ title: 'Changed the plan token amounts', detail: '' }),
  USER_PLAN_CHANGED: (m) => ({ title: m.plan ? 'Gave a reader a paid plan' : 'Removed a reader’s paid plan', detail: m.plan ? `₹${String(m.plan).slice(1)}` : '' }),
  AI_STOPPED: () => ({ title: 'Stopped AI for all readers', detail: '' }),
  AI_STARTED: () => ({ title: 'Started AI again for readers', detail: '' }),
  BOOK_REQUEST_DONE: (m) => ({ title: 'Marked a book request done', detail: str(m.name) }),
  BOOK_REQUEST_REOPENED: (m) => ({ title: 'Reopened a book request', detail: str(m.name) }),
  FEEDBACK_REOPENED: () => ({ title: 'Reopened a poor rating', detail: '' }),
};

function humanize(action: string): string {
  const t = action.replace(/_/g, ' ').toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export async function getActivityPage(query: ActivityQuery = {}): Promise<ActivityPage> {
  const limit = Math.min(Math.max(query.limit ?? 40, 1), 100);
  const category = query.category ?? 'all';
  const client = createServiceRoleClient() ?? (await createServerSupabaseClient());

  const dayStart = (day: string, addDays: number) =>
    new Date(Date.parse(`${day}T00:00:00.000Z`) + addDays * 86_400_000 + (query.tzOffset ?? 0) * 60_000).toISOString();

  const range = <T extends { gte: (c: string, v: string) => T; lt: (c: string, v: string) => T }>(q: T): T => {
    let out = q;
    if (query.from) out = out.gte('created_at', dayStart(query.from, 0));
    if (query.to) out = out.lt('created_at', dayStart(query.to, 1));
    if (query.before) out = out.lt('created_at', query.before);
    return out;
  };

  const wantAdmin = category === 'all' || category === 'admin';
  const wantUser = category === 'all' || category === 'user';
  const wantLibrary = (category === 'all' || category === 'library') && !query.userId;
  const mine = <T extends { eq: (c: string, v: string) => T }>(q: T, column = 'user_id'): T =>
    query.userId ? q.eq(column, query.userId) : q;
  const empty = Promise.resolve({ data: [] as Row[] });

  const [audits, signups, reports, ratings, bookmarks, notes, chats, imports, searches] = await Promise.all([
    wantAdmin ? mine(range(client.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(limit)), 'actor_user_id') : empty,
    wantUser ? mine(range(client.from('profiles').select('id, full_name, user_code, created_at').order('created_at', { ascending: false }).limit(limit)), 'id') : empty,
    wantUser ? mine(range(client.from('text_reports').select('id, user_id, book_id, page_number, created_at').order('created_at', { ascending: false }).limit(limit))) : empty,
    wantUser ? mine(range(client.from('ai_feedback').select('id, user_id, rating, reason, question, created_at').order('created_at', { ascending: false }).limit(limit))) : empty,
    wantUser ? mine(range(client.from('bookmarks').select('id, user_id, bookmark_type, label, created_at').order('created_at', { ascending: false }).limit(limit))) : empty,
    wantUser ? mine(range(client.from('personal_notes').select('id, user_id, title, tags, created_at').order('created_at', { ascending: false }).limit(limit))) : empty,
    wantUser ? mine(range(client.from('conversations').select('id, user_id, title, created_at').order('created_at', { ascending: false }).limit(limit))) : empty,
    wantLibrary ? range(client.from('import_jobs').select('id, source_name, status, processed_items, total_items, created_at').order('created_at', { ascending: false }).limit(limit)) : empty,
    wantUser && query.includeSearches ? mine(range(client.from('search_history').select('id, user_id, query_text, created_at').order('created_at', { ascending: false }).limit(limit))) : empty,
  ]);

  // Names for actors and for the things an admin touched
  const userIds = new Set<string>();
  const bookIds = new Set<string>();
  const catIds = new Set<string>();
  for (const r of [...(audits.data || []), ...(reports.data || []), ...(ratings.data || []), ...(bookmarks.data || []), ...(notes.data || []), ...(chats.data || []), ...(searches.data || [])] as Row[]) {
    if (typeof r.actor_user_id === 'string') userIds.add(r.actor_user_id);
    if (typeof r.user_id === 'string') userIds.add(r.user_id);
    if (r.target_table === 'profiles' && typeof r.target_record_id === 'string') userIds.add(r.target_record_id);
    if (r.target_table === 'books' && typeof r.target_record_id === 'string') bookIds.add(r.target_record_id);
    if (r.target_table === 'categories' && typeof r.target_record_id === 'string') catIds.add(r.target_record_id);
    if (typeof r.book_id === 'string') bookIds.add(r.book_id);
  }
  const [profilesRes, booksRes] = await Promise.all([
    userIds.size ? client.from('profiles').select('id, full_name, user_code').in('id', [...userIds]) : empty,
    bookIds.size ? client.from('books').select('id, title_ar').in('id', [...bookIds]) : empty,
  ]);
  const who = new Map<string, string>(
    ((profilesRes.data || []) as Row[]).map((p) => [str(p.id), `${str(p.full_name, 'Reader')} (${str(p.user_code, 'FN')})`])
  );
  const bookName = new Map<string, string>(((booksRes.data || []) as Row[]).map((b) => [str(b.id), str(b.title_ar)]));
  const actorName = (id: unknown) => (typeof id === 'string' ? who.get(id) || 'Reader' : 'System');

  const events: ActivityEvent[] = [];

  for (const log of (audits.data || []) as Row[]) {
    const action = str(log.action, 'ADMIN_ACTION');
    const meta = (log.metadata && typeof log.metadata === 'object' ? log.metadata : {}) as Row;
    const tid = str(log.target_record_id);
    let target = '';
    if (log.target_table === 'profiles') target = who.get(tid) || '';
    else if (log.target_table === 'books') target = bookName.get(tid) || '';
    else if (log.target_table === 'text_reports') target = `report ${tid.slice(0, 8)}`;
    else target = tid ? `${tid.slice(0, 8)}…` : '';
    const text = AUDIT_TEXT[action]?.(meta, target) ?? { title: humanize(action), detail: target };
    events.push({
      id: `audit-${log.id}`,
      category: 'admin',
      kind: action,
      title: text.title,
      detail: text.detail,
      subject: action.startsWith('BOOK_STATUS_') && !meta.count ? str(meta.name, target) || undefined : undefined,
      actor: actorName(log.actor_user_id),
      created_at: str(log.created_at),
    });
  }

  for (const p of (signups.data || []) as Row[]) {
    events.push({
      id: `join-${p.id}`,
      category: 'user',
      kind: 'USER_JOINED',
      title: 'New reader joined',
      detail: '',
      subject: str(p.full_name, 'Reader'),
      actor: `${str(p.full_name, 'Reader')} (${str(p.user_code, 'FN')})`,
      created_at: str(p.created_at),
    });
  }
  for (const r of (reports.data || []) as Row[]) {
    events.push({
      id: `report-${r.id}`,
      category: 'user',
      kind: 'TEXT_REPORT_FILED',
      title: 'Reported a text error',
      detail: `${bookName.get(str(r.book_id)) || 'a book'} · page ${r.page_number}`,
      subject: bookName.get(str(r.book_id)) || undefined,
      actor: actorName(r.user_id),
      created_at: str(r.created_at),
    });
  }
  for (const f of (ratings.data || []) as Row[]) {
    const down = f.rating === 'down';
    events.push({
      id: `rating-${f.id}`,
      category: 'user',
      kind: down ? 'AI_RATED_DOWN' : 'AI_RATED_UP',
      title: down ? 'Rated an AI answer as not helpful' : 'Rated an AI answer as helpful',
      subject: short(str(f.question)) || undefined,
      detail: `${f.reason ? `${str(f.reason).replace('_', ' ')} · ` : ''}${short(str(f.question))}`,
      actor: actorName(f.user_id),
      created_at: str(f.created_at),
    });
  }
  for (const b of (bookmarks.data || []) as Row[]) {
    events.push({
      id: `bm-${b.id}`,
      category: 'user',
      kind: 'ADDED_BOOKMARK',
      title: b.bookmark_type === 'quotation' ? 'Saved a quotation' : 'Bookmarked a page',
      detail: short(str(b.label)),
      actor: actorName(b.user_id),
      created_at: str(b.created_at),
    });
  }
  for (const n of (notes.data || []) as Row[]) {
    const tags = Array.isArray(n.tags) ? (n.tags as string[]) : [];
    const kind = tags.includes('favorite_book') ? 'FAVORITED_BOOK' : tags.includes('annotation') ? 'ADDED_HIGHLIGHT' : 'CREATED_NOTE';
    events.push({
      id: `note-${n.id}`,
      category: 'user',
      kind,
      title: kind === 'FAVORITED_BOOK' ? 'Added a favourite book' : kind === 'ADDED_HIGHLIGHT' ? 'Added a highlight' : 'Wrote a note',
      detail: short(str(n.title)),
      actor: actorName(n.user_id),
      created_at: str(n.created_at),
    });
  }
  for (const c of (chats.data || []) as Row[]) {
    events.push({
      id: `chat-${c.id}`,
      category: 'user',
      kind: 'AI_RESEARCH_CHAT',
      title: 'Started an AI research chat',
      detail: short(str(c.title)),
      actor: actorName(c.user_id),
      created_at: str(c.created_at),
    });
  }
  for (const s of (searches.data || []) as Row[]) {
    events.push({
      id: `search-${s.id}`,
      category: 'user',
      kind: 'SEARCHED',
      title: 'Searched the library',
      detail: short(str(s.query_text)),
      actor: actorName(s.user_id),
      created_at: str(s.created_at),
    });
  }
  for (const j of (imports.data || []) as Row[]) {
    const status = str(j.status);
    events.push({
      id: `import-${j.id}`,
      category: 'library',
      kind: `IMPORT_${status.toUpperCase()}`,
      title: status === 'completed' ? 'Import finished' : status === 'failed' ? 'Import failed' : `Import ${status.replace('_', ' ')}`,
      detail: `${str(j.source_name)} · ${j.processed_items}/${j.total_items}`,
      actor: 'Import tool',
      created_at: str(j.created_at),
    });
  }

  events.sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  const page = events.slice(0, limit);
  // More may exist if any source returned a full page
  const anyFull = [audits, signups, reports, ratings, bookmarks, notes, chats, imports, searches].some(
    (r) => (r.data || []).length >= limit
  );
  const hasMore = events.length > limit || anyFull;
  return {
    events: page,
    nextBefore: hasMore && page.length > 0 ? page[page.length - 1].created_at : null,
  };
}
