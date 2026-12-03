import { CheckCircle2, BookOpen } from 'lucide-react';
import { getAuthContext } from '@/lib/auth/guards';
import { updateReadingPreferencesAction } from '@/lib/auth/actions';
import { stripHarakatForDisplay } from '@/lib/arabic/normalize';

const SAMPLE_CLASSICAL_TEXT =
  'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ — الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ، قَالَ الْإِمَامُ النَّوَوِيُّ رَحِمَهُ اللَّهُ تَعَالَى فِي مَنْهَجِ الطَّالِبِينَ: وَلَا يَصِحُّ الْوُضُوءُ وَالْغُسْلُ إِلَّا بِمَاءٍ مُطْلَقٍ.';

export default async function UserSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ message?: string; error?: string }>;
}) {
  const ctx = await getAuthContext();
  const params = await searchParams;
  const prefs = ctx.profile?.reading_preferences || {
    fontFamily: 'amiri',
    fontSize: 22,
    lineHeight: 2.1,
    showHarakat: true,
    readerTheme: 'parchment',
  };

  const previewText = prefs.showHarakat
    ? SAMPLE_CLASSICAL_TEXT
    : stripHarakatForDisplay(SAMPLE_CLASSICAL_TEXT);

  return (
    <div className="max-w-3xl space-y-6">
      <div className="border-b border-border pb-5">
        <span className="text-xs font-semibold uppercase tracking-wider text-primary">
          Turathi Arabic Reading Experience
        </span>
        <h1 className="text-2xl font-bold text-foreground">
          Arabic Reading & Display Settings • إعدادات القراءة التراثية
        </h1>
        <p className="text-xs text-muted-foreground mt-1">
          Adjust classical Arabic typography, harakat visibility, and reading surface. Disabling harakat only changes the visual display and never modifies stored <code className="font-mono">original_text</code>.
        </p>
      </div>

      {params.message === 'preferences_saved' && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3.5 text-xs text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>Reading preferences saved to your profile.</span>
        </div>
      )}

      {/* Live Non-Destructive Arabic Preview */}
      <div className="rounded-2xl border border-border overflow-hidden shadow-sm">
        <div className="bg-surface px-5 py-3 border-b border-border flex items-center justify-between text-xs">
          <span className="font-semibold text-foreground flex items-center gap-1.5">
            <BookOpen className="w-4 h-4 text-primary" />
            <span>Live Turathi Typography Preview</span>
          </span>
          <span className="text-muted-foreground">
            Harakat Display: <strong>{prefs.showHarakat ? 'Shown (إظهار التشكيل)' : 'Hidden (إخفاء التشكيل)'}</strong>
          </span>
        </div>
        <div
          dir="rtl"
          lang="ar"
          style={{
            fontSize: `${prefs.fontSize}px`,
            lineHeight: prefs.lineHeight,
          }}
          className={`p-6 arabic-classical ${
            prefs.readerTheme === 'dark'
              ? 'reader-theme-dark'
              : prefs.readerTheme === 'light'
              ? 'reader-theme-light'
              : 'reader-theme-parchment'
          }`}
        >
          {previewText}
        </div>
      </div>

      <form
        action={updateReadingPreferencesAction}
        className="rounded-2xl border border-border bg-surface p-6 space-y-5"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="fontFamily" className="block text-xs font-semibold text-foreground">
              Classical Arabic Font (الخط العربي)
            </label>
            <select
              id="fontFamily"
              name="fontFamily"
              defaultValue={prefs.fontFamily}
              className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
            >
              <option value="amiri">Amiri Classical Naskh (الخط الأميري)</option>
              <option value="scheherazade">Scheherazade New (خط شهرزاد التراثي)</option>
              <option value="naskh">Traditional Arabic Naskh (النسخ الكلاسيكي)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="readerTheme" className="block text-xs font-semibold text-foreground">
              Book Reader Theme (سمة القراءة)
            </label>
            <select
              id="readerTheme"
              name="readerTheme"
              defaultValue={prefs.readerTheme}
              className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
            >
              <option value="parchment">Turathi Warm Parchment (ورق تراثي دافئ)</option>
              <option value="light">Crisp Paper White (أبيض ناصع)</option>
              <option value="dark">Deep Scholarly Charcoal (داكن مريح للعين)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="fontSize" className="block text-xs font-semibold text-foreground">
              Font Size in Pixels (حجم الخط)
            </label>
            <input
              id="fontSize"
              name="fontSize"
              type="number"
              min={16}
              max={36}
              defaultValue={prefs.fontSize}
              className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="lineHeight" className="block text-xs font-semibold text-foreground">
              Line Spacing (تباعد الأسطر)
            </label>
            <input
              id="lineHeight"
              name="lineHeight"
              type="number"
              step="0.1"
              min={1.6}
              max={2.8}
              defaultValue={prefs.lineHeight}
              className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="showHarakat" className="block text-xs font-semibold text-foreground">
            Diacritics / Harakat Display (عرض التشكيل والحركات)
          </label>
          <select
            id="showHarakat"
            name="showHarakat"
            defaultValue={prefs.showHarakat ? 'true' : 'false'}
            className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground"
          >
            <option value="true">Show Full Harakat / Diacritics (إظهار التشكيل الأصلي)</option>
            <option value="false">Hide Harakat in Display Only (إخفاء التشكيل في العرض فقط)</option>
          </select>
        </div>

        <button
          type="submit"
          className="px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-sm font-semibold transition-colors"
        >
          Save Reading Preferences
        </button>
      </form>
    </div>
  );
}
