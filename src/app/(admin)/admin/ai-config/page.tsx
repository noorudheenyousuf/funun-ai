import { getAuthContext } from '@/lib/auth/guards';
import { getFreeDailyAiLimit } from '@/lib/ai/providers';
import { getModelUsage } from '@/lib/admin/modelUsage';
import { getAdminPaidMode, getPlanTokens, getQuestionTokens } from '@/lib/ai/planStore';
import { anthropicKey, paidGeminiKey } from '@/lib/ai/tier';
import { ModelUsageView } from '@/components/admin/ModelUsageView';
import { AiPlanCard } from '@/components/admin/AiPlanCard';

export const dynamic = 'force-dynamic';

export default async function AdminAIConfigPage() {
  const ctx = await getAuthContext();
  const [usage, adminPaid, tokens, question] = await Promise.all([
    getModelUsage(ctx.isConfigured),
    getAdminPaidMode(),
    getPlanTokens(),
    getQuestionTokens(),
  ]);
  return (
    <div className="space-y-2.5 lg:space-y-3">
      <ModelUsageView usage={usage} dailyLimit={getFreeDailyAiLimit()} />
      <div className="max-w-xl lg:max-w-none mx-auto grid grid-cols-1 lg:grid-cols-2 gap-2.5 lg:gap-3 items-start">
        <AiPlanCard adminPaid={adminPaid} tokens={tokens} question={question} keys={{ gemini: Boolean(paidGeminiKey()), claude: Boolean(anthropicKey()) }} />
      </div>
    </div>
  );
}
