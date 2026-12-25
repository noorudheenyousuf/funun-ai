'use client';

import React, { useEffect, useLayoutEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { BookOpen, CheckCircle2, Download, Library, Scale, Search, Share, Sparkles, SquarePlus } from 'lucide-react';
import { useUI } from '@/components/layout/UIProvider';
import { GoldGlassModal } from '@/components/ui/GoldGlassModal';
import { claimDevice } from '@/lib/device/deviceOwner';
import { askToInstall, installMode, type InstallMode } from '@/lib/device/install';
import { LANGUAGE_NAMES, LOCALE_OPTIONS, madhhabChoices, pick } from '@/lib/i18n/locale';

export const SHOW_WELCOME_EVENT = 'funun:show-welcome';

interface AccountSessionProps {
  userId: string;
  createdAt: string;
  welcomeSeen: boolean;
  aiOpen: boolean;
  /** '' = no particular madhhab */
  madhhab: string;
}

/** Per-account work on every app page: keeps device history apart and shows the welcome cards once. */
export function AccountSession({ userId, createdAt, welcomeSeen, aiOpen, madhhab }: AccountSessionProps) {
  const { locale, setLocale } = useUI();
  const pathname = usePathname();
  const [step, setStep] = useState(0);
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState(madhhab);
  const router = useRouter();
  const [mode, setMode] = useState<InstallMode>('none');
  const [installed, setInstalled] = useState(false);
  const [copied, setCopied] = useState(false);
  /** Where one tap cannot install: the Install button was tapped, so say how */
  const [howTo, setHowTo] = useState(false);
  /** Opened again from Profile: the language is changed there, not here */
  const [replayed, setReplayed] = useState(false);

  // The Profile dialog may have changed it since the cards were last shown
  useEffect(() => setChosen(madhhab), [madhhab]);

  const chooseMadhhab = (value: string) => {
    setChosen(value);
    void fetch('/api/v1/auth/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ madhhab: value }),
    })
      .then(() => router.refresh())
      .catch(() => {});
  };

  // A layout effect, so it runs before any page reads the history in its own effect
  useLayoutEffect(() => {
    try {
      const isNew = Date.now() - Date.parse(createdAt) < 86_400_000;
      if (claimDevice(localStorage, userId, isNew)) {
        // Open searches and chats of the previous account live in this tab's storage
        Object.keys(sessionStorage)
          .filter((k) => k.startsWith('funun_'))
          .forEach((k) => sessionStorage.removeItem(k));
      }
    } catch {
      // Storage can be blocked in private browsing
    }
  }, [userId, createdAt]);

  const seenKey = `funun_welcome_${userId}`;

  useEffect(() => {
    let seen = welcomeSeen;
    try {
      seen = seen || localStorage.getItem(seenKey) === '1';
    } catch {
      // Storage can be blocked
    }
    const show = () => {
      // Fixed while the cards are open, so their number does not change under the reader
      setMode(installMode());
      setInstalled(false);
      setHowTo(false);
      setOpen(true);
    };
    if (!seen) show();
    const replay = () => {
      setReplayed(true);
      setStep(0);
      show();
    };
    window.addEventListener(SHOW_WELCOME_EVENT, replay);
    return () => window.removeEventListener(SHOW_WELCOME_EVENT, replay);
  }, [welcomeSeen, seenKey]);

  const close = React.useCallback(() => {
    setOpen(false);
    try {
      localStorage.setItem(seenKey, '1');
    } catch {
      // The profile below still remembers
    }
    void fetch('/api/v1/auth/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ welcomeSeen: true }),
    }).catch(() => {});
  }, [seenKey]);

  // Nothing is ever shown over the text of a book
  if (pathname.startsWith('/read')) return null;

  const installCard = {
    kind: 'install',
    icon: Download,
    title: pick(locale, 'Install the app', 'ആപ്പ് ഇൻസ്റ്റാൾ ചെയ്യൂ', 'ثبّت التطبيق'),
    text:
      mode === 'prompt' || !howTo
        ? pick(locale, 'Put Funoon AI on your phone and open it like any other app.', 'Funoon AI ഫോണിൽ ചേർക്കൂ, മറ്റ് ആപ്പുകൾ പോലെ തുറക്കാം.', 'أضف Funoon AI إلى هاتفك وافتحه كأي تطبيق.')
        : mode === 'ios'
          ? pick(locale, 'Put Funoon AI on your home screen in three taps:', 'മൂന്ന് അമർത്തലിൽ Funoon AI ഹോം സ്ക്രീനിൽ ചേർക്കാം:', 'أضف Funoon AI إلى الشاشة الرئيسية بثلاث خطوات:')
          : mode === 'inapp'
            ? pick(locale, 'This window cannot install apps. Copy the link and open it in Chrome or Safari.', 'ഈ വിൻഡോയിൽ ഇൻസ്റ്റാൾ ചെയ്യാനാവില്ല. ലിങ്ക് കോപ്പി ചെയ്ത് Chrome-ലോ Safari-യിലോ തുറക്കൂ.', 'لا يمكن التثبيت من هذه النافذة. انسخ الرابط وافتحه في Chrome أو Safari.')
            : pick(locale, 'Open the browser menu (⋮) and tap “Install app” or “Add to Home screen”.', 'ബ്രൗസർ മെനു (⋮) തുറന്ന് “Install app” അല്ലെങ്കിൽ “Add to Home screen” അമർത്തൂ.', 'افتح قائمة المتصفح (⋮) واختر «Install app» أو «Add to Home screen».'),
  };

  const doneCard = {
    kind: 'done',
    icon: CheckCircle2,
    title: pick(locale, 'Open it from your phone', 'ഇനി ഫോണിൽനിന്ന് തുറക്കാം', 'افتحه من هاتفك'),
    text: installed
      ? pick(locale, 'The Funoon AI icon is now on your phone. Open the app from there.', 'Funoon AI ഐക്കൺ ഫോണിൽ വന്നിട്ടുണ്ട്. ഇനി അവിടെനിന്ന് തുറക്കാം.', 'أيقونة Funoon AI الآن على هاتفك. افتح التطبيق منها.')
      : pick(locale, 'Once added, open Funoon AI from its icon. Sign in there once more.', 'ചേർത്ത ശേഷം Funoon AI ഐക്കണിൽനിന്ന് തുറക്കൂ. അവിടെ ഒരിക്കൽ കൂടി ലോഗിൻ ചെയ്യണം.', 'بعد الإضافة افتح Funoon AI من أيقونته، وسجّل الدخول هناك مرة أخرى.'),
  };

  const cards = [
    ...(mode === 'none' ? [] : [installCard]),
    {
      kind: 'madhhab',
      icon: Scale,
      title: pick(locale, 'Your madhhab', 'നിങ്ങളുടെ മദ്ഹബ്', 'مذهبك'),
      text: pick(locale, 'AI answers follow it. You can change it later in Profile.', 'AI ഉത്തരങ്ങൾ ഇത് അനുസരിച്ചായിരിക്കും. പിന്നീട് പ്രൊഫൈലിൽ മാറ്റാം.', 'تُبنى عليه إجابات الذكاء الاصطناعي، ويمكنك تغييره من الملف الشخصي.'),
    },
    {
      kind: 'Sparkles',
      icon: Sparkles,
      title: pick(locale, 'AI Search', 'AI തിരയൽ', 'البحث الذكي'),
      text: aiOpen
        ? pick(locale, 'Ask in your own language. The answer comes from the books, with the passages it used.', 'സ്വന്തം ഭാഷയിൽ ചോദിക്കൂ. കിതാബുകളിൽനിന്ന് തെളിവോടെ ഉത്തരം കിട്ടും.', 'اسأل بلغتك، ويأتيك الجواب من الكتب مع نصوصها.')
        : pick(locale, 'Ask a question and get an answer from the books. It is coming soon; a small group is testing it now.', 'ചോദിച്ചാൽ കിതാബുകളിൽനിന്ന് ഉത്തരം. ഇപ്പോൾ കുറച്ചുപേർ പരീക്ഷിക്കുന്നു; ഉടൻ എല്ലാവർക്കും.', 'اسأل ليأتيك الجواب من الكتب. تجرّبه الآن مجموعة صغيرة، وهو قريبًا للجميع.'),
    },
    {
      kind: 'Search',
      icon: Search,
      title: pick(locale, 'Text Search', 'വാക്ക് തിരയൽ', 'البحث النصي'),
      text: pick(locale, 'Type an Arabic word or phrase and find it in every book, with the volume and page.', 'ഒരു അറബി വാക്കോ വാചകമോ ടൈപ്പ് ചെയ്താൽ എല്ലാ കിതാബുകളിലും കണ്ടെത്താം; വാല്യവും പേജും സഹിതം.', 'اكتب كلمة أو عبارة لتجدها في كل الكتب مع الجزء والصفحة.'),
    },
    {
      kind: 'BookOpen',
      icon: BookOpen,
      title: pick(locale, 'Library', 'ലൈബ്രറി', 'المكتبة'),
      text: pick(locale, 'Choose a discipline, open a book and read it page by page.', 'വിഷയം തിരഞ്ഞെടുത്ത് കിതാബ് തുറക്കൂ, പേജ് പേജായി വായിക്കാം.', 'اختر الفن، وافتح الكتاب، واقرأه صفحة صفحة.'),
    },
    {
      kind: 'Library',
      icon: Library,
      title: pick(locale, 'My Shelf', 'ഷെൽഫ്', 'رفّي'),
      text: pick(locale, 'The page you stopped at, your favourite books and your notes are kept here.', 'നിർത്തിയ പേജ്, ഇഷ്ടപ്പെട്ട കിതാബുകൾ, കുറിപ്പുകൾ എല്ലാം ഇവിടെ കാണാം.', 'هنا موضع توقفك، وكتبك المفضلة، وملاحظاتك.'),
    },
    // Only where the app was, or has to be, added by hand: an iPhone cannot tell us it was
    ...(installed || mode === 'ios' ? [doneCard] : []),
  ];
  const card = cards[step] ?? cards[0];
  const Icon = card.icon;
  const last = step === cards.length - 1;
  const installing = card.kind === 'install';

  const install = async () => {
    if (await askToInstall()) {
      setInstalled(true);
      setStep(step + 1);
    } else {
      setMode('menu'); // the browser will not ask again on this visit
      setHowTo(true);
    }
  };
  const copyLink = () => {
    void navigator.clipboard?.writeText(location.origin).then(() => setCopied(true)).catch(() => {});
  };
  const installLabel = pick(locale, 'Install', 'ഇൻസ്റ്റാൾ ചെയ്യുക', 'تثبيت');
  const primary =
    installing && mode === 'prompt'
      ? { label: installLabel, run: () => void install() }
      : installing && !howTo
        ? { label: installLabel, run: () => setHowTo(true) }
        : installing && mode === 'inapp' && !copied
          ? { label: pick(locale, 'Copy link', 'ലിങ്ക് കോപ്പി ചെയ്യുക', 'نسخ الرابط'), run: copyLink }
          : last
            ? { label: pick(locale, 'Start', 'തുടങ്ങാം', 'ابدأ'), run: close }
            : { label: pick(locale, 'Next', 'അടുത്തത്', 'التالي'), run: () => setStep(step + 1) };

  return (
    <GoldGlassModal
      centered
      open={open}
      onClose={installing && !last ? () => setStep(step + 1) : close}
      title={pick(locale, 'Welcome to Funoon AI', 'ഫുനൂൻ AI-യിലേക്ക് സ്വാഗതം', 'أهلًا بك في فنون AI')}
    >
      {step === 0 && !replayed && (
        <div role="radiogroup" aria-label="Language" className="mb-4 grid grid-cols-3 gap-1 rounded-full bg-white/60 dark:bg-black/30 p-1 ring-1 ring-[#C49A3A]/30">
          {LOCALE_OPTIONS.map(({ id }) => (
            <button
              key={id}
              type="button"
              role="radio"
              lang={id}
              aria-checked={locale === id}
              onClick={() => locale !== id && setLocale(id)}
              className={`min-h-9 rounded-full text-xs font-bold ${
                locale === id ? 'bg-gradient-to-b from-[#C49A3A] to-[#A77D24] text-white shadow' : 'text-foreground'
              }`}
            >
              {LANGUAGE_NAMES[id]}
            </button>
          ))}
        </div>
      )}
      {/* A fixed height keeps the buttons still from one card to the next */}
      <div className="flex min-h-[196px] flex-col items-center text-center" aria-live="polite">
        <span className="grid h-16 w-16 place-items-center rounded-[20px] bg-gradient-to-br from-[#E2BE62] to-[#A77D24] text-white shadow-[0_10px_24px_-8px_rgba(167,125,36,0.8),inset_0_1px_0_rgba(255,255,255,0.45)]">
          <Icon className="h-8 w-8" />
        </span>
        <h2 className="mt-3.5 text-[22px] font-extrabold leading-tight tracking-tight text-foreground">{card.title}</h2>
        <p className="mt-2 text-[15px] font-medium leading-relaxed text-foreground/75">{card.text}</p>
        {installing && howTo && mode === 'ios' && (
          <ol className="mt-3 w-full space-y-1.5 text-start text-sm text-foreground">
            {[
              { icon: Share, text: pick(locale, 'Tap the Share button', 'Share ബട്ടൺ അമർത്തുക', 'اضغط زر المشاركة') },
              { icon: SquarePlus, text: pick(locale, 'Choose “Add to Home Screen”', '“Add to Home Screen” തിരഞ്ഞെടുക്കുക', 'اختر «Add to Home Screen»') },
              { icon: CheckCircle2, text: pick(locale, 'Tap “Add”', '“Add” അമർത്തുക', 'اضغط «Add»') },
            ].map(({ icon: StepIcon, text }, i) => (
              <li key={text} className="flex items-center gap-3 rounded-xl border border-border px-3 py-2">
                <b className="text-primary-strong tabular-nums">{i + 1}</b>
                <span className="flex-1">{text}</span>
                <StepIcon className="h-5 w-5 shrink-0 text-primary-strong" />
              </li>
            ))}
          </ol>
        )}
        {card.kind === 'madhhab' && (
          <div role="radiogroup" aria-label={card.title} className="-mx-2 mt-4 grid w-[calc(100%+1rem)] grid-cols-5 gap-1">
            {madhhabChoices(locale).map(([value, label]) => (
              <button
                key={value || 'none'}
                type="button"
                role="radio"
                aria-checked={chosen === value}
                onClick={() => chooseMadhhab(value)}
                className={`min-h-11 min-w-0 rounded-xl border text-[11px] font-bold ${
                  chosen === value
                    ? 'border-[#A77D24] bg-gradient-to-b from-[#C49A3A] to-[#A77D24] text-white shadow'
                    : 'border-[#C49A3A]/30 bg-white/70 dark:bg-black/30 text-foreground'
                }`}
              >
                {value ? label : pick(locale, 'None', 'ഇല്ല', 'بلا')}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className={`mt-2 flex justify-center gap-1.5 ${installing ? 'invisible' : ''}`} aria-label={`${step + 1} / ${cards.length}`}>
        {cards.map((c, i) => (
          <span key={c.title} className={`h-1.5 rounded-full ${i === step ? 'w-5 bg-[#A77D24]' : 'w-1.5 bg-[#A77D24]/30'}`} />
        ))}
      </div>
      <div className="mt-4 flex gap-2">
        {!last && !installing && (
          <button type="button" onClick={close} className="min-h-[48px] rounded-2xl border border-[#C49A3A]/35 bg-white/60 dark:bg-black/30 px-4 text-sm font-semibold text-foreground">
            {pick(locale, 'Skip', 'ഒഴിവാക്കുക', 'تخطي')}
          </button>
        )}
        <button type="button" onClick={primary.run} className="min-h-[48px] flex-1 rounded-2xl bg-gradient-to-b from-[#C49A3A] to-[#9A7220] text-[15px] font-bold text-white shadow-[0_10px_22px_-10px_rgba(167,125,36,0.9),inset_0_1px_0_rgba(255,255,255,0.35)]">
          {primary.label}
        </button>
      </div>
    </GoldGlassModal>
  );
}
