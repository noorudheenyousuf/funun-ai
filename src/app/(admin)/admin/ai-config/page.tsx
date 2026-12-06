import { Cpu, Lock } from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getDefaultGeminiModel, isProviderConfigured } from '@/lib/ai/providers';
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
      <div className="border-b border-border pb-5">
        <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
          <Cpu className="w-6 h-6 text-primary" />
          <span>AI Engine Configuration</span>
        </h1>
        <p className="text-xs text-muted-foreground mt-1">
          Funun AI runs exclusively on Google Gemini ({defaultModel}) with Qdrant Cloud exhaustive retrieval. Secret API keys live strictly in server environment variables.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-border bg-surface p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase text-primary">gemini</span>
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                hasKey
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                  : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
              }`}
            >
              {hasKey ? 'KEY SET ON SERVER' : 'ENV KEY PENDING'}
            </span>
          </div>
          <div>
            <h3 className="text-base font-bold text-foreground">
              {dbRow?.display_name || 'Google Gemini'}
            </h3>
            <p dir="rtl" lang="ar" className="text-xs font-arabic text-muted-foreground">
              {dbRow?.display_name_ar || 'جوجل جيميناي (Gemini 4 Hydrogen)'}
            </p>
          </div>
          <div className="text-xs font-mono text-muted-foreground pt-2 border-t border-border">
            Active Model: <strong className="text-foreground">{defaultModel}</strong>
          </div>
          <div className="text-[11px] text-muted-foreground flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-primary" />
            <span>
              Server env: <code className="font-mono">GEMINI_API_KEY</code>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
