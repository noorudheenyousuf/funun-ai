import { requireAdminUser } from '@/lib/auth/guards';
import { getAiCost } from '@/lib/admin/aiCost';
import { AiCostView } from '@/components/admin/AiCostView';

export const dynamic = 'force-dynamic';

export default async function AdminAiCostPage() {
  // Payments are read with the service role, so check here too and not only in the layout
  const ctx = await requireAdminUser();
  return <AiCostView data={await getAiCost(ctx.isConfigured)} />;
}
