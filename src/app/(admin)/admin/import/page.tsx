import { History } from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import {
  AdminEmptyState,
  AdminPageHeader,
  AdminStatusBadge,
} from '@/components/admin/AdminPrimitives';
import type { ImportJobRecord } from '@/types/database';
import { AreaChart, BarList, CHART_COLORS, Donut, Gauge } from '@/components/admin/charts';

export default async function AdminImportPage() {
  const ctx = await getAuthContext();
  let jobs: ImportJobRecord[] = [];

  if (ctx.isConfigured) {
    const supabase = await createServerSupabaseClient();
    const { data } = await supabase
      .from('import_jobs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100);
    jobs = (data as ImportJobRecord[]) ?? [];
  }

  const statusCounts = new Map<string, number>();
  for (const j of jobs) statusCounts.set(j.status, (statusCounts.get(j.status) || 0) + 1);
  const statusColor: Record<string, string> = {
    completed: CHART_COLORS.green,
    running: CHART_COLORS.gold,
    validating: CHART_COLORS.gold,
    queued: '#d6c28a',
    failed: CHART_COLORS.red,
    cancelled: '#bdb8a8',
    skipped_duplicate: '#bdb8a8',
  };
  // last 14 days: jobs per day
  const jobDays: { key: string; label: string; n: number }[] = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date();
    d.setUTCHours(0, 0, 0, 0);
    d.setUTCDate(d.getUTCDate() - i);
    jobDays.push({
      key: d.toISOString().slice(0, 10),
      label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }),
      n: 0,
    });
  }
  for (const j of jobs) {
    const day = jobDays.find((d) => d.key === String(j.created_at).slice(0, 10));
    if (day) day.n += 1;
  }
  const totalFailedItems = jobs.reduce((n, j) => n + (j.failed_items || 0), 0);
  const totalProcessed = jobs.reduce((n, j) => n + (j.processed_items || 0), 0);

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Import History"
        subtitle="Track Shamela 4 SQLite batch imports, page progress, and failure reports from public.import_jobs."
        icon={History}
      />

      {jobs.length > 0 && (
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          <div className="rounded-2xl border border-[#E8E3D6] bg-white shadow-2xs p-4 sm:p-5 space-y-3">
            <h2 className="text-sm font-bold text-[#292929]">Jobs by status</h2>
            <Donut
              size={110}
              centerValue={String(jobs.length)}
              centerLabel="jobs"
              segments={Array.from(statusCounts.entries()).map(([k, v]) => ({
                label: k.replace('_', ' '),
                value: v,
                color: statusColor[k] || '#bdb8a8',
              }))}
            />
          </div>
          <div className="rounded-2xl border border-[#E8E3D6] bg-white shadow-2xs p-4 sm:p-5 lg:col-span-2">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold text-[#292929]">Imports, last 14 days</h2>
              <span className="text-[11px] text-[#777777]">
                {totalProcessed.toLocaleString()} items done ·{' '}
                <b className={totalFailedItems > 0 ? 'text-red-700' : 'text-[#292929]'}>
                  {totalFailedItems.toLocaleString()} failed
                </b>
              </span>
            </div>
            <AreaChart
              height={140}
              labels={jobDays.map((d) => d.label)}
              series={[{ name: 'Jobs', color: CHART_COLORS.gold, values: jobDays.map((d) => d.n) }]}
            />
          </div>
        </section>
      )}

      {jobs.length === 0 ? (
        <AdminEmptyState
          icon={History}
          title="No Import Jobs Recorded Yet"
          description="When Shamela 4 import jobs run, their progress, record counts, and error reports appear here."
        />
      ) : (
        <>
          {/* Mobile Import Cards (md:hidden) */}
          <div className="md:hidden space-y-3">
            {jobs.map((job) => {
              const pct =
                job.total_items > 0
                  ? Math.min(100, Math.round((job.processed_items / job.total_items) * 100))
                  : 0;
              return (
                <div
                  key={job.id}
                  className="rounded-2xl border border-[#E8E3D6] bg-white p-4 space-y-2.5 shadow-2xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#292929] truncate">
                      {job.source_name}
                    </span>
                    <AdminStatusBadge status={job.status} />
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="flex-1 h-1.5 rounded-full bg-[#F7F0DE] overflow-hidden">
                      <div className="h-full rounded-full bg-[#C29D3D]" style={{ width: `${pct}%` }} />
                    </div>
                    <span className="font-mono text-[11px] text-[#777777]">
                      {job.processed_items}/{job.total_items}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[#777777]">
                    <span className="uppercase font-mono">{job.source_type}</span>
                    <span>
                      {job.failed_items > 0 ? `${job.failed_items} failed · ` : ''}
                      {new Date(job.created_at).toLocaleDateString()}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Import History Table */}
          <div className="hidden md:block rounded-2xl border border-[#E8E3D6] bg-white overflow-x-auto shadow-2xs">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FCFBF7] border-b border-[#E8E3D6] text-[#777777]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Source / Book Name</th>
                  <th className="px-4 py-3 font-semibold">Type</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Progress</th>
                  <th className="px-4 py-3 font-semibold">Failed</th>
                  <th className="px-4 py-3 font-semibold">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E3D6]">
                {jobs.map((job) => {
                  const pct =
                    job.total_items > 0
                      ? Math.min(100, Math.round((job.processed_items / job.total_items) * 100))
                      : 0;
                  return (
                    <tr key={job.id} className="hover:bg-[#FCFBF7]">
                      <td className="px-4 py-3 font-semibold text-[#292929]">
                        <div>{job.source_name}</div>
                        {Array.isArray(job.error_report) && job.error_report.length > 0 && (
                          <p className="text-[10px] text-red-600 mt-0.5 truncate max-w-xs">
                            {job.error_report[0]?.message}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 uppercase font-mono text-[11px]">{job.source_type}</td>
                      <td className="px-4 py-3">
                        <AdminStatusBadge status={job.status} />
                      </td>
                      <td className="px-4 py-3 min-w-[140px]">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-1.5 rounded-full bg-[#F7F0DE] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#C29D3D]"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="font-mono text-[11px] text-[#777777]">
                            {job.processed_items}/{job.total_items}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-red-600">
                        {job.failed_items > 0 ? job.failed_items : '0'}
                      </td>
                      <td className="px-4 py-3 text-[#777777] whitespace-nowrap">
                        {new Date(job.created_at).toLocaleString()}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
