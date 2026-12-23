import { AdminBetaClient } from '@/components/admin/AdminBetaClient';
import { getBetaOverview } from '@/lib/admin/betaMembers';
import { requireAdminUser } from '@/lib/auth/guards';

export const dynamic = 'force-dynamic';

export default async function AdminBetaPage() {
  // The data below is read with the service role, so check here too and not only in the layout
  await requireAdminUser();
  return <AdminBetaClient initial={await getBetaOverview()} />;
}
