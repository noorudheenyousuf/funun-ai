'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ChevronLeft,
  Share2,
  MoreHorizontal,
  Copy,
  Check,
  Flag,
  Heart,
  Moon,
  Sun,
} from 'lucide-react';
import {
  getFavoriteBooksAction,
  toggleFavoriteBookAction,
} from '@/lib/library/actions';
import type { BookDetailData, BookDetailProgress } from '@/components/book/types';
import type { RecentBookEntry } from '@/components/home/RecentBooksSection';
import { BookHero } from '@/components/book/BookHero';
import { BookStats } from '@/components/book/BookStats';
import { BookActions } from '@/components/book/BookActions';
import { BookTabs, type BookTabKey } from '@/components/book/BookTabs';
import { AuthorSection } from '@/components/book/AuthorSection';
import { pick } from '@/lib/i18n/locale';
import { useUI } from '@/components/layout/UIProvider';
import { translateMessage } from '@/lib/i18n/messages';

interface BookDetailsViewProps {
  book: BookDetailData;
}

export function BookDetailsView({ book }: BookDetailsViewProps) {
  const { locale, theme, toggleTheme } = useUI();
  const [activeTab, setActiveTab] = useState<BookTabKey>('volumes');
  const [menuOpen, setMenuOpen] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [showStickyBar, setShowStickyBar] = useState(false);
  const [progress, setProgress] = useState<BookDetailProgress | null>(book.progress);
  const [isFavorited, setIsFavorited] = useState(false);

  useEffect(() => {
    let active = true;
    void getFavoriteBooksAction().then((list) => {
      if (active) setIsFavorited(list.some((f) => f.bookId === book.id));
    });
    return () => {
      active = false;
    };
  }, [book.id]);

  const handleToggleFavorite = async () => {
    const prev = isFavorited;
    setIsFavorited(!prev);
    const res = await toggleFavoriteBookAction({
      bookId: book.id,
      slug: book.slug,
      titleAr: book.title_ar,
      authorAr: book.author?.name_ar || null,
    });
    if (res.ok) {
      setIsFavorited(res.favorited);
      showToast(
        res.favorited
          ? pick(locale, 'Added to Favorites', 'ഇഷ്ടപ്പെട്ടവയിൽ ചേർത്തു', 'تمت الإضافة إلى المفضلة')
          : pick(locale, 'Removed from Favorites', 'ഇഷ്ടപ്പെട്ടവയിൽനിന്ന് മാറ്റി', 'تمت الإزالة من المفضلة')
      );
    } else {
      setIsFavorited(prev);
      showToast(translateMessage(res.error || 'Sign in to save Favorites', locale));
    }
  };

  const heroEndRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  // Silently pre-warm the book's compressed volume in server RAM so "Start Reading" opens near-instantly
  useEffect(() => {
    void fetch(`/api/v1/books/${encodeURIComponent(book.slug)}/warm`).catch(() => {});
  }, [book.slug]);

  // Hydrate reading progress from localStorage if server profile didn't have it
  useEffect(() => {
    if (book.progress) {
      setProgress(book.progress);
      return;
    }
    try {
      const raw = localStorage.getItem('funun_recent_books');
      if (!raw) return;
      const list = JSON.parse(raw) as RecentBookEntry[];
      const found = Array.isArray(list) ? list.find((b) => b.slug === book.slug) : undefined;
      if (found && found.page_number > 0) {
        const pct =
          book.totalPages && book.totalPages > 0
            ? Math.min(100, Math.max(1, (found.page_number / book.totalPages) * 100))
            : null;
        setProgress({
          page_number: found.page_number,
          volume_label: found.volume_label,
          percent: pct,
        });
      }
    } catch {
      // Ignore storage errors
    }
  }, [book.progress, book.slug, book.totalPages]);

  // Show sticky bottom CTA bar once the user scrolls past the Hero + Primary Actions
  useEffect(() => {
    const el = heroEndRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        setShowStickyBar(!entry.isIntersecting);
      },
      { threshold: 0 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Close overflow menu on outside click
  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [menuOpen]);

  const showToast = (msg: string) => {
    setStatusNotice(msg);
    window.setTimeout(() => setStatusNotice((prev) => (prev === msg ? null : prev)), 2200);
  };

  const handleShare = async () => {
    const shareUrl = typeof window !== 'undefined' ? window.location.href : '';
    try {
      if (navigator.share) {
        await navigator.share({
          title: book.title_ar,
          url: shareUrl,
        });
        return;
      }
    } catch {
      // Fall back to clipboard copy
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast(pick(locale, 'Book link copied', 'ലിങ്ക് കോപ്പി ചെയ്തു', 'تم نسخ الرابط'));
    } catch {
      // Ignore
    }
  };

  const handleCopyTitle = async () => {
    setMenuOpen(false);
    try {
      await navigator.clipboard.writeText(book.title_ar);
      showToast(pick(locale, 'Title copied', 'പേര് കോപ്പി ചെയ്തു', 'تم نسخ العنوان'));
    } catch {
      // Ignore
    }
  };

  const handleJumpToNotes = () => {
    setActiveTab('notes');
    document.getElementById('book-tabs-section')?.scrollIntoView({ behavior: 'smooth' });
  };

  const currentVolumeNum = progress?.volume_label
    ? Number.parseInt(progress.volume_label, 10) || null
    : null;

  return (
    <div className="bk-page w-full min-h-screen pb-28 space-y-3.5">
      {/* Top Bar */}
      <div className="bk-bar sticky top-14 sm:top-16 z-20 bg-[#FBF4E2]/95 dark:bg-[#2C2314]/95 backdrop-blur-md border-b border-[#E8D5A5]/60 dark:border-border/60 px-4 sm:px-6 lg:px-10">
        <div className="max-w-[1440px] mx-auto h-12 flex items-center justify-between gap-2">
          <Link
            href="/library?view=books"
            aria-label={pick(locale, 'Back to Library', 'ലൈബ്രറിയിലേക്ക്', 'العودة إلى المكتبة')}
            className="inline-flex items-center gap-1 min-h-[44px] px-1 text-xs font-semibold text-primary-strong hover:underline"
          >
            <ChevronLeft className="w-[18px] h-[18px] shrink-0 rtl:rotate-180" />
            <span>{pick(locale, 'Library', 'ലൈബ്രറി', 'المكتبة')}</span>
          </Link>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void handleToggleFavorite()}
              aria-label={isFavorited ? pick(locale, 'Remove from Favorites', 'ഇഷ്ടപ്പെട്ടവയിൽനിന്ന് മാറ്റുക', 'إزالة من المفضلة') : pick(locale, 'Add to Favorites', 'ഇഷ്ടപ്പെട്ടവയിൽ ചേർക്കുക', 'إضافة إلى المفضلة')}
              className="w-11 h-11 rounded-xl flex items-center justify-center text-foreground hover:bg-[#C49A3A]/15 transition-colors"
            >
              <Heart
                className={`w-4 h-4 transition-colors ${
                  isFavorited ? 'text-red-500 fill-red-500' : 'text-foreground'
                }`}
              />
            </button>
            <button
              type="button"
              onClick={() => void handleShare()}
              aria-label={pick(locale, 'Share book', 'കിതാബ് ഷെയർ ചെയ്യുക', 'مشاركة الكتاب')}
              className="w-11 h-11 rounded-xl flex items-center justify-center text-foreground hover:bg-[#C49A3A]/15 transition-colors"
            >
              <Share2 className="w-4 h-4" />
            </button>

            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                aria-label={pick(locale, 'More book actions', 'കൂടുതൽ ഓപ്ഷനുകൾ', 'خيارات أخرى')}
                className="w-11 h-11 rounded-xl flex items-center justify-center text-foreground hover:bg-[#C49A3A]/15 transition-colors"
              >
                <MoreHorizontal className="w-4 h-4" />
              </button>

              {menuOpen && (
                <div className="absolute end-0 mt-1 w-52 rounded-2xl gold-glass-surface p-1.5 shadow-xl z-40">
                  {/* Phones have no app header on this page, so the theme switch is here */}
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      toggleTheme();
                    }}
                    className="md:hidden w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold text-foreground hover:bg-[#C49A3A]/15 transition-colors"
                  >
                    {theme === 'dark' ? <Sun className="w-3.5 h-3.5 text-[#C49A3A]" /> : <Moon className="w-3.5 h-3.5 text-[#C49A3A]" />}
                    <span>{theme === 'dark' ? pick(locale, 'Light mode', 'ലൈറ്റ് മോഡ്', 'الوضع الفاتح') : pick(locale, 'Dark mode', 'ഡാർക്ക് മോഡ്', 'الوضع الداكن')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyTitle()}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold text-foreground hover:bg-[#C49A3A]/15 transition-colors"
                  >
                    <Copy className="w-3.5 h-3.5 text-[#C49A3A]" />
                    <span>{pick(locale, 'Copy title', 'പേര് കോപ്പി ചെയ്യുക', 'نسخ العنوان')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      showToast(
                        pick(
                          locale,
                          'While reading, select the text and tap Report error',
                          'വായിക്കുമ്പോൾ ആ ഭാഗം തിരഞ്ഞെടുത്ത് "തെറ്റ് അറിയിക്കുക" തൊടുക',
                          'أثناء القراءة حدّد النص ثم اضغط «إبلاغ عن خطأ»'
                        )
                      );
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold text-foreground hover:bg-[#C49A3A]/15 transition-colors"
                  >
                    <Flag className="w-3.5 h-3.5 text-[#C49A3A]" />
                    <span>{pick(locale, 'Report Issue', 'പ്രശ്നം അറിയിക്കുക', 'الإبلاغ عن مشكلة')}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Phones: the foot of the gold head, which the book's card hangs over */}
      <div aria-hidden="true" className="bk-cap hidden" />

      {/* Subtle Toast Notice */}
      {statusNotice && (
        <div className="fixed top-28 left-1/2 -translate-x-1/2 z-50 w-max max-w-[90vw] px-4 py-2 rounded-2xl bg-[#292929] text-[#FFFDF7] text-xs font-semibold shadow-lg flex items-center gap-1.5">
          <Check className="w-3.5 h-3.5 text-[#E8D5A5]" />
          <span>{statusNotice}</span>
        </div>
      )}

      {/* Main Responsive Container: Single-column on mobile, 2-column on lg, 3-column scholarly overview on xl */}
      <div className="max-w-[1440px] mx-auto md:px-6 lg:px-10 md:pt-4 md:grid md:grid-cols-[256px_1fr] lg:grid-cols-[360px_1fr] xl:grid-cols-[360px_1fr_320px] 2xl:grid-cols-[380px_1fr_360px] md:gap-5 lg:gap-8 md:items-start space-y-3.5 md:space-y-0">
        {/* Left Sticky Column on Desktop */}
        <div className="space-y-5 md:sticky md:top-[7.5rem]">
          <div className="folio mx-3.5 md:mx-0 space-y-3.5 rounded-[22px] border border-border bg-surface p-3.5">
            <BookHero book={book} />
            <BookStats book={book} />
            <BookActions
              slug={book.slug}
              progress={progress}
              bookmarkCount={book.bookmarkCount}
              noteCount={book.noteCount}
              onJumpToNotes={handleJumpToNotes}
              showStickyBar={showStickyBar}
            />
          </div>

          {/* Sentinel for Sticky Bottom CTA visibility */}
          <div ref={heroEndRef} aria-hidden="true" className="h-px" />
        </div>

        {/* Center Content Column: Segmented Tabs: Volumes | About | Author | My Notes */}
        <div className="min-w-0">
          <BookTabs
            book={book}
            activeTab={activeTab}
            onTabChange={setActiveTab}
            currentVolumeNumber={currentVolumeNum}
          />
        </div>

        {/* Right Complementary Desktop Column: Author & Edition Overview (fills wide desktop space) */}
        <aside className="hidden xl:block space-y-4 sticky top-[7.5rem]">
          <AuthorSection
            author={book.author}
            moreFromAuthor={book.moreFromAuthor}
            disciplineLabel={book.disciplineLabel || book.madhhab}
          />
          {(book.edition?.name_ar || book.edition?.publisher_ar || book.edition?.investigator_ar) && (
            <div className="rounded-2xl border border-border bg-surface p-4 space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-primary-strong">
                {pick(locale, 'Edition Details', 'പതിപ്പിന്റെ വിവരങ്ങൾ', 'بيانات الطبعة')}
              </h3>
              <dl className="space-y-2 text-xs">
                {book.edition?.name_ar && (
                  <div className="rounded-xl bg-background border border-border p-2.5 space-y-0.5">
                    <dt className="text-[11px] text-muted-foreground">{pick(locale, 'Edition', 'പതിപ്പ്', 'الطبعة')}</dt>
                    <dd dir="rtl" lang="ar" className="font-arabic font-semibold text-foreground text-right">
                      {book.edition.name_ar}
                    </dd>
                  </div>
                )}
                {book.edition?.publisher_ar && (
                  <div className="rounded-xl bg-background border border-border p-2.5 space-y-0.5">
                    <dt className="text-[11px] text-muted-foreground">{pick(locale, 'Publisher', 'പ്രസാധകർ', 'الناشر')}</dt>
                    <dd dir="rtl" lang="ar" className="font-arabic font-semibold text-foreground text-right">
                      {book.edition.publisher_ar}
                    </dd>
                  </div>
                )}
                {book.edition?.investigator_ar && (
                  <div className="rounded-xl bg-background border border-border p-2.5 space-y-0.5">
                    <dt className="text-[11px] text-muted-foreground">{pick(locale, 'Editor (Muhaqqiq)', 'മുഹഖ്ഖിഖ്', 'المحقق')}</dt>
                    <dd dir="rtl" lang="ar" className="font-arabic font-semibold text-foreground text-right">
                      {book.edition.investigator_ar}
                    </dd>
                  </div>
                )}
              </dl>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
