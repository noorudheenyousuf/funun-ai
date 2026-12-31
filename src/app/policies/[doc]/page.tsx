import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { SectionTitle } from '@/components/ui/PageBand';
import { getServerI18n } from '@/lib/i18n/server';
import { formatDate, pick } from '@/lib/i18n/locale';
import { PLANS, approxQuestions } from '@/lib/ai/plans';
import { getPlanTokens, getQuestionTokens } from '@/lib/ai/planStore';
import { POLICIES_UPDATED, POLICY_IDS, POLICY_SECTIONS, POLICY_TITLES, isPolicyId } from '@/lib/legal/policies';

type Props = { params: Promise<{ doc: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { doc } = await params;
  return { title: isPolicyId(doc) ? `${POLICY_TITLES[doc].en} — Funoon AI` : 'Funoon AI' };
}

/** Public pages, open without signing in (Razorpay and visitors must be able to read them). */
export default async function PolicyPage({ params }: Props) {
  const { doc } = await params;
  if (!isPolicyId(doc)) notFound();
  const { locale } = await getServerI18n();

  return (
    <main className="mx-auto max-w-2xl space-y-6 px-4 py-8 text-foreground">
      <Link href="/" className="inline-flex min-h-11 items-center gap-1.5 text-sm text-muted-foreground">
        <ArrowLeft aria-hidden="true" className="h-4 w-4 rtl:rotate-180" />
        Funoon AI
      </Link>
      <header>
        <h1 className="text-2xl font-extrabold leading-tight">{POLICY_TITLES[doc][locale]}</h1>
        <p className="mt-1 text-xs text-muted-foreground">
          {pick(locale, 'Last updated', 'അവസാനം പുതുക്കിയത്', 'آخر تحديث')}: {formatDate(POLICIES_UPDATED, locale)}
        </p>
      </header>

      {doc === 'pricing' ? (
        <Pricing locale={locale} />
      ) : doc === 'contact' ? (
        <Contact locale={locale} />
      ) : (
        POLICY_SECTIONS[doc].map((section) => (
          <section key={section.title.en} className="space-y-2">
            <SectionTitle>{section.title[locale]}</SectionTitle>
            <ul className="space-y-2 text-sm leading-relaxed">
              {section.items.map((item) => (
                <li key={item.en}>{item[locale]}</li>
              ))}
            </ul>
          </section>
        ))
      )}

      {locale !== 'en' && doc !== 'contact' && (
        <p className="text-xs text-muted-foreground">
          {pick(locale, '', 'ഭാഷകൾ തമ്മിൽ വ്യത്യാസമുണ്ടെങ്കിൽ ഇംഗ്ലീഷ് പതിപ്പാണ് ബാധകം.', 'عند الاختلاف بين اللغات يُعتمد النص الإنجليزي.')}
        </p>
      )}

      <nav aria-label={pick(locale, 'Policies', 'നയങ്ങൾ', 'السياسات')} className="flex flex-wrap gap-x-5 border-t border-border pt-3">
        {POLICY_IDS.map((id) => (
          <Link
            key={id}
            href={`/policies/${id}`}
            aria-current={id === doc ? 'page' : undefined}
            className={`inline-flex min-h-11 items-center text-sm ${id === doc ? 'font-bold' : 'text-muted-foreground underline'}`}
          >
            {POLICY_TITLES[id][locale]}
          </Link>
        ))}
      </nav>
    </main>
  );
}

type LocaleProp = { locale: Parameters<typeof pick>[0] };

async function Pricing({ locale }: LocaleProp) {
  const [tokens, question] = await Promise.all([getPlanTokens(), getQuestionTokens()]);
  return (
    <section className="space-y-3 text-sm leading-relaxed">
      <p>
        <strong>₹0</strong>{' '}
        {pick(locale, 'Reading and text search, for everyone.', 'വായനയും വാക്ക് തിരയലും, എല്ലാവർക്കും.', 'القراءة والبحث النصي للجميع.')}
      </p>
      {PLANS.map((plan) => {
        const n = approxQuestions(tokens[plan.id], false, question);
        return (
          <p key={plan.id}>
            <strong>₹{plan.rupees}</strong>{' '}
            {pick(
              locale,
              `for 30 days: a balance for about ${n} AI questions.`,
              `30 ദിവസത്തേക്ക്: ഏകദേശം ${n} AI ചോദ്യങ്ങൾക്കുള്ള ബാലൻസ്.`,
              `لمدة 30 يومًا: رصيد يكفي نحو ${n} سؤالًا للذكاء الاصطناعي.`
            )}
          </p>
        );
      })}
      <p>
        {pick(
          locale,
          'Prices are in Indian rupees and are the full amount you pay. One payment, no automatic renewal.',
          'വില ഇന്ത്യൻ രൂപയിലാണ്, നിങ്ങൾ അടയ്ക്കേണ്ട മുഴുവൻ തുകയും ഇതാണ്. ഒറ്റത്തവണ മാത്രം, തനിയെ പുതുക്കില്ല.',
          'الأسعار بالروبية الهندية وهي كامل ما تدفعه. دفعة واحدة بلا تجديد تلقائي.'
        )}
      </p>
    </section>
  );
}

/** Shown from the server settings, so nobody's private details are in the code. */
function Contact({ locale }: LocaleProp) {
  const read = (name: string) => (process.env[name] || '').trim();
  const email = read('CONTACT_EMAIL');
  const phone = read('CONTACT_PHONE');
  const rows = [
    { label: pick(locale, 'Name', 'പേര്', 'الاسم'), value: read('CONTACT_NAME'), href: '' },
    { label: pick(locale, 'Email', 'ഇമെയിൽ', 'البريد الإلكتروني'), value: email, href: `mailto:${email}` },
    { label: pick(locale, 'Phone', 'ഫോൺ', 'الهاتف'), value: phone, href: `tel:${phone.replace(/[^+\d]/g, '')}` },
    { label: pick(locale, 'Address', 'വിലാസം', 'العنوان'), value: read('CONTACT_ADDRESS'), href: '' },
  ].filter((row) => row.value);

  return (
    <section className="space-y-4 text-sm leading-relaxed">
      {email || phone ? (
        <p>
          {pick(
            locale,
            'For help, payments, refunds, privacy or a complaint. We answer within 3 working days. Please give your User ID (FN-XXXXX).',
            'സഹായം, പണമിടപാട്, റീഫണ്ട്, സ്വകാര്യത, പരാതി എന്നിവയ്ക്ക്. 3 പ്രവൃത്തിദിവസത്തിനകം മറുപടി തരും. നിങ്ങളുടെ യൂസർ ID (FN-XXXXX) കൂടി എഴുതുക.',
            'للمساعدة والمدفوعات والاسترداد والخصوصية والشكاوى. نجيب خلال 3 أيام عمل. نرجو ذكر معرّفك (FN-XXXXX).'
          )}
        </p>
      ) : (
        <p>{pick(locale, 'Contact details will be added soon.', 'ബന്ധപ്പെടാനുള്ള വിവരം ഉടൻ ചേർക്കും.', 'ستضاف بيانات الاتصال قريبًا.')}</p>
      )}
      <dl className="space-y-3">
        {rows.map((row) => (
          <div key={row.label}>
            <dt className="text-xs text-muted-foreground">{row.label}</dt>
            <dd className="break-words font-semibold">
              {row.href ? (
                <a href={row.href} dir="ltr" className="inline-flex min-h-11 items-center underline">
                  {row.value}
                </a>
              ) : (
                <bdi>{row.value}</bdi>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
