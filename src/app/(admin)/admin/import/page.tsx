import { Upload, Clock } from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { ImportJobRecord } from '@/types/database';

export default async function AdminImportPage() {
  const ctx = await getAuthContext();
  let jobs: ImportJobRecord[] = [];

  if (ctx.isConfigured) {
    const supabase = await createServerSupabaseClient();
    const { data } = await supabase
      .from('import_jobs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(50);
    jobs = (data as ImportJobRecord[]) ?? [];
  }

  return (
    <div className="space-y-6">
      <div className="border-b border-border pb-5">
        <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
          <Upload className="w-6 h-6 text-primary" />
          <span>Book Import Pipeline • استيراد الشاملة والملفات</span>
        </h1>
        <p className="text-xs text-muted-foreground mt-1">
          Track modular Shamela 4 SQLite imports (and future PDF/TXT/DOCX uploads) via <code className="font-mono">public.import_jobs</code>.
        </p>
      </div>

      {jobs.length === 0 ? (
        <div className="rounded-2xl border border-border bg-surface p-10 text-center space-y-2">
          <Clock className="w-8 h-8 text-primary mx-auto" />
          <h2 className="text-base font-bold text-foreground">No Import Jobs Queued Yet</h2>
          <p className="text-xs text-muted-foreground max-w-lg mx-auto">
            In Phase 2, the local Python Shamela 4 importer will sync <code className="font-mono">master.db</code> and book <code className="font-mono">9059.db</code> (Tuhfat al-Muhtaj) as a draft job with live progress tracking and restart support here.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl border border-border bg-surface overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-muted/60 border-b border-border text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-semibold">Source</th>
                <th className="px-4 py-3 font-semibold">Type</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Progress</th>
                <th className="px-4 py-3 font-semibold">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {jobs.map((job) => (
                <tr key={job.id}>
                  <td className="px-4 py-3 font-semibold text-foreground">{job.source_name}</td>
                  <td className="px-4 py-3 uppercase font-mono">{job.source_type}</td>
                  <td className="px-4 py-3">
                    <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary font-semibold uppercase text-[10px]">
                      {job.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono">
                    {job.processed_items} / {job.total_items}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {new Date(job.created_at).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
