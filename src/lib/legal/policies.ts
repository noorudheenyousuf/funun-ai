// The public policy pages (/policies/...), needed before real payments are taken. No secrets.
// Say only what the app really does: change the text when a data provider, the plans or the refund rule change.

import type { Locale } from '@/lib/i18n/locale';

export const POLICY_IDS = ['terms', 'privacy', 'refunds', 'delivery', 'pricing', 'contact'] as const;
export type PolicyId = (typeof POLICY_IDS)[number];

export const isPolicyId = (value: string): value is PolicyId => (POLICY_IDS as readonly string[]).includes(value);

/** Change this date with every change of the text */
export const POLICIES_UPDATED = '2027-01-02';

type Text = Record<Locale, string>;

export const POLICY_TITLES: Record<PolicyId, Text> = {
  terms: { en: 'Terms of Use', ml: 'ഉപയോഗ നിബന്ധനകൾ', ar: 'شروط الاستخدام' },
  privacy: { en: 'Privacy Policy', ml: 'സ്വകാര്യതാ നയം', ar: 'سياسة الخصوصية' },
  refunds: { en: 'Cancellation and Refunds', ml: 'റദ്ദാക്കലും റീഫണ്ടും', ar: 'الإلغاء واسترداد المال' },
  delivery: { en: 'Delivery', ml: 'സേവനം കിട്ടുന്ന വിധം', ar: 'تسليم الخدمة' },
  pricing: { en: 'Pricing', ml: 'വിലകൾ', ar: 'الأسعار' },
  contact: { en: 'Contact Us', ml: 'ബന്ധപ്പെടുക', ar: 'اتصل بنا' },
};

export interface PolicySection {
  title: Text;
  items: Text[];
}

/** Pricing and contact are built on the page, from the plans and the server settings. */
export const POLICY_SECTIONS: Record<Exclude<PolicyId, 'pricing' | 'contact'>, PolicySection[]> = {
  terms: [
    {
      title: { en: 'The service', ml: 'സേവനം', ar: 'الخدمة' },
      items: [
        {
          en: 'Funoon AI is a digital library of classical Arabic Islamic books, with text search and an AI that answers from passages of those books. Reading and text search are free.',
          ml: 'അറബി ഇസ്‌ലാമിക കിതാബുകളുടെ ഡിജിറ്റൽ ലൈബ്രറിയാണ് Funoon AI. വാക്ക് തിരയലും, കിതാബിലെ ഭാഗങ്ങളിൽ നിന്ന് ഉത്തരം പറയുന്ന AI-യും ഇതിലുണ്ട്. വായനയും വാക്ക് തിരയലും സൗജന്യമാണ്.',
          ar: 'فنون AI مكتبة رقمية لكتب التراث الإسلامي العربية، فيها بحث في النصوص وذكاء اصطناعي يجيب من نصوص هذه الكتب. القراءة والبحث النصي مجانيان.',
        },
        {
          en: 'We may improve, change or pause parts of the service. If we end a feature you have paid for, we refund the unused part.',
          ml: 'സേവനത്തിന്റെ ഭാഗങ്ങൾ മെച്ചപ്പെടുത്താനോ മാറ്റാനോ നിർത്തിവെക്കാനോ ഇടയുണ്ട്. നിങ്ങൾ പണം കൊടുത്ത സൗകര്യം നിർത്തിയാൽ, ഉപയോഗിക്കാത്ത ഭാഗത്തിന്റെ പണം തിരികെ തരും.',
          ar: 'قد نحسّن أجزاء من الخدمة أو نغيّرها أو نوقفها مؤقتًا. وإذا أنهينا ميزة دفعت ثمنها، نردّ إليك قيمة الجزء غير المستعمل.',
        },
      ],
    },
    {
      title: { en: 'AI answers are not a fatwa', ml: 'AI ഉത്തരം ഫത്‌വയല്ല', ar: 'إجابات الذكاء الاصطناعي ليست فتوى' },
      items: [
        {
          en: 'AI can make mistakes, also when it quotes a book. Check the cited page, and ask a qualified scholar before you act on a ruling.',
          ml: 'കിതാബ് ഉദ്ധരിക്കുമ്പോഴും AI-ക്ക് തെറ്റാം. ഉദ്ധരിച്ച പേജ് നോക്കി ഉറപ്പാക്കുക. ഒരു വിധി അനുസരിച്ച് പ്രവർത്തിക്കുന്നതിന് മുമ്പ് യോഗ്യനായ പണ്ഡിതനോട് ചോദിക്കുക.',
          ar: 'قد يخطئ الذكاء الاصطناعي حتى عند النقل من كتاب. راجع الصفحة المذكورة، واسأل عالمًا مؤهلًا قبل العمل بأي حكم.',
        },
      ],
    },
    {
      title: { en: 'Your account', ml: 'നിങ്ങളുടെ അക്കൗണ്ട്', ar: 'حسابك' },
      items: [
        {
          en: 'Keep your password to yourself. An account is for one person. If you are under 18, use the service with the permission of a parent or guardian.',
          ml: 'പാസ്‌വേഡ് ആരോടും പറയരുത്. ഒരു അക്കൗണ്ട് ഒരാൾക്കുള്ളതാണ്. 18 വയസ്സിന് താഴെയാണെങ്കിൽ രക്ഷിതാവിന്റെ അനുവാദത്തോടെ ഉപയോഗിക്കുക.',
          ar: 'احتفظ بكلمة المرور لنفسك، والحساب لشخص واحد. ومن كان دون الثامنة عشرة فليستعمل الخدمة بإذن وليّه.',
        },
        {
          en: 'Do not copy the library in bulk, attack or overload the service, get around its limits, or use it for anything unlawful. We may suspend an account that does.',
          ml: 'ലൈബ്രറി കൂട്ടത്തോടെ പകർത്തരുത്. സേവനത്തെ ആക്രമിക്കുകയോ പരിധികൾ മറികടക്കുകയോ നിയമവിരുദ്ധമായി ഉപയോഗിക്കുകയോ ചെയ്യരുത്. അങ്ങനെ ചെയ്യുന്ന അക്കൗണ്ട് നിർത്തിവെച്ചേക്കാം.',
          ar: 'لا تنسخ المكتبة جملةً، ولا تهاجم الخدمة أو ترهقها أو تتجاوز حدودها، ولا تستعملها فيما يخالف القانون. وقد نوقف الحساب الذي يفعل ذلك.',
        },
      ],
    },
    {
      title: { en: 'Paid plans', ml: 'പണം കൊടുക്കുന്ന പ്ലാനുകൾ', ar: 'الباقات المدفوعة' },
      items: [
        {
          en: 'A plan is bought once and lasts 30 days. It does not renew by itself and we never charge you again automatically. Unused balance is not carried over.',
          ml: 'ഒരു പ്ലാൻ ഒരിക്കൽ വാങ്ങിയാൽ 30 ദിവസം ഉപയോഗിക്കാം. അത് തനിയെ പുതുക്കില്ല, വീണ്ടും തനിയെ പണം എടുക്കുകയുമില്ല. ബാക്കി ബാലൻസ് അടുത്ത മാസത്തേക്ക് പോകില്ല.',
          ar: 'تُشترى الباقة مرة واحدة وتستمر 30 يومًا. لا تتجدد من تلقاء نفسها ولا نخصم منك مرة أخرى تلقائيًا، ولا يُرحَّل الرصيد المتبقي.',
        },
      ],
    },
    {
      title: { en: 'Books and rights', ml: 'കിതാബുകളും അവകാശങ്ങളും', ar: 'الكتب والحقوق' },
      items: [
        {
          en: 'If you own the rights to a text shown here and want it removed or corrected, write to us and we will act on it.',
          ml: 'ഇവിടെയുള്ള ഏതെങ്കിലും ഗ്രന്ഥത്തിന്റെ അവകാശം നിങ്ങൾക്കാണെങ്കിൽ, അത് നീക്കാനോ തിരുത്താനോ ഞങ്ങൾക്ക് എഴുതുക. ഞങ്ങൾ നടപടിയെടുക്കും.',
          ar: 'إن كنت صاحب حق في نص معروض هنا وأردت إزالته أو تصحيحه، فراسلنا وسنتخذ اللازم.',
        },
      ],
    },
    {
      title: { en: 'Responsibility and law', ml: 'ഉത്തരവാദിത്തവും നിയമവും', ar: 'المسؤولية والقانون' },
      items: [
        {
          en: 'We work to keep the service correct and available, but cannot promise that it is always free of errors or interruptions. These terms do not take away any right the law gives you. The law of India applies.',
          ml: 'സേവനം ശരിയായും മുടങ്ങാതെയും നടത്താൻ ഞങ്ങൾ ശ്രമിക്കും, പക്ഷേ ഒരിക്കലും തെറ്റോ തടസ്സമോ വരില്ലെന്ന് ഉറപ്പ് പറയാനാവില്ല. നിയമം നിങ്ങൾക്ക് തരുന്ന ഒരു അവകാശവും ഈ നിബന്ധനകൾ ഇല്ലാതാക്കുന്നില്ല. ഇന്ത്യൻ നിയമമാണ് ബാധകം.',
          ar: 'نجتهد في أن تبقى الخدمة صحيحة ومتاحة، لكن لا نضمن خلوّها الدائم من الخطأ أو الانقطاع. ولا تُسقط هذه الشروط أي حق يمنحك إياه القانون. ويسري قانون الهند.',
        },
      ],
    },
  ],
  privacy: [
    {
      title: { en: 'What we keep', ml: 'ഞങ്ങൾ സൂക്ഷിക്കുന്നത്', ar: 'ما نحتفظ به' },
      items: [
        {
          en: 'Your account: name, email address, User ID, and the picture from Google if you sign in with Google. Your madhhab, if you choose one.',
          ml: 'അക്കൗണ്ട് വിവരം: പേര്, ഇമെയിൽ, യൂസർ ID, Google വഴി ലോഗിൻ ചെയ്താൽ അതിലെ ചിത്രം. തിരഞ്ഞെടുത്താൽ മദ്ഹബും.',
          ar: 'بيانات حسابك: الاسم والبريد الإلكتروني والمعرّف، والصورة من Google إن دخلت به، ومذهبك إن اخترته.',
        },
        {
          en: 'What you do here: bookmarks, notes, favourites, recently read books, searches, AI questions and answers, notebook sources, and the reports and requests you send us.',
          ml: 'ഇവിടെ ചെയ്യുന്നത്: ബുക്ക്മാർക്കുകൾ, കുറിപ്പുകൾ, ഇഷ്ട കിതാബുകൾ, അടുത്തിടെ വായിച്ചവ, തിരയലുകൾ, AI ചോദ്യങ്ങളും ഉത്തരങ്ങളും, നോട്ട്ബുക്കിൽ ചേർത്തവ, നിങ്ങൾ അയക്കുന്ന റിപ്പോർട്ടുകളും ആവശ്യങ്ങളും.',
          ar: 'ما تفعله هنا: العلامات والملاحظات والمفضلة والكتب المقروءة حديثًا وعمليات البحث وأسئلة الذكاء الاصطناعي وإجاباتها ومصادر الدفاتر، وما ترسله إلينا من بلاغات وطلبات.',
        },
        {
          en: 'Payments: the plan, amount, date and payment number. Card, UPI and bank details go to Razorpay only; we never see them.',
          ml: 'പണമിടപാട്: പ്ലാൻ, തുക, തീയതി, പേയ്മെന്റ് നമ്പർ. കാർഡ്, UPI, ബാങ്ക് വിവരങ്ങൾ Razorpay-ക്ക് മാത്രമാണ് പോകുന്നത്. ഞങ്ങൾ അത് കാണില്ല.',
          ar: 'المدفوعات: الباقة والمبلغ والتاريخ ورقم الدفعة. أما بيانات البطاقة وUPI والبنك فتذهب إلى Razorpay وحدها ولا نراها.',
        },
      ],
    },
    {
      title: { en: 'Why, and who helps us', ml: 'എന്തിന്, ആരുടെ സഹായത്തോടെ', ar: 'لماذا، ومن يعيننا' },
      items: [
        {
          en: 'We use this only to run the service, keep it safe and improve it. We do not sell your data and show no advertisements.',
          ml: 'സേവനം നടത്താനും സുരക്ഷിതമാക്കാനും മെച്ചപ്പെടുത്താനും മാത്രമാണ് ഇത് ഉപയോഗിക്കുന്നത്. നിങ്ങളുടെ വിവരം ഞങ്ങൾ വിൽക്കില്ല, പരസ്യവും കാണിക്കില്ല.',
          ar: 'نستعمل ذلك لتشغيل الخدمة وحمايتها وتحسينها فقط. لا نبيع بياناتك ولا نعرض إعلانات.',
        },
        {
          en: 'These companies process data for us, some outside India: Supabase (database and sign-in), Vercel (website), Qdrant (search), Google, Groq and Anthropic (AI), Razorpay (payments).',
          ml: 'ഈ കമ്പനികൾ ഞങ്ങൾക്കായി വിവരം കൈകാര്യം ചെയ്യുന്നു, ചിലത് ഇന്ത്യക്ക് പുറത്താണ്: Supabase (ഡാറ്റാബേസ്, ലോഗിൻ), Vercel (വെബ്സൈറ്റ്), Qdrant (തിരയൽ), Google, Groq, Anthropic (AI), Razorpay (പണമിടപാട്).',
          ar: 'تعالج هذه الشركات البيانات لأجلنا، وبعضها خارج الهند: Supabase (قاعدة البيانات والدخول)، وVercel (الموقع)، وQdrant (البحث)، وGoogle وGroq وAnthropic (الذكاء الاصطناعي)، وRazorpay (الدفع).',
        },
        {
          en: 'The administrator of this app can see the AI questions you ask, to run the service and check what it costs.',
          ml: 'സേവനം നടത്താനും ചെലവ് പരിശോധിക്കാനും, നിങ്ങൾ AI-യോട് ചോദിക്കുന്ന ചോദ്യങ്ങൾ ഈ ആപ്പിന്റെ അഡ്മിന് കാണാം.',
          ar: 'يستطيع مدير التطبيق رؤية الأسئلة التي تطرحها على الذكاء الاصطناعي، لتشغيل الخدمة ومراجعة كلفتها.',
        },
        {
          en: 'Your AI questions, and the text you add to a notebook, are sent to the AI companies to be answered. They may handle it under their own terms, and may use some of it to improve their products. Do not write private or secret things there.',
          ml: 'AI ചോദ്യങ്ങളും നോട്ട്ബുക്കിൽ ചേർക്കുന്ന എഴുത്തും ഉത്തരം കിട്ടാൻ AI കമ്പനികൾക്ക് അയക്കും. അവർ സ്വന്തം നിബന്ധനകൾ പ്രകാരമാണ് അത് കൈകാര്യം ചെയ്യുക, ചിലത് അവരുടെ ഉൽപ്പന്നം മെച്ചപ്പെടുത്താൻ ഉപയോഗിച്ചേക്കാം. സ്വകാര്യമോ രഹസ്യമോ ആയ കാര്യങ്ങൾ അവിടെ എഴുതരുത്.',
          ar: 'تُرسل أسئلتك وما تضيفه إلى الدفاتر من نصوص إلى شركات الذكاء الاصطناعي للإجابة عنها، وتتعامل معها وفق شروطها، وقد تستعمل بعضها لتحسين منتجاتها. فلا تكتب هناك أمورًا خاصة أو سرية.',
        },
      ],
    },
    {
      title: { en: 'How long', ml: 'എത്ര കാലം', ar: 'مدة الاحتفاظ' },
      items: [
        {
          en: 'We keep your latest 30 AI chats; a chat unused for 30 days is removed. A file added to a notebook is deleted once its text has been read. The rest stays until you delete it or your account is deleted. Payment records are kept as long as the law requires.',
          ml: 'ഏറ്റവും പുതിയ 30 AI ചാറ്റുകൾ സൂക്ഷിക്കും. 30 ദിവസം ഉപയോഗിക്കാത്ത ചാറ്റ് നീക്കും. നോട്ട്ബുക്കിൽ ചേർത്ത ഫയൽ, എഴുത്ത് വായിച്ചെടുത്ത ശേഷം മായ്ക്കും. ബാക്കിയുള്ളത് നിങ്ങൾ മായ്ക്കുന്നത് വരെയോ അക്കൗണ്ട് മായ്ക്കുന്നത് വരെയോ ഉണ്ടാകും. പണമിടപാടിന്റെ രേഖ നിയമം ആവശ്യപ്പെടുന്ന കാലം സൂക്ഷിക്കും.',
          ar: 'نحتفظ بآخر 30 محادثة، وتُحذف المحادثة التي لم تُستعمل 30 يومًا. ويُحذف الملف المضاف إلى الدفتر بعد قراءة نصه. ويبقى ما سوى ذلك حتى تحذفه أو يُحذف حسابك. وتُحفظ سجلات الدفع المدة التي يوجبها القانون.',
        },
      ],
    },
    {
      title: { en: 'Your choices', ml: 'നിങ്ങളുടെ അവകാശങ്ങൾ', ar: 'حقوقك' },
      items: [
        {
          en: 'You can ask us to show, correct or delete your data, or to delete your whole account. Write to us from the email address of your account; we answer within 30 days.',
          ml: 'നിങ്ങളുടെ വിവരം കാണിക്കാനോ തിരുത്താനോ മായ്ക്കാനോ, അക്കൗണ്ട് മുഴുവൻ മായ്ക്കാനോ ആവശ്യപ്പെടാം. അക്കൗണ്ടിലെ ഇമെയിലിൽ നിന്ന് ഞങ്ങൾക്ക് എഴുതുക. 30 ദിവസത്തിനകം മറുപടി തരും.',
          ar: 'لك أن تطلب الاطلاع على بياناتك أو تصحيحها أو حذفها، أو حذف حسابك كله. راسلنا من بريد حسابك، ونجيبك خلال 30 يومًا.',
        },
        {
          en: 'We use cookies and storage on your device only to keep you signed in and to remember your settings and reading place.',
          ml: 'ലോഗിൻ നിലനിർത്താനും നിങ്ങളുടെ ക്രമീകരണങ്ങളും വായിച്ച സ്ഥലവും ഓർക്കാനും മാത്രമാണ് നിങ്ങളുടെ ഉപകരണത്തിൽ കുക്കികളും മറ്റും വെക്കുന്നത്.',
          ar: 'نستعمل ملفات الارتباط والتخزين على جهازك لإبقائك مسجّل الدخول وتذكّر إعداداتك وموضع قراءتك فقط.',
        },
      ],
    },
  ],
  refunds: [
    {
      title: { en: 'Cancelling', ml: 'റദ്ദാക്കൽ', ar: 'الإلغاء' },
      items: [
        {
          en: 'There is nothing to cancel: a plan ends by itself after 30 days and is never renewed or charged automatically.',
          ml: 'റദ്ദാക്കേണ്ട ആവശ്യമില്ല. പ്ലാൻ 30 ദിവസം കഴിഞ്ഞാൽ തനിയെ അവസാനിക്കും. തനിയെ പുതുക്കുകയോ പണം എടുക്കുകയോ ഇല്ല.',
          ar: 'لا حاجة إلى الإلغاء: تنتهي الباقة من تلقاء نفسها بعد 30 يومًا، ولا تتجدد ولا يُخصم منك تلقائيًا.',
        },
      ],
    },
    {
      title: { en: 'When you get a full refund', ml: 'മുഴുവൻ പണവും തിരികെ കിട്ടുന്നത്', ar: 'متى تسترد المبلغ كاملًا' },
      items: [
        {
          en: 'You paid but the plan did not switch on, and we could not switch it on for you.',
          ml: 'പണം അടച്ചിട്ടും പ്ലാൻ ഓണായില്ല, ഞങ്ങൾക്ക് അത് ഓണാക്കിത്തരാനും കഴിഞ്ഞില്ല.',
          ar: 'دفعت ولم تُفعَّل الباقة، ولم نتمكن من تفعيلها لك.',
        },
        {
          en: 'You were charged twice for the same plan (the extra payment is returned).',
          ml: 'ഒരേ പ്ലാനിന് രണ്ട് തവണ പണം പോയി (അധികം പോയത് തിരികെ തരും).',
          ar: 'خُصم منك مرتين للباقة نفسها (يُرد المبلغ الزائد).',
        },
        {
          en: 'You ask within 7 days of paying and have not asked the AI any question on the plan.',
          ml: 'പണം അടച്ച് 7 ദിവസത്തിനകം ആവശ്യപ്പെട്ടു, ആ പ്ലാനിൽ AI-യോട് ഒരു ചോദ്യവും ചോദിച്ചിട്ടില്ല.',
          ar: 'طلبت الاسترداد خلال 7 أيام من الدفع ولم تسأل الذكاء الاصطناعي أي سؤال على هذه الباقة.',
        },
      ],
    },
    {
      title: { en: 'When there is no refund', ml: 'പണം തിരികെ കിട്ടാത്തത്', ar: 'متى لا يُسترد المبلغ' },
      items: [
        {
          en: 'After you have used the plan for AI questions, or after 7 days, a payment is not refunded, except where the law gives you that right. A question that got no answer does not use up your balance.',
          ml: 'പ്ലാനിൽ AI ചോദ്യങ്ങൾ ചോദിച്ച ശേഷമോ 7 ദിവസം കഴിഞ്ഞോ പണം തിരികെ കിട്ടില്ല, നിയമം ആ അവകാശം തരുന്നിടത്ത് ഒഴികെ. ഉത്തരം കിട്ടാത്ത ചോദ്യത്തിന് ബാലൻസ് കുറയില്ല.',
          ar: 'لا يُرد المبلغ بعد استعمال الباقة في أسئلة الذكاء الاصطناعي أو بعد 7 أيام، إلا حيث يمنحك القانون هذا الحق. والسؤال الذي لم يُجب عنه لا يُنقص رصيدك.',
        },
      ],
    },
    {
      title: { en: 'How to ask', ml: 'എങ്ങനെ ആവശ്യപ്പെടാം', ar: 'كيف تطلب' },
      items: [
        {
          en: 'Write to us (see Contact Us) with your User ID and the date of the payment. We answer within 3 working days. An approved refund goes back to the way you paid, usually within 5 to 7 working days.',
          ml: 'യൂസർ ID-യും പണം അടച്ച തീയതിയും വെച്ച് ഞങ്ങൾക്ക് എഴുതുക ("ബന്ധപ്പെടുക" നോക്കുക). 3 പ്രവൃത്തിദിവസത്തിനകം മറുപടി തരും. അംഗീകരിച്ച പണം, അടച്ച അതേ വഴിയിൽ സാധാരണ 5 മുതൽ 7 വരെ പ്രവൃത്തിദിവസത്തിനകം തിരികെ വരും.',
          ar: 'راسلنا (انظر «اتصل بنا») مع ذكر معرّفك وتاريخ الدفع، ونجيبك خلال 3 أيام عمل. ويعود المبلغ المعتمد إلى وسيلة الدفع نفسها، عادةً خلال 5 إلى 7 أيام عمل.',
        },
      ],
    },
  ],
  delivery: [
    {
      title: { en: 'Nothing is shipped', ml: 'തപാലിൽ ഒന്നും അയക്കുന്നില്ല', ar: 'لا يُشحن شيء' },
      items: [
        {
          en: 'Funoon AI is a digital service. A plan switches on in your account as soon as the payment is confirmed, usually within a minute. There is no delivery charge.',
          ml: 'Funoon AI ഒരു ഡിജിറ്റൽ സേവനമാണ്. പണം സ്ഥിരീകരിച്ചാലുടൻ, സാധാരണ ഒരു മിനിറ്റിനകം, പ്ലാൻ നിങ്ങളുടെ അക്കൗണ്ടിൽ ഓണാകും. ഡെലിവറി ചാർജ് ഇല്ല.',
          ar: 'فنون AI خدمة رقمية. تُفعَّل الباقة في حسابك فور تأكيد الدفع، عادةً خلال دقيقة، ولا توجد رسوم توصيل.',
        },
        {
          en: 'If the plan is not on after an hour, write to us with your User ID and we will switch it on or return the money.',
          ml: 'ഒരു മണിക്കൂർ കഴിഞ്ഞിട്ടും പ്ലാൻ ഓണായില്ലെങ്കിൽ യൂസർ ID വെച്ച് ഞങ്ങൾക്ക് എഴുതുക. ഞങ്ങൾ അത് ഓണാക്കും, അല്ലെങ്കിൽ പണം തിരികെ തരും.',
          ar: 'إن لم تُفعَّل الباقة بعد ساعة فراسلنا مع ذكر معرّفك، فنفعّلها أو نرد إليك المبلغ.',
        },
      ],
    },
  ],
};
