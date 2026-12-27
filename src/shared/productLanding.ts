import {
  getProductType,
  type Language,
  type ProductLandingComparison,
  type ProductLandingConfig,
  type ProductLandingFaqItem,
  type ProductLandingFeatureItem,
  type ProductLandingSpecItem,
  type ProductLandingTrustItem,
  type ProductPageLayout,
  type ProductRecord,
} from './commerce';

function clampText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

export function normalizeProductPageLayout(raw: unknown): ProductPageLayout {
  return raw === 'landing' ? 'landing' : 'standard';
}

export function sanitizeSafeUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim().slice(0, 600);
  if (!trimmed) return undefined;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export function extractSafeVideoEmbedUrl(raw: string | undefined): string | null {
  const safe = sanitizeSafeUrl(raw);
  if (!safe) return null;
  try {
    const parsed = new URL(safe);
    const host = parsed.hostname.toLowerCase();
    let videoId = '';

    if (host === 'youtu.be') {
      videoId = parsed.pathname.replace(/^\/+/, '').split('/')[0] || '';
    } else if (
      host === 'youtube.com' ||
      host === 'www.youtube.com' ||
      host === 'm.youtube.com' ||
      host === 'www.youtube-nocookie.com'
    ) {
      if (parsed.pathname === '/watch') {
        videoId = parsed.searchParams.get('v') || '';
      } else if (parsed.pathname.startsWith('/embed/')) {
        videoId = parsed.pathname.split('/')[2] || '';
      } else if (parsed.pathname.startsWith('/shorts/')) {
        videoId = parsed.pathname.split('/')[2] || '';
      }
    }

    if (videoId && /^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) {
      return `https://www.youtube-nocookie.com/embed/${videoId}?rel=0`;
    }
    return null;
  } catch {
    return null;
  }
}

export function sanitizeProductLandingConfig(raw: unknown): ProductLandingConfig | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;

  const trustHighlights: ProductLandingTrustItem[] = Array.isArray(obj.trustHighlights)
    ? obj.trustHighlights
        .slice(0, 6)
        .map((item) => {
          const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
          const labelBn = clampText(rec.labelBn, 90);
          const labelEn = clampText(rec.labelEn, 90);
          return labelBn || labelEn
            ? { labelBn: labelBn || labelEn, labelEn: labelEn || labelBn }
            : null;
        })
        .filter((x): x is ProductLandingTrustItem => Boolean(x))
    : [];

  const features: ProductLandingFeatureItem[] = Array.isArray(obj.features)
    ? obj.features
        .slice(0, 8)
        .map((item) => {
          const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
          const titleBn = clampText(rec.titleBn, 100);
          const titleEn = clampText(rec.titleEn, 100);
          const descBn = clampText(rec.descBn, 260);
          const descEn = clampText(rec.descEn, 260);
          return titleBn || titleEn
            ? {
                titleBn: titleBn || titleEn,
                titleEn: titleEn || titleBn,
                descBn: descBn || descEn,
                descEn: descEn || descBn,
              }
            : null;
        })
        .filter((x): x is ProductLandingFeatureItem => Boolean(x))
    : [];

  const specs: ProductLandingSpecItem[] = Array.isArray(obj.specs)
    ? obj.specs
        .slice(0, 14)
        .map((item) => {
          const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
          const labelBn = clampText(rec.labelBn, 80);
          const labelEn = clampText(rec.labelEn, 80);
          const valueBn = clampText(rec.valueBn, 160);
          const valueEn = clampText(rec.valueEn, 160);
          return (labelBn || labelEn) && (valueBn || valueEn)
            ? {
                labelBn: labelBn || labelEn,
                labelEn: labelEn || labelBn,
                valueBn: valueBn || valueEn,
                valueEn: valueEn || valueBn,
              }
            : null;
        })
        .filter((x): x is ProductLandingSpecItem => Boolean(x))
    : [];

  const faqs: ProductLandingFaqItem[] = Array.isArray(obj.faqs)
    ? obj.faqs
        .slice(0, 10)
        .map((item) => {
          const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
          const qBn = clampText(rec.qBn, 160);
          const qEn = clampText(rec.qEn, 160);
          const aBn = clampText(rec.aBn, 500);
          const aEn = clampText(rec.aEn, 500);
          return (qBn || qEn) && (aBn || aEn)
            ? {
                qBn: qBn || qEn,
                qEn: qEn || qBn,
                aBn: aBn || aEn,
                aEn: aEn || aBn,
              }
            : null;
        })
        .filter((x): x is ProductLandingFaqItem => Boolean(x))
    : [];

  const galleryImages = Array.isArray(obj.galleryImages)
    ? obj.galleryImages
        .slice(0, 8)
        .map((u) => sanitizeSafeUrl(u))
        .filter((u): u is string => Boolean(u))
    : [];

  let comparison: ProductLandingComparison | undefined;
  if (obj.comparison && typeof obj.comparison === 'object') {
    const comp = obj.comparison as Record<string, unknown>;
    const cleanList = (arr: unknown): string[] =>
      Array.isArray(arr)
        ? arr
            .slice(0, 6)
            .map((v) => clampText(v, 180))
            .filter(Boolean)
        : [];
    const oldPointsBn = cleanList(comp.oldPointsBn);
    const oldPointsEn = cleanList(comp.oldPointsEn);
    const newPointsBn = cleanList(comp.newPointsBn);
    const newPointsEn = cleanList(comp.newPointsEn);
    if (
      oldPointsBn.length > 0 ||
      oldPointsEn.length > 0 ||
      newPointsBn.length > 0 ||
      newPointsEn.length > 0
    ) {
      comparison = {
        titleBn: clampText(comp.titleBn, 140) || undefined,
        titleEn: clampText(comp.titleEn, 140) || undefined,
        subtitleBn: clampText(comp.subtitleBn, 220) || undefined,
        subtitleEn: clampText(comp.subtitleEn, 220) || undefined,
        oldLabelBn: clampText(comp.oldLabelBn, 80) || undefined,
        oldLabelEn: clampText(comp.oldLabelEn, 80) || undefined,
        newLabelBn: clampText(comp.newLabelBn, 80) || undefined,
        newLabelEn: clampText(comp.newLabelEn, 80) || undefined,
        oldPointsBn: oldPointsBn.length ? oldPointsBn : oldPointsEn,
        oldPointsEn: oldPointsEn.length ? oldPointsEn : oldPointsBn,
        newPointsBn: newPointsBn.length ? newPointsBn : newPointsEn,
        newPointsEn: newPointsEn.length ? newPointsEn : newPointsBn,
      };
    }
  }

  const cleaned: ProductLandingConfig = {
    eyebrowBn: clampText(obj.eyebrowBn, 100) || undefined,
    eyebrowEn: clampText(obj.eyebrowEn, 100) || undefined,
    headlineBn: clampText(obj.headlineBn, 160) || undefined,
    headlineEn: clampText(obj.headlineEn, 160) || undefined,
    headlineAccentBn: clampText(obj.headlineAccentBn, 160) || undefined,
    headlineAccentEn: clampText(obj.headlineAccentEn, 160) || undefined,
    subheadlineBn: clampText(obj.subheadlineBn, 360) || undefined,
    subheadlineEn: clampText(obj.subheadlineEn, 360) || undefined,
    videoUrl: sanitizeSafeUrl(obj.videoUrl),
    videoTitleBn: clampText(obj.videoTitleBn, 120) || undefined,
    videoTitleEn: clampText(obj.videoTitleEn, 120) || undefined,
    galleryImages: galleryImages.length ? galleryImages : undefined,
    trustHighlights: trustHighlights.length ? trustHighlights : undefined,
    featureSectionTitleBn: clampText(obj.featureSectionTitleBn, 140) || undefined,
    featureSectionTitleEn: clampText(obj.featureSectionTitleEn, 140) || undefined,
    features: features.length ? features : undefined,
    specs: specs.length ? specs : undefined,
    comparison,
    faqs: faqs.length ? faqs : undefined,
    orderSectionTitleBn: clampText(obj.orderSectionTitleBn, 140) || undefined,
    orderSectionTitleEn: clampText(obj.orderSectionTitleEn, 140) || undefined,
    orderSectionSubtitleBn: clampText(obj.orderSectionSubtitleBn, 200) || undefined,
    orderSectionSubtitleEn: clampText(obj.orderSectionSubtitleEn, 200) || undefined,
    whatsappNumber: clampText(obj.whatsappNumber, 30).replace(/[^+\d]/g, '') || undefined,
  };

  const hasAnyValue = Object.values(cleaned).some((v) => v !== undefined);
  return hasAnyValue ? cleaned : undefined;
}

export interface ResolvedProductLandingViewModel {
  eyebrow: string;
  headline: string;
  headlineAccent: string;
  subheadline: string;
  videoEmbedUrl: string | null;
  videoTitle: string;
  galleryImages: string[];
  trustHighlights: string[];
  featureSectionTitle: string;
  features: Array<{ title: string; desc: string }>;
  specs: Array<{ label: string; value: string }>;
  comparison: {
    title: string;
    subtitle: string;
    oldLabel: string;
    newLabel: string;
    oldPoints: string[];
    newPoints: string[];
  };
  faqs: Array<{ q: string; a: string }>;
  orderSectionTitle: string;
  orderSectionSubtitle: string;
  whatsappDigits: string;
}

export function resolveProductLandingViewModel(
  product: ProductRecord,
  lang: Language,
  defaultHotline = '01970447979'
): ResolvedProductLandingViewModel {
  const cfg = product.landingConfig || {};
  const isBn = lang === 'bn';
  const productType = getProductType(product);
  const title = isBn ? product.titleBn : product.titleEn;
  const subtitle = isBn ? product.subtitleBn : product.subtitleEn;
  const description = isBn ? product.descriptionBn : product.descriptionEn;
  const origin = isBn ? product.originBn : product.originEn;

  const eyebrow =
    (isBn ? cfg.eyebrowBn || cfg.eyebrowEn : cfg.eyebrowEn || cfg.eyebrowBn) ||
    (isBn
      ? `১০০% অরিজিনাল · ${product.categoryBn}`
      : `100% Authentic · ${product.categoryEn}`);

  const headline =
    (isBn ? cfg.headlineBn || cfg.headlineEn : cfg.headlineEn || cfg.headlineBn) || title;

  const headlineAccent =
    (isBn
      ? cfg.headlineAccentBn || cfg.headlineAccentEn
      : cfg.headlineAccentEn || cfg.headlineAccentBn) ||
    subtitle ||
    (isBn ? 'সরাসরি হোম ডেলিভারিতে সংগ্রহ করুন' : 'Delivered right to your doorstep');

  const subheadline =
    (isBn ? cfg.subheadlineBn || cfg.subheadlineEn : cfg.subheadlineEn || cfg.subheadlineBn) ||
    description ||
    subtitle;

  const videoEmbedUrl = extractSafeVideoEmbedUrl(cfg.videoUrl);
  const videoTitle =
    (isBn ? cfg.videoTitleBn || cfg.videoTitleEn : cfg.videoTitleEn || cfg.videoTitleBn) ||
    (isBn ? 'কীভাবে এটি কাজ করে দেখুন' : 'See how it works in real life');

  const galleryImages = Array.from(
    new Set(
      [...(product.imageUrl ? [product.imageUrl] : []), ...(cfg.galleryImages ?? [])].filter(
        Boolean
      )
    )
  );

  const rawWarranty = product.physicalMeta?.warrantyText?.trim() || '';
  const isGenericReturnWarranty = /^7-day happy return policy$/i.test(rawWarranty);
  const defaultTrust: string[] =
    productType === 'digital'
      ? isBn
        ? ['পেমেন্টের সাথে সাথেই ডাউনলোড', 'ভেরিফায়েড লাইসেন্স ও ফাইল', 'যেকোনো সময় সাপোর্ট']
        : ['Instant Download on Payment', 'Verified Editable Files', 'Dedicated Customer Support']
      : isBn
        ? [
            rawWarranty && !isGenericReturnWarranty
              ? rawWarranty
              : '১০০% অরিজিনাল কোয়ালিটি গ্যারান্টি',
            'পার্সেল দেখে পেমেন্টের সুযোগ (COD)',
            `${product.physicalMeta?.returnPolicyDays ?? 3} দিনের সহজ রিটার্ন পলিসি`,
          ]
        : [
            rawWarranty && !isGenericReturnWarranty
              ? rawWarranty
              : '100% Verified Original Quality',
            'Inspect Before Payment (COD)',
            `${product.physicalMeta?.returnPolicyDays ?? 3}-Day Easy Return Policy`,
          ];

  const trustHighlights =
    cfg.trustHighlights && cfg.trustHighlights.length > 0
      ? cfg.trustHighlights.map((item) => (isBn ? item.labelBn : item.labelEn))
      : defaultTrust;

  const featureSectionTitle =
    (isBn
      ? cfg.featureSectionTitleBn || cfg.featureSectionTitleEn
      : cfg.featureSectionTitleEn || cfg.featureSectionTitleBn) ||
    (isBn ? 'কেন এই পণ্যটি আপনার সেরা পছন্দ?' : 'Why customers choose this product');

  const features =
    cfg.features && cfg.features.length > 0
      ? cfg.features.map((f) => ({
          title: isBn ? f.titleBn : f.titleEn,
          desc: isBn ? f.descBn : f.descEn,
        }))
      : isBn
        ? [
            {
              title: 'যাচাইকৃত অরিজিনাল মান',
              desc: `${product.sellerName} থেকে সরাসরি মান যাচাই করে প্যাকেজিং ও ডেলিভারি করা হয়।`,
            },
            {
              title: 'দৈনন্দিন ব্যবহারে নির্ভরযোগ্য',
              desc: subtitle || 'দীর্ঘস্থায়ী পারফরম্যান্স ও নিরাপদ ব্যবহারের জন্য বিশেষভাবে বাছাইকৃত।',
            },
            {
              title: 'সারাদেশে দ্রুত হোম ডেলিভারি',
              desc: 'ঢাকায় ২৪–৪৮ ঘণ্টা এবং বাংলাদেশের ৬৪ জেলায় বিশ্বস্ত কুরিয়ারে দ্রুত পৌঁছে যায়।',
            },
            {
              title: 'ঝুঁকিমুক্ত ক্যাশ অন ডেলিভারি',
              desc: 'অগ্রিম ঝামেলা ছাড়াই পণ্য হাতে পেয়ে যাচাই করে মূল্য পরিশোধের সুবিধা।',
            },
          ]
        : [
            {
              title: 'Verified Authentic Quality',
              desc: `Quality-checked and dispatched directly from ${product.sellerName}.`,
            },
            {
              title: 'Built for Everyday Reliability',
              desc: subtitle || 'Carefully selected for dependable long-term use.',
            },
            {
              title: 'Fast Nationwide Delivery',
              desc: '24–48h inside Dhaka Metro and fast courier delivery across all 64 districts.',
            },
            {
              title: 'Risk-Free Cash on Delivery',
              desc: 'Pay only after receiving and checking your parcel at your doorstep.',
            },
          ];

  const defaultSpecs: Array<{ label: string; value: string }> = [
    { label: isBn ? 'পণ্য / মডেল' : 'Product / Model', value: title },
    { label: isBn ? 'ক্যাটাগরি' : 'Category', value: isBn ? product.categoryBn : product.categoryEn },
    { label: isBn ? 'বিক্রেতা' : 'Verified Seller', value: product.sellerName },
    { label: isBn ? 'উৎস / উৎপত্তি' : 'Origin', value: origin || 'Bangladesh' },
    ...(product.physicalMeta?.weightLabel
      ? [{ label: isBn ? 'ওজন / সাইজ' : 'Weight / Size', value: product.physicalMeta.weightLabel }]
      : []),
    ...(product.physicalMeta?.warrantyText
      ? [{ label: isBn ? 'ওয়ারেন্টি' : 'Warranty', value: product.physicalMeta.warrantyText }]
      : []),
    {
      label: isBn ? 'ডেলিভারি সুবিধা' : 'Delivery',
      value:
        productType === 'digital'
          ? isBn
            ? 'তাৎক্ষণিক ডিজিটাল ডাউনলোড'
            : 'Instant Digital Download'
          : isBn
            ? 'সারা বাংলাদেশে হোম ডেলিভারি (COD)'
            : 'Nationwide Home Delivery (COD)',
    },
  ];

  const specs =
    cfg.specs && cfg.specs.length > 0
      ? cfg.specs.map((s) => ({
          label: isBn ? s.labelBn : s.labelEn,
          value: isBn ? s.valueBn : s.valueEn,
        }))
      : defaultSpecs;

  const comp = cfg.comparison;
  const comparison = {
    title:
      (isBn ? comp?.titleBn || comp?.titleEn : comp?.titleEn || comp?.titleBn) ||
      (isBn ? 'সাধারণ পণ্যের চেয়ে কেন এটি আলাদা?' : 'Why this beats ordinary alternatives'),
    subtitle:
      (isBn ? comp?.subtitleBn || comp?.subtitleEn : comp?.subtitleEn || comp?.subtitleBn) ||
      (isBn
        ? 'নকল বা নিম্নমানের বিকল্প বাদ দিয়ে যাচাইকৃত অরিজিনাল পণ্যে নিশ্চিন্ত থাকুন।'
        : 'Skip unreliable imitations and choose verified quality with clear support.'),
    oldLabel:
      (isBn ? comp?.oldLabelBn || comp?.oldLabelEn : comp?.oldLabelEn || comp?.oldLabelBn) ||
      (isBn ? 'সাধারণ নিম্নমানের বিকল্প' : 'Ordinary Unverified Alternatives'),
    newLabel:
      (isBn ? comp?.newLabelBn || comp?.newLabelEn : comp?.newLabelEn || comp?.newLabelBn) ||
      (isBn ? `বাহারীমার্ট ${title.slice(0, 32)}` : `BahariMart Verified Edition`),
    oldPoints:
      (isBn ? comp?.oldPointsBn : comp?.oldPointsEn)?.filter(Boolean) ||
      (isBn
        ? [
            'মান বা অরিজিনালিটির কোনো নিশ্চয়তা থাকে না',
            'ডেলিভারির পর পরিবর্তন বা রিটার্ন সুবিধা পাওয়া যায় না',
            'গোপন চার্জ বা অস্পষ্ট পণ্যের তথ্য',
          ]
        : [
            'No quality check or authenticity assurance',
            'No structured return window or after-sales support',
            'Unclear pricing or unexpected courier delays',
          ]),
    newPoints:
      (isBn ? comp?.newPointsBn : comp?.newPointsEn)?.filter(Boolean) ||
      (isBn
        ? [
            '১০০% মান যাচাইকৃত অরিজিনাল পণ্য ও সুরক্ষিত প্যাকেজিং',
            'পণ্য হাতে পেয়ে দেখে টাকা পরিশোধের সুবিধা (COD)',
            'স্টেডফাস্ট লাইভ ট্র্যাকিং ও সহজ রিটার্ন সাপোর্ট',
          ]
        : [
            '100% quality-checked authentic product in protective packaging',
            'Inspect at delivery with nationwide Cash on Delivery',
            'Live courier tracking and responsive local support',
          ]),
  };

  const faqs =
    cfg.faqs && cfg.faqs.length > 0
      ? cfg.faqs.map((item) => ({
          q: isBn ? item.qBn : item.qEn,
          a: isBn ? item.aBn : item.aEn,
        }))
      : isBn
        ? [
            {
              q: 'ডেলিভারি পেতে কত দিন সময় লাগবে?',
              a: 'ঢাকার ভেতরে সাধারণত ২৪–৪৮ ঘণ্টা এবং ঢাকার বাইরে সারা বাংলাদেশে ২–৪ কর্মদিবসের মধ্যে হোম ডেলিভারি পৌঁছে যায়।',
            },
            {
              q: 'অর্ডার করার জন্য কি অগ্রিম টাকা দিতে হবে?',
              a: 'না, ফিজিক্যাল পণ্যে সম্পূর্ণ ক্যাশ অন ডেলিভারি সুবিধা রয়েছে—পণ্য হাতে পেয়ে যাচাই করে টাকা পরিশোধ করতে পারবেন।',
            },
            {
              q: 'পণ্য ত্রুটিপূর্ণ হলে কি রিটার্ন করা যাবে?',
              a: 'হ্যাঁ, ডেলিভারির সময় অথবা ৩ দিনের মধ্যে কোনো ত্রুটি থাকলে সহজেই পরিবর্তন বা রিটার্ন করতে পারবেন।',
            },
          ]
        : [
            {
              q: 'How fast is delivery across Bangladesh?',
              a: 'Inside Dhaka Metro typically takes 24–48 hours, and nationwide district delivery takes 2–4 working days.',
            },
            {
              q: 'Do I need to pay in advance?',
              a: 'No advance payment is required for Cash on Delivery orders—you can inspect and pay upon delivery.',
            },
            {
              q: 'What if the product arrives damaged?',
              a: 'You are covered by our 3-day replacement and return policy if anything arrives defective.',
            },
          ];

  const orderSectionTitle =
    (isBn
      ? cfg.orderSectionTitleBn || cfg.orderSectionTitleEn
      : cfg.orderSectionTitleEn || cfg.orderSectionTitleBn) ||
    (isBn ? 'আপনার প্রয়োজনীয় অপশন বেছে অর্ডার করুন' : 'Select your option & confirm your order');

  const orderSectionSubtitle =
    (isBn
      ? cfg.orderSectionSubtitleBn || cfg.orderSectionSubtitleEn
      : cfg.orderSectionSubtitleEn || cfg.orderSectionSubtitleBn) ||
    (productType === 'digital'
      ? isBn
        ? 'নিরাপদ পেমেন্টের সাথে সাথেই ইনস্ট্যান্ট ডাউনলোড লিংক পাবেন'
        : 'Receive your instant download link immediately after checkout'
      : isBn
        ? '১০০% ক্যাশ অন ডেলিভারি — পণ্য হাতে পেয়ে টাকা পরিশোধ করুন'
        : '100% Cash on Delivery — Pay only when your parcel arrives');

  const rawPhone = (cfg.whatsappNumber || defaultHotline || '01970447979').replace(/\D/g, '');
  const whatsappDigits = rawPhone.startsWith('880')
    ? rawPhone
    : rawPhone.startsWith('0')
      ? `88${rawPhone}`
      : `880${rawPhone}`;

  return {
    eyebrow,
    headline,
    headlineAccent,
    subheadline,
    videoEmbedUrl,
    videoTitle,
    galleryImages,
    trustHighlights,
    featureSectionTitle,
    features,
    specs,
    comparison,
    faqs,
    orderSectionTitle,
    orderSectionSubtitle,
    whatsappDigits,
  };
}

/** Editor serialization helpers for concise multi-line inputs in Admin & Seller modals */
export function parseSpecsLines(text: string): ProductLandingSpecItem[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const idx = line.indexOf(':');
      if (idx === -1) return null;
      const label = line.slice(0, idx).trim();
      const value = line.slice(idx + 1).trim();
      if (!label || !value) return null;
      return { labelBn: label, labelEn: label, valueBn: value, valueEn: value };
    })
    .filter((x): x is ProductLandingSpecItem => Boolean(x));
}

export function formatSpecsLines(specs?: ProductLandingSpecItem[]): string {
  if (!specs || specs.length === 0) return '';
  return specs.map((s) => `${s.labelBn || s.labelEn}: ${s.valueBn || s.valueEn}`).join('\n');
}

export function parseFeatureLines(text: string): ProductLandingFeatureItem[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [titlePart, ...descParts] = line.split('|');
      const title = (titlePart || '').trim();
      const desc = descParts.join('|').trim();
      if (!title) return null;
      return { titleBn: title, titleEn: title, descBn: desc, descEn: desc };
    })
    .filter((x): x is ProductLandingFeatureItem => Boolean(x));
}

export function formatFeatureLines(features?: ProductLandingFeatureItem[]): string {
  if (!features || features.length === 0) return '';
  return features
    .map((f) => `${f.titleBn || f.titleEn}${f.descBn || f.descEn ? ` | ${f.descBn || f.descEn}` : ''}`)
    .join('\n');
}

export function parseFaqLines(text: string): ProductLandingFaqItem[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [qPart, ...aParts] = line.split('|');
      const q = (qPart || '').trim();
      const a = aParts.join('|').trim();
      if (!q || !a) return null;
      return { qBn: q, qEn: q, aBn: a, aEn: a };
    })
    .filter((x): x is ProductLandingFaqItem => Boolean(x));
}

export function formatFaqLines(faqs?: ProductLandingFaqItem[]): string {
  if (!faqs || faqs.length === 0) return '';
  return faqs.map((f) => `${f.qBn || f.qEn} | ${f.aBn || f.aEn}`).join('\n');
}
