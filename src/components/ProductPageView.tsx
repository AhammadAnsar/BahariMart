import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Download,
  FileText,
  Heart,
  HelpCircle,
  MapPin,
  MessageCircle,
  MessageSquare,
  Package,
  Phone,
  RotateCcw,
  Ruler,
  Share2,
  ShieldCheck,
  ShoppingBag,
  Star,
  Store,
  Tag,
  Truck,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  calculateDeliveryFee,
  getProductType,
  getVariantFormatKind,
  getVariantFulfillmentMode,
  isVariantUnlimitedStock,
  type BangladeshDivision,
  type Language,
  type ProductRecord,
} from '../shared/commerce';
import type { OfferRecord } from '../shared/cms';
import { resolveShippingZoneFee } from '../shared/financeAndAccess';
import type { OrderRecord, SizeGuideRecord, SubOrderRecord } from '../types/commerce';
import { api, type PublicStudioPayload } from '../lib/api';
import { slugifyTag, type AppRoute } from '../shared/router';
import {
  formatCurrencyBdt,
  formatDateLocalized,
  formatNumber,
  formatPercent,
  localizeDigits,
  localizeFileFormat,
  localizeFileSizeMb,
  localizeLocationText,
  localizeSellerName,
} from '../shared/localeFormat';
import { buildStructuredSpecs } from '../shared/categorySchemas';
import { recordRecentlyViewedId } from '../shared/recentlyViewed';
import { AppLink } from './AppLink';
import { CommerceCtaButton } from './CommerceCtaButton';
import { useDeliveryLocation } from './DeliveryLocationContext';
import { LookInsideReaderModal } from './LookInsideReaderModal';
import { MobileProductTile } from './MobileProductTile';
import { ProductCard } from './ProductCard';
import { ProductLandingView } from './ProductLandingView';
import { ProductPlateVisual } from './ProductPlateVisual';
import { StorefrontSubnav, type CategorySummary } from './StorefrontSubnav';
import { useWishlist } from './WishlistContext';

const DIVISIONS: BangladeshDivision[] = [
  'Dhaka Metro',
  'Dhaka Sub-Urban',
  'Chattogram',
  'Sylhet',
  'Rajshahi',
  'Khulna',
  'Barishal',
  'Rangpur',
  'Mymensingh',
];

interface PublicSellerItem {
  id: string;
  slug: string;
  storeName: string;
  storeNameBn: string;
  city: string;
  verified: boolean;
}

interface ProductPageViewProps {
  slug: string;
  lang: Language;
  onToggleLang: (lang: Language) => void;
  allProducts: ProductRecord[];
  categories: CategorySummary[];
  sellers: PublicSellerItem[];
  offers?: OfferRecord[];
  loading: boolean;
  recentlyAddedKey: string | null;
  cartCount?: number;
  onOpenCart?: () => void;
  onNavigate: (route: AppRoute) => void;
  onAddToCart: (product: ProductRecord, variantId: string, quantity: number) => void;
  onBuyNow: (product: ProductRecord, variantId: string, quantity: number) => void;
  onOrderSuccess?: (order: OrderRecord, subOrders: SubOrderRecord[]) => void;
  publicStudio?: PublicStudioPayload | null;
}

type DetailTab = 'specification' | 'summary' | 'reviews' | 'qa';

interface BuyerReview {
  id: string;
  author: string;
  rating: number;
  dateLabel: string;
  verified: boolean;
  comment: string;
  adminReply?: string;
}

interface BuyerQuestion {
  id: string;
  author: string;
  question: string;
  answer: string;
  dateLabel: string;
}

export function ProductPageView({
  slug,
  lang,
  onToggleLang,
  allProducts,
  categories,
  sellers,
  offers = [],
  loading,
  recentlyAddedKey,
  cartCount = 0,
  onOpenCart,
  onNavigate,
  onAddToCart,
  onBuyNow,
  onOrderSuccess,
  publicStudio,
}: ProductPageViewProps) {
  const { isWishlisted, toggleWishlist } = useWishlist();
  const deliveryLocation = useDeliveryLocation();
  const product = useMemo(
    () => allProducts.find((p) => p.slug === slug || p.id === slug) || null,
    [allProducts, slug]
  );

  const [selectedVariantId, setSelectedVariantId] = useState<string>('');
  const [quantity, setQuantity] = useState(1);
  const [activeThumbIdx, setActiveThumbIdx] = useState(0);
  const selectedDivision = deliveryLocation.division;
  const setSelectedDivision = deliveryLocation.setDivision;
  const [activeTab, setActiveTab] = useState<DetailTab>('specification');
  const [pimDetail, setPimDetail] = useState<Awaited<ReturnType<typeof api.getProductPim>> | null>(
    null
  );
  const wishlisted = product ? isWishlisted(product.id) : false;
  const [copiedLink, setCopiedLink] = useState(false);
  const [lookInsideOpen, setLookInsideOpen] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [sizeGuide, setSizeGuide] = useState<SizeGuideRecord | null>(null);
  const [sizeGuideOpen, setSizeGuideOpen] = useState(false);

  const [reviews, setReviews] = useState<BuyerReview[]>([]);
  const [reviewFormOpen, setReviewFormOpen] = useState(false);
  const [reviewAuthor, setReviewAuthor] = useState('');
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewText, setReviewText] = useState('');
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewNotice, setReviewNotice] = useState<string | null>(null);

  const [questions, setQuestions] = useState<BuyerQuestion[]>([]);
  const [questionAuthor, setQuestionAuthor] = useState('');
  const [questionText, setQuestionText] = useState('');
  const [questionSubmitting, setQuestionSubmitting] = useState(false);
  const [questionNotice, setQuestionNotice] = useState<string | null>(null);
  const [bundleOffers, setBundleOffers] = useState<import('../shared/fraudRisk').BundleOfferRecord[]>([]);

  useEffect(() => {
    if (!zoomOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoomOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [zoomOpen]);

  useEffect(() => {
    if (product?.variants[0]) {
      recordRecentlyViewedId(product.id);
      setSelectedVariantId(product.variants[0].id);
      setQuantity(1);
      setActiveThumbIdx(0);
      setActiveTab('specification');
      setReviews([]);
      setSizeGuide(null);
      setSizeGuideOpen(false);
      setReviewNotice(null);
      setQuestions([]);
      setQuestionNotice(null);
      setReviewFormOpen(false);
      setLookInsideOpen(false);
      setZoomOpen(false);
    }
  }, [product?.id]);

  useEffect(() => {
    if (!product?.id) return;
    let cancelled = false;
    api
      .getProductReviews(product.id)
      .then((res) => {
        if (cancelled) return;
        setReviews(
          res.reviews.map((r) => ({
            id: r.id,
            author: r.authorName,
            rating: r.rating,
            dateLabel: r.createdAt,
            verified: r.verifiedPurchase,
            comment: r.comment,
            adminReply: r.adminReply || undefined,
          }))
        );
        setSizeGuide(res.sizeGuide ?? null);
      })
      .catch(() => {
        // Keep graceful empty state if offline
      });

    api
      .getPublicComments('product', product.id)
      .then((res) => {
        if (cancelled) return;
        setQuestions(
          res.comments.map((c) => ({
            id: c.id,
            author: c.authorName,
            question: c.content,
            answer: c.replyText || '',
            dateLabel: c.createdAt,
          }))
        );
      })
      .catch(() => {
        // Keep graceful empty state if offline
      });

    api
      .getPublicBundles()
      .then((res) => {
        if (!cancelled) setBundleOffers(res.bundles ?? []);
      })
      .catch(() => {
        // Optional bundle offers strip
      });

    api
      .getProductPim(product.slug)
      .then((res) => {
        if (!cancelled) setPimDetail(res);
      })
      .catch(() => {
        if (!cancelled) setPimDetail(null);
      });

    return () => {
      cancelled = true;
    };
  }, [product?.id, product?.slug]);

  const sellerById = useMemo(() => {
    const map = new Map<string, PublicSellerItem>();
    for (const s of sellers) map.set(s.id, s);
    return map;
  }, [sellers]);

  const sellerSlugById = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of sellers) map.set(s.id, s.slug);
    return map;
  }, [sellers]);

  const relatedProducts = useMemo(() => {
    if (!product) return [];
    const sameCat = allProducts.filter(
      (p) => p.id !== product.id && p.categorySlug === product.categorySlug
    );
    const fallback = allProducts.filter(
      (p) => p.id !== product.id && p.categorySlug !== product.categorySlug
    );
    return [...sameCat, ...fallback].slice(0, 4);
  }, [allProducts, product]);

  const uniqueTags = useMemo(() => {
    if (!product) return [];
    const seen = new Set<string>();
    const list: Array<{ slug: string; label: string }> = [];
    for (const kw of product.keywords) {
      const cleaned = kw.trim();
      const tagSlug = slugifyTag(cleaned);
      if (!tagSlug || seen.has(tagSlug)) continue;
      seen.add(tagSlug);
      list.push({ slug: tagSlug, label: cleaned });
    }
    return list;
  }, [product]);

  if (!product) {
    return (
      <main className="pb-16 bg-[#FAFAFA] min-h-[70vh]">
        <StorefrontSubnav
          lang={lang}
          onToggleLang={onToggleLang}
          categories={categories}
          onNavigate={onNavigate}
        />
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 pt-8">
          <div className="bg-white border border-zinc-200/80 rounded-2xl p-10 text-center space-y-3">
            <h1 className="font-editorial text-xl font-bold text-zinc-900">
              {loading
                ? lang === 'bn'
                  ? 'পণ্যের তথ্য লোড হচ্ছে...'
                  : 'Loading product details...'
                : lang === 'bn'
                  ? 'পণ্যটি খুঁজে পাওয়া যায়নি'
                  : 'Product Not Found'}
            </h1>
            {!loading && (
              <>
                <p className="text-sm text-zinc-500">
                  {lang === 'bn'
                    ? 'এই লিংকের পণ্যটি হয়তো সরানো হয়েছে অথবা ড্রাফট অবস্থায় রয়েছে।'
                    : 'This product URL may have moved or is currently unavailable.'}
                </p>
                <AppLink
                  to={{ kind: 'home' }}
                  onNavigate={onNavigate}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold rounded-lg transition-colors"
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{lang === 'bn' ? 'হোমপেইজে ফিরুন' : 'Back to Storefront'}</span>
                </AppLink>
              </>
            )}
          </div>
        </div>
      </main>
    );
  }

  if (product.pageLayout === 'landing') {
    return (
      <ProductLandingView
        product={product}
        lang={lang}
        reviews={reviews}
        onNavigate={onNavigate}
        onOrderSuccess={onOrderSuccess}
        publicStudio={publicStudio}
      />
    );
  }

  const productType = getProductType(product);
  const isBook = productType === 'book';
  const isDigitalProduct = productType === 'digital';
  const activeVariant =
    product.variants.find((v) => v.id === selectedVariantId) || product.variants[0];
  const activeFulfillmentMode = activeVariant
    ? getVariantFulfillmentMode(product, activeVariant)
    : 'physical';
  const isDigitalFulfillment = activeFulfillmentMode === 'digital';
  const isUnlimited = activeVariant ? isVariantUnlimitedStock(product, activeVariant) : false;
  const available = activeVariant ? activeVariant.stock - activeVariant.reservedStock : 0;
  const canPurchase = Boolean(activeVariant && (isUnlimited || available > 0));
  const ebookVariant = product.variants.find(
    (v) => getVariantFulfillmentMode(product, v) === 'digital'
  );
  const hasPreviewPages = Boolean(isBook && product.bookMeta?.previewPages?.length);

  const isAdded = recentlyAddedKey === `${product.id}:${activeVariant?.id}`;
  const sellerObj = sellerById.get(product.sellerId);
  const sellerSlug = sellerObj?.slug;
  const unitPrice = activeVariant?.priceBdt ?? 0;
  const compareAt = activeVariant?.compareAtBdt;
  const savingsBdt = compareAt && compareAt > unitPrice ? compareAt - unitPrice : 0;
  const discountPct =
    compareAt && compareAt > unitPrice
      ? Math.round(((compareAt - unitPrice) / compareAt) * 100)
      : null;

  const effectiveQty = isDigitalFulfillment ? 1 : quantity;
  const lineSubtotal = unitPrice * effectiveQty;
  const dynamicZoneQuote =
    !isDigitalFulfillment && publicStudio?.shippingZones && publicStudio.shippingZones.length > 0
      ? resolveShippingZoneFee(selectedDivision, lineSubtotal, publicStudio.shippingZones)
      : null;
  const deliveryQuote = isDigitalFulfillment
    ? { division: selectedDivision, feeBdt: 0, freeDeliveryApplied: true }
    : dynamicZoneQuote
      ? {
          division: selectedDivision,
          feeBdt: dynamicZoneQuote.feeBdt,
          freeDeliveryApplied: dynamicZoneQuote.freeDeliveryApplied,
        }
      : calculateDeliveryFee(selectedDivision, lineSubtotal);
  const transitWindow = dynamicZoneQuote?.estimatedDays
    ? dynamicZoneQuote.estimatedDays
    : selectedDivision === 'Dhaka Metro'
      ? lang === 'bn'
        ? '১–২ কার্যদিবস'
        : '1–2 business days'
      : selectedDivision === 'Dhaka Sub-Urban'
        ? lang === 'bn'
          ? '২–৩ কার্যদিবস'
          : '2–3 business days'
        : lang === 'bn'
          ? '৩–৫ কার্যদিবস'
          : '3–5 business days';

  const avgRating =
    reviews.length > 0
      ? (reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1)
      : null;

  const galleryViews = isBook
    ? [
        {
          id: 'main',
          label: lang === 'bn' ? 'প্রচ্ছদ' : 'Front Cover',
          caption: lang === 'bn' ? product.titleBn : product.titleEn,
          scaleClass: '',
        },
        {
          id: 'detail',
          label: lang === 'bn' ? 'বাঁধাই' : 'Binding',
          caption:
            product.bookMeta?.binding === 'hardcover'
              ? lang === 'bn'
                ? 'হার্ডকভার'
                : 'Hardcover'
              : lang === 'bn'
                ? 'পেপারব্যাক'
                : 'Paperback',
          scaleClass: 'scale-105',
        },
        {
          id: 'edition',
          label: lang === 'bn' ? 'সংস্করণ' : 'Edition',
          caption: product.bookMeta?.edition ?? 'Standard',
          scaleClass: 'scale-110',
        },
        {
          id: 'publisher',
          label: lang === 'bn' ? 'প্রকাশনী' : 'Publisher',
          caption:
            lang === 'bn'
              ? product.bookMeta?.publisherNameBn ?? product.originBn
              : product.bookMeta?.publisherName ?? product.originEn,
          scaleClass: '',
        },
      ]
    : isDigitalProduct
      ? [
          {
            id: 'main',
            label: lang === 'bn' ? 'প্রিভিউ' : 'Preview',
            caption: localizeFileFormat(product.digitalMeta?.fileFormat, lang),
            scaleClass: '',
          },
          {
            id: 'format',
            label: lang === 'bn' ? 'ফরম্যাট' : 'Format',
            caption: `${localizeFileFormat(product.digitalMeta?.fileFormat, lang)} · ${localizeFileSizeMb(product.digitalMeta?.fileSizeMb ?? 1.5, lang)}`,
            scaleClass: 'scale-105',
          },
          {
            id: 'license',
            label: lang === 'bn' ? 'লাইসেন্স' : 'License',
            caption: product.digitalMeta?.licenseType ?? 'Standard License',
            scaleClass: 'scale-105',
          },
          {
            id: 'delivery',
            label: lang === 'bn' ? 'ডাউনলোড' : 'Instant',
            caption: lang === 'bn' ? 'তাৎক্ষণিক ৳০ ডেলিভারি' : 'Instant ৳0 Delivery',
            scaleClass: '',
          },
        ]
      : [
          {
            id: 'main',
            label: lang === 'bn' ? 'মূল ছবি' : 'Main',
            caption: lang === 'bn' ? product.titleBn : product.titleEn,
            scaleClass: '',
          },
          {
            id: 'detail',
            label: lang === 'bn' ? 'ক্লোজ-আপ' : 'Detail',
            caption: lang === 'bn' ? product.subtitleBn : product.subtitleEn,
            scaleClass: 'scale-110',
          },
          {
            id: 'pack',
            label: lang === 'bn' ? 'প্যাকিং' : 'Pack',
            caption: activeVariant
              ? lang === 'bn'
                ? activeVariant.labelBn
                : activeVariant.labelEn
              : 'Standard Pack',
            scaleClass: 'scale-105',
          },
          {
            id: 'origin',
            label: lang === 'bn' ? 'উৎস' : 'Origin',
            caption: lang === 'bn' ? product.originBn : product.originEn,
            scaleClass: '',
          },
        ];

  const handleCopyShareUrl = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(window.location.href).catch(() => {});
    }
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 1800);
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!product) return;
    const author = reviewAuthor.trim();
    const comment = reviewText.trim();
    if (author.length < 2 || comment.length < 5) return;
    setReviewSubmitting(true);
    setReviewNotice(null);
    try {
      await api.submitProductReview(product.id, {
        authorName: author,
        rating: reviewRating,
        comment,
      });
      setReviewAuthor('');
      setReviewText('');
      setReviewRating(5);
      setReviewFormOpen(false);
      setReviewNotice(
        lang === 'bn'
          ? 'আপনার রিভিউ জমা হয়েছে — অ্যাডমিন অনুমোদনের পর এখানে প্রকাশিত হবে।'
          : 'Thank you! Your review has been submitted and will appear once approved by our team.'
      );
    } catch {
      setReviewNotice(
        lang === 'bn'
          ? 'রিভিউ জমা দেওয়া যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।'
          : 'Unable to submit review right now. Please try again.'
      );
    } finally {
      setReviewSubmitting(false);
    }
  };

  const handleQuestionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!product) return;
    const author = questionAuthor.trim();
    const question = questionText.trim();
    if (author.length < 2 || question.length < 5) return;
    setQuestionSubmitting(true);
    setQuestionNotice(null);
    try {
      const res = await api.submitPublicComment({
        targetType: 'product',
        targetId: product.id,
        authorName: author,
        content: question,
      });
      setQuestionAuthor('');
      setQuestionText('');
      if (res.comment.status === 'APPROVED') {
        setQuestions((prev) => [
          {
            id: res.comment.id,
            author: res.comment.authorName,
            question: res.comment.content,
            answer: res.comment.replyText || '',
            dateLabel: res.comment.createdAt,
          },
          ...prev,
        ]);
        setQuestionNotice(
          lang === 'bn'
            ? 'আপনার প্রশ্নটি প্রকাশিত হয়েছে। বিক্রেতা উত্তর দিলে এখানে দেখা যাবে।'
            : 'Your question has been posted. The seller reply will appear here once answered.'
        );
      } else {
        setQuestionNotice(
          lang === 'bn'
            ? 'আপনার প্রশ্নটি জমা হয়েছে — অনুমোদনের পর এখানে প্রকাশিত হবে।'
            : 'Your question has been submitted and will appear once approved by our team.'
        );
      }
    } catch {
      setQuestionNotice(
        lang === 'bn'
          ? 'প্রশ্ন জমা দেওয়া যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।'
          : 'Unable to submit your question right now. Please try again.'
      );
    } finally {
      setQuestionSubmitting(false);
    }
  };

  const jumpToTab = (target: DetailTab) => {
    setActiveTab(target);
    const el = document.getElementById('pdp-details-tabs');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const specRows = buildStructuredSpecs(product, activeVariant, lang, sellerObj?.storeNameBn);

  const liveOffer = offers.find(
    (o) =>
      o.active &&
      (o.appliesToProductType === 'all' || o.appliesToProductType === productType)
  );

  const tabDefs: Array<{ id: DetailTab; label: string }> = [
    { id: 'specification', label: lang === 'bn' ? 'স্পেসিফিকেশন' : 'Specification' },
    { id: 'summary', label: lang === 'bn' ? 'বিবরণ' : 'Description' },
    {
      id: 'reviews',
      label: `${lang === 'bn' ? 'রিভিউ' : 'Reviews'} (${formatNumber(reviews.length, lang)})`,
    },
    {
      id: 'qa',
      label: `${lang === 'bn' ? 'প্রশ্নোত্তর' : 'Q&A'} (${formatNumber(questions.length, lang)})`,
    },
  ];

  return (
    <main className="pb-24 md:pb-16 bg-[#FAFAF8] min-h-screen">

      {/* Compact In-Flow Mobile Sub-Bar (Back | Save + Share) beneath the main Mobile Header */}
      <div className="md:hidden px-4 pt-2.5 pb-1 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            if (window.history.length > 1) {
              window.history.back();
            } else {
              onNavigate({ kind: 'shop' });
            }
          }}
          className="inline-flex items-center gap-1 text-xs font-semibold text-[#52525B] hover:text-[#18181B] py-1 cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          <span>{lang === 'bn' ? 'পেছনে যান' : 'Back'}</span>
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => toggleWishlist(product.id)}
            aria-pressed={wishlisted}
            aria-label={wishlisted ? (lang === 'bn' ? 'পছন্দ থেকে সরান' : 'Remove from saved') : (lang === 'bn' ? 'পছন্দে রাখুন' : 'Save product')}
            className="w-8 h-8 rounded-full bg-white border border-[#E5E4DF] shadow-2xs inline-flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
          >
            <Heart
              className={`w-4 h-4 ${
                wishlisted ? 'text-[#B45309] fill-[#B45309]' : 'text-[#52525B]'
              }`}
              aria-hidden="true"
            />
          </button>

          <button
            type="button"
            onClick={handleCopyShareUrl}
            aria-label={copiedLink ? (lang === 'bn' ? 'লিংক কপি হয়েছে' : 'Link copied') : (lang === 'bn' ? 'শেয়ার করুন' : 'Share')}
            className="w-8 h-8 rounded-full bg-white border border-[#E5E4DF] shadow-2xs text-[#52525B] inline-flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
          >
            {copiedLink ? (
              <Check className="w-4 h-4 text-[#14532D]" aria-hidden="true" />
            ) : (
              <Share2 className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 pt-2 md:pt-5 space-y-6 md:space-y-8">
        {/* Desktop Breadcrumb */}
        <nav
          aria-label="Breadcrumb"
          className="hidden md:flex flex-wrap items-center gap-1.5 text-xs text-zinc-500"
        >
          <AppLink
            to={{ kind: 'home' }}
            onNavigate={onNavigate}
            className="hover:text-zinc-900 font-medium transition-colors"
          >
            {lang === 'bn' ? 'হোম' : 'Home'}
          </AppLink>
          <ChevronRight className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
          <AppLink
            to={{ kind: 'product-type', productType }}
            onNavigate={onNavigate}
            className="hover:text-zinc-900 font-medium transition-colors"
          >
            {isBook
              ? lang === 'bn'
                ? 'বই'
                : 'Books'
              : isDigitalProduct
                ? lang === 'bn'
                  ? 'ডিজিটাল'
                  : 'Digital'
                : lang === 'bn'
                  ? 'ফিজিক্যাল'
                  : 'Physical'}
          </AppLink>
          <ChevronRight className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
          <AppLink
            to={{ kind: 'category', slug: product.categorySlug }}
            onNavigate={onNavigate}
            className="hover:text-zinc-900 font-medium transition-colors"
          >
            {lang === 'bn' ? product.categoryBn : product.categoryEn}
          </AppLink>
          <ChevronRight className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
          <span className="text-zinc-900 font-semibold truncate max-w-[220px] sm:max-w-lg">
            {lang === 'bn' ? product.titleBn : product.titleEn}
          </span>
        </nav>

        {/* SECTION 1: Main Product Showcase */}
        <section className="md:bg-white md:border md:border-[#E5E4DF] md:rounded-2xl md:overflow-hidden grid grid-cols-1 lg:grid-cols-12 gap-5 md:gap-0">
          {/* Column 1: Gallery + Look Inside + Save/Share */}
          <div className="lg:col-span-4 md:p-6 md:border-b lg:border-b-0 lg:border-r md:border-[#E5E4DF] flex flex-col justify-between gap-4">
            {/* MOBILE SIDE-THUMBNAIL GALLERY (< md) */}
            <div className="md:hidden space-y-3">
              <div className="flex items-stretch gap-2.5">
                <div className="w-[62px] flex flex-col gap-2 shrink-0">
                  {galleryViews.map((thumb, idx) => {
                    const selected = idx === activeThumbIdx;
                    return (
                      <button
                        key={thumb.id}
                        type="button"
                        onClick={() => setActiveThumbIdx(idx)}
                        aria-label={thumb.label}
                        className={`aspect-square w-full rounded-xl overflow-hidden bg-[#F3F2EE] border-2 transition-all cursor-pointer ${
                          selected
                            ? 'border-[#14532D] ring-2 ring-[#14532D]/15'
                            : 'border-transparent opacity-80'
                        }`}
                      >
                        <div className={`w-full h-full ${thumb.scaleClass}`}>
                          <ProductPlateVisual product={product} lang={lang} />
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="relative flex-1 aspect-[4/4.6] rounded-2xl overflow-hidden bg-[#F3F2EE] border border-[#E5E4DF]/70">
                  <button
                    type="button"
                    onClick={() => setZoomOpen(true)}
                    aria-label={lang === 'bn' ? 'ছবি বড় করে দেখুন' : 'Zoom product image'}
                    className="block w-full h-full cursor-zoom-in"
                  >
                    <div
                      className={`w-full h-full transition-transform duration-300 ${galleryViews[activeThumbIdx].scaleClass}`}
                    >
                      <ProductPlateVisual product={product} lang={lang} />
                    </div>
                  </button>
                  <span className="pointer-events-none absolute bottom-3 right-3 px-2.5 py-1 rounded-full bg-white/95 text-[#18181B] text-[11px] font-bold font-mono-tabular shadow-2xs">
                    {formatNumber(activeThumbIdx + 1, lang)} / {formatNumber(galleryViews.length, lang)}
                  </span>
                </div>
              </div>

              {hasPreviewPages && (
                <button
                  type="button"
                  onClick={() => setLookInsideOpen(true)}
                  className="w-full h-11 px-4 bg-white border border-[#E5E4DF] text-[#18181B] text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-2 shadow-2xs cursor-pointer"
                >
                  <BookOpen className="w-4 h-4 shrink-0 text-[#14532D]" aria-hidden="true" />
                  <span>
                    {lang === 'bn'
                      ? `একটু পড়ে দেখুন (${formatNumber(product.bookMeta?.previewPages.length ?? 0, 'bn')} পৃষ্ঠা)`
                      : `Look Inside (${formatNumber(product.bookMeta?.previewPages.length ?? 0, 'en')} Pages)`}
                  </span>
                </button>
              )}
            </div>

            {/* DESKTOP GALLERY (>= md) */}
            <div className="hidden md:block space-y-3">
              <div
                className={`relative group w-full bg-[#F3F2EE] border border-[#E5E4DF] rounded-xl overflow-hidden ${
                  isBook ? 'aspect-[3/4] max-w-[290px] mx-auto' : 'aspect-square'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setZoomOpen(true)}
                  aria-label={lang === 'bn' ? 'ছবি বড় করে দেখুন' : 'Zoom product image'}
                  className="block w-full h-full cursor-zoom-in"
                >
                  <div
                    className={`w-full h-full transition-transform duration-300 ${galleryViews[activeThumbIdx].scaleClass}`}
                  >
                    <ProductPlateVisual product={product} lang={lang} />
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setZoomOpen(true)}
                  aria-label={lang === 'bn' ? 'জুম করুন' : 'Zoom image'}
                  className="absolute bottom-2.5 right-2.5 w-8 h-8 rounded-lg bg-white/95 border border-[#E5E4DF] text-[#18181B] inline-flex items-center justify-center opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity shadow-xs cursor-pointer"
                >
                  <ZoomIn className="w-4 h-4" aria-hidden="true" />
                </button>
                {discountPct && product.imageUrl && (
                  <span className="pointer-events-none absolute top-3 left-3 px-2 py-0.5 bg-[#FEF6EC] border border-[#F5D5AD] text-[#9A4206] text-xs font-bold font-mono-tabular rounded-md">
                    -{formatPercent(discountPct, lang)}
                  </span>
                )}
                {isDigitalProduct && product.digitalMeta && product.imageUrl && (
                  <span className="pointer-events-none absolute top-3 right-3 px-2 py-0.5 bg-[#14532D]/90 text-white text-[10px] font-mono-tabular font-semibold rounded-md">
                    {localizeFileFormat(product.digitalMeta.fileFormat, lang)}
                  </span>
                )}
                {activeThumbIdx > 0 && (
                  <span className="pointer-events-none absolute bottom-2.5 left-2.5 right-12 px-2.5 py-1 bg-[#18181B]/80 text-white text-[11px] rounded-md truncate">
                    {galleryViews[activeThumbIdx].label}: {galleryViews[activeThumbIdx].caption}
                  </span>
                )}
              </div>

              {hasPreviewPages && (
                <button
                  type="button"
                  onClick={() => setLookInsideOpen(true)}
                  className="w-full py-2.5 px-4 bg-[#EDF5F0] hover:bg-[#DCECE2] border border-[#C5DFCF] text-[#14532D] text-xs sm:text-sm font-semibold rounded-lg inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <BookOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>
                    {lang === 'bn'
                      ? `একটু পড়ে দেখুন (${formatNumber(product.bookMeta?.previewPages.length ?? 0, 'bn')} পৃষ্ঠা)`
                      : `Look Inside (${formatNumber(product.bookMeta?.previewPages.length ?? 0, 'en')} Pages)`}
                  </span>
                </button>
              )}

              <div className="grid grid-cols-4 gap-2">
                {galleryViews.map((thumb, idx) => {
                  const selected = idx === activeThumbIdx;
                  return (
                    <button
                      key={thumb.id}
                      type="button"
                      onClick={() => setActiveThumbIdx(idx)}
                      aria-label={thumb.label}
                      className={`p-1 rounded-lg border text-center transition-colors cursor-pointer ${
                        selected
                          ? 'border-[#14532D] bg-[#EDF5F0]'
                          : 'border-[#E5E4DF] bg-white hover:border-[#14532D]/50'
                      }`}
                    >
                      <div className="aspect-square w-full overflow-hidden rounded bg-[#F3F2EE]">
                        <div className={`w-full h-full ${thumb.scaleClass}`}>
                          <ProductPlateVisual product={product} lang={lang} />
                        </div>
                      </div>
                      <span className="block mt-1 text-[10px] font-medium text-[#52525B] truncate">
                        {thumb.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="hidden md:flex pt-3 border-t border-[#E5E4DF]/70 items-center justify-between gap-2 text-xs">
              <button
                type="button"
                onClick={() => toggleWishlist(product.id)}
                className={`inline-flex items-center gap-1.5 font-medium transition-colors cursor-pointer ${
                  wishlisted ? 'text-[#B45309]' : 'text-[#52525B] hover:text-[#18181B]'
                }`}
              >
                <Heart
                  className={`w-4 h-4 ${wishlisted ? 'fill-[#B45309]' : ''}`}
                  aria-hidden="true"
                />
                <span>
                  {wishlisted
                    ? lang === 'bn'
                      ? 'উইশলিস্টে আছে'
                      : 'Saved'
                    : lang === 'bn'
                      ? 'উইশলিস্ট'
                      : 'Wishlist'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleCopyShareUrl}
                className="inline-flex items-center gap-1.5 font-medium text-[#52525B] hover:text-[#18181B] transition-colors cursor-pointer"
              >
                <Share2 className="w-4 h-4" aria-hidden="true" />
                <span>
                  {copiedLink
                    ? lang === 'bn'
                      ? 'কপি হয়েছে'
                      : 'Copied'
                    : lang === 'bn'
                      ? 'শেয়ার'
                      : 'Share'}
                </span>
              </button>
            </div>
          </div>

          {/* Column 2: Purchase Module */}
          <div className="lg:col-span-5 md:p-6 md:border-b lg:border-b-0 md:border-zinc-200/80 flex flex-col justify-between gap-5">
            <div className="space-y-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 mb-1">
                  {isBook
                    ? lang === 'bn'
                      ? 'বই ও ই-বুক'
                      : 'Book & E-Book'
                    : isDigitalProduct
                      ? lang === 'bn'
                        ? 'ডিজিটাল ফাইল · তাৎক্ষণিক ডাউনলোড'
                        : 'Digital · Instant Download'
                      : lang === 'bn'
                        ? product.categoryBn
                        : product.categoryEn}
                </p>
                <h1 className="font-editorial text-2xl sm:text-[1.6rem] font-bold text-zinc-900 leading-snug tracking-tight">
                  {lang === 'bn' ? product.titleBn : product.titleEn}
                </h1>
                <p className="text-xs sm:text-sm text-zinc-500 mt-1">
                  {lang === 'bn' ? product.subtitleBn : product.subtitleEn}
                </p>
              </div>

              {/* Clean Metadata Rows */}
              <div className="space-y-1.5 text-xs text-zinc-500">
                {isBook && product.bookMeta && (
                  <>
                    <p>
                      <span>{lang === 'bn' ? 'লেখক: ' : 'Author: '}</span>
                      <AppLink
                        to={{ kind: 'author', slug: product.bookMeta.authorSlug }}
                        onNavigate={onNavigate}
                        className="text-zinc-900 hover:underline font-semibold"
                      >
                        {lang === 'bn'
                          ? product.bookMeta.authorNameBn
                          : product.bookMeta.authorName}
                      </AppLink>
                    </p>
                    <p>
                      <span>{lang === 'bn' ? 'প্রকাশনী: ' : 'Publisher: '}</span>
                      <AppLink
                        to={{ kind: 'publisher', slug: product.bookMeta.publisherSlug }}
                        onNavigate={onNavigate}
                        className="text-zinc-900 hover:underline font-medium"
                      >
                        {lang === 'bn'
                          ? product.bookMeta.publisherNameBn
                          : product.bookMeta.publisherName}
                      </AppLink>
                    </p>
                    <p className="text-[11px] font-mono-tabular">
                      {lang === 'bn' ? 'আইএসবিএন' : 'ISBN'} {localizeDigits(product.bookMeta.isbn, lang)} ·{' '}
                      {formatNumber(product.bookMeta.pages, lang)} {lang === 'bn' ? 'পৃষ্ঠা' : 'pages'} ·{' '}
                      {localizeDigits(product.bookMeta.edition, lang)}
                    </p>
                  </>
                )}

                <p>
                  <span>{lang === 'bn' ? 'বিক্রেতা: ' : 'Seller: '}</span>
                  {sellerSlug ? (
                    <AppLink
                      to={{ kind: 'vendor', slug: sellerSlug }}
                      onNavigate={onNavigate}
                      className="text-zinc-900 hover:underline font-semibold"
                    >
                      {localizeSellerName(product.sellerName, sellerObj?.storeNameBn, lang)}
                    </AppLink>
                  ) : (
                    <span className="text-zinc-900 font-semibold">
                      {localizeSellerName(product.sellerName, sellerObj?.storeNameBn, lang)}
                    </span>
                  )}
                </p>
              </div>

              {/* Honest Rating & Q&A Anchor Bar (No Fake Ratings) */}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs pb-3.5 border-b border-zinc-100">
                <button
                  type="button"
                  onClick={() => jumpToTab('reviews')}
                  className="inline-flex items-center gap-1.5 text-zinc-700 hover:text-zinc-900 cursor-pointer"
                >
                  {avgRating ? (
                    <>
                      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />
                      <span className="font-semibold font-mono-tabular text-zinc-900">
                        {localizeDigits(avgRating, lang)}
                      </span>
                      <span className="text-zinc-500">
                        ({formatNumber(reviews.length, lang)} {lang === 'bn' ? 'রিভিউ' : 'reviews'})
                      </span>
                    </>
                  ) : (
                    <span className="text-zinc-500 hover:text-zinc-900">
                      {lang === 'bn' ? 'রিভিউ লিখুন' : 'Be the first to review'}
                    </span>
                  )}
                </button>
                <span className="text-zinc-300" aria-hidden="true">
                  ·
                </span>
                <button
                  type="button"
                  onClick={() => jumpToTab('qa')}
                  className="inline-flex items-center gap-1 text-zinc-600 hover:text-zinc-900 font-medium cursor-pointer"
                >
                  <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {questions.length > 0
                      ? `${formatNumber(questions.length, lang)} ${lang === 'bn' ? 'প্রশ্নোত্তর' : 'Q&A'}`
                      : lang === 'bn'
                        ? 'প্রশ্ন করুন'
                        : 'Ask a question'}
                  </span>
                </button>
              </div>

              {/* Price Block (BahariMart Forest Green + Warm Amber Save Badge) */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2.5 tabular-nums">
                  <span className="text-[28px] sm:text-[2rem] font-extrabold font-mono-tabular text-[#14532D]">
                    {formatCurrencyBdt(unitPrice, lang)}
                  </span>
                  {compareAt && compareAt > unitPrice && (
                    <span className="text-base text-[#71717A] line-through font-mono-tabular">
                      {formatCurrencyBdt(compareAt, lang)}
                    </span>
                  )}
                  {discountPct && (
                    <span className="px-2.5 py-0.5 rounded-md bg-[#FEF6EC] border border-[#F5D5AD] text-[#9A4206] text-[11px] font-bold font-mono-tabular">
                      {lang === 'bn'
                        ? `সাশ্রয় ${formatPercent(discountPct, 'bn')}`
                        : `Save ${formatPercent(discountPct, 'en')}`}
                    </span>
                  )}
                </div>
                {savingsBdt > 0 && discountPct && (
                  <p className="text-xs font-medium text-[#15803D] font-mono-tabular">
                    {lang === 'bn'
                      ? `আপনি সাশ্রয় করছেন ${formatCurrencyBdt(savingsBdt, 'bn')}`
                      : `You save ${formatCurrencyBdt(savingsBdt, 'en')} on this item`}
                  </p>
                )}
              </div>

              {/* Stock / Fulfillment Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2 py-2.5 px-3.5 bg-white md:bg-zinc-50 border border-zinc-200/80 rounded-2xl md:rounded-xl text-xs">
                {isDigitalFulfillment ? (
                  <span className="inline-flex items-center gap-1.5 font-medium text-zinc-900">
                    <Download className="w-4 h-4 shrink-0 text-zinc-700" aria-hidden="true" />
                    <span>
                      {lang === 'bn'
                        ? 'তাৎক্ষণিক ডাউনলোড · ৳০ শিপিং'
                        : 'Instant Download · ৳0 Shipping'}
                    </span>
                  </span>
                ) : (
                  <span
                    className={`inline-flex items-center gap-1.5 font-medium ${
                      available > 0 ? 'text-emerald-700' : 'text-rose-600'
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>
                      {available > 0
                        ? lang === 'bn'
                          ? `ইন স্টক (${formatNumber(available, 'bn')} টি)`
                          : `In Stock (${formatNumber(available, 'en')} ready)`
                        : lang === 'bn'
                          ? 'স্টক শেষ'
                          : 'Out of Stock'}
                    </span>
                  </span>
                )}
                <span className="font-mono-tabular text-[11px] text-zinc-500">
                  SKU: {activeVariant?.sku ?? 'N/A'}
                </span>
              </div>

              {/* Variant / Format Selector */}
              {isBook ? (
                <div>
                  <p className="text-xs font-semibold text-zinc-700 mb-2">
                    {lang === 'bn' ? 'ফরম্যাট নির্বাচন করুন' : 'Format'}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {product.variants.map((v) => {
                      const selected = v.id === activeVariant?.id;
                      const vKind = getVariantFormatKind(product, v);
                      const vIsEbook = vKind === 'ebook' || v.fulfillmentMode === 'digital';
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => {
                            setSelectedVariantId(v.id);
                            if (vIsEbook) setQuantity(1);
                          }}
                          className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                            selected
                              ? 'border-zinc-900 bg-zinc-900 text-white'
                              : 'border-zinc-200 bg-white text-zinc-900 hover:border-zinc-400'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                              {vIsEbook ? (
                                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                              ) : (
                                <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                              )}
                              <span>{lang === 'bn' ? v.labelBn : v.labelEn}</span>
                            </span>
                            <span className="text-xs font-bold font-mono-tabular">
                              {formatCurrencyBdt(v.priceBdt, lang)}
                            </span>
                          </div>
                          <p
                            className={`text-[11px] mt-1 ${
                              selected ? 'text-zinc-300' : 'text-zinc-500'
                            }`}
                          >
                            {vIsEbook
                              ? lang === 'bn'
                                ? 'তাৎক্ষণিক পিডিএফ ও ইপাব · ৳০ শিপিং'
                                : 'Instant PDF + EPUB · ৳0 Shipping'
                              : lang === 'bn'
                                ? 'হোম ডেলিভারি ও ক্যাশ অন ডেলিভারি'
                                : 'Courier Delivery & COD'}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : isDigitalProduct ? (
                <div className="space-y-3">
                  {product.digitalMeta && (
                    <div className="grid grid-cols-2 gap-2 p-3 bg-zinc-50 border border-zinc-200/80 rounded-xl text-xs">
                      <div>
                        <p className="text-[11px] text-zinc-500">
                          {lang === 'bn' ? 'ফরম্যাট' : 'Format'}
                        </p>
                        <p className="font-semibold text-zinc-900 mt-0.5 flex items-center gap-1">
                          <FileText className="w-3.5 h-3.5 text-zinc-600" aria-hidden="true" />
                          <span>{localizeFileFormat(product.digitalMeta.fileFormat, lang)}</span>
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-zinc-500">
                          {lang === 'bn' ? 'সাইজ ও ভার্সন' : 'Size & Version'}
                        </p>
                        <p className="font-semibold text-zinc-900 font-mono-tabular mt-0.5">
                          {localizeFileSizeMb(product.digitalMeta.fileSizeMb, lang)} ·{' '}
                          {localizeDigits(product.digitalMeta.version, lang)}
                        </p>
                      </div>
                      <div className="col-span-2 pt-2 border-t border-zinc-200/70">
                        <p className="text-[11px] text-zinc-500">
                          {lang === 'bn' ? 'লাইসেন্স ও কম্প্যাটিবিলিটি' : 'License & Compatibility'}
                        </p>
                        <p className="font-medium text-zinc-900 mt-0.5">
                          {localizeDigits(product.digitalMeta.compatibility, lang)} ·{' '}
                          {localizeDigits(product.digitalMeta.licenseType, lang)}
                        </p>
                      </div>
                    </div>
                  )}

                  {product.variants.length > 1 && (
                    <div>
                      <p className="text-xs font-semibold text-zinc-700 mb-2">
                        {lang === 'bn' ? 'সংস্করণ নির্বাচন করুন' : 'Edition'}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {product.variants.map((v) => {
                          const selected = v.id === activeVariant?.id;
                          return (
                            <button
                              key={v.id}
                              type="button"
                              onClick={() => {
                                setSelectedVariantId(v.id);
                                setQuantity(1);
                              }}
                              className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                                selected
                                  ? 'border-zinc-900 bg-zinc-900 text-white'
                                  : 'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-400'
                              }`}
                            >
                              {lang === 'bn' ? v.labelBn : v.labelEn} —{' '}
                              {formatCurrencyBdt(v.priceBdt, lang)}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <p className="text-xs font-semibold text-zinc-700">
                      {lang === 'bn' ? 'প্যাক / ভ্যারিয়েন্ট' : 'Variant'}
                    </p>
                    {sizeGuide && (
                      <button
                        type="button"
                        onClick={() => setSizeGuideOpen(true)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-zinc-700 hover:text-zinc-950 underline underline-offset-2 cursor-pointer"
                      >
                        <Ruler className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{lang === 'bn' ? 'সাইজ গাইড' : 'Size Guide'}</span>
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {product.variants.map((v) => {
                      const selected = v.id === activeVariant?.id;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => setSelectedVariantId(v.id)}
                          className={`px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                            selected
                              ? 'border-[#14532D] bg-[#EDF5F0] text-[#14532D]'
                              : 'border-[#E5E4DF] bg-white text-[#18181B] hover:border-[#14532D]/60'
                          }`}
                        >
                          {lang === 'bn' ? v.labelBn : v.labelEn} —{' '}
                          {formatCurrencyBdt(v.priceBdt, lang)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Quantity Stepper */}
              {isDigitalFulfillment ? (
                <div className="flex items-center justify-between gap-3 pt-1 text-xs text-[#71717A]">
                  <span>
                    {lang === 'bn' ? '১টি ডিজিটাল লাইসেন্স' : '1 Digital License'}
                  </span>
                  <span className="font-semibold text-[#18181B] font-mono-tabular shrink-0">
                    {formatCurrencyBdt(lineSubtotal, lang)}
                  </span>
                </div>
              ) : (
                <div className="flex items-center justify-between md:justify-start gap-4 pt-1">
                  <span className="text-sm md:text-xs font-semibold text-[#18181B] md:text-[#52525B]">
                    {lang === 'bn' ? 'পরিমাণ' : 'Quantity'}
                  </span>
                  <div className="inline-flex items-center p-1 md:p-0 rounded-full md:rounded-lg bg-[#F3F2EE] md:bg-white md:border md:border-[#E5E4DF] gap-1 md:gap-0">
                    <button
                      type="button"
                      aria-label="Decrease quantity"
                      onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                      className="w-8 h-8 md:w-9 md:h-9 rounded-full md:rounded-none text-base md:text-sm font-semibold text-[#52525B] md:text-[#18181B] hover:bg-white/80 md:hover:bg-[#F3F2EE] inline-flex items-center justify-center cursor-pointer"
                    >
                      −
                    </button>
                    <span className="w-8 md:w-10 text-center text-sm font-bold md:font-semibold font-mono-tabular text-[#18181B]">
                      {formatNumber(quantity, lang)}
                    </span>
                    <button
                      type="button"
                      aria-label="Increase quantity"
                      onClick={() => setQuantity((q) => Math.min(Math.max(1, available), q + 1))}
                      className="w-8 h-8 md:w-9 md:h-9 rounded-full md:rounded-none bg-[#14532D] md:bg-transparent text-white md:text-[#18181B] md:hover:bg-[#F3F2EE] text-base md:text-sm font-semibold inline-flex items-center justify-center cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                  <span className="hidden md:inline text-xs text-[#71717A] font-mono-tabular">
                    {lang === 'bn' ? 'মোট:' : 'Subtotal:'} {formatCurrencyBdt(lineSubtotal, lang)}
                  </span>
                </div>
              )}
            </div>

            {/* Unified Purchase Action Module (Add to Cart, Buy Now, plus configured WhatsApp/Phone) */}
            {(() => {
              const supportPhone = (publicStudio?.studio?.footer?.supportPhone || '').trim();
              const rawWa = (
                publicStudio?.marketing?.whatsappBusinessNumber || supportPhone
              ).replace(/[^0-9]/g, '');
              const waDigits = rawWa ? (rawWa.startsWith('0') ? `88${rawWa}` : rawWa) : '';
              const productTitle = lang === 'bn' ? product.titleBn : product.titleEn;
              const waMessage =
                lang === 'bn'
                  ? `আসসালামু আলাইকুম, আমি "${productTitle}" (${activeVariant?.labelBn || ''}) — ${formatNumber(effectiveQty, 'bn')}টি অর্ডার করতে চাই।`
                  : `Hello, I want to order "${productTitle}" (${activeVariant?.labelEn || ''}) x${effectiveQty}.`;
              const waOrderHref = waDigits
                ? `https://wa.me/${waDigits}?text=${encodeURIComponent(waMessage)}`
                : '';
              const matchingBundles = bundleOffers.filter(
                (b) => b.active && (b.productIds.length === 0 || b.productIds.includes(product.id))
              );

              return (
                <div className="space-y-3.5 pt-4 border-t border-[#E5E4DF]">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={!canPurchase}
                      onClick={() => {
                        if (activeVariant) onAddToCart(product, activeVariant.id, effectiveQty);
                      }}
                      className="h-11 px-4 rounded-lg bg-white hover:bg-[#EDF5F0] border border-[#14532D] text-[#14532D] text-xs sm:text-[13px] font-bold tracking-wide inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {isAdded ? (
                        <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                      ) : (
                        <ShoppingBag className="w-4 h-4 shrink-0" aria-hidden="true" />
                      )}
                      <span>
                        {isAdded
                          ? lang === 'bn'
                            ? 'ব্যাগে যুক্ত হয়েছে'
                            : 'Added to Cart'
                          : lang === 'bn'
                            ? 'ব্যাগে যোগ করুন'
                            : 'Add to Cart'}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={!canPurchase}
                      onClick={() => {
                        if (activeVariant) onBuyNow(product, activeVariant.id, effectiveQty);
                      }}
                      className="h-11 px-4 rounded-lg bg-[#14532D] hover:bg-[#0F3F22] text-white text-xs sm:text-[13px] font-bold tracking-wide inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {isDigitalFulfillment && (
                        <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                      )}
                      <span>
                        {isDigitalFulfillment
                          ? lang === 'bn'
                            ? 'কিনুন ও ডাউনলোড'
                            : 'Buy & Download'
                          : lang === 'bn'
                            ? 'এখনই অর্ডার করুন'
                            : 'Buy Now'}
                      </span>
                    </button>

                    {waOrderHref && (
                      <a
                        href={waOrderHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="h-10 px-4 rounded-lg bg-[#EDF5F0] hover:bg-[#DCECE2] border border-[#C5DFCF] text-[#14532D] text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                      >
                        <MessageCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>
                          {lang === 'bn' ? 'হোয়াটসঅ্যাপে অর্ডার করুন' : 'Order on WhatsApp'}
                        </span>
                      </a>
                    )}

                    {supportPhone && (
                      <a
                        href={`tel:${supportPhone.replace(/[^+\d]/g, '')}`}
                        className="h-10 px-4 rounded-lg bg-[#F3F2EE] hover:bg-[#E5E4DF] text-[#18181B] text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                      >
                        <Phone className="w-4 h-4 shrink-0 text-[#52525B]" aria-hidden="true" />
                        <span className="font-mono-tabular">
                          {lang === 'bn'
                            ? `কল অর্ডার: ${localizeDigits(supportPhone, 'bn')}`
                            : `Call to Order: ${supportPhone}`}
                        </span>
                      </a>
                    )}
                  </div>

                  {/* Active Bundle / Combo Offer Strip */}
                  {matchingBundles.length > 0 && (
                    <div className="rounded-lg border border-[#F5D5AD] bg-[#FEF6EC] p-3 space-y-1.5">
                      {matchingBundles.slice(0, 2).map((bundle) => (
                        <div
                          key={bundle.id}
                          className="flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="px-1.5 py-0.5 rounded bg-[#B45309] text-white text-[10px] font-bold uppercase shrink-0">
                              <Tag className="w-3 h-3 inline mr-0.5" aria-hidden="true" />
                              {bundle.badgeText || 'Combo'}
                            </span>
                            <span className="font-semibold text-[#18181B] truncate">
                              {lang === 'bn' ? bundle.titleBn : bundle.titleEn}
                            </span>
                          </div>
                          <span className="font-bold text-[#14532D] font-mono-tabular shrink-0">
                            {bundle.discountType === 'PERCENT'
                              ? `${formatNumber(bundle.discountValue, lang)}% OFF`
                              : `${formatCurrencyBdt(bundle.discountValue, lang)} OFF`}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {uniqueTags.length > 0 && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#71717A]">
                      {uniqueTags.slice(0, 6).map((tag) => (
                        <AppLink
                          key={tag.slug}
                          to={{ kind: 'tag', slug: tag.slug }}
                          onNavigate={onNavigate}
                          className="hover:text-[#14532D] transition-colors"
                        >
                          #{tag.label}
                        </AppLink>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>

          {/* Column 3: Delivery / Fulfillment & Seller */}
          <aside className="lg:col-span-3 bg-white md:bg-zinc-50/70 rounded-2xl md:rounded-none border border-zinc-200/70 md:border-0 lg:border-l md:border-zinc-200/80 p-5 flex flex-col justify-between gap-5">
            {isDigitalFulfillment ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
                    {lang === 'bn' ? 'ডিজিটাল ডেলিভারি' : 'Digital Delivery'}
                  </h2>
                  <span className="text-xs font-mono-tabular font-semibold text-emerald-700">
                    {lang === 'bn' ? '৳০ ফ্রি' : '৳0 FREE'}
                  </span>
                </div>

                <ul className="space-y-3 text-xs text-zinc-600">
                  <li className="flex items-start gap-2.5">
                    <Download className="w-4 h-4 text-zinc-700 shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <p className="font-semibold text-zinc-900">
                        {lang === 'bn' ? 'তাৎক্ষণিক ডাউনলোড' : 'Instant Access'}
                      </p>
                      <p className="text-[11px] text-zinc-500 mt-0.5">
                        {lang === 'bn'
                          ? 'পেমেন্ট শেষে রিসিট ও ট্র্যাক অর্ডারে ডাউনলোড লিংক।'
                          : 'Unlocked right on your receipt and Track Order.'}
                      </p>
                    </div>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CreditCard className="w-4 h-4 text-zinc-700 shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <p className="font-semibold text-zinc-900">
                        {lang === 'bn' ? 'অনলাইন পেমেন্ট' : 'Online Payment'}
                      </p>
                      <p className="text-[11px] text-zinc-500 mt-0.5">
                        {lang === 'bn'
                          ? 'বিকাশ, নগদ বা এসএসএলকমার্জ (সিওডি প্রযোজ্য নয়)'
                          : 'bKash, Nagad, or SSLCommerz'}
                      </p>
                    </div>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <ShieldCheck className="w-4 h-4 text-zinc-700 shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <p className="font-semibold text-zinc-900">
                        {lang === 'bn' ? 'পুনরায় ডাউনলোড' : 'Re-download Anytime'}
                      </p>
                      <p className="text-[11px] text-zinc-500 mt-0.5">
                        {lang === 'bn'
                          ? 'অর্ডার নম্বর দিয়ে যেকোনো সময় ডাউনলোড করা যাবে।'
                          : 'Access again anytime with your Order ID.'}
                      </p>
                    </div>
                  </li>
                </ul>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
                      {lang === 'bn' ? 'ডেলিভারি' : 'Delivery'}
                    </h2>
                    <span className="text-xs font-mono-tabular font-semibold text-zinc-900">
                      {deliveryQuote.freeDeliveryApplied
                        ? lang === 'bn'
                          ? 'ফ্রি'
                          : 'FREE'
                        : formatCurrencyBdt(deliveryQuote.feeBdt, lang)}
                    </span>
                  </div>

                  <div className="relative flex items-center">
                    <MapPin
                      className="w-3.5 h-3.5 text-zinc-500 absolute left-3 pointer-events-none"
                      aria-hidden="true"
                    />
                    <label htmlFor="pdp-division-select" className="sr-only">
                      {lang === 'bn' ? 'ডেলিভারি এলাকা' : 'Select delivery zone'}
                    </label>
                    <select
                      id="pdp-division-select"
                      value={selectedDivision}
                      onChange={(e) => setSelectedDivision(e.target.value as BangladeshDivision)}
                      className="w-full h-9 pl-8 pr-3 bg-white border border-zinc-200 rounded-lg text-xs font-medium text-zinc-900 focus:outline-none focus:border-zinc-900"
                    >
                      {DIVISIONS.map((div) => (
                        <option key={div} value={div}>
                          {localizeLocationText(div, lang)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-start gap-2.5 pt-1 text-xs">
                    <Truck className="w-4 h-4 text-zinc-700 shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <p className="font-semibold text-zinc-900">{localizeDigits(transitWindow, lang)}</p>
                      <p className="text-[11px] text-zinc-500 mt-0.5">
                        {deliveryQuote.freeDeliveryApplied
                          ? lang === 'bn'
                            ? 'ফ্রি শিপিং প্রযোজ্য'
                            : 'Free shipping unlocked'
                          : lang === 'bn'
                            ? `চার্জ ${formatCurrencyBdt(deliveryQuote.feeBdt, 'bn')} (৳১,৫০০+ ফ্রি)`
                            : `Fee ${formatCurrencyBdt(deliveryQuote.feeBdt, 'en')} (Free ≥ ৳1,500)`}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="pt-4 border-t border-zinc-200/80 space-y-3 text-xs text-zinc-600">
                  <div className="flex items-start gap-2.5">
                    <Package className="w-4 h-4 text-zinc-700 shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <p className="font-semibold text-zinc-900">
                        {lang === 'bn' ? 'ক্যাশ অন ডেলিভারি' : 'Cash On Delivery'}
                      </p>
                      <p className="text-[11px] text-zinc-500">
                        {lang === 'bn' ? 'দেশের ৬৪ জেলায়' : 'Available across 64 districts'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <RotateCcw className="w-4 h-4 text-zinc-700 shrink-0 mt-0.5" aria-hidden="true" />
                    <div>
                      <p className="font-semibold text-zinc-900">
                        {lang === 'bn' ? '৭ দিনের হ্যাপি রিটার্ন' : '7-Day Happy Return'}
                      </p>
                      <p className="text-[11px] text-zinc-500">
                        {lang === 'bn' ? 'সহজ রিপ্লেসমেন্ট ও রিফান্ড' : 'Verified replacement or refund'}
                      </p>
                    </div>
                  </div>
                  {liveOffer && (
                    <div className="flex items-start gap-2.5">
                      <ShieldCheck
                        className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <div>
                        <p className="font-semibold text-zinc-900">
                          {lang === 'bn' ? 'সক্রিয় প্রোমো কোড' : 'Active Promo'}
                        </p>
                        <p className="text-[11px] text-zinc-600 font-mono-tabular">
                          {liveOffer.code} ·{' '}
                          {liveOffer.discountType === 'PERCENT'
                            ? formatPercent(liveOffer.discountValue, lang)
                            : formatCurrencyBdt(liveOffer.discountValue, lang)}{' '}
                          {lang === 'bn' ? 'ছাড়' : 'OFF'}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Sold-By Vendor */}
            <div className="pt-4 border-t border-zinc-200/80 space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="text-zinc-500">{lang === 'bn' ? 'বিক্রেতা' : 'Sold by'}</span>
                <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                  <BadgeCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{lang === 'bn' ? 'যাচাইকৃত' : 'Verified'}</span>
                </span>
              </div>
              <p className="text-xs font-semibold text-zinc-900 flex items-center gap-1.5">
                <Store className="w-3.5 h-3.5 text-zinc-600 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {localizeSellerName(product.sellerName, sellerObj?.storeNameBn, lang)}
                </span>
              </p>
              {sellerObj && (
                <p className="text-[11px] text-zinc-500">
                  {localizeLocationText(`${sellerObj.city}, Bangladesh`, lang)}
                </p>
              )}
              {sellerSlug && (
                <AppLink
                  to={{ kind: 'vendor', slug: sellerSlug }}
                  onNavigate={onNavigate}
                  className="block w-full text-center py-2 px-3 bg-white border border-zinc-200 hover:border-zinc-900 text-zinc-900 text-xs font-semibold rounded-lg transition-colors"
                >
                  {lang === 'bn' ? 'স্টোর দেখুন' : 'Visit Store'}
                </AppLink>
              )}
            </div>

            {/* Competing Verified Seller Offers (Multi-Vendor Offer Comparison) */}
            {pimDetail && pimDetail.sellerOffers.length > 0 && (
              <div className="pt-4 border-t border-zinc-200/80 space-y-2.5">
                <p className="text-xs font-semibold text-zinc-900">
                  {lang === 'bn'
                    ? `অন্যান্য ভেরিফায়েড বিক্রেতা (${formatNumber(pimDetail.sellerOffers.length, 'bn')})`
                    : `Other Verified Sellers (${pimDetail.sellerOffers.length})`}
                </p>
                <div className="space-y-2">
                  {pimDetail.sellerOffers.map((offer) => (
                    <div
                      key={offer.id}
                      className="rounded-lg border border-[#E5E4DF] bg-[#FAFAF8] p-2.5 space-y-1 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#18181B] truncate">
                          {lang === 'bn' ? offer.sellerNameBn : offer.sellerName}
                        </span>
                        <span className="font-mono-tabular font-bold text-[#14532D] shrink-0">
                          {formatCurrencyBdt(offer.priceBdt, lang)}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#52525B]">
                        {offer.availableStock > 0
                          ? lang === 'bn'
                            ? `স্টক: ${formatNumber(offer.availableStock, 'bn')}টি · হ্যান্ডলিং ${formatNumber(offer.handlingDays, 'bn')} দিন`
                            : `In stock (${offer.availableStock}) · Ships in ${offer.handlingDays}d`
                          : lang === 'bn'
                            ? 'স্টক শেষ'
                            : 'Out of stock'}
                      </p>
                      {(offer.warrantyEn || offer.warrantyBn) && (
                        <p className="text-[11px] text-[#71717A]">
                          {lang === 'bn' ? offer.warrantyBn || offer.warrantyEn : offer.warrantyEn}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </aside>
        </section>

        {/* SECTION 2: Tabbed Specification, Description, Reviews & Q&A */}
        <section id="pdp-details-tabs" className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-9 bg-white border border-zinc-200/80 rounded-2xl overflow-hidden">
            <div
              role="tablist"
              aria-label="Product details sections"
              className="grid grid-cols-2 sm:flex sm:flex-wrap border-b border-zinc-200/80 bg-zinc-50/70"
            >
              {tabDefs.map((tab) => {
                const isSelected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => setActiveTab(tab.id)}
                    className={`px-5 py-3.5 text-xs sm:text-sm font-semibold border-b-2 transition-colors cursor-pointer text-center ${
                      isSelected
                        ? 'border-zinc-900 bg-white text-zinc-900'
                        : 'border-transparent text-zinc-500 hover:text-zinc-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="p-5 sm:p-6">
              {activeTab === 'specification' && (
                <div className="space-y-5">
                  <div className="border border-zinc-200/80 rounded-xl overflow-hidden">
                    <dl className="divide-y divide-zinc-200/70 text-xs sm:text-sm">
                      {specRows.map((row, idx) => (
                        <div
                          key={row.label}
                          className={`grid grid-cols-1 sm:grid-cols-12 ${
                            idx % 2 === 0 ? 'bg-zinc-50/60' : 'bg-white'
                          }`}
                        >
                          <dt className="sm:col-span-4 px-4 py-2.5 font-medium text-zinc-500 sm:border-r border-zinc-200/70">
                            {row.label}
                          </dt>
                          <dd className="sm:col-span-8 px-4 py-2.5 text-zinc-900 font-medium">
                            {row.value}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </div>

                  {/* Authoritative Grouped Relational PIM Specifications */}
                  {pimDetail && pimDetail.specGroups.length > 0 && (
                    <div className="space-y-4">
                      {pimDetail.specGroups.map((group) => (
                        <div
                          key={group.groupId}
                          className="border border-[#E5E4DF] rounded-xl overflow-hidden"
                        >
                          <div className="px-4 py-2 bg-[#FAFAF8] border-b border-[#E5E4DF]">
                            <h3 className="text-xs font-bold uppercase tracking-wider text-[#14532D]">
                              {lang === 'bn' ? group.groupNameBn : group.groupNameEn}
                            </h3>
                          </div>
                          <dl className="divide-y divide-[#E5E4DF]/70 text-xs sm:text-sm">
                            {group.rows.map((r, idx) => (
                              <div
                                key={`${r.attributeId}-${idx}`}
                                className={`grid grid-cols-1 sm:grid-cols-12 ${
                                  idx % 2 === 0 ? 'bg-white' : 'bg-[#FAFAF8]/60'
                                }`}
                              >
                                <dt className="sm:col-span-4 px-4 py-2.5 font-medium text-[#52525B] sm:border-r border-[#E5E4DF]/70">
                                  {lang === 'bn' ? r.nameBn : r.nameEn}
                                </dt>
                                <dd className="sm:col-span-8 px-4 py-2.5 text-[#18181B] font-medium">
                                  {lang === 'bn' ? r.valueBn : r.valueEn}
                                  {r.unit ? ` ${r.unit}` : ''}
                                </dd>
                              </div>
                            ))}
                          </dl>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Bundle Component Breakdown & Savings */}
                  {pimDetail?.bundle && (
                    <div className="border border-[#14532D]/30 bg-[#EDF5F0]/50 rounded-xl p-4 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-bold text-[#14532D]">
                          {lang === 'bn' ? pimDetail.bundle.nameBn : pimDetail.bundle.nameEn}
                        </h3>
                        {pimDetail.bundle.savingsBdt > 0 && (
                          <span className="px-2.5 py-0.5 rounded bg-[#14532D] text-white text-xs font-semibold">
                            {lang === 'bn'
                              ? `সাশ্রয় ${formatCurrencyBdt(pimDetail.bundle.savingsBdt, 'bn')} (${formatNumber(pimDetail.bundle.savingsPct, 'bn')}%)`
                              : `Save ${formatCurrencyBdt(pimDetail.bundle.savingsBdt, 'en')} (${pimDetail.bundle.savingsPct}%)`}
                          </span>
                        )}
                      </div>
                      <ul className="space-y-1 text-xs text-[#18181B]">
                        {pimDetail.bundle.components.map((c) => (
                          <li key={`${c.componentProductId}-${c.componentVariantId || 'any'}`}>
                            • {formatNumber(c.quantity, lang)}×{' '}
                            <AppLink
                              to={{ kind: 'product', slug: c.slug }}
                              onNavigate={onNavigate}
                              className="underline hover:text-[#14532D] font-medium"
                            >
                              {lang === 'bn' ? c.titleBn : c.titleEn}
                            </AppLink>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'summary' && (
                <div className="space-y-3 text-sm text-zinc-700 leading-relaxed max-w-3xl">
                  <p>{lang === 'bn' ? product.descriptionBn : product.descriptionEn}</p>
                </div>
              )}

              {activeTab === 'reviews' && (
                <div id="reviews" className="space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-zinc-100">
                    <div>
                      <h2 className="text-base font-semibold text-zinc-900">
                        {lang === 'bn' ? 'ক্রেতাদের রিভিউ' : 'Customer Reviews'}
                      </h2>
                      <p className="text-xs text-zinc-500 mt-0.5 font-mono-tabular">
                        {avgRating
                          ? `${localizeDigits(`${avgRating} / 5.0`, lang)} · ${formatNumber(reviews.length, lang)} ${lang === 'bn' ? 'রিভিউ' : 'reviews'}`
                          : lang === 'bn'
                            ? 'এখনো কোনো রিভিউ জমা পড়েনি।'
                            : 'No reviews yet for this product.'}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => setReviewFormOpen((prev) => !prev)}
                      className="px-4 py-2 bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer self-start sm:self-center whitespace-nowrap"
                    >
                      {reviewFormOpen
                        ? lang === 'bn'
                          ? 'বন্ধ করুন'
                          : 'Close'
                        : lang === 'bn'
                          ? 'রিভিউ লিখুন'
                          : 'Write a Review'}
                    </button>
                  </div>

                  {reviewNotice && (
                    <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                      {reviewNotice}
                    </div>
                  )}

                  {reviewFormOpen && (
                    <form
                      onSubmit={(e) => void handleReviewSubmit(e)}
                      className="p-4 bg-zinc-50 border border-zinc-200/80 rounded-xl space-y-3"
                    >
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="text-xs font-semibold text-zinc-900">
                          {lang === 'bn' ? 'রেটিং:' : 'Rating:'}
                        </span>
                        <div className="inline-flex items-center gap-1">
                          {[1, 2, 3, 4, 5].map((num) => (
                            <button
                              key={num}
                              type="button"
                              aria-label={`Rate ${num} stars`}
                              onClick={() => setReviewRating(num)}
                              className="p-1 cursor-pointer"
                            >
                              <Star
                                className={`w-5 h-5 ${
                                  num <= reviewRating
                                    ? 'fill-amber-400 text-amber-400'
                                    : 'text-zinc-300'
                                }`}
                              />
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <label htmlFor="review-author" className="block text-xs font-medium text-zinc-700 mb-1">
                          {lang === 'bn' ? 'আপনার নাম' : 'Your Name'}
                        </label>
                        <input
                          id="review-author"
                          type="text"
                          required
                          minLength={2}
                          value={reviewAuthor}
                          onChange={(e) => setReviewAuthor(e.target.value)}
                          placeholder={lang === 'bn' ? 'আপনার নাম লিখুন' : 'Enter your name'}
                          className="w-full h-9 px-3 bg-white border border-zinc-200 rounded-lg text-xs focus:outline-none focus:border-zinc-900"
                        />
                      </div>

                      <div>
                        <label htmlFor="review-text" className="block text-xs font-medium text-zinc-700 mb-1">
                          {lang === 'bn' ? 'মতামত' : 'Review'}
                        </label>
                        <textarea
                          id="review-text"
                          rows={3}
                          required
                          minLength={5}
                          value={reviewText}
                          onChange={(e) => setReviewText(e.target.value)}
                          placeholder={
                            lang === 'bn'
                              ? 'পণ্যটি সম্পর্কে আপনার অভিজ্ঞতা লিখুন...'
                              : 'Share your experience with this product...'
                          }
                          className="w-full p-3 bg-white border border-zinc-200 rounded-lg text-xs focus:outline-none focus:border-zinc-900"
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={reviewSubmitting}
                        className="px-4 py-2 bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold rounded-lg cursor-pointer disabled:opacity-50"
                      >
                        {reviewSubmitting
                          ? lang === 'bn'
                            ? 'জমা হচ্ছে...'
                            : 'Submitting...'
                          : lang === 'bn'
                            ? 'জমা দিন'
                            : 'Submit Review'}
                      </button>
                    </form>
                  )}

                  {reviews.length === 0 ? (
                    <p className="text-xs text-zinc-500 py-4 text-center">
                      {lang === 'bn'
                        ? 'প্রথম ক্রেতা হিসেবে এই পণ্যটির রিভিউ লিখুন।'
                        : 'Be the first to share a review for this item.'}
                    </p>
                  ) : (
                    <div className="divide-y divide-zinc-100">
                      {reviews.map((rev) => (
                        <article key={rev.id} className="py-3.5 first:pt-0 space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="inline-flex items-center gap-2">
                              <span className="text-xs font-semibold text-zinc-900">{rev.author}</span>
                              {rev.verified && (
                                <span className="inline-flex items-center gap-0.5 text-[11px] text-emerald-700 font-medium">
                                  <BadgeCheck className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>{lang === 'bn' ? 'যাচাইকৃত ক্রেতা' : 'Verified'}</span>
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] text-zinc-500">
                              {formatDateLocalized(rev.dateLabel, lang)}
                            </span>
                          </div>
                          <div
                            className="flex items-center text-amber-400"
                            aria-label={`${rev.rating} out of 5 stars`}
                          >
                            {[1, 2, 3, 4, 5].map((s) => (
                              <Star
                                key={s}
                                className={`w-3.5 h-3.5 ${
                                  s <= rev.rating ? 'fill-amber-400 text-amber-400' : 'text-zinc-200'
                                }`}
                              />
                            ))}
                          </div>
                          <p className="text-xs sm:text-sm text-zinc-700 leading-relaxed">
                            {rev.comment}
                          </p>
                          {rev.adminReply && (
                            <div className="mt-2 p-3 rounded-lg bg-zinc-50 border border-zinc-200/80 text-xs text-zinc-700">
                              <span className="font-semibold text-zinc-900">
                                {lang === 'bn' ? 'বাহারীমার্ট উত্তর:' : 'BahariMart Reply:'}{' '}
                              </span>
                              <span>{rev.adminReply}</span>
                            </div>
                          )}
                        </article>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'qa' && (
                <div id="qa" className="space-y-5">
                  <form
                    onSubmit={handleQuestionSubmit}
                    className="p-4 bg-zinc-50 border border-zinc-200/80 rounded-xl grid grid-cols-1 sm:grid-cols-12 gap-2.5"
                  >
                    <div className="sm:col-span-3">
                      <label htmlFor="qa-author" className="sr-only">
                        {lang === 'bn' ? 'আপনার নাম' : 'Your Name'}
                      </label>
                      <input
                        id="qa-author"
                        type="text"
                        required
                        minLength={2}
                        value={questionAuthor}
                        onChange={(e) => setQuestionAuthor(e.target.value)}
                        placeholder={lang === 'bn' ? 'আপনার নাম' : 'Your name'}
                        className="w-full h-9 px-3 bg-white border border-zinc-200 rounded-lg text-xs focus:outline-none focus:border-zinc-900"
                      />
                    </div>
                    <div className="sm:col-span-6">
                      <label htmlFor="qa-question" className="sr-only">
                        {lang === 'bn' ? 'প্রশ্ন লিখুন' : 'Ask a question'}
                      </label>
                      <input
                        id="qa-question"
                        type="text"
                        required
                        minLength={5}
                        value={questionText}
                        onChange={(e) => setQuestionText(e.target.value)}
                        placeholder={
                          lang === 'bn'
                            ? 'পণ্যটি সম্পর্কে আপনার প্রশ্ন লিখুন...'
                            : 'Ask a question about this product...'
                        }
                        className="w-full h-9 px-3 bg-white border border-zinc-200 rounded-lg text-xs focus:outline-none focus:border-zinc-900"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <button
                        type="submit"
                        disabled={questionSubmitting}
                        className="w-full h-9 px-3 bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap disabled:opacity-50"
                      >
                        {questionSubmitting
                          ? '...'
                          : lang === 'bn'
                            ? 'প্রশ্ন করুন'
                            : 'Ask Question'}
                      </button>
                    </div>
                  </form>

                  {questionNotice && (
                    <div className="p-3 bg-zinc-50 border border-zinc-200/80 rounded-xl text-xs text-zinc-700">
                      {questionNotice}
                    </div>
                  )}

                  {questions.length === 0 ? (
                    <p className="text-xs text-zinc-500 py-4 text-center">
                      {lang === 'bn'
                        ? 'এখনো কোনো প্রশ্ন করা হয়নি। উপরের বক্সে আপনার প্রশ্ন লিখুন।'
                        : 'No questions yet. Use the form above to ask the seller.'}
                    </p>
                  ) : (
                    <div className="divide-y divide-zinc-100">
                      {questions.map((item) => (
                        <div key={item.id} className="py-3.5 first:pt-0 space-y-2 text-xs sm:text-sm">
                          <div className="flex items-start gap-2">
                            <MessageSquare
                              className="w-4 h-4 text-zinc-700 shrink-0 mt-0.5"
                              aria-hidden="true"
                            />
                            <div className="flex-1">
                              <p className="font-semibold text-zinc-900">{item.question}</p>
                              <p className="text-[11px] text-zinc-500 mt-0.5">
                                {item.author} · {formatDateLocalized(item.dateLabel, lang)}
                              </p>
                            </div>
                          </div>
                          {item.answer ? (
                            <div className="pl-6 text-zinc-600 space-y-0.5">
                              <p>{item.answer}</p>
                              <p className="text-[11px] text-zinc-500 font-medium">
                                — {localizeSellerName(product.sellerName, sellerObj?.storeNameBn, lang)}
                              </p>
                            </div>
                          ) : (
                            <p className="pl-6 text-[11px] text-zinc-400">
                              {lang === 'bn'
                                ? 'বিক্রেতার উত্তরের অপেক্ষায় রয়েছে।'
                                : 'Awaiting seller response.'}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right Rail: Related Items */}
          {relatedProducts.length > 0 && (
            <aside className="lg:col-span-3 bg-white border border-zinc-200/80 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-zinc-100">
                <h2 className="text-sm font-semibold text-zinc-900">
                  {lang === 'bn' ? 'সম্পর্কিত পণ্য' : 'Related'}
                </h2>
                <AppLink
                  to={{ kind: 'category', slug: product.categorySlug }}
                  onNavigate={onNavigate}
                  className="text-xs font-medium text-zinc-500 hover:text-zinc-900"
                >
                  {lang === 'bn' ? 'সব' : 'All'}
                </AppLink>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2.5">
                {relatedProducts.map((rel) => {
                  const v0 = rel.variants[0];
                  return (
                    <AppLink
                      key={rel.id}
                      to={{ kind: 'product', slug: rel.slug }}
                      onNavigate={onNavigate}
                      className="flex items-center gap-3 p-2 rounded-xl hover:bg-zinc-50 transition-colors group"
                    >
                      <div className="w-14 h-14 rounded-lg overflow-hidden bg-zinc-50 border border-zinc-200/70 shrink-0">
                        <ProductPlateVisual product={rel} lang={lang} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-zinc-900 group-hover:underline line-clamp-2 leading-snug">
                          {lang === 'bn' ? rel.titleBn : rel.titleEn}
                        </p>
                        <p className="text-[11px] text-zinc-500 truncate mt-0.5">
                          {localizeSellerName(
                            rel.sellerName,
                            sellerById.get(rel.sellerId)?.storeNameBn,
                            lang
                          )}
                        </p>
                        <p className="text-xs font-bold text-zinc-900 font-mono-tabular mt-0.5">
                          {formatCurrencyBdt(v0?.priceBdt ?? 0, lang)}
                        </p>
                      </div>
                    </AppLink>
                  );
                })}
              </div>
            </aside>
          )}
        </section>

        {/* SECTION 3: Unboxed Related Shelf */}
        {relatedProducts.length > 0 && (
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-editorial text-xl font-bold text-zinc-900">
                {lang === 'bn' ? 'একই বিভাগের আরও পণ্য' : 'More in this category'}
              </h2>
              <AppLink
                to={{ kind: 'category', slug: product.categorySlug }}
                onNavigate={onNavigate}
                className="text-xs font-semibold text-zinc-600 hover:text-zinc-900 whitespace-nowrap"
              >
                {lang === 'bn' ? 'সব দেখুন' : 'View all'}
              </AppLink>
            </div>
            <div className="grid grid-cols-2 gap-x-3.5 gap-y-5 md:hidden">
              {relatedProducts.map((rel) => (
                <MobileProductTile
                  key={rel.id}
                  product={rel}
                  lang={lang}
                  recentlyAddedKey={recentlyAddedKey}
                  onNavigate={onNavigate}
                  onAddToCart={(prod, varId) => onAddToCart(prod, varId, 1)}
                  onBuyNow={(prod, varId) => onBuyNow(prod, varId, 1)}
                />
              ))}
            </div>

            <div className="hidden md:grid grid-cols-2 lg:grid-cols-4 gap-5">
              {relatedProducts.map((rel) => (
                <ProductCard
                  key={rel.id}
                  product={rel}
                  sellerSlug={sellerSlugById.get(rel.sellerId)}
                  lang={lang}
                  recentlyAddedKey={recentlyAddedKey}
                  onNavigate={onNavigate}
                  onAddToCart={(prod, varId) => onAddToCart(prod, varId, 1)}
                  onBuyNow={(prod, varId) => onBuyNow(prod, varId, 1)}
                />
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Sticky Mobile Action Bar (MobileBottomNav auto-hides on PDP) */}
      <div className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-[#E5E4DF] px-3.5 pt-2.5 pb-[calc(env(safe-area-inset-bottom)+0.625rem)] shadow-[0_-2px_12px_rgba(24,24,27,0.06)]">
        <div className="max-w-[480px] mx-auto grid grid-cols-2 gap-2.5">
          <CommerceCtaButton
            variant="cart"
            size="md"
            fullWidth
            disabled={!canPurchase}
            onClick={() => {
              if (activeVariant) onAddToCart(product, activeVariant.id, effectiveQty);
            }}
          >
            {isAdded ? (
              <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
            ) : (
              <ShoppingBag className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
            <span>
              {isAdded
                ? lang === 'bn'
                  ? 'যুক্ত হয়েছে'
                  : 'Added'
                : lang === 'bn'
                  ? 'কার্টে যোগ'
                  : 'Add to Cart'}
            </span>
          </CommerceCtaButton>

          <CommerceCtaButton
            variant="buy"
            size="md"
            fullWidth
            disabled={!canPurchase}
            onClick={() => {
              if (activeVariant) onBuyNow(product, activeVariant.id, effectiveQty);
            }}
          >
            <span>
              {isDigitalFulfillment
                ? lang === 'bn'
                  ? 'কিনুন ও ডাউনলোড'
                  : 'Buy & Download'
                : lang === 'bn'
                  ? 'এখনই কিনুন'
                  : 'Buy Now'}
            </span>
          </CommerceCtaButton>
        </div>
      </div>

      {/* Product Image Zoom Lightbox Modal */}
      {zoomOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setZoomOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={lang === 'bn' ? product.titleBn : product.titleEn}
            className="relative w-full max-w-2xl bg-white rounded-2xl overflow-hidden shadow-2xl border border-[#E5E4DF]"
          >
            <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[#E5E4DF]">
              <p className="text-xs sm:text-sm font-semibold text-[#18181B] truncate">
                {lang === 'bn' ? product.titleBn : product.titleEn} — {galleryViews[activeThumbIdx].label}
              </p>
              <button
                type="button"
                onClick={() => setZoomOpen(false)}
                aria-label={lang === 'bn' ? 'বন্ধ করুন' : 'Close zoom'}
                className="w-8 h-8 rounded-lg text-[#52525B] hover:bg-[#F3F2EE] inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div className="aspect-square max-h-[75vh] w-full bg-[#F3F2EE] flex items-center justify-center p-4">
              <div className="w-full h-full max-w-[540px] max-h-[540px]">
                <ProductPlateVisual product={product} lang={lang} />
              </div>
            </div>
          </div>
        </div>
      )}

      {isBook && product.bookMeta && (
        <LookInsideReaderModal
          open={lookInsideOpen}
          onClose={() => setLookInsideOpen(false)}
          title={lang === 'bn' ? product.titleBn : product.titleEn}
          bookMeta={product.bookMeta}
          lang={lang}
          hasEbookOption={Boolean(ebookVariant && activeVariant?.id !== ebookVariant.id)}
          onSelectEbook={
            ebookVariant
              ? () => {
                  setSelectedVariantId(ebookVariant.id);
                  setQuantity(1);
                }
              : undefined
          }
        />
      )}

      {sizeGuideOpen && sizeGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/50 backdrop-blur-[2px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setSizeGuideOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pdp-size-guide-title"
            className="w-full max-w-2xl bg-white border border-zinc-200 rounded-2xl shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-zinc-200 flex items-start justify-between gap-4">
              <div>
                <h2 id="pdp-size-guide-title" className="text-base font-semibold text-zinc-900">
                  {lang === 'bn' ? sizeGuide.titleBn || sizeGuide.titleEn : sizeGuide.titleEn}
                </h2>
                <p className="text-xs text-zinc-500 mt-0.5">
                  {lang === 'bn' ? 'পরিমাপ একক:' : 'Measurement unit:'}{' '}
                  <span className="font-mono-tabular font-medium text-zinc-800">{sizeGuide.unit}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSizeGuideOpen(false)}
                aria-label="Close size guide"
                className="h-8 w-8 rounded-lg text-zinc-500 hover:bg-zinc-100 inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
              <div className="border border-zinc-200 rounded-xl overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-zinc-50 border-b border-zinc-200 text-zinc-700">
                    <tr>
                      {sizeGuide.columns.map((col, idx) => (
                        <th key={idx} className="py-2.5 px-3 font-semibold whitespace-nowrap">
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {sizeGuide.rows.map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-zinc-50/70">
                        {sizeGuide.columns.map((_, cIdx) => (
                          <td
                            key={cIdx}
                            className={`py-2.5 px-3 ${
                              cIdx === 0
                                ? 'font-semibold text-zinc-900 whitespace-nowrap'
                                : 'font-mono-tabular text-zinc-700'
                            }`}
                          >
                            {row[cIdx] ?? '—'}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {sizeGuide.notes && (
                <p className="text-xs text-zinc-600 leading-relaxed">{sizeGuide.notes}</p>
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
