import { Cpu, Lock } from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getDefaultGeminiModel, isProviderConfigured } from '@/lib/ai/providers';
import { getAdminTelemetry } from '@/lib/admin/telemetry';
import { AdminPageHeader, AdminStatusBadge } from '@/components/admin/AdminPrimitives';
import { AdminAIUsageChart } from '@/components/admin/AdminAIUsageChart';
import type { AIProviderSettingRecord } from '@/types/database';

export default async function AdminAIConfigPage() {
  const ctx = await getAuthContext();
  let dbProviders: AIProviderSettingRecord[] = [];

  const [telemetry] = await Promise.all([
    getAdminTelemetry(ctx.isConfigured),
    (async () => {
      if (ctx.isConfigured) {
        const supabase = await createServerSupabaseClient();
        const { data } = await supabase.from('ai_provider_settings').select('*');
        dbProviders = (data as AIProviderSettingRecord[]) ?? [];
      }
    })(),
  ]);

  const defaultModel = getDefaultGeminiModel();
  const hasGeminiKey = isProviderConfigured('gemini');
  const hasOpenAiKey = Boolean(process.env.OPENAI_API_KEY?.trim());
  const hasAnthropicKey = Boolean(process.env.ANTHROPIC_API_KEY?.trim());

  const providers = [
    {
      key: 'gemini',
      name: dbProviders.find((d) => d.provider_key === 'gemini')?.display_name || 'Google Gemini',
      nameAr: dbProviders.find((d) => d.provider_key === 'gemini')?.display_name_ar || 'جوجل جيميناي',
      active: true,
      configured: hasGeminiKey,
      model: defaultModel,
      envVar: 'GEMINI_API_KEY',
      note: 'Primary active provider for Scholarly RAG & Qdrant retrieval.',
    },
    {
      key: 'openai',
      name: 'OpenAI (ChatGPT)',
      nameAr: 'أوبن إيه آي',
      active: false,
      configured: hasOpenAiKey,
      model: 'gpt-4o (future)',
      envVar: 'OPENAI_API_KEY',
      note: 'Supported in ai_provider_settings schema for future multi-model routing.',
    },
    {
      key: 'anthropic',
      name: 'Anthropic (Claude)',
      nameAr: 'أنثروبيك كلود',
      active: false,
      configured: hasAnthropicKey,
      model: 'claude-3.5-sonnet (future)',
      envVar: 'ANTHROPIC_API_KEY',
      note: 'Supported in ai_provider_settings schema for future multi-model routing.',
    },
  ];

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="AI Configuration"
        subtitle="Manage active and future AI providers (Gemini, ChatGPT, Claude) and monitor live AI activity."
        icon={Cpu}
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {providers.map((p) => (
          <div
            key={p.key}
            className="rounded-2xl border border-[#E8E3D6] bg-white p-5 space-y-3 shadow-2xs"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase text-[#967323]">{p.key}</span>
              <AdminStatusBadge
                status={p.active && p.configured ? 'active' : p.configured ? 'gold' : 'neutral'}
                label={p.active ? (p.configured ? 'ACTIVE' : 'KEY PENDING') : 'FUTURE READY'}
              />
            </div>
            <div>
              <h3 className="text-base font-bold text-[#292929]">{p.name}</h3>
              <p dir="rtl" lang="ar" className="text-xs font-arabic text-[#777777]">
                {p.nameAr}
              </p>
            </div>
            <p className="text-xs text-[#777777] leading-relaxed">{p.note}</p>
            <div className="text-xs font-mono text-[#777777] pt-2 border-t border-[#E8E3D6]">
              Model: <strong className="text-[#292929]">{p.model}</strong>
            </div>
            <div className="text-[11px] text-[#777777] flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-[#C29D3D]" />
              <span>
                Env: <code className="font-mono">{p.envVar}</code>
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* Moved AI Activity Section */}
      <AdminAIUsageChart {...telemetry.aiUsage} />
    </div>
  );
}
