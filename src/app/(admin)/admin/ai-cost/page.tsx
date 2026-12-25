import { getAuthContext } from '@/lib/auth/guards';
import { getAiCost } from '@/lib/admin/aiCost';
import { AiCostView } from '@/components/admin/AiCostView';

export const dynamic = 'force-dynamic';

export default async function AdminAiCostPage() {
  const ctx = await getAuthContext();
  return <AiCostView data={await getAiCost(ctx.isConfigured)} />;
}
