// ============================================================================
// FUNUN AI (فنون AI) — Zero-Credit Classical Arabic Transliteration & Search
// 100% offline, deterministic Arabic -> Latin transliteration + phonetic search.
// ============================================================================

const LATIN_CHAR_RE = /[A-Za-z\u00C0-\u024F\u1E00-\u1EFF]/;
const ARABIC_DIACRITICS_RE = /[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;

/**
 * Returns true when a string already contains a real Latin/English transliteration
 * (and is not empty or a raw Arabic string).
 */
export function hasLatinText(value?: string | null): boolean {
  if (!value) return false;
  return LATIN_CHAR_RE.test(value.trim());
}

/**
 * Curated lexicon of common classical Islamic book-title & scholar-name words
 * (normalized Arabic without harakat -> scholarly Latin transliteration).
 */
const CLASSICAL_ARABIC_LEXICON: Record<string, string> = {
  // Connectors & particles
  في: 'fi',
  على: "'ala",
  الي: 'ila',
  الى: 'ila',
  عن: "'an",
  من: 'min',
  مع: "ma'a",
  و: 'wa',
  او: 'aw',
  بن: 'b.',
  ابن: 'Ibn',
  ابو: 'Abu',
  ابي: 'Abi',
  ام: 'Umm',
  ذي: 'Dhi',
  ذو: 'Dhu',
  ذات: 'Dhat',
  ط: '(ed.',
  ت: '(ed.',
  // Major title starters & genres
  تحفة: 'Tuhfat',
  المحتاج: 'al-Muhtaj',
  نهاية: 'Nihayat',
  مغني: 'Mughni',
  فتح: 'Fath',
  المعين: "al-Mu'in",
  اعانة: "I'anat",
  الطالبين: 'al-Talibin',
  روضة: 'Rawdat',
  عمدة: "'Umdat",
  المفتين: 'al-Muftin',
  اسنى: 'Asna',
  المطالب: 'al-Matalib',
  روض: 'Rawd',
  الطالب: 'al-Talib',
  المنهاج: 'al-Minhaj',
  منهاج: 'Minhaj',
  القويم: 'al-Qawim',
  المقدمة: 'al-Muqaddimah',
  الحضرمية: 'al-Hadramiyyah',
  شرح: 'Sharh',
  بشرح: 'bi-Sharh',
  حاشية: 'Hashiyat',
  حواشي: 'Hawashi',
  جمع: "Jam'",
  الجوامع: "al-Jawami'",
  همع: "Ham'",
  الهوامع: "al-Hawami'",
  تفسير: 'Tafsir',
  جامع: "Jami'",
  البيان: 'al-Bayan',
  تيسير: 'Taysir',
  الكريم: 'al-Karim',
  الرحمن: 'al-Rahman',
  الجلالين: 'al-Jalalayn',
  القرآن: "al-Qur'an",
  العظيم: "al-'Azim",
  صحيح: 'Sahih',
  البخاري: 'al-Bukhari',
  مسلم: 'Muslim',
  سنن: 'Sunan',
  الترمذي: 'al-Tirmidhi',
  النسائي: "al-Nasa'i",
  داود: 'Dawud',
  ماجه: 'Majah',
  مسند: 'Musnad',
  احمد: 'Ahmad',
  الموطأ: "al-Muwatta'",
  رياض: 'Riyad',
  الصالحين: 'al-Salihin',
  الأربعين: "al-Arba'in",
  الاربعين: "al-Arba'in",
  النووية: 'al-Nawawiyyah',
  مختصر: 'Mukhtasar',
  كشف: 'Kashf',
  الظنون: 'al-Zunun',
  البداية: 'al-Bidayah',
  النهاية: 'al-Nihayah',
  التاريخ: 'al-Tarikh',
  تاريخ: 'Tarikh',
  الاسلام: 'al-Islam',
  سير: 'Siyar',
  أعلام: "A'lam",
  اعلام: "A'lam",
  النبلاء: "al-Nubala'",
  طبقات: 'Tabaqat',
  الشافعية: "al-Shafi'iyyah",
  الكبرى: 'al-Kubra',
  الصغرى: 'al-Sughra',
  الوسطى: 'al-Wusta',
  المجموع: "al-Majmu'",
  المهذب: 'al-Muhadhdhab',
  الوسيط: 'al-Wasit',
  الوجيز: 'al-Wajiz',
  الحاوي: 'al-Hawi',
  الكبير: 'al-Kabir',
  الأشباه: 'al-Ashbah',
  الاشباه: 'al-Ashbah',
  النظائر: "al-Naza'ir",
  قواعد: "Qawa'id",
  الأحكام: 'al-Ahkam',
  الاحكام: 'al-Ahkam',
  الفقه: 'al-Fiqh',
  فقه: 'Fiqh',
  الاسلامي: 'al-Islami',
  أدلة: 'Adillat',
  ادلة: 'Adillat',
  الأصول: 'al-Usul',
  الاصول: 'al-Usul',
  أصول: 'Usul',
  اصول: 'Usul',
  البرهان: 'al-Burhan',
  المستصفى: 'al-Mustasfa',
  المحصول: 'al-Mahsul',
  الرسالة: 'al-Risalah',
  الأم: 'al-Umm',
  الام: 'al-Umm',
  إحياء: "Ihya'",
  احياء: "Ihya'",
  علوم: "'Ulum",
  الدين: 'al-Din',
  العقيدة: "al-'Aqidah",
  عقيدة: "'Aqidah",
  التوحيد: 'al-Tawhid',
  الفتاوى: 'al-Fatawa',
  فتاوى: 'Fatawa',
  الدرر: 'al-Durar',
  السنية: 'al-Saniyyah',
  رد: 'Radd',
  المحتار: 'al-Muhtar',
  البدائع: "al-Bada'i'",
  الصنائع: "al-Sana'i'",
  الهداية: 'al-Hidayah',
  المبسوط: 'al-Mabsut',
  المغني: 'al-Mughni',
  الشرح: 'al-Sharh',
  الكافي: 'al-Kafi',
  المقنع: "al-Muqni'",
  الإنصاف: 'al-Insaf',
  الانصاف: 'al-Insaf',
  كشاف: 'Kashshaf',
  القناع: "al-Qina'",
  الروض: 'al-Rawd',
  المربع: "al-Murabba'",
  زاد: 'Zad',
  المستقنع: "al-Mustaqni'",
  الناسك: 'al-Nasik',
  قرة: 'Qurrat',
  العين: "al-'Ayn",
  بمهمات: 'bi-Muhimmat',
  حل: 'Hall',
  ألفاظ: 'Alfaz',
  الفاظ: 'Alfaz',
  معرفة: "Ma'rifat",
  معاني: "Ma'ani",
  كتاب: 'Kitab',
  كتب: 'Kutub',
  الكتاب: 'al-Kitab',
  مجموع: "Majmu'",
  رسائل: "Rasa'il",
  // Common author names & nisbas
  حجر: 'Hajar',
  الهيتمي: 'al-Haytami',
  العسقلاني: "al-'Asqalani",
  النووي: 'al-Nawawi',
  الرملي: 'al-Ramli',
  الشربيني: 'al-Shirbini',
  الخطيب: 'al-Khatib',
  الأنصاري: 'al-Ansari',
  الانصاري: 'al-Ansari',
  زكريا: 'Zakariyya',
  الشرواني: 'al-Shirwani',
  العبادي: "al-'Abbadi",
  قاسم: 'Qasim',
  المليباري: 'al-Malibari',
  البكري: 'al-Bakri',
  الدمياطي: 'al-Dimyati',
  الشاطبي: 'al-Shatibi',
  الغزالي: 'al-Ghazali',
  الجويني: 'al-Juwayni',
  الرازي: 'al-Razi',
  الطبري: 'al-Tabari',
  كثير: 'Kathir',
  القرطبي: 'al-Qurtubi',
  البغوي: 'al-Baghawi',
  السيوطي: 'al-Suyuti',
  المحلي: 'al-Mahalli',
  العطار: "al-'Attar",
  السبكي: 'al-Subki',
  الزركشي: 'al-Zarkashi',
  البيهقي: 'al-Bayhaqi',
  الدارقطني: 'al-Daraqutni',
  الألباني: 'al-Albani',
  تيمية: 'Taymiyyah',
  القيم: 'al-Qayyim',
  قدامة: 'Qudamah',
  مرداوي: 'Mardawi',
  المرداوي: 'al-Mardawi',
  البهوتي: 'al-Buhuti',
  عابدين: "'Abidin",
  السرخسي: 'al-Sarakhsi',
  الكاساني: 'al-Kasani',
  المرغيناني: 'al-Marghinani',
  الزيلعي: "al-Zayla'i",
  خليل: 'Khalil',
  الدردير: 'al-Dardir',
  الدسوقي: 'al-Dasuqi',
  مالك: 'Malik',
  الشافعي: "al-Shafi'i",
  حنيفة: 'Hanifah',
  حنبل: 'Hanbal',
  محمد: 'Muhammad',
  عبد: "'Abd",
  الله: 'Allah',
  الرحيم: 'al-Rahim',
  العزيز: "al-'Aziz",
  علي: "'Ali",
  عمر: "'Umar",
  عثمان: "'Uthman",
  يحيى: 'Yahya',
  صالح: 'Salih',
  سعيد: "Sa'id",
  سليمان: 'Sulayman',
  إبراهيم: 'Ibrahim',
  ابراهيم: 'Ibrahim',
  يوسف: 'Yusuf',
  إسماعيل: "Isma'il",
  اسماعيل: "Isma'il",
};

const CHAR_TRANSLIT_MAP: Record<string, string> = {
  ا: 'a',
  أ: 'a',
  إ: 'i',
  آ: 'a',
  ٱ: 'a',
  ب: 'b',
  ت: 't',
  ث: 'th',
  ج: 'j',
  ح: 'h',
  خ: 'kh',
  د: 'd',
  ذ: 'dh',
  ر: 'r',
  ز: 'z',
  س: 's',
  ش: 'sh',
  ص: 's',
  ض: 'd',
  ط: 't',
  ظ: 'z',
  ع: "'",
  غ: 'gh',
  ف: 'f',
  ق: 'q',
  ك: 'k',
  ل: 'l',
  م: 'm',
  ن: 'n',
  ه: 'h',
  ة: 'h',
  و: 'w',
  ؤ: 'u',
  ي: 'y',
  ى: 'a',
  ئ: 'i',
  ء: "'",
};

const SUN_LETTERS = new Set(['ت', 'ث', 'د', 'ذ', 'ر', 'ز', 'س', 'ش', 'ص', 'ض', 'ط', 'ظ', 'ل', 'ن']);

function normalizeForLexicon(word: string): string {
  return word
    .replace(ARABIC_DIACRITICS_RE, '')
    .replace(/[أإآٱ]/g, (c) => (c === 'إ' ? 'ا' : 'ا'))
    .trim();
}

function transliterateWordFallback(rawWord: string): string {
  const clean = rawWord.replace(ARABIC_DIACRITICS_RE, '');
  if (!clean) return '';

  // Check exact dictionary match (with and without hamza normalization)
  const lexKey = normalizeForLexicon(clean);
  if (CLASSICAL_ARABIC_LEXICON[clean]) return CLASSICAL_ARABIC_LEXICON[clean];
  if (CLASSICAL_ARABIC_LEXICON[lexKey]) return CLASSICAL_ARABIC_LEXICON[lexKey];

  let prefix = '';
  let body = clean;

  // Handle common attached prepositions (ب، ل، ك، و، ف) before ال
  if (/^[بلكوف]ال[\u0621-\u064A]{2,}/.test(clean)) {
    const prep = clean[0];
    const prepMap: Record<string, string> = {
      ب: 'bi-',
      ل: 'li-',
      ك: 'ka-',
      و: 'wa-',
      ف: 'fa-',
    };
    prefix = prepMap[prep] || '';
    body = clean.slice(1);
  }

  // Handle الـ (al-)
  if (body.startsWith('ال') && body.length > 3) {
    const rest = body.slice(2);
    const restLex = CLASSICAL_ARABIC_LEXICON[rest] || CLASSICAL_ARABIC_LEXICON[normalizeForLexicon(rest)];
    if (restLex) {
      const cleanedRest = restLex.replace(/^al-/i, '');
      return `${prefix}al-${cleanedRest}`;
    }
    const firstChar = rest[0];
    if (SUN_LETTERS.has(firstChar) && CHAR_TRANSLIT_MAP[firstChar]) {
      prefix = `${prefix}al-`;
    } else {
      prefix = `${prefix}al-`;
    }
    body = rest;
  }

  let out = '';
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    const mapped = CHAR_TRANSLIT_MAP[ch];
    if (mapped !== undefined) {
      // Final تاء مربوطة is usually 'ah' or 'at'
      if (ch === 'ة' && i === body.length - 1) {
        out += 'ah';
      } else if (ch === 'و' && i > 0 && i < body.length - 1) {
        out += 'u';
      } else if (ch === 'ي' && i > 0) {
        out += 'i';
      } else {
        out += mapped;
      }
    } else {
      out += ch;
    }
  }

  if (!out) return '';
  const capitalized = out.charAt(0).toUpperCase() + out.slice(1);
  return prefix ? `${prefix}${capitalized}` : capitalized;
}

/**
 * Deterministic, zero-AI-credit Arabic-to-English transliterator.
 * Produces readable scholarly Latin titles & author names (e.g. "Tuhfat al-Muhtaj fi Sharh al-Minhaj").
 */
export function transliterateArabicToLatin(arabicText: string): string {
  if (!arabicText) return '';
  const trimmed = arabicText.trim();
  if (!trimmed) return '';
  if (!/[\u0600-\u06FF]/.test(trimmed)) return trimmed;

  const tokens = trimmed.split(/(\s+|[—–\-:()[\]«»،؛؟.,/]+)/);
  const result = tokens
    .map((tok) => {
      if (!tok || /^(\s+|[—–\-:()[\]«»،؛؟.,/]+)$/.test(tok)) {
        if (tok === '،') return ',';
        if (tok === '؛') return ';';
        if (tok === '؟') return '?';
        return tok;
      }
      if (!/[\u0600-\u06FF]/.test(tok)) return tok;
      return transliterateWordFallback(tok);
    })
    .join('')
    .replace(/\s{2,}/g, ' ')
    .trim();

  return result;
}

/**
 * Normalizes Latin/English transliteration for forgiving phonetic search.
 * Example: "thuhfat al muhthaj" and "Tuhfat al-Muḥtāj" both normalize to "tufat al mutaj".
 */
export function normalizeTranslitForSearch(input: string): string {
  if (!input) return '';
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // strip Latin diacritics (ḥ, ā, ī, ū, ṣ, ḍ, ṭ, ẓ)
    .toLowerCase()
    .replace(/['`’‘ʻʾʿ\-_.]/g, ' ')
    .replace(/\b(al|el|ul)\s+/g, 'al ')
    .replace(/ph/g, 'f')
    .replace(/kh/g, 'k')
    .replace(/gh/g, 'g')
    .replace(/th/g, 't')
    .replace(/dh/g, 'd')
    .replace(/sh/g, 's')
    .replace(/(oo|ou)/g, 'u')
    .replace(/(ee|ie)/g, 'i')
    .replace(/(aa)/g, 'a')
    .replace(/([a-z])\1+/g, '$1') // collapse doubled consonants/vowels (muhammad -> muhamad)
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeArabicQuick(input: string): string {
  return input
    .replace(ARABIC_DIACRITICS_RE, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/**
 * Matches a user search query (Arabic OR English transliteration with typos/phonetic variants)
 * against a book's Arabic/English title and author fields.
 */
export function matchesBookSearchQuery(
  query: string,
  fields: {
    titleAr?: string | null;
    titleEn?: string | null;
    authorAr?: string | null;
    authorEn?: string | null;
  }
): boolean {
  const trimmed = query.trim();
  if (!trimmed) return true;

  const lowerQ = trimmed.toLowerCase();
  const normArQ = normalizeArabicQuick(trimmed);
  const normEnQ = normalizeTranslitForSearch(trimmed);

  const candidatesAr = [fields.titleAr, fields.authorAr].filter(Boolean) as string[];
  for (const c of candidatesAr) {
    if (c.toLowerCase().includes(lowerQ)) return true;
    if (normArQ && normalizeArabicQuick(c).includes(normArQ)) return true;
    // Also allow English keyboard query against auto-transliterated Arabic title if title_en is absent
    if (normEnQ && !hasLatinText(fields.titleEn)) {
      const autoEn = normalizeTranslitForSearch(transliterateArabicToLatin(c));
      if (autoEn.includes(normEnQ)) return true;
    }
  }

  const candidatesEn = [fields.titleEn, fields.authorEn].filter(Boolean) as string[];
  for (const c of candidatesEn) {
    if (c.toLowerCase().includes(lowerQ)) return true;
    if (normEnQ) {
      const normC = normalizeTranslitForSearch(c);
      if (normC.includes(normEnQ)) return true;
      // Token-based match so "thuhfat minhaj" matches "Tuhfat al-Muhtaj fi Sharh al-Minhaj"
      const tokens = normEnQ.split(' ').filter((t) => t.length >= 2);
      if (tokens.length > 1 && tokens.every((t) => normC.includes(t))) {
        return true;
      }
    }
  }

  return false;
}
