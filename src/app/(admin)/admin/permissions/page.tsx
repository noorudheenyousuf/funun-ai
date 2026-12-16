import { SlidersHorizontal } from 'lucide-react';
import { getShowBookEnglishNames } from '@/lib/admin/displaySettings';
import { AdminPageHeader } from '@/components/admin/AdminPrimitives';
import { AdminPermissionsClient } from '@/components/admin/AdminPermissionsClient';

export default async function AdminPermissionsPage() {
  const { enabled, tableMissing } = await getShowBookEnglishNames();

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Permissions & Display"
        subtitle="Control global library card display options without affecting search capabilities."
        icon={SlidersHorizontal}
      />

      <AdminPermissionsClient initialShowEnglish={enabled} tableMissing={tableMissing} />
    </div>
  );
}
