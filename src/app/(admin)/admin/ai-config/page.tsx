import { Cpu, Lock } from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { AIProviderSettingRecord } from '@/types/database';

const DEFAULT_PROVIDERS = [
  {
    provider_key: 'gemini',
    display_name: 'Google Gemini',
    display_name_ar: 'جوجل جيميناي (Gemini)',
    is_enabled: true,
    default_model: 'gemini-2.5-pro',
    envKey: 'GEMINI_API_KEY',
  },
  {
    provider_key: 'openai',
    display_name: 'OpenAI ChatGPT',
    display_name_ar: 'أوبن إيه آي (ChatGPT)',
    is_enabled: true,
    default_model: 'gpt-4o',
    envKey: 'OPENAI_API_KEY',
  },
  {
    provider_key: 'anthropic',
    display_name: 'Anthropic Claude',
    display_name_ar: 'أنثروبيك كلود (Claude)',
    is_enabled: true,
    default_model: 'claude-3-7-sonnet-latest',
    envKey: 'ANTHROPIC_API_KEY',
  },
];

export default async function AdminAIConfigPage() {
  const ctx = await getAuthContext();
  let dbProviders: AIProviderSettingRecord[] = [];

  if (ctx.isConfigured) {
    const supabase = await createServerSupabaseClient();
    const { data } = await supabase.from('ai_provider_settings').select('*');
    dbProviders = (data as AIProviderSettingRecord[]) ?? [];
  }

  const keyStatus: Record<string, boolean> = {
    gemini: Boolean(process.env.GEMINI_API_KEY && !process.env.GEMINI_API_KEY.includes('your-')),
    openai: Boolean(process.env.OPENAI_API_KEY && !process.env.OPENAI_API_KEY.includes('your-')),
    anthropic: Boolean(process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_API_KEY.includes('your-')),
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-border pb-5">
        <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
          <Cpu className="w-6 h-6 text-primary" />
          <span>AI Provider Configuration • إعدادات مزودي الذكاء الاصطناعي</span>
        </h1>
        <p className="text-xs text-muted-foreground mt-1">
          Unified multi-provider registry for Gemini, ChatGPT, and Claude. Secret API keys live strictly in server environment variables and are never exposed to the browser.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {DEFAULT_PROVIDERS.map((p) => {
          const dbRow = dbProviders.find((d) => d.provider_key === p.provider_key);
          const hasKey = keyStatus[p.provider_key];
          return (
            <div key={p.provider_key} className="rounded-2xl border border-border bg-surface p-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase text-primary">{p.provider_key}</span>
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
                <h3 className="text-base font-bold text-foreground">{dbRow?.display_name || p.display_name}</h3>
                <p dir="rtl" lang="ar" className="text-xs font-arabic text-muted-foreground">
                  {dbRow?.display_name_ar || p.display_name_ar}
                </p>
              </div>
              <div className="text-xs font-mono text-muted-foreground pt-2 border-t border-border">
                Default Model: <strong className="text-foreground">{dbRow?.default_model || p.default_model}</strong>
              </div>
              <div className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-primary" />
                <span>Server env: <code className="font-mono">{p.envKey}</code></span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
