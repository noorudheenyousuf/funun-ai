import { SlidersHorizontal } from 'lucide-react';
import { requireAdminUser } from '@/lib/auth/guards';
import { getDisplaySettings } from '@/lib/admin/displaySettings';
import { getNotebookAccessMode } from '@/lib/notebooks/access';
import { BETA_LIMITS } from '@/lib/notebooks/sourceTypes';
import { NOTEBOOK_LIMITS } from '@/lib/ai/safety';
import { createServiceRoleClient } from '@/lib/supabase/admin';
import { AdminPageHeader } from '@/components/admin/AdminPrimitives';
import { AdminPermissionsClient } from '@/components/admin/AdminPermissionsClient';
import { NotebookAccessCard, type NotebookReader } from '@/components/admin/NotebookAccessCard';

async function getNotebookReaders(): Promise<{ readers: NotebookReader[]; tableMissing: boolean }> {
  const db = createServiceRoleClient();
  if (!db) return { readers: [], tableMissing: true };
  const [profiles, admins, testers, uploads] = await Promise.all([
    db.from('profiles').select('id, full_name, email').eq('is_active', true).order('full_name').limit(500),
    db.from('user_roles').select('user_id').eq('role', 'ADMIN'),
    db.from('notebook_testers').select('user_id'),
    db.from('notebook_uploads').select('id').limit(1),
  ]);
  const adminIds = new Set((admins.data || []).map((r) => r.user_id));
  const testerIds = new Set((testers.data || []).map((r) => r.user_id));
  return {
    readers: (profiles.data || [])
      .filter((p) => !adminIds.has(p.id))
      .map((p) => ({ id: p.id, name: p.full_name || '', email: p.email || '', tester: testerIds.has(p.id) })),
    tableMissing: Boolean(testers.error || uploads.error),
  };
}

export default async function AdminPermissionsPage() {
  await requireAdminUser();
  const [s, mode, notebook] = await Promise.all([getDisplaySettings(), getNotebookAccessMode(), getNotebookReaders()]);
  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Display settings"
        subtitle="Choose what readers see on book and discipline cards, and who can use the notebook."
        icon={SlidersHorizontal}
      />
      <AdminPermissionsClient
        initialBookEnglish={s.showBookEnglishNames}
        initialCategoryLocal={s.showCategoryLocalNames}
        initialCardFont={s.cardFont}
        initialCategoryFont={s.categoryFont}
        initialProAndNotebook={s.showProAndNotebook}
        initialSalesPaused={s.proSalesPaused}
        tableMissing={s.tableMissing}
      />
      <NotebookAccessCard
        initialMode={mode}
        initialReaders={notebook.readers}
        tableMissing={notebook.tableMissing}
        limits={`Free readers get ${NOTEBOOK_LIMITS.FREE_MONTHLY_TOTAL} questions a month and can keep ${BETA_LIMITS.filesPerUser} PDF or Word files of up to ${BETA_LIMITS.pages} pages. All readers together can add ${BETA_LIMITS.filesPerDay} files a day.`}
      />
    </div>
  );
}
