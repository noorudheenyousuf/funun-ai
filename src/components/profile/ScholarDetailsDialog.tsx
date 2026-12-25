'use client';

import React, { useRef, useState } from 'react';
import { Check, Lock, UserPen } from 'lucide-react';
import { useUI } from '@/components/layout/UIProvider';
import { GoldGlassModal } from '@/components/ui/GoldGlassModal';
import { updateProfileAction } from '@/lib/auth/actions';
import { madhhabChoices, pick } from '@/lib/i18n/locale';

interface ScholarDetailsDialogProps {
  open: boolean;
  onClose: () => void;
  userCode: string;
  email: string;
  fullName: string;
  avatarUrl: string | null;
  /** '' = no particular madhhab */
  madhhab: string;
}

/** Profile > Scholar Details: name and madhhab; the photo, User ID and email are shown, not edited. */
export function ScholarDetailsDialog(props: ScholarDetailsDialogProps) {
  const { dict, locale } = useUI();
  return (
    <GoldGlassModal
      open={props.open}
      onClose={props.onClose}
      maxWidthClass="max-w-md"
      icon={
        <span className="grid h-[38px] w-[38px] place-items-center rounded-xl bg-[#F4EBD3] dark:bg-[#2E2616] text-primary-strong">
          <UserPen className="h-[18px] w-[18px]" />
        </span>
      }
      title={
        <>
          <span className="block truncate text-lg">{dict.profilePage.editIdentityTitle}</span>
          <span className="block truncate text-xs font-normal text-muted-foreground">
            {pick(locale, 'Your name and madhhab', 'പേര്, മദ്ഹബ്', 'الاسم والمذهب')}
          </span>
        </>
      }
    >
      {/* Mounted only while the dialog is, so Cancel and reopen start from what is saved */}
      <ScholarForm {...props} />
    </GoldGlassModal>
  );
}

const SectionHeading = ({ children }: { children: React.ReactNode }) => (
  <h3 className="flex items-center gap-2.5 text-xs font-semibold uppercase tracking-[.12em] text-primary-strong after:h-px after:flex-1 after:bg-gradient-to-r after:from-[#B8922E] after:to-transparent rtl:after:bg-gradient-to-l">
    <span aria-hidden className="text-[#B8922E]">✦</span>
    {children}
  </h3>
);

function ScholarForm({ onClose, userCode, email, fullName, avatarUrl, madhhab }: ScholarDetailsDialogProps) {
  const { dict, locale } = useUI();
  const [name, setName] = useState(fullName);
  const [chosen, setChosen] = useState(madhhab);
  const [photoFailed, setPhotoFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState('');
  const toastTimer = useRef<number | undefined>(undefined);

  const say = (text: string) => {
    setToast(text);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), 2400);
  };

  const save = async (formData: FormData) => {
    setSaving(true);
    const { error } = await updateProfileAction(formData).catch(() => ({ error: 'failed' }));
    setSaving(false);
    say(
      error
        ? pick(locale, 'Could not save. Try again.', 'സേവ് ആയില്ല. വീണ്ടും ശ്രമിക്കൂ.', 'تعذّر الحفظ، حاول مجددًا.')
        : pick(locale, 'Profile saved', 'പ്രൊഫൈൽ സേവ് ചെയ്തു', 'تم حفظ الملف')
    );
  };

  const copyId = () =>
    void navigator.clipboard
      .writeText(userCode)
      .then(() => say(pick(locale, 'User ID copied', 'യൂസർ ID കോപ്പി ചെയ്തു', 'تم نسخ المعرّف')))
      .catch(() => say(pick(locale, 'Copy not available', 'കോപ്പി ചെയ്യാനാവില്ല', 'النسخ غير متاح')));

  const shown = photoFailed ? '' : avatarUrl;
  const note = (value: string, label: string) =>
    chosen === value
      ? pick(locale, 'Default for AI answers', 'AI ഉത്തരങ്ങൾ ഇതനുസരിച്ച്', 'المعتمد في الأجوبة')
      : pick(locale, `${label} fiqh`, `${label} ഫിഖ്ഹ്`, `الفقه ${label}`);
  const chip =
    'shrink-0 rounded-full border border-[#E8DDC4] dark:border-[#383838] bg-surface px-3 py-1.5 text-xs font-semibold text-[#0F5B4C] dark:text-[#7FD1BE]';
  const readonly =
    'flex min-h-14 items-center justify-between gap-2.5 rounded-[14px] border-[1.5px] border-dashed border-[#D9CDB0] dark:border-[#4A4A4A] bg-[#F3EEE3] dark:bg-[#262626] px-3.5 py-2.5';

  return (
    <form action={save} className="space-y-4">
      {/* The photo comes from the Google account; uploading one would cost database space */}
      <div className="mx-auto w-[84px]">
        <span className="grid h-[84px] w-[84px] place-items-center overflow-hidden rounded-full bg-gradient-to-br from-[#0F5B4C] to-[#15796A] text-[32px] font-semibold uppercase text-white ring-2 ring-[#B8922E] ring-offset-4 ring-offset-[#FFFDF7] dark:ring-offset-[#1E1E1E]">
          {shown ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={shown} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" onError={() => setPhotoFailed(true)} />
          ) : (
            name.trim()[0] || 'S'
          )}
        </span>
      </div>

      <SectionHeading>{pick(locale, 'Personal', 'വ്യക്തിഗതം', 'شخصي')}</SectionHeading>

      <div className="space-y-1.5">
        <label htmlFor="modal_full_name" className="block text-[13px] font-semibold text-foreground">
          {dict.profilePage.fullNameEn}
        </label>
        <input
          id="modal_full_name"
          name="full_name"
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="name"
          required
          maxLength={80}
          className="h-[52px] w-full rounded-[14px] border-[1.5px] border-[#E8DDC4] dark:border-[#383838] bg-surface px-4 text-base text-foreground outline-none focus:border-[#B8922E] focus:ring-4 focus:ring-[#B8922E]/20"
        />
      </div>

      <fieldset>
        <legend className="mb-1.5 text-[13px] font-semibold text-foreground">
          {pick(locale, 'Your madhhab', 'നിങ്ങളുടെ മദ്ഹബ്', 'مذهبك')}
        </legend>
        <div className="grid grid-cols-2 gap-2.5">
          {madhhabChoices(locale).map(([value, label]) => {
            const on = chosen === value;
            return (
              <label
                key={value || 'none'}
                className={`relative cursor-pointer rounded-[14px] border-[1.5px] px-3.5 py-3 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary ${
                  on ? 'border-[#B8922E] bg-[#F4EBD3] dark:bg-[#2E2616] ring-[3px] ring-[#B8922E]/15' : 'border-[#E8DDC4] dark:border-[#383838] bg-surface'
                } ${value ? 'pe-9 text-start' : 'col-span-2 px-9 text-center'}`}
              >
                <input type="radio" name="madhhab" value={value} checked={on} onChange={() => setChosen(value)} className="sr-only" />
                <span className={value ? 'block text-[15px] font-bold text-foreground' : 'text-[15px] font-bold text-foreground'}>{label}</span>
                <span className={`text-[11.5px] leading-snug text-muted-foreground ${value ? 'mt-0.5 block' : 'ms-1.5'}`}>
                  {value ? note(value, label) : pick(locale, 'all four are shown', 'നാലും കാണിക്കും', 'تُذكر الأربعة')}
                </span>
                <span
                  aria-hidden
                  className={`absolute end-2.5 top-2.5 grid h-5 w-5 place-items-center rounded-full border-[1.5px] ${
                    on ? 'border-[#B8922E] bg-[#B8922E] text-white' : 'border-[#E8DDC4] dark:border-[#4A4A4A] text-transparent'
                  }`}
                >
                  <Check className="h-3 w-3" strokeWidth={3} />
                </span>
              </label>
            );
          })}
        </div>
        <p className="mt-2.5 text-[12.5px] leading-relaxed text-muted-foreground">
          {pick(
            locale,
            'AI answers follow your madhhab. Without one, all four are given. A madhhab named in the question comes first.',
            'AI ഉത്തരം നിങ്ങളുടെ മദ്ഹബ് അനുസരിച്ചായിരിക്കും. തിരഞ്ഞെടുത്തില്ലെങ്കിൽ നാലും. ചോദ്യത്തിൽ മദ്ഹബ് പറഞ്ഞാൽ അതിനാണ് മുൻഗണന.',
            'تتبع الأجوبة مذهبك، وبدونه تُذكر المذاهب الأربعة. والمذهب المذكور في السؤال مقدَّم.'
          )}
        </p>
      </fieldset>

      <SectionHeading>{pick(locale, 'Account', 'അക്കൗണ്ട്', 'الحساب')}</SectionHeading>

      <div className={readonly}>
        <div className="min-w-0">
          <span className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-muted-foreground">
            <Lock className="h-3 w-3" />
            {dict.profilePage.userIdLabel}
          </span>
          <strong dir="ltr" className="block font-mono text-[15px] tracking-wider text-primary-strong">{userCode}</strong>
        </div>
        <button type="button" onClick={copyId} className={chip}>
          {pick(locale, 'Copy', 'കോപ്പി', 'نسخ')}
        </button>
      </div>
      <div className={readonly}>
        <div className="min-w-0">
          <span className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-muted-foreground">
            <Lock className="h-3 w-3" />
            {dict.profilePage.emailLabel}
          </span>
          <strong dir="ltr" className="block truncate text-[15px] text-foreground">{email}</strong>
        </div>
        <button
          type="button"
          onClick={() => say(pick(locale, 'Changing the email is not available yet', 'ഇമെയിൽ മാറ്റൽ ഇപ്പോൾ ലഭ്യമല്ല', 'تغيير البريد غير متاح بعد'))}
          className={chip}
        >
          {pick(locale, 'Change', 'മാറ്റുക', 'تغيير')}
        </button>
      </div>

      {/* Stays at the bottom of the dialog while the fields scroll */}
      <div className="sticky -bottom-4 sm:-bottom-5 -mx-4 sm:-mx-5 -mb-4 sm:-mb-5 border-t border-[#E8DDC4] dark:border-[#383838] bg-[#FFFDF7] dark:bg-[#1E1E1E] px-4 sm:px-5 py-3.5">
        {toast && (
          <p role="status" className="absolute bottom-full start-1/2 mb-2 w-max max-w-[90%] -translate-x-1/2 rtl:translate-x-1/2 rounded-full bg-[#0F5B4C] px-4 py-2.5 text-center text-sm font-semibold text-white shadow-lg">
            {toast}
          </p>
        )}
        <div className="flex items-center gap-3">
          <button type="button" onClick={onClose} className="rounded-xl px-2.5 py-3.5 text-sm font-semibold text-muted-foreground">
            {pick(locale, 'Cancel', 'വേണ്ട', 'إلغاء')}
          </button>
          <button
            type="submit"
            data-haptic="medium"
            disabled={saving}
            className="h-[52px] flex-1 rounded-2xl bg-gradient-to-br from-[#B8922E] to-[#9A7620] text-[15px] font-bold text-white shadow-[0_8px_18px_rgba(154,118,32,0.3)] disabled:opacity-60"
          >
            {saving ? pick(locale, 'Saving...', 'സേവ് ചെയ്യുന്നു...', 'جارٍ الحفظ...') : dict.profilePage.saveProfile}
          </button>
        </div>
      </div>
    </form>
  );
}
