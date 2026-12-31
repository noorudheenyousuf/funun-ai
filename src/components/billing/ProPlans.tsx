'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Check, Crown } from 'lucide-react';
import { useUI } from '@/components/layout/UIProvider';
import { pick } from '@/lib/i18n/locale';
import { translateMessage } from '@/lib/i18n/messages';
import { POLICY_TITLES } from '@/lib/legal/policies';
import { PLANS, approxQuestions, canBuyPlan, formatTokens, type PlanId, type PlanTokens, type QuestionTokens } from '@/lib/ai/plans';

type Tab = 'free' | PlanId;

type Checkout = new (options: Record<string, unknown>) => { open: () => void };

/** Loads Razorpay's own checkout window, only when somebody taps Buy. */
function loadCheckout(): Promise<Checkout | null> {
  const found = () => (window as unknown as { Razorpay?: Checkout }).Razorpay ?? null;
  if (found()) return Promise.resolve(found());
  return new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve(found());
    script.onerror = () => {
      script.remove();
      resolve(null);
    };
    document.body.appendChild(script);
  });
}

/** Free and the paid plans, one card at a time. "Coming soon" until payment is set up. */
export function ProPlans({
  tokens,
  question,
  payable,
  paused,
  testMode,
  current,
}: {
  tokens: PlanTokens;
  question: QuestionTokens;
  payable: boolean;
  /** The admin has stopped new sales for now */
  paused: boolean;
  testMode: boolean;
  current: { plan: PlanId; left: number } | null;
}) {
  const { locale } = useUI();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [tab, setTab] = useState<Tab>('p99');
  const plan = PLANS.find((p) => p.id === tab);
  const free = pick(locale, 'Free', 'സൗജന്യം', 'مجاني');

  const features = plan
    ? [
        pick(locale, 'A better AI for your questions, with page citations', 'കൂടുതൽ മികച്ച AI, പേജ് സഹിതം ഉത്തരം', 'ذكاء اصطناعي أقوى مع الإحالة إلى الصفحات'),
        pick(locale, '"Deep" for difficult questions', 'പ്രയാസമുള്ള ചോദ്യങ്ങൾക്ക് "ആഴത്തിൽ"', 'خيار «معمّق» للمسائل الصعبة'),
        pick(locale, 'Everything in Free', 'സൗജന്യത്തിലുള്ളതെല്ലാം', 'كل ما في المجاني'),
      ]
    : [
        pick(locale, 'Read every book in the library', 'ലൈബ്രറിയിലെ എല്ലാ കിതാബും വായിക്കാം', 'قراءة جميع كتب المكتبة'),
        pick(locale, 'Search the Arabic text of the books', 'കിതാബുകളിലെ അറബി വാക്കുകൾ തിരയാം', 'البحث في نصوص الكتب'),
        pick(locale, 'Bookmarks, notes and favourites', 'ബുക്ക്മാർക്ക്, നോട്ട്, ഇഷ്ടപ്പെട്ട കിതാബുകൾ', 'العلامات والملاحظات والمفضلة'),
        pick(locale, 'AI questions for beta members, with a daily limit', 'ബീറ്റ അംഗങ്ങൾക്ക് AI ചോദ്യങ്ങൾ, ദിവസ പരിധിയോടെ', 'أسئلة الذكاء الاصطناعي لأعضاء النسخة التجريبية بحدٍّ يومي'),
      ];

  const post = async (url: string, body: unknown) => {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'The payment could not be started. Please try again.');
    return data;
  };
  const show = (err: unknown) => setError(err instanceof Error ? err.message : String(err));

  async function buy(id: PlanId) {
    setBusy(true);
    setError('');
    setDone(false);
    try {
      const Razorpay = await loadCheckout();
      if (!Razorpay) throw new Error('The payment could not be started. Please try again.');
      const order = await post('/api/v1/billing/razorpay/order', { plan: id });
      new Razorpay({
        key: order.keyId,
        order_id: order.orderId,
        amount: order.amount,
        currency: 'INR',
        name: 'Funoon AI',
        description: `Pro ₹${PLANS.find((p) => p.id === id)!.rupees}`,
        theme: { color: '#1E4B38' },
        modal: { ondismiss: () => setBusy(false) },
        handler: async (result: unknown) => {
          try {
            await post('/api/v1/billing/razorpay/verify', result);
            setDone(true);
            router.refresh();
          } catch (err) {
            show(err);
          }
          setBusy(false);
        },
      }).open();
    } catch (err) {
      show(err);
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-md space-y-4 px-4 py-8">
      <Link href="/profile" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
        {pick(locale, 'Profile', 'പ്രൊഫൈൽ', 'الملف الشخصي')}
      </Link>
      <header className="text-center">
        <h1 className="inline-flex items-center gap-2 text-xl font-bold text-foreground">
          <Crown aria-hidden="true" className="h-6 w-6 text-[#A77D24]" />
          Funoon AI Pro
        </h1>
      </header>

      <div role="group" aria-label={pick(locale, 'Plans', 'പ്ലാനുകൾ', 'الباقات')} className="grid grid-cols-3 gap-1 rounded-full border border-border bg-surface p-1">
        {(['free', ...PLANS.map((p) => p.id)] as Tab[]).map((id) => (
          <button
            key={id}
            type="button"
            data-haptic="selection"
            aria-pressed={tab === id}
            onClick={() => setTab(id)}
            className={`min-h-11 rounded-full text-base font-bold ${tab === id ? 'bg-[#1E4B38] text-[#F3DC9A]' : 'text-muted-foreground'}`}
          >
            {id === 'free' ? free : `₹${PLANS.find((p) => p.id === id)!.rupees}`}
          </button>
        ))}
      </div>

      <section className="rounded-[26px] bg-gradient-to-br from-[#27604A] to-[#112D21] p-6 text-center text-[#F3DC9A]">
        <p>
          <span className="text-5xl font-extrabold">₹{plan ? plan.rupees : 0}</span>{' '}
          <span className="text-sm opacity-80">{pick(locale, 'a month', 'ഒരു മാസം', 'شهريًا')}</span>
        </p>
        {plan && (
          <>
            <p className="mt-4 text-2xl font-bold">
              {formatTokens(tokens[plan.id])} {pick(locale, 'tokens', 'ടോക്കൺ', 'رمز')}
            </p>
            <p className="mt-1 text-xs opacity-80">
              ≈ {approxQuestions(tokens[plan.id], false, question)} {pick(locale, 'questions', 'ചോദ്യങ്ങൾ', 'سؤالًا')} · {pick(locale, 'or deep', 'അല്ലെങ്കിൽ ആഴത്തിൽ', 'أو معمّقة')} ≈ {approxQuestions(tokens[plan.id], true, question)}
            </p>
          </>
        )}
        <ul className="mt-5 space-y-2 text-start text-sm text-white">
          {features.map((text) => (
            <li key={text} className="flex items-start gap-2">
              <Check aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-[#F3DC9A]" />
              {text}
            </li>
          ))}
        </ul>
        {plan && paused && current?.plan !== plan.id ? (
          <div role="status" className="mt-5 rounded-3xl bg-[#F3DC9A] px-4 py-3 text-[#112D21]">
            <p className="text-sm font-bold">
              {pick(locale, 'Something better is on the way ✨', 'കൂടുതൽ മികച്ചത് വരുന്നു ✨', 'القادم أفضل ✨')}
            </p>
            <p className="mt-1 text-xs">
              {pick(
                locale,
                'We are improving Funoon AI Pro. New plans will open again soon, in shā’ Allāh.',
                'Funoon AI Pro ഞങ്ങൾ കൂടുതൽ മെച്ചപ്പെടുത്തുകയാണ്. പുതിയ പ്ലാനുകൾ ഉടൻ തുറക്കും, ഇൻ ശാ അല്ലാഹ്.',
                'نعمل على تحسين Funoon AI Pro، وستُفتح الباقات الجديدة قريبًا إن شاء الله.'
              )}
            </p>
          </div>
        ) : plan ? (
          payable && !paused && canBuyPlan(plan.id, current, question.standard) ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => buy(plan.id)}
              className="mt-5 min-h-11 w-full rounded-full bg-[#F3DC9A] px-4 py-3 text-sm font-bold text-[#112D21] disabled:opacity-60"
            >
              {pick(locale, 'Buy for one month', 'ഒരു മാസത്തേക്ക് വാങ്ങുക', 'اشترِ لمدة شهر')}
            </button>
          ) : (
            <p className="mt-5 rounded-full bg-[#F3DC9A] px-4 py-3 text-sm font-bold text-[#112D21]">
              {current?.plan === plan.id
                ? pick(locale, 'Your plan', 'നിങ്ങളുടെ പ്ലാൻ', 'باقتك')
                : payable
                  ? pick(locale, 'You have a bigger plan', 'നിങ്ങൾക്ക് വലിയ പ്ലാൻ ഉണ്ട്', 'لديك باقة أكبر')
                  : pick(locale, 'Coming soon', 'ഉടൻ വരുന്നു', 'قريبًا')}
            </p>
          )
        ) : null}
      </section>

      {done && (
        <p role="status" className="text-center text-sm font-bold text-foreground">
          {pick(locale, 'Payment received. Your plan is on.', 'പണം ലഭിച്ചു. നിങ്ങളുടെ പ്ലാൻ ഓണായി.', 'تم الدفع وفُعِّلت باقتك.')}
        </p>
      )}
      {error && (
        <p role="alert" className="text-center text-sm text-red-600">
          {translateMessage(error, locale)}
        </p>
      )}
      {plan && payable && !paused && (
        <p className="text-center text-xs text-muted-foreground">
          {pick(locale, 'By paying you accept the ', 'പണം അടയ്ക്കുന്നതോടെ നിങ്ങൾ അംഗീകരിക്കുന്നത്: ', 'بالدفع فإنك توافق على: ')}
          <Link href="/policies/terms" className="underline">{POLICY_TITLES.terms[locale]}</Link>
          {pick(locale, ' and ', ', ', '، ')}
          <Link href="/policies/refunds" className="underline">{POLICY_TITLES.refunds[locale]}</Link>
        </p>
      )}
      {plan && testMode && (
        <p className="text-center text-xs font-bold text-muted-foreground">
          {pick(locale, 'Test mode: no real money is taken.', 'ടെസ്റ്റ് മോഡ്: യഥാർത്ഥ പണം പോകില്ല.', 'وضع تجريبي: لا يُخصم مال حقيقي.')}
        </p>
      )}

      {plan && (
        <p className="text-center text-xs text-muted-foreground">
          {pick(locale, 'Unused tokens do not carry over to the next month.', 'ബാക്കി ടോക്കൺ അടുത്ത മാസത്തേക്ക് പോകില്ല.', 'لا يُرحَّل الرصيد المتبقي إلى الشهر التالي.')}
        </p>
      )}
    </div>
  );
}
