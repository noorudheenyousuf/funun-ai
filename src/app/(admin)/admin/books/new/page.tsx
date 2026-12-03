import { PlusCircle } from 'lucide-react';

export default function AdminAddNewBookPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <div className="border-b border-border pb-5">
        <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
          <PlusCircle className="w-6 h-6 text-primary" />
          <span>Add New Book • إضافة كتاب جديد</span>
        </h1>
        <p className="text-xs text-muted-foreground mt-1">
          Register bibliographic metadata for a classical or contemporary Islamic book. Full text &amp; Shamela ingestion activates in Phase 2.
        </p>
      </div>

      <div className="rounded-2xl border border-border bg-surface p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="space-y-1.5">
            <label className="block font-semibold text-foreground">Arabic Title (عنوان الكتاب)</label>
            <input
              type="text"
              dir="rtl"
              placeholder="تحفة المحتاج في شرح المنهاج"
              className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 font-arabic text-sm"
            />
          </div>
          <div className="space-y-1.5">
            <label className="block font-semibold text-foreground">English Title</label>
            <input
              type="text"
              placeholder="Tuhfat al-Muhtaj"
              className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm"
            />
          </div>
          <div className="space-y-1.5">
            <label className="block font-semibold text-foreground">Madhhab (المذهب)</label>
            <select className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm">
              <option value="Shafii">Shafi&apos;i (الشافعي)</option>
              <option value="Hanafi">Hanafi (الحنفي)</option>
              <option value="Maliki">Maliki (المالكي)</option>
              <option value="Hanbali">Hanbali (الحنبلي)</option>
              <option value="General">General (عام)</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="block font-semibold text-foreground">Copyright / Usage Status</label>
            <select className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm">
              <option value="public_domain">Public Domain (وقف / تراث عام)</option>
              <option value="authorized">Authorized Dataset</option>
              <option value="open_waqf">Open Waqf</option>
            </select>
          </div>
        </div>

        <p className="text-xs text-muted-foreground bg-muted/60 rounded-xl p-3.5">
          Book creation mutations and edition/volume management connect to Supabase in Phase 2 once your hosted database credentials are configured in <code className="font-mono">.env.local</code>.
        </p>
      </div>
    </div>
  );
}
