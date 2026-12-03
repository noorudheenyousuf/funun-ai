import { Database, ShieldCheck } from 'lucide-react';

const SCHEMA_TABLES = [
  'profiles',
  'user_roles',
  'categories',
  'authors',
  'books',
  'book_authors',
  'book_editions',
  'volumes',
  'pages',
  'book_sections',
  'text_blocks',
  'embeddings',
  'conversations',
  'messages',
  'bookmarks',
  'personal_notes',
  'search_history',
  'import_jobs',
  'ai_provider_settings',
  'audit_logs',
];

export default function AdminStatisticsPage() {
  return (
    <div className="space-y-6">
      <div className="border-b border-border pb-5">
        <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
          <Database className="w-6 h-6 text-primary" />
          <span>Database &amp; pgvector Statistics • إحصاءات قاعدة البيانات</span>
        </h1>
        <p className="text-xs text-muted-foreground mt-1">
          Normalized 20-table PostgreSQL + pgvector relational architecture with Row-Level Security enabled on every table.
        </p>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-3">
        {SCHEMA_TABLES.map((table, i) => (
          <div
            key={table}
            className="rounded-xl border border-border bg-surface p-3.5 flex items-center justify-between gap-2"
          >
            <div>
              <div className="text-[10px] font-mono text-muted-foreground">
                #{String(i + 1).padStart(2, '0')}
              </div>
              <div className="text-xs font-mono font-bold text-foreground">{table}</div>
            </div>
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
          </div>
        ))}
      </div>
    </div>
  );
}
