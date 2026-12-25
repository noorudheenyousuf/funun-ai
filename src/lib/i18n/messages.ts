import type { Locale } from './locale';

type Translation = { ml: string; ar: string };

const GENERIC_DOWN: Translation = {
  ml: 'സേവനം ഇപ്പോൾ ലഭ്യമല്ല. പിന്നീട് ശ്രമിക്കുക.',
  ar: 'الخدمة غير متاحة الآن. حاول لاحقًا.',
};
const SIGN_IN: Translation = { ml: 'ആദ്യം ലോഗിൻ ചെയ്യുക.', ar: 'سجّل الدخول أولًا.' };
const SLOW_DOWN: Translation = {
  ml: 'അൽപം കഴിഞ്ഞ് വീണ്ടും ശ്രമിക്കുക.',
  ar: 'محاولات كثيرة. انتظر قليلًا ثم أعد المحاولة.',
};
const FEEDBACK_FAILED: Translation = {
  ml: 'അഭിപ്രായം സേവ് ചെയ്യാനായില്ല.',
  ar: 'تعذّر حفظ رأيك.',
};
const CHAT_LOAD_FAILED: Translation = { ml: 'ചാറ്റ് തുറക്കാനായില്ല.', ar: 'تعذّر فتح المحادثة.' };
const SAVE_FAILED: Translation = { ml: 'സേവ് ചെയ്യാനായില്ല.', ar: 'تعذّر الحفظ.' };
const INTERRUPTED: Translation = {
  ml: 'ഉത്തരം പൂർത്തിയായില്ല. "വീണ്ടും" അമർത്തുക.',
  ar: 'انقطعت الإجابة قبل اكتمالها. اضغط «إعادة المحاولة».',
};

/** Server messages are written in English; keys here must match them exactly. */
const MESSAGES: Record<string, Translation> = {
  'Not enough tokens for a deep answer. Turn off the deep switch or wait for the next period.': {
    ml: 'ആഴത്തിലുള്ള ഉത്തരത്തിന് ടോക്കൺ തികയില്ല. "ആഴത്തിൽ" ഓഫ് ചെയ്യുക, അല്ലെങ്കിൽ അടുത്ത കാലയളവ് വരെ കാത്തിരിക്കുക.',
    ar: 'الرصيد لا يكفي للجواب المعمّق. أوقف خيار التعمّق أو انتظر الفترة التالية.',
  },
  'The AI is busy right now. Your tokens were not taken. Please tap Retry.': {
    ml: 'ഇപ്പോൾ തിരക്കാണ്. നിങ്ങളുടെ ടോക്കൺ കുറഞ്ഞിട്ടില്ല. "വീണ്ടും" അമർത്തുക.',
    ar: 'الخادم مشغول الآن. لم يُخصم من رصيدك. اضغط إعادة المحاولة.',
  },
  'Your tokens for this period are used up.': {
    ml: 'ഈ കാലയളവിലെ ടോക്കൺ തീർന്നു.',
    ar: 'انتهى رصيدك لهذه الفترة.',
  },
  'Supabase is not configured yet.': GENERIC_DOWN,
  'Database not configured.': GENERIC_DOWN,
  supabase_not_configured: GENERIC_DOWN,
  'Authentication required.': SIGN_IN,
  'Sign in required.': SIGN_IN,
  Unauthorized: SIGN_IN,
  'Too many requests. Please slow down.': SLOW_DOWN,
  'Too many requests. Please wait a moment.': SLOW_DOWN,
  'Too many reports. Please try again shortly.': SLOW_DOWN,
  'Please enter the name of the book.': { ml: 'കിതാബിന്റെ പേര് എഴുതുക.', ar: 'اكتب اسم الكتاب.' },
  'Could not send the request.': { ml: 'അയയ്ക്കാനായില്ല. പിന്നീട് ശ്രമിക്കുക.', ar: 'تعذّر إرسال الطلب. حاول لاحقًا.' },
  'Rate limit exceeded. Please wait a moment and try again.': SLOW_DOWN,
  'Rate limit exceeded. Please wait a minute before asking another AI question.': SLOW_DOWN,
  'AI answers are paused for a short while. Please try again later.': {
    ml: 'AI ഉത്തരം തൽക്കാലം നിർത്തിവെച്ചിരിക്കുന്നു. കുറച്ചു കഴിഞ്ഞ് ശ്രമിക്കുക.',
    ar: 'إجابات الذكاء الاصطناعي متوقفة مؤقتًا. حاول لاحقًا.',
  },
  'AI Search is not open to everyone yet. It is coming soon.': {
    ml: 'AI തിരയൽ എല്ലാവർക്കും തുറന്നിട്ടില്ല. ഉടൻ വരുന്നു.',
    ar: 'البحث الذكي غير متاح للجميع بعد. قريبًا إن شاء الله.',
  },
  'You have used your AI questions for today. Please ask again tomorrow.': {
    ml: 'ഇന്നത്തെ AI ചോദ്യങ്ങൾ കഴിഞ്ഞു. നാളെ വീണ്ടും ചോദിക്കാം.',
    ar: 'انتهت أسئلتك لهذا اليوم. يمكنك السؤال غدًا.',
  },
  'The free AI limit has been reached for now. Please try again after a while.': {
    ml: 'സൗജന്യ AI പരിധി തൽക്കാലം തീർന്നു. കുറച്ചു കഴിഞ്ഞ് ശ്രമിക്കുക.',
    ar: 'بلغنا حدّ الاستخدام المجاني الآن. حاول بعد قليل.',
  },
  'AI servers are temporarily busy. Please tap Retry in a few seconds.': {
    ml: 'AI സെർവറിൽ തിരക്കാണ്. അൽപം കഴിഞ്ഞ് "വീണ്ടും" അമർത്തുക.',
    ar: 'خوادم الذكاء الاصطناعي مشغولة. اضغط «إعادة المحاولة» بعد قليل.',
  },
  'Book not found': { ml: 'കിതാബ് കണ്ടെത്തിയില്ല.', ar: 'لم يُعثر على الكتاب.' },
  'Answer not found.': FEEDBACK_FAILED,
  'Could not save feedback.': FEEDBACK_FAILED,
  'Could not remove feedback.': FEEDBACK_FAILED,
  'Could not save the report.': { ml: 'റിപ്പോർട്ട് അയക്കാനായില്ല.', ar: 'تعذّر إرسال البلاغ.' },
  'Correction or note is too long.': {
    ml: 'തിരുത്തോ കുറിപ്പോ വളരെ നീണ്ടതാണ്.',
    ar: 'التصحيح أو الملاحظة أطول من المسموح.',
  },
  'Selected text must be 1–4,000 characters.': {
    ml: 'തിരഞ്ഞെടുത്ത ഭാഗം 4,000 അക്ഷരത്തിൽ കൂടരുത്.',
    ar: 'يجب ألا يتجاوز النص المحدد 4000 حرف.',
  },
  'Please enter a scholarly question between 2 and 2,000 characters.': {
    ml: 'ചോദ്യം 2 മുതൽ 2,000 വരെ അക്ഷരം ആകണം.',
    ar: 'اكتب سؤالًا من 2 إلى 2000 حرف.',
  },
  'Please enter between 2 and 500 characters to search.': {
    ml: 'തിരയാൻ 2 മുതൽ 500 വരെ അക്ഷരം എഴുതുക.',
    ar: 'اكتب من 2 إلى 500 حرف للبحث.',
  },
  'Conversation not found.': { ml: 'ചാറ്റ് കണ്ടെത്തിയില്ല.', ar: 'لم يُعثر على المحادثة.' },
  'Title cannot be empty.': { ml: 'തലക്കെട്ട് എഴുതുക.', ar: 'اكتب عنوانًا.' },
  'Failed to load conversation.': CHAT_LOAD_FAILED,
  'Failed to create research conversation.': SAVE_FAILED,
  'Failed to save question.': SAVE_FAILED,
  'Failed to save AI response.': SAVE_FAILED,
  'Response was interrupted before completion. Please tap Retry.': INTERRUPTED,
  'Search failed.': { ml: 'തിരയാനായില്ല. വീണ്ടും ശ്രമിക്കുക.', ar: 'تعذّر البحث. أعد المحاولة.' },
  'Search request failed.': { ml: 'തിരയാനായില്ല. വീണ്ടും ശ്രമിക്കുക.', ar: 'تعذّر البحث. أعد المحاولة.' },
  'Failed to fetch': { ml: 'ഇന്റർനെറ്റ് കണക്ഷൻ പരിശോധിക്കുക.', ar: 'تحقّق من اتصال الإنترنت.' },
  'Please enter both a title and note content.': {
    ml: 'തലക്കെട്ടും കുറിപ്പും എഴുതുക.',
    ar: 'اكتب العنوان ونص الملاحظة.',
  },
  'Empty selection.': { ml: 'ആദ്യം ഒരു ഭാഗം തിരഞ്ഞെടുക്കുക.', ar: 'حدّد نصًا أولًا.' },
  'Not found.': { ml: 'കണ്ടെത്തിയില്ല.', ar: 'غير موجود.' },
  'Sign in to save Favorites': {
    ml: 'ഇഷ്ടപ്പെട്ടവ സേവ് ചെയ്യാൻ ലോഗിൻ ചെയ്യുക',
    ar: 'سجّل الدخول لحفظ المفضلة',
  },
  'Could not save highlight.': { ml: 'ഹൈലൈറ്റ് സേവ് ചെയ്യാനായില്ല.', ar: 'تعذّر حفظ التظليل.' },

  // Sign-in, registration and password reset
  missing_credentials: { ml: 'യൂസർ ID (അല്ലെങ്കിൽ ഇമെയിൽ), പാസ്‌വേഡ് എന്നിവ നൽകുക.', ar: 'أدخل المعرّف أو البريد وكلمة المرور.' },
  user_id_lookup_requires_service_key: GENERIC_DOWN,
  invalid_credentials: { ml: 'ഇമെയിൽ/യൂസർ ID അല്ലെങ്കിൽ പാസ്‌വേഡ് തെറ്റാണ്.', ar: 'البريد/المعرّف أو كلمة المرور غير صحيحة.' },
  too_many_login_attempts: {
    ml: 'പലതവണ ശ്രമിച്ചു. 15 മിനിറ്റ് കഴിഞ്ഞ് വീണ്ടും ശ്രമിക്കുക, അല്ലെങ്കിൽ Google വഴി ലോഗിൻ ചെയ്യുക.',
    ar: 'محاولات كثيرة. أعد المحاولة بعد 15 دقيقة، أو ادخل عبر Google.',
  },
  account_deactivated: {
    ml: 'ഈ അക്കൗണ്ട് അഡ്മിൻ നിർത്തിവെച്ചിരിക്കുന്നു. സഹായത്തിന് ബന്ധപ്പെടുക.',
    ar: 'أوقفت الإدارة هذا الحساب. تواصل مع الدعم.',
  },
  google_oauth_failed: { ml: 'Google ലോഗിൻ തുടങ്ങാനായില്ല. വീണ്ടും ശ്രമിക്കുക.', ar: 'تعذّر الدخول عبر Google. أعد المحاولة.' },
  oauth_callback_failed: { ml: 'Google ലോഗിൻ പൂർത്തിയായില്ല. വീണ്ടും ശ്രമിക്കുക.', ar: 'لم يكتمل الدخول عبر Google. أعد المحاولة.' },
  google_session_expired: {
    ml: 'Google ലോഗിൻ സമയം കഴിഞ്ഞു. വീണ്ടും ശ്രമിക്കുക.',
    ar: 'انتهت مهلة الدخول عبر Google. أعد المحاولة.',
  },
  verification_email_sent: {
    ml: 'അക്കൗണ്ട് തയ്യാറായി! സ്ഥിരീകരിക്കാൻ നിങ്ങളുടെ ഇമെയിൽ നോക്കുക.',
    ar: 'تم إنشاء الحساب! افتح بريدك الإلكتروني لتأكيده.',
  },
  invalid_registration_fields: {
    ml: 'പേര്, ഇമെയിൽ, 8 അക്ഷരമെങ്കിലുമുള്ള പാസ്‌വേഡ് എന്നിവ നൽകുക.',
    ar: 'أدخل الاسم والبريد وكلمة مرور من 8 أحرف على الأقل.',
  },
  missing_email: { ml: 'ഇമെയിൽ നൽകുക.', ar: 'أدخل بريدك الإلكتروني.' },
  signups_full: {
    ml: 'പുതിയ അക്കൗണ്ട് ഉണ്ടാക്കാനായില്ല. ഇപ്പോൾ ആപ്പിൽ ആളുകൾ തികഞ്ഞിരിക്കാം; പിന്നീട് ശ്രമിക്കൂ.',
    ar: 'تعذّر إنشاء حساب جديد. قد يكون التطبيق ممتلئًا الآن، فحاول لاحقًا.',
  },
  'Beta invite code is required to register.': { ml: 'ഇൻവൈറ്റ് കോഡ് നൽകുക.', ar: 'أدخل رمز الدعوة.' },
  'Your saved space is full. Delete old notes or bookmarks to save more.': {
    ml: 'സേവ് ചെയ്യാനുള്ള സ്ഥലം തീർന്നു. പഴയ കുറിപ്പുകളോ ബുക്ക്മാർക്കുകളോ ഡിലീറ്റ് ചെയ്യുക.',
    ar: 'امتلأت مساحة الحفظ. احذف بعض الملاحظات أو العلامات القديمة.',
  },
  'Payment is not available yet.': {
    ml: 'പണമടയ്ക്കൽ ഇതുവരെ ലഭ്യമല്ല.',
    ar: 'الدفع غير متاح بعد.',
  },
  'You already have this plan.': {
    ml: 'ഈ പ്ലാൻ നിങ്ങൾക്ക് ഇപ്പോൾ തന്നെ ഉണ്ട്.',
    ar: 'لديك هذه الباقة بالفعل.',
  },
  'The payment could not be started. Please try again.': {
    ml: 'പണമടയ്ക്കൽ തുടങ്ങാനായില്ല. വീണ്ടും ശ്രമിക്കുക.',
    ar: 'تعذّر بدء الدفع. حاول مرة أخرى.',
  },
  'Your payment could not be confirmed. If money was taken, please contact us.': {
    ml: 'പണമടച്ചത് ഉറപ്പാക്കാനായില്ല. പണം പോയിട്ടുണ്ടെങ്കിൽ ഞങ്ങളെ അറിയിക്കുക.',
    ar: 'تعذّر تأكيد الدفع. إن خُصم المبلغ فتواصل معنا.',
  },
  'Invalid or expired beta invite code.': {
    ml: 'ഇൻവൈറ്റ് കോഡ് തെറ്റാണ്, അല്ലെങ്കിൽ കാലാവധി കഴിഞ്ഞു.',
    ar: 'رمز الدعوة غير صحيح أو انتهت صلاحيته.',
  },
};

/** English wording for the short codes that sign-in redirects put in the URL. */
const CODES_EN: Record<string, string> = {
  supabase_not_configured: 'The service is not available right now. Please try again later.',
  missing_credentials: 'Please enter your Funoon User ID (or email) and password.',
  user_id_lookup_requires_service_key: 'Signing in with a User ID is not available right now. Use your email.',
  invalid_credentials: 'Invalid email/User ID or password.',
  too_many_login_attempts: 'Too many sign-in attempts. Try again in 15 minutes, or continue with Google.',
  account_deactivated: 'An administrator has deactivated this account. Please contact support.',
  google_oauth_failed: 'Could not start Google sign-in. Please try again.',
  oauth_callback_failed: 'Google sign-in was not completed. Please try again.',
  signups_full: 'A new account could not be made. The app may be full for now; please try again later.',
  google_session_expired: 'Your Google sign-in session expired. Please try again.',
  verification_email_sent: 'Account created! Check your email to confirm it.',
  invalid_registration_fields: 'Enter your name, email and a password of at least 8 characters.',
  missing_email: 'Enter your email address.',
};

const PATTERNS: Array<[RegExp, (m: RegExpMatchArray) => Translation]> = [
  [
    /^You have used all your (\d+) MB/,
    (m) => ({
      ml: `നിങ്ങളുടെ ${m[1]} MB സ്ഥലം തീർന്നു. പുതിയത് സേവ് ചെയ്യാൻ പഴയ കുറിപ്പുകളോ ചാറ്റുകളോ ബുക്ക്മാർക്കുകളോ ഒഴിവാക്കുക.`,
      ar: `امتلأت مساحتك (${m[1]} م.ب). احذف ملاحظات أو محادثات أو إشارات قديمة لتحفظ المزيد.`,
    }),
  ],
  [
    /^Daily free AI research limit \((\d+)/,
    (m) => ({
      ml: `ഇന്നത്തെ ${m[1]} സൗജന്യ ചോദ്യങ്ങൾ കഴിഞ്ഞു. നാളെ വീണ്ടും ചോദിക്കാം.`,
      ar: `بلغت حدّ اليوم المجاني (${m[1]}). حاول غدًا.`,
    }),
  ],
];

/** Shows a server message or error code in the reader's language; unknown text is returned as it is. */
export function translateMessage(message: string, locale: Locale): string {
  if (locale === 'en') return CODES_EN[message] || message;
  const known = MESSAGES[message];
  if (known) return known[locale];
  for (const [re, build] of PATTERNS) {
    const m = message.match(re);
    if (m) return build(m)[locale];
  }
  return CODES_EN[message] || message;
}
