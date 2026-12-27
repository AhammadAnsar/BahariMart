export type StudioTemplateId = 'editorial' | 'superstore' | 'minimal-books';

export interface StudioColors {
  primary: string;
  accent: string;
  background: string;
  surface: string;
  ink: string;
  border: string;
}

export interface StudioTypography {
  headingFont: 'editorial-serif' | 'noto-serif-bengali' | 'dm-sans';
  bodyFont: 'noto-serif-bengali' | 'dm-sans';
  scale: 'standard' | 'large';
}

export interface StudioHeaderSettings {
  sticky: boolean;
  showSearch: boolean;
  showLanguageToggle: boolean;
  showTrackLink: boolean;
  showSellerLink: boolean;
  promoTextBn: string;
  promoTextEn: string;
}

export interface StudioFooterSettings {
  brandBlurbBn: string;
  brandBlurbEn: string;
  copyrightText: string;
  showNewsletter: boolean;
  newsletterTitleBn: string;
  newsletterTitleEn: string;
  supportPhone: string;
  supportEmail: string;
}

export interface StudioMenuItem {
  id: string;
  location: 'header' | 'sticky' | 'mobile' | 'footer';
  labelBn: string;
  labelEn: string;
  targetPath: string;
  visible: boolean;
  order: number;
}

export type StudioSectionType =
  | 'hero'
  | 'story-strip'
  | 'spotlight-shelf'
  | 'books-shelf'
  | 'digital-shelf'
  | 'topics-grid'
  | 'newsletter-banner'
  | 'reusable-block';

export interface StudioSection {
  id: string;
  type: StudioSectionType;
  titleBn: string;
  titleEn: string;
  subtitleBn: string;
  subtitleEn: string;
  ctaLabelBn: string;
  ctaLabelEn: string;
  visible: boolean;
  order: number;
  blockId?: string;
}

export interface ReusableBlockRecord {
  id: string;
  name: string;
  slug: string;
  headingBn: string;
  headingEn: string;
  bodyBn: string;
  bodyEn: string;
  ctaLabel: string;
  ctaHref: string;
  tone: 'light' | 'warm' | 'dark';
  updatedAt: string;
}

export interface StudioWidgetRecord {
  id: string;
  area: 'sidebar' | 'footer-col-1' | 'footer-col-2' | 'checkout-trust';
  titleBn: string;
  titleEn: string;
  contentBn: string;
  contentEn: string;
  visible: boolean;
}

export interface StudioOverlayRecord {
  id: string;
  kind: 'announcement-bar' | 'modal-popup' | 'floating-badge';
  titleBn: string;
  titleEn: string;
  bodyBn: string;
  bodyEn: string;
  ctaLabel: string;
  ctaHref: string;
  active: boolean;
  showOnMobile: boolean;
}

export interface StudioConfig {
  templateId: StudioTemplateId;
  radiusStyle: 'sharp' | 'rounded' | 'soft';
  containerMaxWidth: '1240px' | '1320px' | '1440px';
  cardDensity: 'balanced' | 'compact';
  colors: StudioColors;
  typography: StudioTypography;
  header: StudioHeaderSettings;
  footer: StudioFooterSettings;
  menus: StudioMenuItem[];
  sections: StudioSection[];
  reusableBlocks: ReusableBlockRecord[];
  widgets: StudioWidgetRecord[];
  overlays: StudioOverlayRecord[];
}

export interface StudioVersionSnapshot {
  id: string;
  label: string;
  savedAt: string;
  savedBy: string;
  config: StudioConfig;
}

export interface StudioState {
  draft: StudioConfig;
  published: StudioConfig;
  versions: StudioVersionSnapshot[];
}

export const STUDIO_TEMPLATE_PRESETS: Record<
  StudioTemplateId,
  { name: string; description: string; colors: StudioColors; radiusStyle: StudioConfig['radiusStyle'] }
> = {
  editorial: {
    name: 'Bahari Warm Editorial',
    description: 'Sunlit off-white canvas with cobalt ink and deep emerald commerce accents.',
    colors: {
      primary: '#1E3A5F',
      accent: '#0F766E',
      background: '#FAFAF8',
      surface: '#FFFFFF',
      ink: '#171717',
      border: '#E5E7EB',
    },
    radiusStyle: 'rounded',
  },
  superstore: {
    name: 'Dhaka Modern Superstore',
    description: 'High-clarity cobalt retail surface built for dense multi-vendor catalogs.',
    colors: {
      primary: '#2563EB',
      accent: '#059669',
      background: '#F8FAFC',
      surface: '#FFFFFF',
      ink: '#0F172A',
      border: '#E2E8F0',
    },
    radiusStyle: 'rounded',
  },
  'minimal-books': {
    name: 'Banglabazar Press Minimal',
    description: 'Clean paper-toned typography layout tailored for books and digital documents.',
    colors: {
      primary: '#0F172A',
      accent: '#B45309',
      background: '#FCFBF7',
      surface: '#FFFFFF',
      ink: '#1C1917',
      border: '#E7E5E4',
    },
    radiusStyle: 'sharp',
  },
};

export function createDefaultStudioConfig(nowIso = new Date().toISOString()): StudioConfig {
  return {
    templateId: 'editorial',
    radiusStyle: 'rounded',
    containerMaxWidth: '1320px',
    cardDensity: 'balanced',
    colors: { ...STUDIO_TEMPLATE_PRESETS.editorial.colors },
    typography: {
      headingFont: 'editorial-serif',
      bodyFont: 'noto-serif-bengali',
      scale: 'standard',
    },
    header: {
      sticky: true,
      showSearch: true,
      showLanguageToggle: true,
      showTrackLink: true,
      showSellerLink: true,
      promoTextBn: '৬৪ জেলায় হোম ডেলিভারি · ৳১,৫০০+ অর্ডারে ফ্রি ডেলিভারি (BAHARI100)',
      promoTextEn: '64-District Home Delivery · Free Delivery over ৳1,500 · Use BAHARI100',
    },
    footer: {
      brandBlurbBn:
        'বাংলাদেশের বিশ্বস্ত মাল্টি-ভেন্ডর সুপারস্টোর — ধ্রুপদী বই, ডিজিটাল ডকুমেন্টস ও খাঁটি দেশীয় পণ্য সরাসরি যাচাইকৃত উৎপাদক থেকে।',
      brandBlurbEn:
        'Trusted multi-vendor superstore across 64 districts — classic Bengali books, verified digital documents, and pure pantry essentials.',
      copyrightText: '© 2026 BahariMart Commerce Bangladesh. All rights reserved.',
      showNewsletter: true,
      newsletterTitleBn: 'নতুন বই, অফার ও মৌসুমী পণ্যের আপডেট পান',
      newsletterTitleEn: 'Get new editions, seasonal harvests & promo codes',
      supportPhone: '01970447979',
      supportEmail: 'baharimart.sales@gmail.com',
    },
    menus: [
      {
        id: 'menu-books',
        location: 'header',
        labelBn: 'বই ও ই-বুক',
        labelEn: 'Books',
        targetPath: '/books',
        visible: true,
        order: 1,
      },
      {
        id: 'menu-digital',
        location: 'header',
        labelBn: 'ডিজিটাল ফরম',
        labelEn: 'Digital Kits',
        targetPath: '/digital',
        visible: true,
        order: 2,
      },
      {
        id: 'menu-physical',
        location: 'header',
        labelBn: 'সুপারস্টোর পণ্য',
        labelEn: 'Superstore',
        targetPath: '/physical',
        visible: true,
        order: 3,
      },
      {
        id: 'menu-offers',
        location: 'header',
        labelBn: 'অফার',
        labelEn: 'Offers',
        targetPath: '/offers',
        visible: true,
        order: 4,
      },
      {
        id: 'menu-blog',
        location: 'header',
        labelBn: 'ব্লগ',
        labelEn: 'Blog',
        targetPath: '/blog',
        visible: true,
        order: 5,
      },
    ],
    sections: [
      {
        id: 'sec-hero',
        type: 'hero',
        titleBn: 'খাঁটি দেশীয় অর্গানিক খাদ্য, ধ্রুপদী বই ও তাৎক্ষণিক ডিজিটাল ফাইল',
        titleEn: 'Authentic Bangladeshi Pantry, Classic Books & Instant Digital Kits',
        subtitleBn: 'যাচাইকৃত উৎপাদক ও প্রকাশনী থেকে সরাসরি আপনার ঠিকানায়।',
        subtitleEn: 'Direct from verified producers and publishers with nationwide courier tracking.',
        ctaLabelBn: 'সব পণ্য দেখুন',
        ctaLabelEn: 'Browse Catalog',
        visible: true,
        order: 1,
      },
      {
        id: 'sec-spotlight',
        type: 'spotlight-shelf',
        titleBn: 'বাছাইকৃত সুপারস্টোর সংগ্রহ',
        titleEn: 'Curated Superstore Spotlight',
        subtitleBn: 'প্রতিদিন সর্বাধিক চাহিদাসম্পন্ন ও যাচাইকৃত পণ্য।',
        subtitleEn: 'Highest-demand physical pantry, appliances, and gift essentials.',
        ctaLabelBn: 'সব দেখুন',
        ctaLabelEn: 'View All',
        visible: true,
        order: 2,
      },
      {
        id: 'sec-books',
        type: 'books-shelf',
        titleBn: 'বই ও ই-বুক তাক',
        titleEn: 'Books & E-Book Editions',
        subtitleBn: 'হার্ডকভার সংস্করণ ও তাৎক্ষণিক ডিজিটাল রিডার প্যাক।',
        subtitleEn: 'Cloth-bound editions and instant e-book companions.',
        ctaLabelBn: 'বইয়ের দোকানে যান',
        ctaLabelEn: 'Explore Books',
        visible: true,
        order: 3,
      },
      {
        id: 'sec-digital',
        type: 'digital-shelf',
        titleBn: 'ডিজিটাল ফরম ও প্রোডাক্টিভিটি কিট',
        titleEn: 'Editable Forms & Digital Kits',
        subtitleBn: 'পেমেন্টের সাথে সাথেই ডাউনলোড লিংক ও লাইসেন্স কী আনলক হয়।',
        subtitleEn: 'Instant download unlock with verified license keys upon payment.',
        ctaLabelBn: 'ডিজিটাল স্টোর',
        ctaLabelEn: 'Browse Digital',
        visible: true,
        order: 4,
      },
      {
        id: 'sec-topics',
        type: 'topics-grid',
        titleBn: 'বিষয়ভিত্তিক কালেকশন',
        titleEn: 'Shop by Curated Topic',
        subtitleBn: 'সুন্দরবন মধু থেকে মাউশি এমপিও ফরম — এক ক্লিকে খুঁজে নিন।',
        subtitleEn: 'From Sundarbans honey to institutional forms in one tap.',
        ctaLabelBn: 'কালেকশন দেখুন',
        ctaLabelEn: 'Open Topic',
        visible: true,
        order: 5,
      },
    ],
    reusableBlocks: [
      {
        id: 'blk-guarantee',
        name: 'BahariMart Authenticity Promise',
        slug: 'authenticity-promise',
        headingBn: '১০০% যাচাইকৃত পণ্য ও ৭ দিনের সহজ রিটার্ন সুবিধা',
        headingEn: '100% Verified Producers & 7-Day Hassle-Free Replacement',
        bodyBn: 'প্রতিটি অর্ডার ভেন্ডর অনুযায়ী আলাদা ট্র্যাকিং কোডে পাঠানো হয়।',
        bodyEn: 'Every sub-order ships with a dedicated SteadFast or BD courier consignment ID.',
        ctaLabel: 'Track Order',
        ctaHref: '/track-order',
        tone: 'warm',
        updatedAt: nowIso,
      },
    ],
    widgets: [
      {
        id: 'wid-checkout-trust',
        area: 'checkout-trust',
        titleBn: 'নিরাপদ পেমেন্ট ও ডেলিভারি',
        titleEn: 'Protected Checkout',
        contentBn: 'বিকাশ, নগদ, কার্ড ও ক্যাশ অন ডেলিভারি সুবিধা।',
        contentEn: 'Supports bKash, Nagad, SSLCommerz cards, and nationwide COD.',
        visible: true,
      },
    ],
    overlays: [
      {
        id: 'ov-topbar',
        kind: 'announcement-bar',
        titleBn: 'বিশেষ অফার',
        titleEn: 'Seasonal Promo',
        bodyBn: '৳১,০০০+ অর্ডারে BAHARI100 কোডে ৳১০০ ছাড়!',
        bodyEn: 'Save ৳100 on orders over ৳1,000 with promo code BAHARI100',
        ctaLabel: 'View Offers',
        ctaHref: '/offers',
        active: true,
        showOnMobile: true,
      },
    ],
  };
}

export function createDefaultStudioState(nowIso = new Date().toISOString()): StudioState {
  const base = createDefaultStudioConfig(nowIso);
  return {
    draft: structuredClone(base),
    published: structuredClone(base),
    versions: [
      {
        id: 'studio-ver-initial',
        label: 'Initial Published Baseline',
        savedAt: nowIso,
        savedBy: 'System',
        config: structuredClone(base),
      },
    ],
  };
}

const SAFE_HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export function sanitizeStudioConfig(input: Partial<StudioConfig>, fallback: StudioConfig): StudioConfig {
  const next: StudioConfig = {
    templateId:
      input.templateId && input.templateId in STUDIO_TEMPLATE_PRESETS
        ? input.templateId
        : fallback.templateId,
    radiusStyle:
      input.radiusStyle === 'sharp' || input.radiusStyle === 'rounded' || input.radiusStyle === 'soft'
        ? input.radiusStyle
        : fallback.radiusStyle,
    containerMaxWidth:
      input.containerMaxWidth === '1240px' ||
      input.containerMaxWidth === '1320px' ||
      input.containerMaxWidth === '1440px'
        ? input.containerMaxWidth
        : fallback.containerMaxWidth,
    cardDensity:
      input.cardDensity === 'balanced' || input.cardDensity === 'compact'
        ? input.cardDensity
        : fallback.cardDensity,
    colors: {
      primary: SAFE_HEX_COLOR.test(input.colors?.primary || '')
        ? input.colors!.primary
        : fallback.colors.primary,
      accent: SAFE_HEX_COLOR.test(input.colors?.accent || '')
        ? input.colors!.accent
        : fallback.colors.accent,
      background: SAFE_HEX_COLOR.test(input.colors?.background || '')
        ? input.colors!.background
        : fallback.colors.background,
      surface: SAFE_HEX_COLOR.test(input.colors?.surface || '')
        ? input.colors!.surface
        : fallback.colors.surface,
      ink: SAFE_HEX_COLOR.test(input.colors?.ink || '') ? input.colors!.ink : fallback.colors.ink,
      border: SAFE_HEX_COLOR.test(input.colors?.border || '')
        ? input.colors!.border
        : fallback.colors.border,
    },
    typography: {
      headingFont: (() => {
        const raw: string | undefined = input.typography?.headingFont;
        if (raw === 'editorial-serif' || raw === 'noto-serif-bengali' || raw === 'dm-sans') {
          return raw;
        }
        if (raw === 'hind-siliguri') return 'noto-serif-bengali';
        if (raw === 'inter') return 'dm-sans';
        return fallback.typography.headingFont;
      })(),
      bodyFont: (() => {
        const raw: string | undefined = input.typography?.bodyFont;
        if (raw === 'noto-serif-bengali' || raw === 'dm-sans') {
          return raw;
        }
        if (raw === 'hind-siliguri') return 'noto-serif-bengali';
        if (raw === 'inter') return 'dm-sans';
        return fallback.typography.bodyFont;
      })(),
      scale:
        input.typography?.scale === 'standard' || input.typography?.scale === 'large'
          ? input.typography.scale
          : fallback.typography.scale,
    },
    header: {
      sticky: typeof input.header?.sticky === 'boolean' ? input.header.sticky : fallback.header.sticky,
      showSearch:
        typeof input.header?.showSearch === 'boolean'
          ? input.header.showSearch
          : fallback.header.showSearch,
      showLanguageToggle:
        typeof input.header?.showLanguageToggle === 'boolean'
          ? input.header.showLanguageToggle
          : fallback.header.showLanguageToggle,
      showTrackLink:
        typeof input.header?.showTrackLink === 'boolean'
          ? input.header.showTrackLink
          : fallback.header.showTrackLink,
      showSellerLink:
        typeof input.header?.showSellerLink === 'boolean'
          ? input.header.showSellerLink
          : fallback.header.showSellerLink,
      promoTextBn: (input.header?.promoTextBn ?? fallback.header.promoTextBn).slice(0, 200),
      promoTextEn: (input.header?.promoTextEn ?? fallback.header.promoTextEn).slice(0, 200),
    },
    footer: {
      brandBlurbBn: (input.footer?.brandBlurbBn ?? fallback.footer.brandBlurbBn).slice(0, 400),
      brandBlurbEn: (input.footer?.brandBlurbEn ?? fallback.footer.brandBlurbEn).slice(0, 400),
      copyrightText: (input.footer?.copyrightText ?? fallback.footer.copyrightText).slice(0, 180),
      showNewsletter:
        typeof input.footer?.showNewsletter === 'boolean'
          ? input.footer.showNewsletter
          : fallback.footer.showNewsletter,
      newsletterTitleBn: (
        input.footer?.newsletterTitleBn ?? fallback.footer.newsletterTitleBn
      ).slice(0, 160),
      newsletterTitleEn: (
        input.footer?.newsletterTitleEn ?? fallback.footer.newsletterTitleEn
      ).slice(0, 160),
      supportPhone: (input.footer?.supportPhone ?? fallback.footer.supportPhone).slice(0, 40),
      supportEmail: (input.footer?.supportEmail ?? fallback.footer.supportEmail).slice(0, 120),
    },
    menus: Array.isArray(input.menus) ? input.menus.slice(0, 30) : fallback.menus,
    sections: Array.isArray(input.sections)
      ? [...input.sections].sort((a, b) => a.order - b.order).slice(0, 20)
      : fallback.sections,
    reusableBlocks: Array.isArray(input.reusableBlocks)
      ? input.reusableBlocks.slice(0, 30)
      : fallback.reusableBlocks,
    widgets: Array.isArray(input.widgets) ? input.widgets.slice(0, 30) : fallback.widgets,
    overlays: Array.isArray(input.overlays) ? input.overlays.slice(0, 15) : fallback.overlays,
  };
  return next;
}

export function publishStudioDraft(
  state: StudioState,
  actorName: string,
  label = 'Published Studio Update',
  nowIso = new Date().toISOString()
): StudioState {
  const snapshot: StudioVersionSnapshot = {
    id: `studio-ver-${Date.now().toString(36)}`,
    label: label.trim() || 'Published Studio Update',
    savedAt: nowIso,
    savedBy: actorName || 'Admin',
    config: structuredClone(state.draft),
  };
  return {
    draft: structuredClone(state.draft),
    published: structuredClone(state.draft),
    versions: [snapshot, ...state.versions].slice(0, 15),
  };
}

export function restoreStudioVersion(state: StudioState, versionId: string): StudioState | null {
  const found = state.versions.find((v) => v.id === versionId);
  if (!found) return null;
  return {
    ...state,
    draft: structuredClone(found.config),
  };
}
