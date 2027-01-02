'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ChevronDown, Bookmark, StickyNote, ListTree } from 'lucide-react';
import type { BookDetailData } from '@/components/book/types';
import { VolumeGrid } from '@/components/book/VolumeGrid';
import { AuthorSection } from '@/components/book/AuthorSection';
import { pick } from '@/lib/i18n/locale';
import { useUI } from '@/components/layout/UIProvider';

export type BookTabKey = 'volumes' | 'about' | 'author' | 'notes';

interface BookTabsProps {
  book: BookDetailData;
  activeTab: BookTabKey;
  onTabChange: (tab: BookTabKey) => void;
  currentVolumeNumber?: number | null;
}

export function BookTabs({
  book,
  activeTab,
  onTabChange,
  currentVolumeNumber,
}: BookTabsProps) {
  const { locale } = useUI();
  const [tocOpen, setTocOpen] = useState(false);

  const tabs: Array<{ key: BookTabKey; label: string; count?: number }> = [
    { key: 'volumes', label: pick(locale, 'Volumes', 'വാല്യം', 'المجلدات'), count: book.totalVolumes },
    { key: 'about', label: pick(locale, 'About', 'വിവരം', 'نبذة') },
    { key: 'author', label: pick(locale, 'Author', 'മുസന്നിഫ്', 'المؤلف') },
    { key: 'notes', label: pick(locale, 'My Notes', 'കുറിപ്പ്', 'ملاحظاتي'), count: book.notes.length },
  ];

  const hasEditionDetails = Boolean(
    book.edition?.name_ar ||
      book.edition?.publisher_ar ||
      book.edition?.investigator_ar ||
      book.edition?.year_hijri
  );

  return (
    <section id="book-tabs-section" className="w-full space-y-4">
      {/* Sticky Segmented Tab Bar */}
      <div className="bk-tabs sticky top-[104px] sm:top-[112px] md:top-[7.5rem] z-10 bg-background/95 backdrop-blur-md border-y md:border md:rounded-2xl border-border px-4 sm:px-6 md:px-2 py-2">
        <div
          role="tablist"
          aria-label={pick(locale, 'Book sections', 'കിതാബിന്റെ ഭാഗങ്ങൾ', 'أقسام الكتاب')}
          className="max-w-3xl md:max-w-none mx-auto flex gap-1 p-1 rounded-2xl bg-muted/70 border border-border"
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                data-haptic="selection"
                onClick={() => onTabChange(tab.key)}
                className={`flex-auto min-w-0 min-h-[40px] px-1.5 sm:px-2 py-1.5 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1 truncate ${
                  active
                    ? 'bg-surface text-foreground shadow-xs ring-1 ring-[#C49A3A]/40'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <span className="truncate">{tab.label}</span>
                {typeof tab.count === 'number' && tab.count > 0 && (
                  <span
                    className={`md:max-lg:hidden text-[10px] font-bold px-1 py-0.2 rounded-full ${
                      active
                        ? 'bg-[#C49A3A]/15 text-primary-strong'
                        : 'bg-background/80 text-muted-foreground'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Tab Content */}
      <div className="max-w-3xl md:max-w-none mx-auto px-4 sm:px-6 md:px-0 animate-fade-in">
        {activeTab === 'volumes' && (
          <div role="tabpanel">
            <VolumeGrid
              slug={book.slug}
              volumes={book.volumes}
              currentVolumeNumber={currentVolumeNumber}
            />
          </div>
        )}

        {activeTab === 'about' && (
          <div role="tabpanel" className="space-y-4">
            {(book.description_ar || book.description_en) ? (
              <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-primary-strong">
                  {pick(locale, 'About this book', 'ഈ കിതാബിനെക്കുറിച്ച്', 'عن الكتاب')}
                </h3>
                {book.description_ar && (
                  <p
                    dir="rtl"
                    lang="ar"
                    className="text-right font-arabic text-sm text-foreground leading-loose"
                  >
                    {book.description_ar}
                  </p>
                )}
                {book.description_en && locale !== 'ar' && (
                  <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                    {book.description_en}
                  </p>
                )}
              </div>
            ) : null}

            {hasEditionDetails && (
              <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5 space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-primary-strong">
                  {pick(locale, 'Edition Details', 'പതിപ്പിന്റെ വിവരങ്ങൾ', 'بيانات الطبعة')}
                </h3>
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  {book.edition?.name_ar && (
                    <div className="rounded-xl bg-background border border-border p-3 space-y-0.5">
                      <dt className="text-muted-foreground">{pick(locale, 'Edition', 'പതിപ്പ്', 'الطبعة')}</dt>
                      <dd dir="rtl" lang="ar" className="font-arabic font-semibold text-foreground text-right">
                        {book.edition.name_ar}
                      </dd>
                    </div>
                  )}
                  {book.edition?.publisher_ar && (
                    <div className="rounded-xl bg-background border border-border p-3 space-y-0.5">
                      <dt className="text-muted-foreground">{pick(locale, 'Publisher', 'പ്രസാധകർ', 'الناشر')}</dt>
                      <dd dir="rtl" lang="ar" className="font-arabic font-semibold text-foreground text-right">
                        {book.edition.publisher_ar}
                      </dd>
                    </div>
                  )}
                  {book.edition?.investigator_ar && (
                    <div className="rounded-xl bg-background border border-border p-3 space-y-0.5">
                      <dt className="text-muted-foreground">{pick(locale, 'Editor (Muhaqqiq)', 'മുഹഖ്ഖിഖ്', 'المحقق')}</dt>
                      <dd dir="rtl" lang="ar" className="font-arabic font-semibold text-foreground text-right">
                        {book.edition.investigator_ar}
                      </dd>
                    </div>
                  )}
                  {book.edition?.year_hijri && (
                    <div className="rounded-xl bg-background border border-border p-3 space-y-0.5">
                      <dt className="text-muted-foreground">{pick(locale, 'Publication Year', 'പ്രസിദ്ധീകരിച്ച വർഷം', 'سنة النشر')}</dt>
                      <dd dir="rtl" className="font-arabic font-semibold text-foreground text-right">
                        <bdi>{book.edition.year_hijri}</bdi> هـ
                      </dd>
                    </div>
                  )}
                </dl>
              </div>
            )}

            {/* Expandable Table of Contents (الفهرس) when TOC data exists */}
            {book.sections.length > 0 && (
              <div className="rounded-2xl border border-border bg-surface overflow-hidden">
                <button
                  type="button"
                  data-haptic="selection"
                  onClick={() => setTocOpen((v) => !v)}
                  className="w-full px-4 py-3.5 min-h-[48px] flex items-center justify-between gap-2 text-xs font-bold text-foreground hover:bg-muted/50 transition-colors"
                >
                  <span className="flex items-center gap-2">
                    <ListTree className="w-4 h-4 text-[#C49A3A]" />
                    <span>{pick(locale, 'Table of Contents', 'ഉള്ളടക്കം', 'الفهرس')}</span>
                    <span className="text-muted-foreground font-normal">
                      ({book.sections.length})
                    </span>
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-muted-foreground transition-transform ${
                      tocOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {tocOpen && (
                  <div className="border-t border-border divide-y divide-border/60 max-h-80 overflow-y-auto">
                    {book.sections.map((sec, idx) => (
                      <Link
                        key={`${sec.start_page_number}-${idx}`}
                        href={`/read/${book.slug}/${sec.start_page_number}`}
                        className="flex items-center justify-between gap-3 px-4 py-3 min-h-[44px] hover:bg-muted/50 transition-colors"
                      >
                        <span className="text-[11px] font-mono text-primary-strong shrink-0">
                          <bdi>{sec.start_page_number}</bdi> ص
                        </span>
                        <span
                          dir="rtl"
                          lang="ar"
                          className="text-right font-arabic text-sm text-foreground flex-1 truncate"
                        >
                          {sec.title_ar}
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            )}

            {!book.description_ar &&
              !book.description_en &&
              !hasEditionDetails &&
              book.sections.length === 0 && (
                <div className="rounded-2xl border border-dashed border-border bg-surface p-6 text-center text-xs text-muted-foreground">
                  {pick(locale, 'No more details have been added for this book yet.', 'കൂടുതൽ വിവരങ്ങൾ ചേർത്തിട്ടില്ല.', 'لا توجد معلومات إضافية بعد.')}
                </div>
              )}
          </div>
        )}

        {activeTab === 'author' && (
          <div role="tabpanel">
            <AuthorSection
              author={book.author}
              moreFromAuthor={book.moreFromAuthor}
              disciplineLabel={book.disciplineLabel}
            />
          </div>
        )}

        {activeTab === 'notes' && (
          <div role="tabpanel" className="space-y-2.5">
            {book.notes.length > 0 ? (
              book.notes.map((item) => {
                const targetHref =
                  item.page_number && item.page_number > 0
                    ? `/read/${book.slug}/${item.page_number}`
                    : `/read/${book.slug}/1`;

                return (
                  <Link
                    key={item.id}
                    href={targetHref}
                    className="block rounded-2xl border border-border bg-surface hover:border-[#C49A3A] p-4 space-y-1.5 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-primary-strong">
                        {item.kind === 'bookmark' ? (
                          <Bookmark className="w-3.5 h-3.5" />
                        ) : (
                          <StickyNote className="w-3.5 h-3.5" />
                        )}
                        <span>{item.kind === 'bookmark'
                            ? pick(locale, 'Bookmark', 'ബുക്ക്മാർക്ക്', 'إشارة')
                            : pick(locale, 'Note', 'കുറിപ്പ്', 'ملاحظة')}</span>
                      </span>

                      {item.page_number ? (
                        <span dir="rtl" className="font-arabic text-[11px] font-semibold text-muted-foreground">
                          {item.volume_number ? (
                            <>
                              ج <bdi>{item.volume_number}</bdi> •{' '}
                            </>
                          ) : null}
                          ص <bdi>{item.page_number}</bdi>
                        </span>
                      ) : null}
                    </div>

                    <p dir="auto" className="text-sm font-semibold text-foreground line-clamp-2">
                      {item.title}
                    </p>

                    {item.excerpt && (
                      <p dir="auto" className="text-xs text-muted-foreground font-arabic line-clamp-2 leading-relaxed">
                        {item.excerpt}
                      </p>
                    )}
                  </Link>
                );
              })
            ) : (
              <div className="rounded-2xl border border-dashed border-border bg-surface p-6 text-center space-y-1">
                <p className="text-xs font-medium text-muted-foreground">
                  {pick(locale, 'No notes yet. Notes you take while reading will appear here.', 'കുറിപ്പുകളൊന്നും ഇല്ല. വായിക്കുമ്പോൾ എഴുതുന്നവ ഇവിടെ കാണാം.', 'لا توجد ملاحظات بعد. سيظهر هنا ما تكتبه أثناء القراءة.')}
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
