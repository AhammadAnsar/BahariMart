import type { Language } from './commerce';

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'] as const;

const BN_TO_EN_DIGIT_MAP: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

export function toBengaliDigits(input: string | number): string {
  return String(input).replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)] ?? d);
}

export function toEnglishDigits(input: string | number): string {
  return String(input).replace(/[০-৯]/g, (d) => BN_TO_EN_DIGIT_MAP[d] ?? d);
}

export function localizeDigits(input: string | number, lang: Language): string {
  return lang === 'bn' ? toBengaliDigits(input) : toEnglishDigits(input);
}

/**
 * Localizes standalone numbers, prices, and phone digits while preserving
 * uppercase alphanumeric promo/SKU tokens like BAHARI100 or BOISHAKH15.
 */
export function localizeTextPreservingCodes(input: string, lang: Language): string {
  if (lang === 'en') {
    return toEnglishDigits(input);
  }
  const tokens: string[] = [];
  const masked = input.replace(/\b[A-Z]{2,}[A-Z0-9-]*[0-9][A-Z0-9-]*\b/g, (match) => {
    const idx = tokens.push(match) - 1;
    return `__CODE_TOKEN_${idx}__`;
  });
  const localized = toBengaliDigits(masked);
  return localized.replace(/__CODE_TOKEN_([০-৯0-9]+)__/g, (_, rawIdx) => {
    const idx = Number(toEnglishDigits(rawIdx));
    return tokens[idx] ?? '';
  });
}

export function formatNumber(
  value: number,
  lang: Language,
  options?: Intl.NumberFormatOptions
): string {
  const safe = Number.isFinite(value) ? value : 0;
  const formatted = new Intl.NumberFormat('en-US', options).format(safe);
  return lang === 'bn' ? toBengaliDigits(formatted) : formatted;
}

export function formatCurrencyBdt(amount: number, lang: Language): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  const negative = safe < 0;
  const absFormatted = formatNumber(Math.abs(safe), lang);
  return `${negative ? '-' : ''}৳${absFormatted}`;
}

export function formatPercent(value: number, lang: Language): string {
  return `${formatNumber(Math.round(value), lang)}%`;
}

export function formatPaddedNumber(value: number, lang: Language, length = 2): string {
  const padded = String(Math.max(0, Math.floor(value))).padStart(length, '0');
  return localizeDigits(padded, lang);
}

const BN_MONTHS = [
  'জানুয়ারি',
  'ফেব্রুয়ারি',
  'মার্চ',
  'এপ্রিল',
  'মে',
  'জুন',
  'জুলাই',
  'আগস্ট',
  'সেপ্টেম্বর',
  'অক্টোবর',
  'নভেম্বর',
  'ডিসেম্বর',
] as const;

export function formatDateLocalized(
  input: string | Date,
  lang: Language,
  opts?: { withTime?: boolean }
): string {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) {
    return typeof input === 'string' ? localizeDigits(input, lang) : '';
  }

  if (lang === 'bn') {
    const day = toBengaliDigits(date.getDate());
    const month = BN_MONTHS[date.getMonth()] ?? '';
    const year = toBengaliDigits(date.getFullYear());
    if (!opts?.withTime) {
      return `${day} ${month} ${year}`;
    }
    const hrs24 = date.getHours();
    const period = hrs24 < 12 ? 'সকাল' : hrs24 < 17 ? 'দুপুর' : hrs24 < 20 ? 'সন্ধ্যা' : 'রাত';
    const hrs12 = hrs24 % 12 || 12;
    const mins = String(date.getMinutes()).padStart(2, '0');
    return `${day} ${month} ${year}, ${period} ${toBengaliDigits(hrs12)}:${toBengaliDigits(mins)}`;
  }

  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    ...(opts?.withTime ? { hour: 'numeric', minute: '2-digit' } : {}),
  }).format(date);
}

const SELLER_NAME_BN_MAP: Record<string, string> = {
  'baharimart official': 'বাহারি-মার্ট অফিসিয়াল',
  'dhaka naturals': 'ঢাকা ন্যাচারালস',
  'bangla sahitya press': 'বাংলা সাহিত্য প্রেস',
  'sylhet estate botanicals': 'সিলেট এস্টেট বোটানিক্যালস',
  'dhaka smart home': 'ঢাকা স্মার্ট হোম',
};

export function localizeSellerName(
  nameEn: string | undefined,
  nameBn: string | undefined,
  lang: Language
): string {
  if (lang === 'en') {
    return (nameEn || nameBn || '').trim();
  }
  if (nameBn && nameBn.trim()) {
    return toBengaliDigits(nameBn.trim());
  }
  const cleanEn = (nameEn || '').trim();
  const mapped = SELLER_NAME_BN_MAP[cleanEn.toLowerCase()];
  return mapped || toBengaliDigits(cleanEn);
}

const LOCATION_BN_MAP: Record<string, string> = {
  'dhaka': 'ঢাকা',
  'dhaka, bangladesh': 'ঢাকা, বাংলাদেশ',
  'dhaka warehouse': 'ঢাকা ওয়্যারহাউস',
  'banglabazar, dhaka': 'বাংলাবাজার, ঢাকা',
  'sreemangal, sylhet': 'শ্রীমঙ্গল, সিলেট',
  'satkhira, sundarbans': 'সাতক্ষীরা, সুন্দরবন',
  'satkhira': 'সাতক্ষীরা',
  'sylhet': 'সিলেট',
  'rajshahi': 'রাজশাহী',
  'bogura': 'বগুড়া',
  'chattogram': 'চট্টগ্রাম',
  'khulna': 'খুলনা',
  'sirajganj': 'সিরাজগঞ্জ',
  'bangladesh': 'বাংলাদেশ',
  'standard unit': 'স্ট্যান্ডার্ড ইউনিট',
};

export function localizeLocationText(raw: string | undefined, lang: Language): string {
  const clean = (raw || '').trim();
  if (!clean) return '';
  if (lang === 'en') {
    return toEnglishDigits(clean);
  }
  const direct = LOCATION_BN_MAP[clean.toLowerCase()];
  if (direct) return direct;

  let result = clean;
  for (const [enKey, bnVal] of Object.entries(LOCATION_BN_MAP)) {
    const pattern = new RegExp(`\\b${enKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi');
    result = result.replace(pattern, bnVal);
  }
  return toBengaliDigits(result);
}

export function localizePaymentLabel(method: string, lang: Language): string {
  const key = method.trim().toLowerCase();
  if (lang === 'en') {
    if (key === 'cod' || key.includes('cash')) return 'Cash on Delivery';
    if (key === 'bkash') return 'bKash';
    if (key === 'nagad') return 'Nagad';
    if (key === 'sslcommerz') return 'SSLCommerz';
    return method;
  }
  if (key === 'cod' || key.includes('cash')) return 'ক্যাশ অন ডেলিভারি';
  if (key === 'bkash') return 'বিকাশ';
  if (key === 'nagad') return 'নগদ';
  if (key === 'sslcommerz') return 'এসএসএলকমার্জ';
  return toBengaliDigits(method);
}

export function localizeFileFormat(format: string | undefined, lang: Language): string {
  const clean = (format || '').trim();
  if (!clean) {
    return lang === 'bn' ? 'ডিজিটাল ফাইল' : 'Digital File';
  }
  if (lang === 'en') return clean;
  const lower = clean.toLowerCase();
  if (lower.includes('docx') && lower.includes('pdf')) {
    return 'ওয়ার্ড (এডিটেবল) ও পিডিএফ';
  }
  if (lower.includes('pdf')) return 'পিডিএফ ফাইল';
  if (lower.includes('docx') || lower.includes('word')) return 'এমএস ওয়ার্ড ফাইল';
  if (lower.includes('ai') || lower.includes('illustrator')) return 'ইলাস্ট্রেটর ও পিডিএফ';
  if (lower.includes('xlsx') || lower.includes('excel')) return 'এক্সেল শিট';
  return toBengaliDigits(clean);
}

export function localizeFileSizeMb(sizeMb: number | undefined, lang: Language): string {
  if (!sizeMb || !Number.isFinite(sizeMb)) {
    return lang === 'bn' ? 'তাৎক্ষণিক' : 'Instant';
  }
  return lang === 'bn'
    ? `${formatNumber(sizeMb, 'bn', { maximumFractionDigits: 1 })} এমবি`
    : `${formatNumber(sizeMb, 'en', { maximumFractionDigits: 1 })} MB`;
}

export function localizeCtaText(raw: string | undefined, lang: Language): string {
  const clean = (raw || '').trim();
  if (!clean) return '';
  if (lang === 'en') {
    if (clean === 'অফার দেখুন') return 'View Offers';
    if (clean === 'সংগ্রহ দেখুন' || clean === 'সব দেখুন') return 'Shop Now';
    return toEnglishDigits(clean);
  }
  const lower = clean.toLowerCase();
  if (lower === 'view offers') return 'অফার দেখুন';
  if (lower === 'shop now') return 'সংগ্রহ দেখুন';
  if (lower === 'learn more') return 'বিস্তারিত দেখুন';
  if (lower === 'explore') return 'ঘুরে দেখুন';
  return toBengaliDigits(clean);
}

export function localizeBrandName(lang: Language): string {
  return lang === 'bn' ? 'বাহারি-মার্ট' : 'BahariMart';
}
