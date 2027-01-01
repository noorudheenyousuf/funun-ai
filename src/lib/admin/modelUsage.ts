// Server-only: which AI model really answered, for the admin AI models page.
// Only answers that were saved are counted; a question every model failed on leaves no row.

import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getDeepGeminiModel, getModelChain } from '@/lib/ai/providers';

/** main = first in the chain, backup = a later one, other = the deep model or one no longer in use */
export type ModelRole = 'main' | 'backup' | 'other';

export interface ModelRow {
  id: string;
  /** "Main", "Backup 1", "Admins only" */
  place: string;
  vendor: string;
  configured: boolean;
  answers: number;
  notHelpful: number;
}

export interface ModelUsage {
  models: ModelRow[];
  /** Answers from models that are not in the current setup */
  earlier: { id: string; answers: number }[];
  totals: Record<ModelRole, number>;
  /** Answers of the last 8 days; the browser groups them into the admin's own days */
  recent: { at: string; role: ModelRole }[];
  failed: boolean;
}

const PAGE = 1000;
const MAX_PAGES = 20;
const DAY = 86_400_000;

type AnswerRow = { created_at: string; model: string | null };

export async function getModelUsage(configured: boolean): Promise<ModelUsage> {
  const chain = getModelChain();
  const deepModels = [
    { id: getDeepGeminiModel(false), place: 'Admins only' },
    { id: getDeepGeminiModel(true), place: 'Paid deep' },
  ];
  const answers: AnswerRow[] = [];
  const ratings: { model: string | null }[] = [];
  let failed = false;

  if (configured) {
    const supabase = await createServerSupabaseClient();
    const since = new Date(Date.now() - 30 * DAY).toISOString();
    const loadAnswers = async () => {
      // Supabase returns at most 1000 rows per request
      for (let page = 0; page < MAX_PAGES; page++) {
        const { data, error } = await supabase
          .from('messages')
          .select('created_at, model')
          .eq('role', 'assistant')
          .gte('created_at', since)
          .order('created_at', { ascending: false })
          .order('id')
          .range(page * PAGE, (page + 1) * PAGE - 1);
        if (error) {
          failed = true;
          return;
        }
        answers.push(...((data || []) as AnswerRow[]));
        if ((data || []).length < PAGE) return;
      }
    };
    const loadRatings = async () => {
      const { data, error } = await supabase
        .from('ai_feedback')
        .select('model')
        .eq('rating', 'down')
        .gte('created_at', since)
        .limit(PAGE);
      if (error) failed = true;
      else ratings.push(...(data || []));
    };
    await Promise.all([loadAnswers(), loadRatings()]);
  }

  // An answer continued by a second model is saved as "first + second": count it for the one that finished
  const finisher = (model: string | null) => model?.split(' + ').pop() || null;
  for (const row of [...answers, ...ratings]) row.model = finisher(row.model);

  const count = (rows: { model: string | null }[]) => {
    const out = new Map<string, number>();
    for (const r of rows) out.set(r.model || 'unknown', (out.get(r.model || 'unknown') || 0) + 1);
    return out;
  };
  const answered = count(answers);
  const disliked = count(ratings);

  const models: ModelRow[] = chain.map((m, i) => ({
    ...m,
    place: i === 0 ? 'Main' : `Backup ${i}`,
    answers: answered.get(m.id) || 0,
    notHelpful: disliked.get(m.id) || 0,
  }));
  for (const deep of deepModels) {
    if (models.some((m) => m.id === deep.id)) continue;
    models.push({
      ...deep,
      vendor: 'Google Gemini',
      configured: chain[0].configured,
      answers: answered.get(deep.id) || 0,
      notHelpful: disliked.get(deep.id) || 0,
    });
  }

  const roles = new Map<string, ModelRole>(chain.map((m, i) => [m.id, i === 0 ? 'main' : 'backup']));
  const roleOf = (model: string | null): ModelRole => roles.get(model || '') ?? 'other';
  const totals: Record<ModelRole, number> = { main: 0, backup: 0, other: 0 };
  for (const a of answers) totals[roleOf(a.model)] += 1;

  const known = new Set(models.map((m) => m.id));
  const weekStart = Date.now() - 8 * DAY;
  return {
    models,
    earlier: [...answered.entries()]
      .filter(([id]) => !known.has(id))
      .map(([id, n]) => ({ id, answers: n }))
      .sort((a, b) => b.answers - a.answers),
    totals,
    recent: answers
      .filter((a) => Date.parse(a.created_at) >= weekStart)
      .map((a) => ({ at: a.created_at, role: roleOf(a.model) })),
    failed,
  };
}
