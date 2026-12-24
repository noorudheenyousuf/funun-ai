import { SlidersHorizontal } from 'lucide-react';
import { getDisplaySettings } from '@/lib/admin/displaySettings';
import { AdminPageHeader } from '@/components/admin/AdminPrimitives';
import { AdminPermissionsClient } from '@/components/admin/AdminPermissionsClient';

export default async function AdminPermissionsPage() {
  const s = await getDisplaySettings();
  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Display settings"
        subtitle="Choose what readers see on book and discipline cards. Search by English names keeps working either way."
        icon={SlidersHorizontal}
      />
      <AdminPermissionsClient
        initialBookEnglish={s.showBookEnglishNames}
        initialCategoryLocal={s.showCategoryLocalNames}
        initialCardFont={s.cardFont}
        initialProAndNotebook={s.showProAndNotebook}
        tableMissing={s.tableMissing}
      />
    </div>
  );
}
