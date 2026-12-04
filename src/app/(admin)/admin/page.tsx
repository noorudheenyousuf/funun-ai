import Link from 'next/link';
import {
  BookOpen,
  Users,
  Layers,
  Upload,
  UserCog,
  Cpu,
  PlusCircle,
  Database,
} from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { StorageMonitor, type DatabaseStorageStats } from '@/components/admin/StorageMonitor';

export default async function AdminOverviewPage() {
  const ctx = await getAuthContext();

  let stats = {
    books: 0,
    authors: 0,
    categories: 10,
    users: 0,
    importJobs: 0,
    aiProviders: 3,
  };
  let storageStats: DatabaseStorageStats | null = null;
  let storageRpcMissing = false;

  if (ctx.isConfigured) {
    const supabase = await createServerSupabaseClient();
    const [b, a, c, u, j, p, storageRes] = await Promise.all([
      supabase.from('books').select('id', { count: 'exact', head: true }),
      supabase.from('authors').select('id', { count: 'exact', head: true }),
      supabase.from('categories').select('id', { count: 'exact', head: true }),
      supabase.from('profiles').select('id', { count: 'exact', head: true }),
      supabase.from('import_jobs').select('id', { count: 'exact', head: true }),
      supabase.from('ai_provider_settings').select('id', { count: 'exact', head: true }),
      supabase.rpc('get_database_storage_stats'),
    ]);

    stats = {
      books: b.count ?? 0,
      authors: a.count ?? 0,
      categories: c.count ?? 10,
      users: u.count ?? 0,
      importJobs: j.count ?? 0,
      aiProviders: p.count ?? 3,
    };

    if (storageRes.error) {
      storageRpcMissing = true;
    } else if (storageRes.data) {
      storageStats = storageRes.data as DatabaseStorageStats;
    }
  }

  const cards = [
    { label: 'Total Books', value: stats.books, icon: BookOpen, href: '/admin/books' },
    { label: 'Authors', value: stats.authors, icon: Users, href: '/admin/authors' },
    { label: 'Categories', value: stats.categories, icon: Layers, href: '/admin/categories' },
    { label: 'Registered Users', value: stats.users, icon: UserCog, href: '/admin/users' },
    { label: 'Import Jobs', value: stats.importJobs, icon: Upload, href: '/admin/import' },
    { label: 'AI Providers', value: stats.aiProviders, icon: Cpu, href: '/admin/ai-config' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-5">
        <div>
          <h1 className="text-2xl font-bold text-foreground">
            Admin Overview • نظرة عامة
          </h1>
          <p className="text-xs text-muted-foreground mt-1">
            Live platform metrics across the shared Islamic library, Shamela import pipeline, and user roles.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href="/admin/books/new"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary-hover"
          >
            <PlusCircle className="w-4 h-4" />
            <span>Add New Book</span>
          </Link>
          <Link
            href="/admin/import"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-border bg-surface text-xs font-semibold text-foreground hover:border-primary/40"
          >
            <Upload className="w-4 h-4 text-primary" />
            <span>Import Pipeline</span>
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.label}
              href={card.href}
              className="rounded-2xl border border-border bg-surface p-5 hover:border-primary/40 transition-all space-y-2"
            >
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>{card.label}</span>
                <Icon className="w-4 h-4 text-primary" />
              </div>
              <p className="text-3xl font-bold text-foreground">{card.value}</p>
            </Link>
          );
        })}
      </div>

      {/* Live Supabase Storage Gauge Strip */}
      <StorageMonitor stats={storageStats} rpcMissing={storageRpcMissing} compact />

      <div className="rounded-2xl border border-border bg-surface p-6 flex items-start gap-3">
        <Database className="w-5 h-5 text-primary shrink-0 mt-0.5" />
        <div className="space-y-1 text-xs">
          <h2 className="font-bold text-foreground text-sm">
            20-Table PostgreSQL + pgvector Schema Ready
          </h2>
          <p className="text-muted-foreground leading-relaxed">
            All shared library mutations are protected by Supabase Row-Level Security (<code className="font-mono">is_admin()</code>) and audited in <code className="font-mono">public.audit_logs</code>.
          </p>
        </div>
      </div>
    </div>
  );
}
