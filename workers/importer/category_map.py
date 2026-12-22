"""
Single source of truth: Shamela category (exact Arabic name from master.db `category` table, 40 real
categories) -> Funun AI category slug + madhhab. One-to-one: every Shamela category is its own Funun
category (migration 0022), exactly as in Maktaba Shamela.

Anything not listed here (a new/renamed Shamela category) goes to `needs-review` - never silently to
another category. The admin sees those books under "needs-review" and fixes them once.
"""
from __future__ import annotations

NEEDS_REVIEW_SLUG = "needs-review"

# (slug, madhhab)
SHAMELA_CATEGORY_MAP: dict[str, tuple[str, str]] = {
    "العقيدة": ("aqeedah", "General"),
    "الفرق والردود": ("firaq-rudud", "General"),
    "التفسير": ("tafsir", "General"),
    "علوم القرآن وأصول التفسير": ("quran-sciences", "General"),
    "التجويد والقراءات": ("tajweed-qiraat", "General"),
    "كتب السنة": ("sunnah-books", "General"),
    "شروح الحديث": ("hadith-sharh", "General"),
    "التخريج والأطراف": ("takhrij-atraf", "General"),
    "العلل والسؤلات الحديثية": ("ilal-hadith", "General"),
    "علوم الحديث": ("hadith", "General"),
    "أصول الفقه": ("usul-al-fiqh", "General"),
    "علوم الفقه والقواعد الفقهية": ("fiqh-qawaid", "General"),
    "المنطق": ("mantiq", "General"),
    "الفقه الحنفي": ("hanafi-fiqh", "Hanafi"),
    "الفقه المالكي": ("maliki-fiqh", "Maliki"),
    "الفقه الشافعي": ("shafii-fiqh", "Shafii"),
    "الفقه الحنبلي": ("hanbali-fiqh", "Hanbali"),
    "الفقه العام": ("fiqh", "General"),
    "مسائل فقهية": ("fiqh-masail", "General"),
    "السياسة الشرعية والقضاء": ("siyasa-qada", "General"),
    "الفرائض والوصايا": ("faraid-wasaya", "General"),
    "الفتاوى": ("fatawa", "General"),
    "الرقائق والآداب والأذكار": ("tasawwuf", "General"),
    "السيرة النبوية": ("sirah", "General"),
    "التاريخ": ("islamic-history", "General"),
    "التراجم والطبقات": ("tarajim-tabaqat", "General"),
    "الأنساب": ("ansab", "General"),
    "البلدان والرحلات": ("buldan-rihlat", "General"),
    "كتب اللغة": ("lughah", "General"),
    "الغريب والمعاجم": ("gharib-maajim", "General"),
    "النحو والصرف": ("arabic-grammar", "General"),
    "الأدب": ("arabic-literature", "General"),
    "العروض والقوافي": ("arud-qawafi", "General"),
    "الشعر ودواوينه": ("shir-dawawin", "General"),
    "البلاغة": ("balagha", "General"),
    "الجوامع": ("jawami", "General"),
    "فهارس الكتب والأدلة": ("fahares-adilla", "General"),
    "الطب": ("tibb", "General"),
    "كتب عامة": ("kutub-amma", "General"),
    "علوم أخرى": ("other-sciences", "General"),
}


def map_shamela_category(category_name_ar: str | None) -> tuple[str, str]:
    """Returns (funun_category_slug, madhhab). Unknown names -> ('needs-review', 'General')."""
    name = (category_name_ar or "").strip()
    return SHAMELA_CATEGORY_MAP.get(name, (NEEDS_REVIEW_SLUG, "General"))
