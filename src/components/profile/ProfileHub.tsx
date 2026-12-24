'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowUpRight,
  BookPlus,
  Check,
  CheckCircle2,
  ChevronRight,
  Copy,
  Crown,
  Flag,
  Languages,
  LogOut,
  Moon,
  Share2,
  ShieldCheck,
  Sparkles,
  UserPen,
  Vibrate,
} from 'lucide-react';
import { useUI } from '@/components/layout/UIProvider';
import { SectionTitle } from '@/components/ui/PageBand';
import { RequestBookModal, TextErrorHelpModal } from '@/components/profile/HelpModals';
import { GoldGlassModal } from '@/components/ui/GoldGlassModal';
import { signOutAction, updateProfileAction } from '@/lib/auth/actions';
import { LOCALE_OPTIONS, pick } from '@/lib/i18n/locale';
import { triggerHaptic } from '@/lib/haptics';
import { translateMessage } from '@/lib/i18n/messages';

interface ProfileHubProps {
  /** Which of the two cards this person sees */
  extras: { pro: boolean; notebook: boolean };
  message?: string;
  error?: string;
  isAuthenticated: boolean;
  isAdmin: boolean;
  userCode: string;
  email: string;
  fullName: string;
  arabicName: string;
  avatarUrl: string | null;
  /** '' = no particular madhhab */
  madhhab: string;
  /** Free AI searches today; null for admins or when it could not be read. */
  aiUsage: { limit: number; left: number } | null;
}

const LANGUAGE_NAMES = { en: 'English', ml: 'മലയാളം', ar: 'عربي' } as const;
/** The daily limit is only mentioned when it is close. */
const SHOW_LIMIT_AT = 2;

const groupClass =
  'overflow-hidden rounded-[22px] border border-[#e8dfc4] dark:border-border bg-surface divide-y divide-[#e8dfc4] dark:divide-border';
const rowClass = 'flex w-full items-center gap-3 px-3.5 py-3 text-start';

function RowIcon({ icon: Icon }: { icon: React.ComponentType<{ className?: string }> }) {
  return (
    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[13px] bg-[#F5EEDB] dark:bg-[#2E2616] text-[#84611B] dark:text-primary-strong">
      <Icon className="h-[19px] w-[19px]" />
    </span>
  );
}

function RowText({ title, sub }: { title: string; sub?: string }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block text-[14.5px] font-semibold leading-snug text-foreground">{title}</span>
      {sub && <span className="block text-xs leading-snug text-muted-foreground">{sub}</span>}
    </span>
  );
}

function LinkRow({
  icon,
  title,
  sub,
  onClick,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  sub: string;
  onClick: () => void;
}) {
  return (
    <button type="button" data-haptic="selection" onClick={onClick} className={`${rowClass} hover:bg-muted transition-colors`}>
      <RowIcon icon={icon} />
      <RowText title={title} sub={sub} />
      <ChevronRight className="h-[18px] w-[18px] shrink-0 text-muted-foreground rtl:rotate-180" />
    </button>
  );
}

function SwitchRow({
  icon,
  title,
  checked,
  onToggle,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      data-haptic="selection"
      onClick={onToggle}
      className={`${rowClass} hover:bg-muted transition-colors`}
    >
      <RowIcon icon={icon} />
      <RowText title={title} />
      <span
        aria-hidden="true"
        className={`relative h-[27px] w-[46px] shrink-0 rounded-full transition-colors ${
          checked ? 'bg-[#A77D24]' : 'bg-[#D9CFB4] dark:bg-[#4A4A4A]'
        }`}
      >
        <span
          className={`absolute start-[3px] top-[3px] h-[21px] w-[21px] rounded-full bg-white shadow-sm transition-transform ${
            checked ? 'translate-x-[19px] rtl:-translate-x-[19px]' : ''
          }`}
        />
      </span>
    </button>
  );
}

export function ProfileHub({
  extras,
  message,
  error,
  isAuthenticated,
  isAdmin,
  userCode,
  email,
  fullName,
  arabicName,
  avatarUrl,
  madhhab,
  aiUsage,
}: ProfileHubProps) {
  const { dict, resolvedTheme, setTheme, locale, setLocale, hapticsEnabled, setHapticsEnabled } = useUI();

  const [copied, setCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [activeModal, setActiveModal] = useState<'none' | 'editProfile' | 'textError' | 'requestBook'>('none');

  const handleCopyUserCode = async () => {
    try {
      await navigator.clipboard.writeText(userCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  const handleShare = async () => {
    const url = window.location.origin;
    try {
      if (navigator.share) {
        await navigator.share({
          title: 'Funoon AI',
          text: pick(locale, 'Funoon AI, a classical Islamic library', 'ഫുനൂൻ AI, ഇസ്‌ലാമിക കിതാബുകളുടെ ലൈബ്രറി', 'فنون AI، مكتبة إسلامية تراثية'),
          url,
        });
        return;
      }
      await navigator.clipboard.writeText(url);
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 1800);
    } catch {
      // Share sheet closed, or clipboard unavailable
    }
  };

  const toggleHaptics = () => {
    const next = !hapticsEnabled;
    setHapticsEnabled(next);
    if (next) triggerHaptic('success', true);
  };

  return (
    <div className="w-full pb-24 md:pb-12">
      <div aria-hidden="true" className="h-24 rounded-b-[30px] bg-gradient-to-b from-[#C49A3A] to-[#84611B]" />

      {/* One column; two on a landscape tablet (1024-1279px) so everything fits with little scrolling */}
      <div className="mx-auto max-w-xl md:max-xl:max-w-2xl lg:max-xl:max-w-5xl px-4 sm:px-6 space-y-6 lg:max-xl:space-y-0 lg:max-xl:grid lg:max-xl:grid-cols-2 lg:max-xl:gap-6 lg:max-xl:items-start">
        <div className="space-y-6">
        {/* 1. Who is signed in */}
        <section className="relative -mt-9 rounded-[28px] border border-[#e8dfc4] dark:border-border bg-surface px-4 pb-4 text-center shadow-[0_6px_20px_rgba(90,70,20,0.12)] dark:shadow-none">
          {avatarUrl && !avatarFailed ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={avatarUrl}
              alt={fullName}
              referrerPolicy="no-referrer"
              onError={() => setAvatarFailed(true)}
              className="mx-auto -mt-[30px] h-[104px] w-[104px] rounded-full border-[5px] border-surface bg-surface object-cover shadow-[0_0_0_2px_#C49A3A]"
            />
          ) : (
            <div
              aria-hidden="true"
              className="mx-auto -mt-[30px] grid h-[104px] w-[104px] place-items-center rounded-full border-[5px] border-surface bg-gradient-to-br from-[#C49A3A] to-[#84611B] text-4xl font-bold text-[#FFFDF7] shadow-[0_0_0_2px_#C49A3A]"
            >
              {fullName.charAt(0).toUpperCase()}
            </div>
          )}

          <h1 className="mt-2 break-words text-[22px] font-extrabold leading-snug text-foreground">{fullName}</h1>
          {arabicName && (
            <p dir="rtl" lang="ar" className="font-classical text-xl font-bold leading-[1.7] text-[#84611B] dark:text-primary-strong">
              {arabicName}
            </p>
          )}
          <p dir="ltr" className="truncate text-[13px] text-muted-foreground">
            {email}
          </p>

          <div className="mt-2.5 flex flex-wrap justify-center gap-2 text-xs font-semibold">
            <button
              type="button"
              data-haptic="success"
              onClick={handleCopyUserCode}
              title={dict.profilePage.copyId}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-[#F5EEDB] dark:bg-[#2E2616] px-3.5 text-[#84611B] dark:text-primary-strong"
            >
              <span aria-live="polite">{copied ? dict.profilePage.copiedId : userCode}</span>
              {copied ? <Check className="h-[15px] w-[15px]" /> : <Copy className="h-[15px] w-[15px]" />}
            </button>
            {isAdmin && (
              <span className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-[#1F4D3A] px-3.5 text-[#F3DC9A]">
                <ShieldCheck className="h-[15px] w-[15px]" />
                ADMIN
              </span>
            )}
          </div>

          {aiUsage && aiUsage.left <= SHOW_LIMIT_AT && (
            <div className="mt-4 rounded-[18px] bg-[#F5EEDB] dark:bg-[#2E2616] px-3.5 py-3 text-start">
              <p className="text-sm font-bold text-foreground">{pick(locale, 'Free plan', 'സൗജന്യ പ്ലാൻ', 'الخطة المجانية')}</p>
              <div aria-hidden="true" className="mb-1.5 mt-2.5 h-[7px] overflow-hidden rounded-full bg-[#E2D6B5] dark:bg-[#4A4A4A]">
                <div
                  className="h-full rounded-full bg-[#A77D24]"
                  style={{ width: `${Math.round(((aiUsage.limit - aiUsage.left) / aiUsage.limit) * 100)}%` }}
                />
              </div>
              <p className="text-xs text-muted-foreground">
                {pick(
                  locale,
                  `${aiUsage.left} of ${aiUsage.limit} AI searches left today`,
                  `ഇന്ന് ${aiUsage.limit} AI തിരച്ചിലിൽ ${aiUsage.left} എണ്ണം ബാക്കി`,
                  `عمليات بحث AI المتبقية اليوم: ${aiUsage.left} من ${aiUsage.limit}`
                )}
              </p>
            </div>
          )}

          {isAdmin && (
            <Link
              href="/admin"
              className="mt-4 flex min-h-[46px] items-center justify-center gap-2 rounded-2xl bg-gradient-to-br from-[#B58B2E] to-[#84611B] px-4 text-[15px] font-semibold text-white shadow-[0_8px_18px_rgba(156,122,46,0.32)] dark:shadow-none"
            >
              {dict.profilePage.openAdmin}
              <ArrowUpRight className="h-[18px] w-[18px]" />
            </Link>
          )}
        </section>

        {message === 'profile_updated' && (
          <div role="status" className="flex items-center gap-2 rounded-2xl border border-primary bg-primary-soft p-3.5 text-xs text-foreground">
            <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />
            <span>{dict.profilePage.updatedSuccess}</span>
          </div>
        )}
        {error && (
          <div role="alert" className="flex items-center gap-2 rounded-2xl border border-red-500/40 bg-red-500/10 p-3.5 text-xs text-red-700 dark:text-red-300">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{translateMessage(error, locale)}</span>
          </div>
        )}

        {/* 2. Notebook and Pro (both still being built) */}
        {(extras.pro || extras.notebook) && (
        <section dir="ltr" lang="en" className={`grid gap-3 ${extras.pro && extras.notebook ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {extras.notebook && (
            <Link
              href="/gister"
              data-haptic="selection"
              className="flex min-h-[132px] flex-col rounded-[22px] border border-[#e8dfc4] dark:border-border bg-surface p-4 text-foreground shadow-[0_6px_20px_rgba(90,70,20,0.08)] dark:shadow-none"
            >
              <Sparkles className="mb-auto h-6 w-6 text-primary" />
              <span className="mt-3 text-[15px] font-bold leading-snug">Funoon Notebook</span>
              <span className="mt-1 text-[11.5px] leading-snug text-muted-foreground">Study your books, files and links with AI</span>
            </Link>
          )}
          {extras.pro && (
            <Link
              href="/premium"
              data-haptic="selection"
              className="flex min-h-[132px] flex-col rounded-[22px] bg-gradient-to-br from-[#27604A] to-[#112D21] p-4 text-[#F3DC9A] shadow-[0_6px_20px_rgba(90,70,20,0.08)] dark:shadow-none"
            >
              <Crown className="mb-auto h-6 w-6" />
              <span className="mt-3 text-[15px] font-bold leading-snug">Funoon AI Pro</span>
              <span className="mt-1 text-[11.5px] leading-snug opacity-80">Coming soon</span>
            </Link>
          )}
        </section>
        )}

        </div>

        <div className="space-y-6 lg:max-xl:pt-6">
        {/* 3. Account */}
        <section className="space-y-3">
          <SectionTitle>{dict.profilePage.tabAccount}</SectionTitle>
          <div className={groupClass}>
            <LinkRow
              icon={UserPen}
              title={dict.profilePage.editIdentityTitle}
              sub={pick(locale, 'Name, ID and profile information', 'പേര്, ഐഡി, മറ്റു വിവരങ്ങൾ', 'الاسم والمعرّف ومعلومات الحساب')}
              onClick={() => setActiveModal('editProfile')}
            />
          </div>
        </section>

        {/* 4. App settings */}
        <section className="space-y-3">
          <SectionTitle>{dict.profilePage.tabPreferences}</SectionTitle>
          <div className={groupClass}>
            <SwitchRow
              icon={Moon}
              title={pick(locale, 'Dark Mode', 'ഡാർക്ക് മോഡ്', 'الوضع الداكن')}
              checked={resolvedTheme === 'dark'}
              onToggle={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
            />
            <div className={`${rowClass} flex-wrap`}>
              <RowIcon icon={Languages} />
              <RowText title={pick(locale, 'Language', 'ഭാഷ', 'اللغة')} />
              <div
                role="radiogroup"
                aria-label={dict.settingsPage.languageTitle}
                className="ms-auto flex rounded-full bg-[#F5EEDB] dark:bg-[#2E2616] p-[3px]"
              >
                {LOCALE_OPTIONS.map(({ id }) => (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    lang={id}
                    aria-checked={locale === id}
                    data-haptic="selection"
                    onClick={() => locale !== id && setLocale(id)}
                    className={`min-h-[34px] rounded-full px-3 text-xs font-semibold transition-colors ${
                      locale === id ? 'bg-[#A77D24] text-white' : 'text-foreground'
                    }`}
                  >
                    {LANGUAGE_NAMES[id]}
                  </button>
                ))}
              </div>
            </div>
            <SwitchRow icon={Vibrate} title={dict.settingsPage.hapticsTitle} checked={hapticsEnabled} onToggle={toggleHaptics} />
          </div>
        </section>

        {/* 5. Help */}
        <section className="space-y-3">
          <SectionTitle>{pick(locale, 'Help & support', 'സഹായം', 'المساعدة والدعم')}</SectionTitle>
          <div className={groupClass}>
            <LinkRow
              icon={Flag}
              title={pick(locale, 'Report a text error', 'എഴുത്തിലെ തെറ്റ് അറിയിക്കുക', 'الإبلاغ عن خطأ في النص')}
              sub={pick(locale, 'Wrong word or page number in a book', 'കിതാബിലെ തെറ്റായ വാക്കോ പേജ് നമ്പറോ', 'كلمة أو رقم صفحة غير صحيح في كتاب')}
              onClick={() => setActiveModal('textError')}
            />
            <LinkRow
              icon={BookPlus}
              title={pick(locale, 'Request a book', 'കിതാബ് ആവശ്യപ്പെടുക', 'طلب كتاب')}
              sub={pick(locale, 'Ask for a kitab to be added', 'ലൈബ്രറിയിൽ ഇല്ലാത്ത കിതാബ് ചേർക്കാൻ', 'اطلب إضافة كتاب إلى المكتبة')}
              onClick={() => setActiveModal('requestBook')}
            />
            <LinkRow
              icon={Share2}
              title={pick(locale, 'Share Funoon AI', 'ഫുനൂൻ AI പങ്കുവെക്കുക', 'مشاركة فنون AI')}
              sub={
                linkCopied
                  ? pick(locale, 'Link copied', 'ലിങ്ക് കോപ്പി ചെയ്തു', 'تم نسخ الرابط')
                  : pick(locale, 'Invite friends and students', 'സുഹൃത്തുക്കളെയും വിദ്യാർത്ഥികളെയും ക്ഷണിക്കുക', 'ادعُ الأصدقاء والطلاب')
              }
              onClick={() => void handleShare()}
            />
          </div>
        </section>

        {isAuthenticated && (
          <form action={signOutAction}>
            <button
              type="submit"
              data-haptic="warning"
              className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-[18px] border border-[#e8dfc4] dark:border-border bg-surface text-sm font-semibold text-red-600 dark:text-red-400"
            >
              <LogOut className="h-[18px] w-[18px] rtl:rotate-180" />
              {dict.nav.signOut}
            </button>
          </form>
        )}
        </div>
      </div>

      <TextErrorHelpModal open={activeModal === 'textError'} onClose={() => setActiveModal('none')} />
      <RequestBookModal open={activeModal === 'requestBook'} onClose={() => setActiveModal('none')} />

      {/* Edit profile */}
      <GoldGlassModal
        open={activeModal === 'editProfile'}
        onClose={() => setActiveModal('none')}
        title={dict.profilePage.editIdentityTitle}
        icon={<UserPen className="w-4 h-4 text-primary" />}
        maxWidthClass="max-w-md"
      >
        <form action={updateProfileAction} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="modal_full_name" className="block text-xs font-semibold text-foreground">
              {dict.profilePage.fullNameEn}
            </label>
            <input
              id="modal_full_name"
              name="full_name"
              type="text"
              defaultValue={fullName}
              required
              className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm text-foreground focus:border-primary focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="modal_arabic_name"
              className="block text-xs font-semibold text-foreground"
            >
              {dict.profilePage.arabicName}
            </label>
            <input
              id="modal_arabic_name"
              name="arabic_name"
              type="text"
              dir="rtl"
              defaultValue={arabicName}
              className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm font-arabic text-foreground focus:border-primary focus:outline-none"
            />
          </div>

          <fieldset className="space-y-1.5">
            <legend className="mb-1.5 text-xs font-semibold text-foreground">
              {pick(locale, 'Your madhhab', 'നിങ്ങളുടെ മദ്ഹബ്', 'مذهبك')}
            </legend>
            <div className="flex flex-wrap gap-2">
              {[
                ['shafii', pick(locale, 'Shafi‘i', 'ശാഫിഈ', 'الشافعي')],
                ['hanafi', pick(locale, 'Hanafi', 'ഹനഫി', 'الحنفي')],
                ['maliki', pick(locale, 'Maliki', 'മാലികി', 'المالكي')],
                ['hanbali', pick(locale, 'Hanbali', 'ഹമ്പലി', 'الحنبلي')],
                ['', pick(locale, 'No particular madhhab', 'പ്രത്യേക മദ്ഹബ് ഇല്ല', 'بلا مذهب معيّن')],
              ].map(([value, label]) => (
                <label
                  key={value || 'none'}
                  className="cursor-pointer rounded-full border border-border bg-background px-3.5 py-2 text-xs font-semibold text-foreground has-[:checked]:border-primary has-[:checked]:bg-primary has-[:checked]:text-primary-foreground has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary"
                >
                  <input type="radio" name="madhhab" value={value} defaultChecked={madhhab === value} className="sr-only" />
                  {label}
                </label>
              ))}
            </div>
            <p className="text-[11px] text-muted-foreground">
              {pick(
                locale,
                'AI answers follow it. Without one, all four madhhabs are given. A madhhab named in the question comes first.',
                'AI ഉത്തരം ഇതനുസരിച്ചായിരിക്കും. തിരഞ്ഞെടുത്തില്ലെങ്കിൽ 4 മദ്ഹബും. ചോദ്യത്തിൽ മദ്ഹബ് പറഞ്ഞാൽ അതിനാണ് മുൻഗണന.',
                'تتبعه أجوبة الذكاء الاصطناعي، وبدونه تُذكر المذاهب الأربعة. والمذهب المذكور في السؤال مقدَّم.'
              )}
            </p>
          </fieldset>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs pt-1">
            <div className="rounded-xl border border-border bg-background/80 px-3 py-2 space-y-0.5">
              <span className="text-[11px] text-muted-foreground">
                {dict.profilePage.userIdLabel}
              </span>
              <p className="font-mono font-bold text-primary-strong">{userCode}</p>
            </div>
            <div className="rounded-xl border border-border bg-background/80 px-3 py-2 space-y-0.5">
              <span className="text-[11px] text-muted-foreground">
                {dict.profilePage.emailLabel}
              </span>
              <p className="font-semibold text-foreground truncate">{email}</p>
            </div>
          </div>

          <div className="pt-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setActiveModal('none')}
              className="px-4 py-2 rounded-xl border border-border text-xs font-semibold text-muted-foreground hover:text-foreground"
            >
              {pick(locale, 'Cancel', 'വേണ്ട', 'إلغاء')}
            </button>
            <button
              type="submit"
              data-haptic="medium"
              className="px-5 py-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-semibold transition-colors"
            >
              {dict.profilePage.saveProfile}
            </button>
          </div>
        </form>
      </GoldGlassModal>
    </div>
  );
}
