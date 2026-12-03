import { Sparkles, BookOpen, ShieldCheck, Layers } from 'lucide-react';

export default function UserAIResearchPage() {
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-5">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-primary">
            Multi-Model RAG Workspace
          </span>
          <h1 className="text-2xl font-bold text-foreground">
            AI Scholarly Research • البحث العلمي بالذكاء الاصطناعي
          </h1>
          <p className="text-xs text-muted-foreground mt-1">
            Select Gemini, ChatGPT, or Claude and scope retrieval to the entire library, a category, or specific books.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-muted-foreground">AI Model:</span>
          <div className="inline-flex rounded-xl border border-border bg-surface p-1 text-xs font-semibold">
            <span className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground">
              Gemini 2.5 Pro
            </span>
            <span className="px-3 py-1.5 rounded-lg text-muted-foreground">
              ChatGPT (GPT-4o)
            </span>
            <span className="px-3 py-1.5 rounded-lg text-muted-foreground">
              Claude 3.7 Sonnet
            </span>
          </div>
        </div>
      </div>

      {/* Research Scope & Citation Contract Notice */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 rounded-2xl border border-border bg-surface p-6 space-y-6">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-foreground flex items-center gap-1.5">
              <Layers className="w-4 h-4 text-primary" />
              <span>Search Scope (نطاق البحث):</span>
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-primary/10 text-primary font-semibold">
              All Published Books
            </span>
            <span className="px-2.5 py-1 rounded-lg border border-border text-muted-foreground">
              Specific Category (الفقه الشافعي)
            </span>
            <span className="px-2.5 py-1 rounded-lg border border-border text-muted-foreground">
              Selected Books
            </span>
          </div>

          <div className="rounded-xl border border-dashed border-border bg-background p-8 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mx-auto">
              <Sparkles className="w-6 h-6" />
            </div>
            <h2 className="text-base font-bold text-foreground">
              Phase 1 Foundation Ready — RAG Pipeline Activates in Phase 4
            </h2>
            <p className="text-xs text-muted-foreground max-w-xl mx-auto leading-relaxed">
              The <code className="font-mono">conversations</code>, <code className="font-mono">messages</code>, <code className="font-mono">embeddings</code>, and <code className="font-mono">ai_provider_settings</code> PostgreSQL tables and RLS policies are live. In Phase 2–4, once your classical books are imported, every AI answer here will cite exact Arabic passages with volume and page links.
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-surface p-6 space-y-4">
          <div className="flex items-center gap-2 text-primary font-bold text-sm">
            <ShieldCheck className="w-4 h-4" />
            <span>Scholarly Verification Rules</span>
          </div>
          <ul className="text-xs text-muted-foreground space-y-2.5 leading-relaxed">
            <li className="flex items-start gap-2">
              <BookOpen className="w-4 h-4 text-primary shrink-0 mt-0.5" />
              <span>
                <strong>Zero Hallucinated Citations:</strong> Every citation requires Book Title, Author, Volume, Page, Edition, and verbatim Arabic text from <code className="font-mono">text_blocks.original_text</code>.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <BookOpen className="w-4 h-4 text-primary shrink-0 mt-0.5" />
              <span>
                <strong>Strict Separation:</strong> Direct classical quotations are visually separated from AI explanations and conflicting scholarly opinions.
              </span>
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}
