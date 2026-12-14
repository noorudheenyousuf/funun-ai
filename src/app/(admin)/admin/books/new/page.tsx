'use client';

import { useState } from 'react';
import { BookPlus } from 'lucide-react';
import { AdminPageHeader } from '@/components/admin/AdminPrimitives';
import { GoldGlassDropdown } from '@/components/ui/GoldGlassDropdown';

export default function AdminAddNewBookPage() {
  const [madhhab, setMadhhab] = useState('Shafii');
  const [copyrightStatus, setCopyrightStatus] = useState('public_domain');
  return (
    <div className="max-w-4xl space-y-6">
      <AdminPageHeader
        title="Add New Book"
        subtitle="Register bibliographic metadata for a classical or contemporary Islamic book. Full text & Shamela ingestion runs via the Import pipeline."
        icon={BookPlus}
      />

      <div className="rounded-2xl border border-[#E8E3D6] dark:border-border bg-white dark:bg-surface p-6 space-y-4 shadow-2xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="space-y-1.5">
            <label className="block font-semibold text-[#292929] dark:text-foreground">
              Arabic Title (عنوان الكتاب)
            </label>
            <input
              type="text"
              dir="rtl"
              placeholder="تحفة المحتاج في شرح المنهاج"
              className="w-full rounded-xl border border-[#E8E3D6] dark:border-border bg-[#FCFBF7] dark:bg-background px-3.5 py-2.5 font-arabic text-sm focus:outline-none focus:border-[#C29D3D]"
            />
          </div>
          <div className="space-y-1.5">
            <label className="block font-semibold text-[#292929] dark:text-foreground">
              English Title
            </label>
            <input
              type="text"
              placeholder="Tuhfat al-Muhtaj"
              className="w-full rounded-xl border border-[#E8E3D6] dark:border-border bg-[#FCFBF7] dark:bg-background px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#C29D3D]"
            />
          </div>
          <div className="space-y-1.5">
            <label className="block font-semibold text-[#292929] dark:text-foreground">
              Madhhab (المذهب)
            </label>
            <GoldGlassDropdown
              ariaLabel="Madhhab"
              modalTitle="Select Madhhab"
              value={madhhab}
              onChange={setMadhhab}
              buttonClassName="py-2.5 text-sm"
              options={[
                { value: 'Shafii', label: "Shafi'i (الشافعي)" },
                { value: 'Hanafi', label: 'Hanafi (الحنفي)' },
                { value: 'Maliki', label: 'Maliki (المالكي)' },
                { value: 'Hanbali', label: 'Hanbali (الحنبلي)' },
                { value: 'General', label: 'General (عام)' },
              ]}
            />
          </div>
          <div className="space-y-1.5">
            <label className="block font-semibold text-[#292929] dark:text-foreground">
              Copyright / Usage Status
            </label>
            <GoldGlassDropdown
              ariaLabel="Copyright / Usage Status"
              modalTitle="Select Copyright / Usage Status"
              value={copyrightStatus}
              onChange={setCopyrightStatus}
              buttonClassName="py-2.5 text-sm"
              options={[
                { value: 'public_domain', label: 'Public Domain (وقف / تراث عام)' },
                { value: 'authorized', label: 'Authorized Dataset' },
                { value: 'open_waqf', label: 'Open Waqf' },
              ]}
            />
          </div>
        </div>

        <p className="text-xs text-[#777777] dark:text-muted-foreground bg-[#FCFBF7] dark:bg-muted/60 border border-[#E8E3D6] dark:border-border rounded-xl p-3.5">
          Book creation mutations and edition/volume management connect via the Shamela 4 SQLite importer or Supabase admin scripts.
        </p>
      </div>
    </div>
  );
}
