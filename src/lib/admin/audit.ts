// Server-only: one place to record admin changes in audit_logs.
// Failures are swallowed on purpose; a log write must never block the change itself.

import type { SupabaseClient } from '@supabase/supabase-js';

export interface AdminAuditEntry {
  actorId: string;
  /** e.g. BOOK_STATUS_PUBLISHED, CATEGORY_CREATED */
  action: string;
  table: string;
  recordId?: string | null;
  /** What changed: { from, to, name, count ... } shown on the Activity log page */
  metadata?: Record<string, unknown>;
}

export async function writeAdminAudit(client: SupabaseClient, entry: AdminAuditEntry): Promise<void> {
  try {
    await client.from('audit_logs').insert({
      actor_user_id: entry.actorId,
      action: entry.action,
      target_table: entry.table,
      target_record_id: entry.recordId ?? null,
      metadata: entry.metadata ?? {},
    });
  } catch {
    /* ignore */
  }
}
