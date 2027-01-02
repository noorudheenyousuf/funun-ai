import { createServiceRoleClient } from '@/lib/supabase/admin';
import { getPriceBook } from '@/lib/ai/planStore';
import { answerCost, type UsageByModel } from '@/lib/ai/pricing';

export interface UserQuestion {
  id: string;
  at: string;
  /** null = the chat was deleted (only the latest 30 are kept) */
  question: string | null;
  /** false = answered on a free key, nothing was charged */
  paid: boolean;
  /** What the tokens cost at listed prices; for a free question this was not charged */
  rupees: number;
  models: string[];
}

export interface UserQuestions {
  questions: UserQuestion[];
  /** Over all this reader's saved questions */
  total: number;
  paidRupees: number;
  more: boolean;
}

const PAGE = 30;
const ALL = 1000;

/** One reader's AI questions, newest first. The caller must have checked for an admin. */
export async function getUserQuestions(userId: string, offset = 0): Promise<UserQuestions | null> {
  const db = createServiceRoleClient();
  if (!db) return null;
  const [book, usage] = await Promise.all([
    getPriceBook(),
    db
      .from('ai_usage')
      .select('*', { count: 'exact' })
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .range(0, ALL - 1),
  ]);
  if (usage.error) return null;

  const rows = (usage.data || []).map((r) => {
    const cost = answerCost((r.usage || {}) as UsageByModel, Boolean(r.paid), new Date(r.created_at), book);
    return {
      id: r.id as string,
      at: r.created_at as string,
      paid: Boolean(r.paid),
      rupees: cost?.total ?? 0,
      models: cost?.models.map((m) => m.model) ?? [],
    };
  });
  const page = rows.slice(offset, offset + PAGE);

  // A usage row has the id of the saved answer; the question is the last one asked before it in that chat
  const text = new Map<string, string>();
  if (page.length > 0) {
    const { data: answers } = await db
      .from('messages')
      .select('id, conversation_id, created_at')
      .in('id', page.map((r) => r.id));
    await Promise.all(
      (answers || []).map(async (a) => {
        const { data } = await db
          .from('messages')
          .select('content')
          .eq('conversation_id', a.conversation_id)
          .eq('role', 'user')
          .lte('created_at', a.created_at)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (data) text.set(a.id, data.content);
      })
    );
  }

  return {
    questions: page.map((r) => ({ ...r, question: text.get(r.id) ?? null })),
    total: usage.count ?? rows.length,
    paidRupees: rows.reduce((sum, r) => sum + (r.paid ? r.rupees : 0), 0),
    more: offset + PAGE < rows.length,
  };
}
