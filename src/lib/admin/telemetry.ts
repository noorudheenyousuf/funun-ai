// ============================================================================
// FUNUN AI — Server-Only Admin Console Telemetry & Statistics Aggregator
// Fetches real metrics from Supabase PostgreSQL, Supabase Storage, Qdrant Cloud,
// and server environment configuration. Never fabricates missing values.
// ============================================================================

import { createServerSupabaseClient } from '@/lib/supabase/server';
import { createServiceRoleClient } from '@/lib/supabase/admin';
import { getQdrantCollectionStatus, type QdrantCollectionTelemetry } from '@/lib/search/qdrant';
import { getDefaultGeminiModel, isProviderConfigured } from '@/lib/ai/providers';
import type { DatabaseStorageStats } from '@/components/admin/StorageMonitor';
import type { AuditLogRecord, BookRecord, ImportJobRecord } from '@/types/database';

export interface DailyMetricPoint {
  dateKey: string;
  label: string;
  aiRequests: number;
  textSearches: number;
}

export interface FileStorageTelemetry {
  checked: boolean;
  bucketCount: number;
  bucketNames: string[];
  /** Exact total file bytes if exposed by list APIs; null if unavailable */
  totalBytes: number | null;
  note: string;
}

export interface AdminTelemetrySnapshot {
  libraryStats: {
    totalBooks: number;
    publishedBooks: number;
    draftBooks: number;
    totalPages: number;
    totalAuthors: number;
    totalCategories: number;
    totalImportJobs: number;
    totalUsers: number;
  };
  storage: {
    database: DatabaseStorageStats | null;
    databaseRpcMissing: boolean;
    fileStorage: FileStorageTelemetry;
    qdrant: QdrantCollectionTelemetry;
  };
  aiUsage: {
    activeModel: string;
    providerConfigured: boolean;
    requestsToday: number;
    requestsLast7Days: number;
    requestsLast30Days: number;
    textSearchesToday: number;
    textSearchesLast7Days: number;
    textSearchesLast30Days: number;
    dailySeries: DailyMetricPoint[];
    /** Null when not tracked in DB */
    tokensUsed: number | null;
    estimatedCostUsd: number | null;
    failedRequests: number | null;
  };
  recentActivity: {
    recentBooks: Pick<BookRecord, 'id' | 'slug' | 'title_ar' | 'publication_status' | 'created_at' | 'updated_at'>[];
    recentImports: Pick<ImportJobRecord, 'id' | 'source_name' | 'source_type' | 'status' | 'processed_items' | 'total_items' | 'failed_items' | 'created_at'>[];
    recentAudits: Pick<AuditLogRecord, 'id' | 'action' | 'target_table' | 'created_at'>[];
  };
}

function toDayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function buildLast7DaysSkeleton(now: Date): DailyMetricPoint[] {
  const points: DailyMetricPoint[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now);
    d.setUTCHours(0, 0, 0, 0);
    d.setUTCDate(d.getUTCDate() - i);
    const key = toDayKey(d);
    const label = d.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
    points.push({ dateKey: key, label, aiRequests: 0, textSearches: 0 });
  }
  return points;
}

async function inspectFileStorage(): Promise<FileStorageTelemetry> {
  const adminClient = createServiceRoleClient();
  if (!adminClient) {
    return {
      checked: false,
      bucketCount: 0,
      bucketNames: [],
      totalBytes: null,
      note: 'Service role key not configured; bucket telemetry unavailable.',
    };
  }
  try {
    const { data: buckets, error } = await adminClient.storage.listBuckets();
    if (error || !buckets) {
      return {
        checked: false,
        bucketCount: 0,
        bucketNames: [],
        totalBytes: null,
        note: error?.message || 'Unable to query Supabase Storage buckets.',
      };
    }
    return {
      checked: true,
      bucketCount: buckets.length,
      bucketNames: buckets.map((b) => b.name),
      totalBytes: buckets.length === 0 ? 0 : null,
      note:
        buckets.length === 0
          ? 'No Supabase Storage buckets configured (books are stored in PostgreSQL).'
          : `${buckets.length} bucket(s) active; exact byte quota requires Supabase Management API.`,
    };
  } catch {
    return {
      checked: false,
      bucketCount: 0,
      bucketNames: [],
      totalBytes: null,
      note: 'Storage bucket check failed.',
    };
  }
}

export async function getAdminTelemetry(isConfigured: boolean): Promise<AdminTelemetrySnapshot> {
  const now = new Date();
  const todayKey = toDayKey(now);
  const sevenDaysAgo = new Date(now);
  sevenDaysAgo.setUTCDate(sevenDaysAgo.getUTCDate() - 6);
  sevenDaysAgo.setUTCHours(0, 0, 0, 0);
  const thirtyDaysAgo = new Date(now);
  thirtyDaysAgo.setUTCDate(thirtyDaysAgo.getUTCDate() - 29);
  thirtyDaysAgo.setUTCHours(0, 0, 0, 0);

  const dailySeries = buildLast7DaysSkeleton(now);
  const activeModel = getDefaultGeminiModel();
  const providerConfigured = isProviderConfigured('gemini');

  const qdrantPromise = getQdrantCollectionStatus();
  const fileStoragePromise = inspectFileStorage();

  if (!isConfigured) {
    const [qdrant, fileStorage] = await Promise.all([qdrantPromise, fileStoragePromise]);
    return {
      libraryStats: {
        totalBooks: 0,
        publishedBooks: 0,
        draftBooks: 0,
        totalPages: 0,
        totalAuthors: 0,
        totalCategories: 0,
        totalImportJobs: 0,
        totalUsers: 0,
      },
      storage: {
        database: null,
        databaseRpcMissing: false,
        fileStorage,
        qdrant,
      },
      aiUsage: {
        activeModel,
        providerConfigured,
        requestsToday: 0,
        requestsLast7Days: 0,
        requestsLast30Days: 0,
        textSearchesToday: 0,
        textSearchesLast7Days: 0,
        textSearchesLast30Days: 0,
        dailySeries,
        tokensUsed: null,
        estimatedCostUsd: null,
        failedRequests: null,
      },
      recentActivity: {
        recentBooks: [],
        recentImports: [],
        recentAudits: [],
      },
    };
  }

  const supabase = await createServerSupabaseClient();

  const [
    booksTotalRes,
    booksPubRes,
    booksDraftRes,
    pagesRes,
    authorsRes,
    categoriesRes,
    importJobsCountRes,
    usersRes,
    storageRes,
    aiMessagesRes,
    searchHistoryRes,
    recentBooksRes,
    recentImportsRes,
    recentAuditsRes,
    qdrant,
    fileStorage,
  ] = await Promise.all([
    supabase.from('books').select('id', { count: 'exact', head: true }),
    supabase.from('books').select('id', { count: 'exact', head: true }).eq('publication_status', 'published'),
    supabase.from('books').select('id', { count: 'exact', head: true }).eq('publication_status', 'draft'),
    supabase.from('pages').select('id', { count: 'exact', head: true }),
    supabase.from('authors').select('id', { count: 'exact', head: true }),
    supabase.from('categories').select('id', { count: 'exact', head: true }),
    supabase.from('import_jobs').select('id', { count: 'exact', head: true }),
    supabase.from('profiles').select('id', { count: 'exact', head: true }),
    supabase.rpc('get_database_storage_stats'),
    supabase
      .from('messages')
      .select('created_at')
      .eq('role', 'assistant')
      .gte('created_at', thirtyDaysAgo.toISOString()),
    supabase
      .from('search_history')
      .select('created_at')
      .gte('created_at', thirtyDaysAgo.toISOString()),
    supabase
      .from('books')
      .select('id, slug, title_ar, publication_status, created_at, updated_at')
      .order('created_at', { ascending: false })
      .limit(5),
    supabase
      .from('import_jobs')
      .select('id, source_name, source_type, status, processed_items, total_items, failed_items, created_at')
      .order('created_at', { ascending: false })
      .limit(5),
    supabase
      .from('audit_logs')
      .select('id, action, target_table, created_at')
      .order('created_at', { ascending: false })
      .limit(6),
    qdrantPromise,
    fileStoragePromise,
  ]);

  let database: DatabaseStorageStats | null = null;
  let databaseRpcMissing = false;
  if (storageRes.error) {
    databaseRpcMissing = true;
  } else if (storageRes.data) {
    database = storageRes.data as DatabaseStorageStats;
  }

  // Aggregate AI requests (messages.role = 'assistant')
  const dayMap = new Map(dailySeries.map((d) => [d.dateKey, d]));
  let requestsToday = 0;
  let requestsLast7Days = 0;
  const aiRows = Array.isArray(aiMessagesRes.data) ? aiMessagesRes.data : [];
  for (const row of aiRows) {
    const createdAt = typeof row.created_at === 'string' ? row.created_at : '';
    const key = createdAt.slice(0, 10);
    if (!key) continue;
    if (key === todayKey) requestsToday++;
    const bucket = dayMap.get(key);
    if (bucket) {
      bucket.aiRequests++;
      requestsLast7Days++;
    }
  }

  // Aggregate Text Search requests separately (search_history)
  let textSearchesToday = 0;
  let textSearchesLast7Days = 0;
  const searchRows = Array.isArray(searchHistoryRes.data) ? searchHistoryRes.data : [];
  for (const row of searchRows) {
    const createdAt = typeof row.created_at === 'string' ? row.created_at : '';
    const key = createdAt.slice(0, 10);
    if (!key) continue;
    if (key === todayKey) textSearchesToday++;
    const bucket = dayMap.get(key);
    if (bucket) {
      bucket.textSearches++;
      textSearchesLast7Days++;
    }
  }

  return {
    libraryStats: {
      totalBooks: booksTotalRes.count ?? 0,
      publishedBooks: booksPubRes.count ?? 0,
      draftBooks: booksDraftRes.count ?? 0,
      totalPages: pagesRes.count ?? database?.pages_count ?? 0,
      totalAuthors: authorsRes.count ?? 0,
      totalCategories: categoriesRes.count ?? 0,
      totalImportJobs: importJobsCountRes.count ?? 0,
      totalUsers: usersRes.count ?? 0,
    },
    storage: {
      database,
      databaseRpcMissing,
      fileStorage,
      qdrant,
    },
    aiUsage: {
      activeModel,
      providerConfigured,
      requestsToday,
      requestsLast7Days,
      requestsLast30Days: aiRows.length,
      textSearchesToday,
      textSearchesLast7Days,
      textSearchesLast30Days: searchRows.length,
      dailySeries,
      tokensUsed: null,
      estimatedCostUsd: null,
      failedRequests: null,
    },
    recentActivity: {
      recentBooks: (recentBooksRes.data as AdminTelemetrySnapshot['recentActivity']['recentBooks']) ?? [],
      recentImports: (recentImportsRes.data as AdminTelemetrySnapshot['recentActivity']['recentImports']) ?? [],
      recentAudits: (recentAuditsRes.data as AdminTelemetrySnapshot['recentActivity']['recentAudits']) ?? [],
    },
  };
}

export interface UserStorageBreakdown {
  bookmarksCount: number;
  bookmarksBytes: number;
  notesCount: number;
  notesBytes: number;
  annotationsCount: number;
  annotationsBytes: number;
  aiChatsCount: number;
  aiChatsBytes: number;
  searchesCount: number;
  searchesBytes: number;
  favoritesCount: number;
  totalBytes: number;
  /** AI answers received today (UTC) and in the last 7 days */
  aiAnswersToday: number;
  aiAnswers7d: number;
  /** Latest sign of activity (AI answer, search or note), ISO string */
  lastActiveAt: string | null;
}

function estimateJsonBytes(val: unknown): number {
  try {
    return Buffer.byteLength(JSON.stringify(val), 'utf8');
  } catch {
    return 0;
  }
}

/**
 * Computes per-user database storage consumption across bookmarks, notes,
 * annotations, AI conversations/messages, search history, and recent/favorites.
 */
export async function getPerUserStorageMap(
  userIds: string[],
  recentCountByUser: Map<string, number>
): Promise<Record<string, UserStorageBreakdown>> {
  const result: Record<string, UserStorageBreakdown> = {};
  for (const id of userIds) {
    result[id] = {
      bookmarksCount: 0,
      bookmarksBytes: 0,
      notesCount: 0,
      notesBytes: 0,
      annotationsCount: 0,
      annotationsBytes: 0,
      aiChatsCount: 0,
      aiChatsBytes: 0,
      searchesCount: 0,
      searchesBytes: 0,
      favoritesCount: recentCountByUser.get(id) ?? 0,
      totalBytes: (recentCountByUser.get(id) ?? 0) * 180,
      aiAnswersToday: 0,
      aiAnswers7d: 0,
      lastActiveAt: null,
    };
  }
  if (userIds.length === 0) return result;

  const client = createServiceRoleClient() ?? (await createServerSupabaseClient());
  const startOfToday = new Date();
  startOfToday.setUTCHours(0, 0, 0, 0);
  const todayStart = startOfToday.getTime();
  const weekStart = todayStart - 6 * 86400000;
  const touch = (entry: UserStorageBreakdown, iso: string) => {
    if (!entry.lastActiveAt || iso > entry.lastActiveAt) entry.lastActiveAt = iso;
  };

  const [bmRes, notesRes, convRes, searchRes] = await Promise.all([
    client
      .from('bookmarks')
      .select('user_id, quoted_original_text, label')
      .in('user_id', userIds)
      .limit(2000),
    client
      .from('personal_notes')
      .select('user_id, title, content, tags')
      .in('user_id', userIds)
      .limit(2000),
    client
      .from('conversations')
      .select('id, user_id, title')
      .in('user_id', userIds)
      .limit(1000),
    client
      .from('search_history')
      .select('user_id, query_text, filters, created_at')
      .in('user_id', userIds)
      .limit(2000),
  ]);

  for (const row of bmRes.data || []) {
    const entry = result[row.user_id as string];
    if (!entry) continue;
    const bytes = 128 + estimateJsonBytes(row);
    entry.bookmarksCount += 1;
    entry.bookmarksBytes += bytes;
    entry.totalBytes += bytes;
  }

  for (const row of notesRes.data || []) {
    const entry = result[row.user_id as string];
    if (!entry) continue;
    const tags = Array.isArray(row.tags) ? (row.tags as string[]) : [];
    const isAnnotation =
      tags.includes('annotation') || tags.includes('highlight') || tags.includes('notebook');
    const bytes = 160 + estimateJsonBytes(row);
    if (isAnnotation) {
      entry.annotationsCount += 1;
      entry.annotationsBytes += bytes;
    } else {
      entry.notesCount += 1;
      entry.notesBytes += bytes;
    }
    entry.totalBytes += bytes;
  }

  const convOwner = new Map<string, string>();
  const convIds: string[] = [];
  for (const row of convRes.data || []) {
    const uid = row.user_id as string;
    const cid = row.id as string;
    const entry = result[uid];
    if (!entry) continue;
    convOwner.set(cid, uid);
    convIds.push(cid);
    const bytes = 128 + estimateJsonBytes(row);
    entry.aiChatsCount += 1;
    entry.aiChatsBytes += bytes;
    entry.totalBytes += bytes;
  }

  if (convIds.length > 0) {
    const msgRes = await client
      .from('messages')
      .select('conversation_id, content, citations, role, created_at')
      .in('conversation_id', convIds.slice(0, 500))
      .order('created_at', { ascending: false })
      .limit(3000);
    for (const msg of msgRes.data || []) {
      const uid = convOwner.get(msg.conversation_id as string);
      if (!uid || !result[uid]) continue;
      const bytes = 128 + estimateJsonBytes(msg);
      result[uid].aiChatsBytes += bytes;
      result[uid].totalBytes += bytes;
      if (msg.role === 'assistant' && typeof msg.created_at === 'string') {
        const t = Date.parse(msg.created_at);
        if (t >= todayStart) result[uid].aiAnswersToday += 1;
        if (t >= weekStart) result[uid].aiAnswers7d += 1;
        touch(result[uid], msg.created_at);
      }
    }
  }

  for (const row of searchRes.data || []) {
    const entry = result[row.user_id as string];
    if (!entry) continue;
    const bytes = 96 + estimateJsonBytes(row);
    entry.searchesCount += 1;
    entry.searchesBytes += bytes;
    entry.totalBytes += bytes;
    if (typeof row.created_at === 'string') touch(entry, row.created_at);
  }

  return result;
}

export interface UnifiedActivityEvent {
  id: string;
  category: 'admin' | 'user' | 'library';
  action: string;
  actor: string;
  resource: string;
  details: string;
  created_at: string;
}

/**
 * Combines Admin audit logs and User activities (notes, bookmarks, AI chats, searches, imports)
 * into a single chronological activity stream with Date, Time, Actor, and Details.
 */
export async function getUnifiedActivityFeed(limit = 60): Promise<UnifiedActivityEvent[]> {
  const client = createServiceRoleClient() ?? (await createServerSupabaseClient());

  const [auditsRes, profilesRes, bmRes, notesRes, convRes, importsRes] = await Promise.all([
    client.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(40),
    client.from('profiles').select('id, full_name, user_code').limit(300),
    client
      .from('bookmarks')
      .select('id, user_id, bookmark_type, label, created_at')
      .order('created_at', { ascending: false })
      .limit(20),
    client
      .from('personal_notes')
      .select('id, user_id, title, tags, created_at')
      .order('created_at', { ascending: false })
      .limit(20),
    client
      .from('conversations')
      .select('id, user_id, title, created_at')
      .order('created_at', { ascending: false })
      .limit(20),
    client
      .from('import_jobs')
      .select('id, source_name, source_type, status, processed_items, total_items, created_at')
      .order('created_at', { ascending: false })
      .limit(15),
  ]);

  const userLabel = new Map<string, string>();
  for (const p of profilesRes.data || []) {
    userLabel.set(
      p.id as string,
      `${(p.full_name as string) || 'Scholar'} (${(p.user_code as string) || 'FN'})`
    );
  }

  const events: UnifiedActivityEvent[] = [];

  for (const log of auditsRes.data || []) {
    const actorId = log.actor_user_id as string | null;
    events.push({
      id: `audit-${log.id}`,
      category: 'admin',
      action: String(log.action || 'ADMIN_ACTION'),
      actor: actorId ? userLabel.get(actorId) || `${actorId.slice(0, 8)}…` : 'System',
      resource: String(log.target_table || 'system'),
      details: log.target_record_id ? `Record ${String(log.target_record_id).slice(0, 8)}…` : 'Admin mutation',
      created_at: String(log.created_at),
    });
  }

  for (const bm of bmRes.data || []) {
    const uid = bm.user_id as string;
    events.push({
      id: `bm-${bm.id}`,
      category: 'user',
      action: 'ADDED_BOOKMARK',
      actor: userLabel.get(uid) || 'Scholar',
      resource: 'bookmarks',
      details: (bm.label as string) || `${bm.bookmark_type} bookmark`,
      created_at: String(bm.created_at),
    });
  }

  for (const note of notesRes.data || []) {
    const uid = note.user_id as string;
    const tags = Array.isArray(note.tags) ? (note.tags as string[]) : [];
    const isAnn = tags.includes('annotation') || tags.includes('highlight');
    events.push({
      id: `note-${note.id}`,
      category: 'user',
      action: isAnn ? 'ADDED_ANNOTATION' : 'CREATED_NOTE',
      actor: userLabel.get(uid) || 'Scholar',
      resource: 'personal_notes',
      details: (note.title as string) || 'Study note',
      created_at: String(note.created_at),
    });
  }

  for (const conv of convRes.data || []) {
    const uid = conv.user_id as string;
    events.push({
      id: `conv-${conv.id}`,
      category: 'user',
      action: 'AI_RESEARCH_CHAT',
      actor: userLabel.get(uid) || 'Scholar',
      resource: 'conversations',
      details: (conv.title as string) || 'Scholarly AI question',
      created_at: String(conv.created_at),
    });
  }

  for (const imp of importsRes.data || []) {
    events.push({
      id: `imp-${imp.id}`,
      category: 'library',
      action: `IMPORT_${String(imp.status || '').toUpperCase()}`,
      actor: 'Import Pipeline',
      resource: 'import_jobs',
      details: `${imp.source_name} (${imp.processed_items}/${imp.total_items})`,
      created_at: String(imp.created_at),
    });
  }

  events.sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  return events.slice(0, limit);
}
