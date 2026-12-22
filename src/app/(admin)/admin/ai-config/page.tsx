import { getAuthContext } from '@/lib/auth/guards';
import { getFreeDailyAiLimit } from '@/lib/ai/providers';
import { getModelUsage } from '@/lib/admin/modelUsage';
import { ModelUsageView } from '@/components/admin/ModelUsageView';

export const dynamic = 'force-dynamic';

export default async function AdminAIConfigPage() {
  const ctx = await getAuthContext();
  return <ModelUsageView usage={await getModelUsage(ctx.isConfigured)} dailyLimit={getFreeDailyAiLimit()} />;
}
