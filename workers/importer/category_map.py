"""
Single source of truth: Shamela category (exact Arabic name from master.db `category` table, 40 real
categories) -> Funun AI category slug + madhhab.

Rules
- Fiqh categories 14-17 go straight to the madhhab child categories (shafii-fiqh, hanafi-fiqh, ...).
- Anything not listed here (a new/renamed Shamela category) goes to `needs-review` - NEVER silently to
  `other-sciences`. The admin sees those books under the "needs-review" category and fixes them once.
"""
from __future__ import annotations

NEEDS_REVIEW_SLUG = "needs-review"

# (slug, madhhab)
SHAMELA_CATEGORY_MAP: dict[str, tuple[str, str]] = {
    "العقيدة": ("aqeedah", "General"),
    "الفرق والردود": ("aqeedah", "General"),
    "التفسير": ("tafsir", "General"),
    "علوم القرآن وأصول التفسير": ("tafsir", "General"),
    "التجويد والقراءات": ("tafsir", "General"),
    "كتب السنة": ("hadith", "General"),
    "شروح الحديث": ("hadith", "General"),
    "التخريج والأطراف": ("hadith", "General"),
    "العلل والسؤلات الحديثية": ("hadith", "General"),
    "علوم الحديث": ("hadith", "General"),
    "أصول الفقه": ("usul-al-fiqh", "General"),
    "علوم الفقه والقواعد الفقهية": ("usul-al-fiqh", "General"),
    "المنطق": ("other-sciences", "General"),
    "الفقه الحنفي": ("hanafi-fiqh", "Hanafi"),
    "الفقه المالكي": ("maliki-fiqh", "Maliki"),
    "الفقه الشافعي": ("shafii-fiqh", "Shafii"),
    "الفقه الحنبلي": ("hanbali-fiqh", "Hanbali"),
    "الفقه العام": ("fiqh", "General"),
    "مسائل فقهية": ("fiqh", "General"),
    "السياسة الشرعية والقضاء": ("fiqh", "General"),
    "الفرائض والوصايا": ("fiqh", "General"),
    "الفتاوى": ("fiqh", "General"),
    "الرقائق والآداب والأذكار": ("tasawwuf", "General"),
    "السيرة النبوية": ("islamic-history", "General"),
    "التاريخ": ("islamic-history", "General"),
    "التراجم والطبقات": ("islamic-history", "General"),
    "الأنساب": ("islamic-history", "General"),
    "البلدان والرحلات": ("islamic-history", "General"),
    "كتب اللغة": ("arabic-grammar", "General"),
    "الغريب والمعاجم": ("arabic-grammar", "General"),
    "النحو والصرف": ("arabic-grammar", "General"),
    "الأدب": ("arabic-literature", "General"),
    "العروض والقوافي": ("arabic-literature", "General"),
    "الشعر ودواوينه": ("arabic-literature", "General"),
    "البلاغة": ("arabic-literature", "General"),
    "الطب": ("other-sciences", "General"),
    # Mixed bags: a human decides (admin "needs-review" list)
    "الجوامع": (NEEDS_REVIEW_SLUG, "General"),
    "فهارس الكتب والأدلة": (NEEDS_REVIEW_SLUG, "General"),
    "كتب عامة": (NEEDS_REVIEW_SLUG, "General"),
    "علوم أخرى": (NEEDS_REVIEW_SLUG, "General"),
}


def map_shamela_category(category_name_ar: str | None) -> tuple[str, str]:
    """Returns (funun_category_slug, madhhab). Unknown names -> ('needs-review', 'General')."""
    name = (category_name_ar or "").strip()
    return SHAMELA_CATEGORY_MAP.get(name, (NEEDS_REVIEW_SLUG, "General"))
