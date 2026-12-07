import { Cpu, Lock } from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getDefaultGeminiModel, isProviderConfigured } from '@/lib/ai/providers';
import { AdminPageHeader, AdminStatusBadge } from '@/components/admin/AdminPrimitives';
import type { AIProviderSettingRecord } from '@/types/database';

export default async function AdminAIConfigPage() {
  const ctx = await getAuthContext();
  let dbProviders: AIProviderSettingRecord[] = [];

  if (ctx.isConfigured) {
    const supabase = await createServerSupabaseClient();
    const { data } = await supabase.from('ai_provider_settings').select('*');
    dbProviders = (data as AIProviderSettingRecord[]) ?? [];
  }

  const defaultModel = getDefaultGeminiModel();
  const hasKey = isProviderConfigured('gemini');
  const dbRow = dbProviders.find((d) => d.provider_key === 'gemini');

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="AI Configuration"
        subtitle={`Funun AI runs on Google Gemini (${defaultModel}) with Qdrant Cloud exhaustive retrieval. API keys stay strictly in server environment variables.`}
        icon={Cpu}
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-[#E8E3D6] dark:border-border bg-white dark:bg-surface p-5 space-y-3 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase text-[#967323] dark:text-primary">
              gemini
            </span>
            <AdminStatusBadge
              status={hasKey ? 'active' : 'pending'}
              label={hasKey ? 'KEY SET ON SERVER' : 'ENV KEY PENDING'}
            />
          </div>
          <div>
            <h3 className="text-base font-bold text-[#292929] dark:text-foreground">
              {dbRow?.display_name || 'Google Gemini'}
            </h3>
            <p dir="rtl" lang="ar" className="text-xs font-arabic text-[#777777]">
              {dbRow?.display_name_ar || 'جوجل جيميناي (Gemini 4 Hydrogen)'}
            </p>
          </div>
          <div className="text-xs font-mono text-[#777777] pt-2 border-t border-[#E8E3D6] dark:border-border">
            Active Model: <strong className="text-[#292929] dark:text-foreground">{defaultModel}</strong>
          </div>
          <div className="text-[11px] text-[#777777] flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-[#C29D3D]" />
            <span>
              Server env: <code className="font-mono">GEMINI_API_KEY</code> (hidden)
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
