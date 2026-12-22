import Link from 'next/link';
import { FileText } from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { getServerI18n } from '@/lib/i18n/server';
import type { PersonalNoteRecord } from '@/types/database';
import { formatDate } from '@/lib/i18n/locale';

export default async function UserPersonalNotesPage() {
  const [ctx, { dict, locale }] = await Promise.all([getAuthContext(), getServerI18n()]);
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
      <div className="border-b border-border pb-5 space-y-1">
        <span className="text-xs font-semibold uppercase tracking-wider text-primary-strong">
          {dict.notesPage.eyebrow}
        </span>
        <h1 className="text-2xl font-bold text-foreground">{dict.notesPage.title}</h1>
        <p className="text-xs text-muted-foreground">{dict.notesPage.subtitle}</p>
      </div>

      {notes.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {notes.map((note) => (
            <div key={note.id} className="rounded-2xl border border-border bg-surface p-5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-foreground">{note.title}</h2>
                <span className="text-[11px] text-muted-foreground shrink-0">
                  {formatDate(note.updated_at, locale)}
                </span>
              </div>
              <p className="text-xs text-muted-foreground whitespace-pre-wrap leading-relaxed">
                {note.content}
              </p>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-border bg-surface p-10 text-center space-y-3">
          <FileText className="w-8 h-8 text-primary mx-auto" />
          <h2 className="text-base font-bold text-foreground">{dict.notesPage.emptyTitle}</h2>
          <p className="text-xs text-muted-foreground max-w-md mx-auto">
            {dict.notesPage.emptyDesc}
          </p>
          <div className="pt-1">
            <Link
              href="/library"
              className="inline-flex items-center px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold transition-colors"
            >
              {dict.notesPage.exploreLibrary}
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
