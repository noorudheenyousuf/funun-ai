'use client';

import React, { useEffect, useLayoutEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { BookOpen, Library, Scale, Search, Sparkles } from 'lucide-react';
import { useUI } from '@/components/layout/UIProvider';
import { GoldGlassModal } from '@/components/ui/GoldGlassModal';
import { claimDevice } from '@/lib/device/deviceOwner';
import { madhhabChoices, pick } from '@/lib/i18n/locale';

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
  const { locale } = useUI();
  const pathname = usePathname();
  const [step, setStep] = useState(0);
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState(madhhab);
  const router = useRouter();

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
    if (!seen) setOpen(true);
    const replay = () => {
      setStep(0);
      setOpen(true);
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

  const cards = [
    {
      icon: Scale,
      title: pick(locale, 'Your madhhab', 'നിങ്ങളുടെ മദ്ഹബ്', 'مذهبك'),
      text: pick(locale, 'AI answers follow it. You can change it later in Profile.', 'AI ഉത്തരങ്ങൾ ഇത് അനുസരിച്ചായിരിക്കും. പിന്നീട് പ്രൊഫൈലിൽ മാറ്റാം.', 'تُبنى عليه إجابات الذكاء الاصطناعي، ويمكنك تغييره من الملف الشخصي.'),
    },
    {
      icon: Sparkles,
      title: pick(locale, 'AI Search', 'AI തിരയൽ', 'البحث الذكي'),
      text: aiOpen
        ? pick(locale, 'Ask in your own language. The answer comes from the books, with the passages it used.', 'സ്വന്തം ഭാഷയിൽ ചോദിക്കൂ. കിതാബുകളിൽനിന്ന് തെളിവോടെ ഉത്തരം കിട്ടും.', 'اسأل بلغتك، ويأتيك الجواب من الكتب مع نصوصها.')
        : pick(locale, 'Ask a question and get an answer from the books. It is coming soon; a small group is testing it now.', 'ചോദിച്ചാൽ കിതാബുകളിൽനിന്ന് ഉത്തരം. ഇപ്പോൾ കുറച്ചുപേർ പരീക്ഷിക്കുന്നു; ഉടൻ എല്ലാവർക്കും.', 'اسأل ليأتيك الجواب من الكتب. تجرّبه الآن مجموعة صغيرة، وهو قريبًا للجميع.'),
    },
    {
      icon: Search,
      title: pick(locale, 'Text Search', 'വാക്ക് തിരയൽ', 'البحث النصي'),
      text: pick(locale, 'Type an Arabic word or phrase and find it in every book, with the volume and page.', 'ഒരു അറബി വാക്കോ വാചകമോ ടൈപ്പ് ചെയ്താൽ എല്ലാ കിതാബുകളിലും കണ്ടെത്താം; വാല്യവും പേജും സഹിതം.', 'اكتب كلمة أو عبارة لتجدها في كل الكتب مع الجزء والصفحة.'),
    },
    {
      icon: BookOpen,
      title: pick(locale, 'Library', 'ലൈബ്രറി', 'المكتبة'),
      text: pick(locale, 'Choose a discipline, open a book and read it page by page.', 'വിഷയം തിരഞ്ഞെടുത്ത് കിതാബ് തുറക്കൂ, പേജ് പേജായി വായിക്കാം.', 'اختر الفن، وافتح الكتاب، واقرأه صفحة صفحة.'),
    },
    {
      icon: Library,
      title: pick(locale, 'My Shelf', 'ഷെൽഫ്', 'رفّي'),
      text: pick(locale, 'The page you stopped at, your favourite books and your notes are kept here.', 'നിർത്തിയ പേജ്, ഇഷ്ടപ്പെട്ട കിതാബുകൾ, കുറിപ്പുകൾ എല്ലാം ഇവിടെ കാണാം.', 'هنا موضع توقفك، وكتبك المفضلة، وملاحظاتك.'),
    },
  ];
  const card = cards[step];
  const Icon = card.icon;
  const last = step === cards.length - 1;

  return (
    <GoldGlassModal open={open} onClose={close} title={pick(locale, 'Welcome to Funoon AI', 'ഫുനൂൻ AI-യിലേക്ക് സ്വാഗതം', 'أهلًا بك في فنون AI')} maxWidthClass="max-w-sm">
      {/* A fixed height keeps the buttons still from one card to the next */}
      <div className="flex min-h-[196px] flex-col items-center text-center" aria-live="polite">
        <span className="grid h-14 w-14 place-items-center rounded-2xl bg-[#F5EEDB] dark:bg-[#2E2616] text-primary-strong">
          <Icon className="h-7 w-7" />
        </span>
        <h2 className="mt-3 text-lg font-bold text-foreground">{card.title}</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{card.text}</p>
        {step === 0 && (
          <div role="radiogroup" aria-label={card.title} className="mt-3 flex flex-wrap justify-center gap-2">
            {madhhabChoices(locale).map(([value, label]) => (
              <button
                key={value || 'none'}
                type="button"
                role="radio"
                aria-checked={chosen === value}
                onClick={() => chooseMadhhab(value)}
                className={`min-h-10 rounded-full border px-3.5 text-xs font-semibold ${
                  chosen === value ? 'border-[#A77D24] bg-[#A77D24] text-white' : 'border-border bg-background text-foreground'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="mt-2 flex justify-center gap-1.5" aria-label={`${step + 1} / ${cards.length}`}>
        {cards.map((c, i) => (
          <span key={c.title} className={`h-1.5 rounded-full ${i === step ? 'w-5 bg-[#A77D24]' : 'w-1.5 bg-[#A77D24]/30'}`} />
        ))}
      </div>
      <div className="mt-4 flex gap-2">
        {!last && (
          <button type="button" onClick={close} className="min-h-[46px] rounded-2xl border border-border px-4 text-sm font-semibold text-foreground">
            {pick(locale, 'Skip', 'ഒഴിവാക്കുക', 'تخطي')}
          </button>
        )}
        <button
          type="button"
          onClick={() => (last ? close() : setStep(step + 1))}
          className="min-h-[46px] flex-1 rounded-2xl bg-[#A77D24] text-sm font-semibold text-white"
        >
          {last ? pick(locale, 'Start', 'തുടങ്ങാം', 'ابدأ') : pick(locale, 'Next', 'അടുത്തത്', 'التالي')}
        </button>
      </div>
    </GoldGlassModal>
  );
}
