import { FileText } from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import type { PersonalNoteRecord } from '@/types/database';

export default async function UserPersonalNotesPage() {
  const ctx = await getAuthContext();
  let notes: PersonalNoteRecord[] = [];

  if (ctx.isConfigured && ctx.user) {
    const supabase = await createServerSupabaseClient();
    const { data } = await supabase
      .from('personal_notes')
      .select('*')
      .eq('user_id', ctx.user.id)
      .order('updated_at', { ascending: false });

    notes = (data as PersonalNoteRecord[]) || [];
  }

  return (
    <div className="space-y-6">
      <div className="border-b border-border pb-5">
        <span className="text-xs font-semibold uppercase tracking-wider text-primary">
          Private Scholarly Annotations (RLS Isolated)
        </span>
        <h1 className="text-2xl font-bold text-foreground">
          My Notes • ملاحظاتي العلمية
        </h1>
        <p className="text-xs text-muted-foreground mt-1">
          Protected by Supabase RLS policy <code className="font-mono">personal_notes_owner_all (auth.uid() = user_id)</code>.
        </p>
      </div>

      {notes.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {notes.map((note) => (
            <div key={note.id} className="rounded-xl border border-border bg-surface p-5 space-y-2">
              <h2 className="text-base font-bold text-foreground">{note.title}</h2>
              <p className="text-xs text-muted-foreground whitespace-pre-wrap">{note.content}</p>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-border bg-surface p-10 text-center space-y-2">
          <FileText className="w-8 h-8 text-primary mx-auto" />
          <h2 className="text-base font-bold text-foreground">No Personal Notes Recorded Yet</h2>
          <p className="text-xs text-muted-foreground max-w-md mx-auto">
            Your private research notes and page annotations are stored in <code className="font-mono">public.personal_notes</code> and remain strictly private to your account.
          </p>
        </div>
      )}
    </div>
  );
}
