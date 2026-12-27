import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  CheckCircle2,
  ChevronDown,
  CreditCard,
  Download,
  HelpCircle,
  Loader2,
  Mail,
  MessageCircle,
  Minus,
  PackageCheck,
  Phone,
  Plus,
  RotateCcw,
  ShieldCheck,
  Star,
  Truck,
  User,
  XCircle,
} from 'lucide-react';
import {
  getProductType,
  getVariantFulfillmentMode,
  isVariantUnlimitedStock,
  validateBdPhone,
  type Language,
  type PaymentMethod,
  type ProductRecord,
} from '../shared/commerce';
import { createEmptyBdAddress, type BdAddressSelection } from '../shared/bdAddress';
import {
  composeCustomerName,
  composeFullDeliveryAddress,
  normalizeBdPhone,
  resolveDeliveryZoneFromAddress,
  validateShippingStep,
  type CheckoutFormInput,
  type CheckoutValidationResult,
} from '../shared/checkoutFlow';
import { mergeAutofillIntoCheckoutForm } from '../shared/customerAutofill';
import { resolveProductLandingViewModel } from '../shared/productLanding';
import {
  formatCurrencyBdt,
  formatNumber,
  formatPaddedNumber,
  localizeSellerName,
} from '../shared/localeFormat';
import type { AppRoute } from '../shared/router';
import type {
  CheckoutQuoteResult,
  OrderRecord,
  SubOrderRecord,
} from '../types/commerce';
import { api, type PublicStudioPayload } from '../lib/api';
import { AppLink } from './AppLink';
import { BdAddressPicker } from './BdAddressPicker';
import { CommerceCtaButton } from './CommerceCtaButton';
import { OrderConfirmationCard } from './OrderConfirmationCard';
import { ProductPlateVisual } from './ProductPlateVisual';

interface ProductLandingViewProps {
  product: ProductRecord;
  lang: Language;
  reviews: Array<{ id: string; rating: number }>;
  onNavigate: (route: AppRoute) => void;
  onOrderSuccess?: (order: OrderRecord, subOrders: SubOrderRecord[]) => void;
  publicStudio?: PublicStudioPayload | null;
}

export function ProductLandingView({
  product,
  lang,
  reviews,
  onNavigate,
  onOrderSuccess,
  publicStudio,
}: ProductLandingViewProps) {
  const isBn = lang === 'bn';
  const defaultHotline =
    publicStudio?.marketing?.whatsappBusinessNumber ||
    publicStudio?.studio?.footer?.supportPhone ||
    '01970447979';

  const vm = useMemo(
    () => resolveProductLandingViewModel(product, lang, defaultHotline),
    [product, lang, defaultHotline]
  );

  const [selectedVariantId, setSelectedVariantId] = useState<string>(
    product.variants[0]?.id || ''
  );
  const [quantity, setQuantity] = useState(1);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  // Embedded Express Order Form state
  const [form, setForm] = useState<CheckoutFormInput>({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    bdAddress: createEmptyBdAddress(),
    division: 'Dhaka Metro',
  });
  const [fieldErrors, setFieldErrors] = useState<CheckoutValidationResult['errors']>({});
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('COD');
  const [promoDraft, setPromoDraft] = useState('');
  const [appliedPromo, setAppliedPromo] = useState('');
  const [quote, setQuote] = useState<CheckoutQuoteResult | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{
    order: OrderRecord;
    subOrders: SubOrderRecord[];
  } | null>(null);
  const [autofillLoading, setAutofillLoading] = useState(false);
  const [autofilledPhone, setAutofilledPhone] = useState<string | null>(null);
  const lastLookedUpPhoneRef = useRef<string>('');

  // Reset local landing page state ONLY when navigating to a different product
  useEffect(() => {
    setSelectedVariantId(product.variants[0]?.id || '');
    setQuantity(1);
    setActiveImageIdx(0);
    setOpenFaqIdx(0);
    setReceipt(null);
    setSubmitError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product.id]);

  // Keep selectedVariantId valid if variants refresh (e.g. live stock update after ordering)
  useEffect(() => {
    if (
      product.variants.length > 0 &&
      !product.variants.some((v) => v.id === selectedVariantId)
    ) {
      setSelectedVariantId(product.variants[0].id);
    }
  }, [product.variants, selectedVariantId]);

  const activeVariant =
    product.variants.find((v) => v.id === selectedVariantId) || product.variants[0];
  const productType = getProductType(product);
  const activeFulfillmentMode = activeVariant
    ? getVariantFulfillmentMode(product, activeVariant)
    : 'physical';
  const isDigitalFulfillment = activeFulfillmentMode === 'digital';
  const isUnlimited = activeVariant ? isVariantUnlimitedStock(product, activeVariant) : false;
  const availableStock = activeVariant
    ? Math.max(0, activeVariant.stock - activeVariant.reservedStock)
    : 0;
  const canPurchase = Boolean(activeVariant && (isUnlimited || availableStock > 0));

  const unitPrice = activeVariant?.priceBdt ?? 0;
  const compareAt = activeVariant?.compareAtBdt;
  const savingsBdt = compareAt && compareAt > unitPrice ? compareAt - unitPrice : 0;

  // Real average rating only when real approved reviews exist
  const avgRating = useMemo(() => {
    if (reviews.length === 0) return null;
    const sum = reviews.reduce((acc, r) => acc + r.rating, 0);
    return Number((sum / reviews.length).toFixed(1));
  }, [reviews]);

  // Automatic customer autofill when 11-digit BD mobile number is entered
  useEffect(() => {
    const check = validateBdPhone(form.phone);
    if (!check.valid) {
      if (autofilledPhone && normalizeBdPhone(form.phone) !== autofilledPhone) {
        setAutofilledPhone(null);
      }
      return;
    }
    const normalized = check.normalized;
    if (lastLookedUpPhoneRef.current === normalized) return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      setAutofillLoading(true);
      api
        .lookupCheckoutCustomer(normalized)
        .then((res) => {
          if (cancelled) return;
          lastLookedUpPhoneRef.current = normalized;
          if (res.found && res.profile) {
            setForm((prev) => mergeAutofillIntoCheckoutForm(prev, res.profile!));
            setFieldErrors((prev) => {
              const next = { ...prev };
              delete next.firstName;
              delete next.email;
              delete next.bdAddress;
              return next;
            });
            setAutofilledPhone(normalized);
          } else {
            setAutofilledPhone(null);
          }
        })
        .catch(() => {
          if (!cancelled) setAutofilledPhone(null);
        })
        .finally(() => {
          if (!cancelled) setAutofillLoading(false);
        });
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [form.phone, autofilledPhone]);

  const requiresShippingAddress = quote ? quote.requiresShippingAddress : !isDigitalFulfillment;
  const codAllowed = quote ? quote.allowedPaymentMethods.includes('COD') : !isDigitalFulfillment;

  const paymentOptions = useMemo(() => {
    const fallback = [
      {
        id: 'COD' as PaymentMethod,
        title: isBn ? 'ক্যাশ অন ডেলিভারি' : 'Cash on Delivery',
        desc: isBn ? 'পণ্য হাতে পেয়ে পরিশোধ' : 'Pay on parcel delivery',
      },
      {
        id: 'BKASH' as PaymentMethod,
        title: 'bKash',
        desc: isBn ? 'তাৎক্ষণিক মোবাইল পেমেন্ট' : 'Instant mobile wallet',
      },
      {
        id: 'NAGAD' as PaymentMethod,
        title: 'Nagad',
        desc: isBn ? 'দ্রুত ডিজিটাল পেমেন্ট' : 'Fast digital checkout',
      },
      {
        id: 'SSLCOMMERZ' as PaymentMethod,
        title: isBn ? 'কার্ড / SSLCommerz' : 'Card / SSLCommerz',
        desc: 'Visa, Mastercard, Amex',
      },
    ];
    const configured = publicStudio?.paymentGateways;
    if (!configured || configured.length === 0) return fallback;
    return configured.map((g) => ({
      id: g.id,
      title: isBn ? g.nameBn || g.nameEn : g.nameEn || g.nameBn,
      desc:
        g.channelType === 'CASH'
          ? isBn
            ? 'হাতে পেয়ে পরিশোধ'
            : 'Pay on delivery'
          : g.channelType === 'MFS'
            ? isBn
              ? 'তাৎক্ষণিক মোবাইল পেমেন্ট'
              : 'Instant mobile wallet'
            : 'Visa, Mastercard, Amex',
    }));
  }, [publicStudio?.paymentGateways, isBn]);

  useEffect(() => {
    const allowedSet = new Set(
      quote ? quote.allowedPaymentMethods : paymentOptions.map((o) => o.id)
    );
    if (!codAllowed) allowedSet.delete('COD');
    const available = paymentOptions.filter((o) => allowedSet.has(o.id));
    if (available.length > 0 && !available.some((o) => o.id === paymentMethod)) {
      setPaymentMethod(available[0].id);
    } else if (!codAllowed && paymentMethod === 'COD') {
      setPaymentMethod('BKASH');
    }
  }, [codAllowed, paymentMethod, paymentOptions, quote]);

  // Live server checkout quote whenever variant, quantity, division, or promo changes
  useEffect(() => {
    if (!activeVariant) return;
    let cancelled = false;
    api
      .quoteCheckout(
        [{ productId: product.id, variantId: activeVariant.id, quantity }],
        form.division,
        appliedPromo || undefined
      )
      .then((res) => {
        if (cancelled) return;
        setQuote(res);
        setQuoteError(null);
      })
      .catch((err) => {
        if (cancelled) return;
        setQuoteError(err instanceof Error ? err.message : 'Unable to calculate order total');
      });

    return () => {
      cancelled = true;
    };
  }, [product.id, activeVariant?.id, quantity, form.division, appliedPromo]);

  const scrollToSection = (sectionId: string) => {
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleBdAddressChange = (nextAddr: BdAddressSelection) => {
    const nextDivision = resolveDeliveryZoneFromAddress(nextAddr);
    setForm((prev) => ({ ...prev, bdAddress: nextAddr, division: nextDivision }));
    setFieldErrors((prev) => {
      if (!prev.bdAddress) return prev;
      const copy = { ...prev };
      delete copy.bdAddress;
      return copy;
    });
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeVariant || !canPurchase) return;

    const validation = validateShippingStep(form, { requiresShippingAddress, lang });
    if (!validation.valid) {
      setFieldErrors(validation.errors);
      setSubmitError(
        isBn
          ? 'অনুগ্রহ করে লাল চিহ্নিত প্রয়োজনীয় তথ্যগুলো সঠিকভাবে পূরণ করুন।'
          : 'Please complete the highlighted required fields before placing your order.'
      );
      return;
    }

    setFieldErrors({});
    setSubmitError(null);
    setSubmitting(true);
    try {
      const customerName = composeCustomerName(form.firstName, form.lastName);
      const fullAddress = requiresShippingAddress
        ? composeFullDeliveryAddress(form.bdAddress)
        : 'Digital Delivery (Instant Download)';
      const effectiveMethod: PaymentMethod =
        !codAllowed && paymentMethod === 'COD' ? 'BKASH' : paymentMethod;
      const idempotencyKey = `bm-land-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      const res = await api.placeOrder({
        items: [{ productId: product.id, variantId: activeVariant.id, quantity }],
        customerName,
        phone: normalizeBdPhone(form.phone),
        email: form.email.trim() || undefined,
        division: form.division,
        address: fullAddress,
        bdAddress: requiresShippingAddress ? form.bdAddress : undefined,
        paymentMethod: effectiveMethod,
        promoCode: appliedPromo || undefined,
        idempotencyKey,
      });

      setReceipt(res);
      onOrderSuccess?.(res.order, res.subOrders);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : isBn
            ? 'অর্ডার সম্পন্ন করা যায়নি। আবার চেষ্টা করুন।'
            : 'Could not place order. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const whatsappUrl = `https://wa.me/${vm.whatsappDigits}?text=${encodeURIComponent(
    isBn
      ? `আসসালামু আলাইকুম, আমি "${product.titleBn}" (${activeVariant?.labelBn || activeVariant?.labelEn || ''}) সম্পর্কে জানতে/অর্ডার করতে চাই।`
      : `Hello, I would like to order "${product.titleEn}" (${activeVariant?.labelEn || ''}).`
  )}`;

  const activePhotoUrl = vm.galleryImages[activeImageIdx] || product.imageUrl || null;
  const subtotalBdt = quote?.subtotalBdt ?? unitPrice * quantity;
  const discountBdt = quote?.promoDiscountBdt ?? 0;
  const deliveryFeeBdt = quote?.deliveryFeeBdt ?? (isDigitalFulfillment ? 0 : 70);
  const grandTotalBdt = quote?.totalPayableBdt ?? subtotalBdt - discountBdt + deliveryFeeBdt;

  const jumpLinks = [
    { id: 'landing-gallery', label: isBn ? 'গ্যালারি' : 'Gallery' },
    ...(vm.videoEmbedUrl ? [{ id: 'landing-video', label: isBn ? 'লাইভ ভিডিও' : 'Live Video' }] : []),
    { id: 'landing-features', label: isBn ? 'সুবিধাসমূহ' : 'Benefits' },
    { id: 'landing-specs', label: isBn ? 'স্পেসিফিকেশন' : 'Specs' },
    { id: 'landing-comparison', label: isBn ? 'কেন সেরা?' : 'Why Better?' },
    { id: 'landing-faq', label: isBn ? 'প্রশ্ন ও উত্তর' : 'FAQ' },
  ];

  const trustIcons = [ShieldCheck, isDigitalFulfillment ? Download : Truck, RotateCcw];

  // Dedicated post-order confirmation stage so buyer immediately sees confirmation instead of staying in sales copy
  if (receipt) {
    return (
      <main className="min-h-[75vh] bg-[#F8FAFC] py-6 sm:py-9 px-4 sm:px-6 pb-28 md:pb-12 flex items-center justify-center">
        <OrderConfirmationCard
          order={receipt.order}
          subOrders={receipt.subOrders}
          lang={lang}
          storeName={publicStudio?.general?.storeName || 'BahariMart'}
          supportWhatsappNumber={defaultHotline}
          onTrackOrder={(orderNumber, phone) =>
            onNavigate({ kind: 'track', orderNumber, phone })
          }
          onContinueShopping={() => onNavigate({ kind: 'shop' })}
          onPlaceAnotherOrder={() => {
            setReceipt(null);
            setQuantity(1);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
      </main>
    );
  }

  return (
    <main className="bg-white text-[#0F172A] pb-24 md:pb-16">
      {/* Compact Sticky Anchor Bar */}
      <div className="bg-white border-b border-slate-200/90 md:sticky md:top-16 z-20">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-12 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 overflow-x-auto no-scrollbar min-w-0">
            <AppLink
              to={{ kind: 'shop' }}
              onNavigate={onNavigate}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-[#0F172A] shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isBn ? 'শপ' : 'Shop'}</span>
            </AppLink>
            <span className="text-slate-300 shrink-0" aria-hidden="true">
              |
            </span>
            <nav
              aria-label={isBn ? 'ল্যান্ডিং পেইজ নেভিগেশন' : 'Landing page sections'}
              className="flex items-center gap-4 text-xs font-medium text-slate-600 shrink-0"
            >
              {jumpLinks.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => scrollToSection(item.id)}
                  className="hover:text-[#0F172A] transition-colors whitespace-nowrap cursor-pointer"
                >
                  {item.label}
                </button>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden sm:inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-semibold transition-colors"
            >
              <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
              <span>WhatsApp</span>
            </a>
            <button
              type="button"
              onClick={() => scrollToSection('landing-order-section')}
              className="h-8 px-3.5 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-bold transition-colors cursor-pointer"
            >
              {isBn ? 'অর্ডার করুন' : 'Order Now'}
            </button>
          </div>
        </div>
      </div>

      {/* SECTION 1: Deep Navy Architectural Hero */}
      <section className="bg-gradient-to-br from-[#0A1629] via-[#102442] to-[#0B1B33] text-white pt-8 pb-16 sm:pt-12 sm:pb-20">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
          {/* Left Copy Column */}
          <div className="lg:col-span-7 space-y-5">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-white/10 border border-white/15 text-[#FACC15] text-xs font-semibold tracking-wide">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{vm.eyebrow}</span>
            </div>

            <h1 className="font-editorial text-3xl sm:text-4xl lg:text-[42px] font-bold leading-[1.18] tracking-tight text-white">
              {vm.headline}
              <span className="block text-[#FACC15] mt-1.5">{vm.headlineAccent}</span>
            </h1>

            <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-2xl">
              {vm.subheadline}
            </p>

            {/* Live Pricing Strip */}
            <div className="flex flex-wrap items-baseline gap-3 pt-1">
              <span className="font-mono-tabular text-3xl sm:text-4xl font-bold text-white">
                {formatCurrencyBdt(unitPrice, lang)}
              </span>
              {compareAt && compareAt > unitPrice && (
                <span className="font-mono-tabular text-base text-slate-400 line-through">
                  {formatCurrencyBdt(compareAt, lang)}
                </span>
              )}
              {savingsBdt > 0 && (
                <span className="px-2.5 py-1 rounded bg-[#FACC15] text-[#0A1629] text-xs font-bold font-mono-tabular">
                  {isBn
                    ? `সাশ্রয় ${formatCurrencyBdt(savingsBdt, 'bn')}`
                    : `Save ${formatCurrencyBdt(savingsBdt, 'en')}`}
                </span>
              )}
              {product.variants.length > 1 && (
                <span className="text-xs text-slate-300">
                  {isBn
                    ? `· ${formatNumber(product.variants.length, 'bn')}টি অপশন উপলব্ধ`
                    : `· ${product.variants.length} options available`}
                </span>
              )}
            </div>

            {/* Primary CTA Row */}
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <CommerceCtaButton
                variant="shop"
                size="lg"
                onClick={() => scrollToSection('landing-order-section')}
                className="min-w-[200px]"
              >
                {isBn ? 'এখনই অর্ডার করুন' : 'ORDER NOW'}
              </CommerceCtaButton>

              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-full border border-white/25 bg-white/10 hover:bg-white/15 text-white text-sm font-semibold transition-colors"
              >
                <MessageCircle className="w-4 h-4 text-[#4ADE80]" aria-hidden="true" />
                <span>{isBn ? 'WhatsApp-এ প্রশ্ন করুন' : 'Ask on WhatsApp'}</span>
              </a>
            </div>

            {/* Authentic Seller / Review Proof (Zero Fabricated Numbers) */}
            <div className="flex flex-wrap items-center gap-4 pt-2 text-xs text-slate-300">
              {avgRating !== null ? (
                <div className="inline-flex items-center gap-1.5">
                  <Star className="w-4 h-4 fill-[#FACC15] text-[#FACC15]" aria-hidden="true" />
                  <span className="font-semibold text-white font-mono-tabular">
                    {formatNumber(avgRating, lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}{' '}
                    / {formatNumber(5, lang)}
                  </span>
                  <span>
                    ({formatNumber(reviews.length, lang)}{' '}
                    {isBn ? 'যাচাইকৃত রিভিউ' : 'verified reviews'})
                  </span>
                </div>
              ) : (
                <div className="inline-flex items-center gap-1.5">
                  <BadgeCheck className="w-4 h-4 text-[#4ADE80]" aria-hidden="true" />
                  <span>
                    {isBn
                      ? `ভেরিফায়েড বিক্রেতা: ${localizeSellerName(product.sellerName, undefined, 'bn')}`
                      : `Verified Seller: ${product.sellerName}`}
                  </span>
                </div>
              )}
              <span className="text-slate-500" aria-hidden="true">
                ·
              </span>
              <span>
                {isDigitalFulfillment
                  ? isBn
                    ? 'পেমেন্টের সাথে সাথেই ডাউনলোড'
                    : 'Instant Download After Checkout'
                  : isBn
                    ? 'সারা বাংলাদেশে হোম ডেলিভারি (ক্যাশ অন ডেলিভারি)'
                    : 'Nationwide Cash on Delivery'}
              </span>
            </div>
          </div>

          {/* Right Product Showcase Card */}
          <div className="lg:col-span-5">
            <div className="bg-white rounded-2xl p-4 sm:p-5 shadow-2xl border border-white/15 text-[#0F172A]">
              <div className="relative rounded-xl overflow-hidden bg-slate-50 border border-slate-100 aspect-[4/3] flex items-center justify-center">
                {activePhotoUrl ? (
                  <img
                    src={activePhotoUrl}
                    alt={isBn ? product.titleBn : product.titleEn}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain p-2"
                  />
                ) : (
                  <ProductPlateVisual product={product} lang={lang} className="w-full h-full" />
                )}
                {savingsBdt > 0 && (
                  <div className="absolute top-3 right-3 px-2.5 py-1 rounded-md bg-[#DC2626] text-white text-xs font-bold shadow-sm font-mono-tabular">
                    {isBn
                      ? `${formatCurrencyBdt(savingsBdt, 'bn')} ছাড়`
                      : `Save ${formatCurrencyBdt(savingsBdt, 'en')}`}
                  </div>
                )}
              </div>

              <div className="mt-4 flex items-center justify-between gap-3 pt-3 border-t border-slate-100">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 truncate">
                    {isBn ? product.titleBn : product.titleEn}
                  </p>
                  <p className="text-[11px] text-slate-500 truncate mt-0.5">
                    {isDigitalFulfillment
                      ? isBn
                        ? 'তাৎক্ষণিক ডিজিটাল ডেলিভারি'
                        : 'Instant digital delivery'
                      : isBn
                        ? 'ঢাকায় ২৪–৪৮ ঘণ্টা · সারাদেশে হোম ডেলিভারি'
                        : '24–48h Dhaka · Nationwide Courier'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => scrollToSection('landing-order-section')}
                  className="shrink-0 h-9 px-3.5 rounded-lg bg-[#0B172A] hover:bg-[#1E293B] text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  {isBn ? 'অর্ডার ফর্ম' : 'Order Form'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 2: Overlapping 3-Column Guarantee & Trust Strip */}
      <section className="max-w-[1140px] mx-auto px-4 sm:px-6 -mt-8 relative z-10">
        <div className="bg-[#152B4D] text-white rounded-2xl shadow-lg border border-white/10 grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-white/10">
          {vm.trustHighlights.slice(0, 3).map((item, idx) => {
            const Icon = trustIcons[idx % trustIcons.length];
            return (
              <div key={idx} className="px-5 py-4 flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-white/10 flex items-center justify-center shrink-0">
                  <Icon className="w-4.5 h-4.5 text-[#FACC15]" aria-hidden="true" />
                </div>
                <p className="text-sm font-semibold text-white leading-snug">{item}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* SECTION 3: Real Product Photo Gallery */}
      <section id="landing-gallery" className="max-w-[1140px] mx-auto px-4 sm:px-6 py-12 sm:py-16 scroll-mt-16">
        <div className="text-center max-w-2xl mx-auto mb-8">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#1A65C2]">
            {isBn ? 'প্রোডাক্ট গ্যালারি' : 'Product Gallery'}
          </p>
          <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-[#0F172A] mt-1">
            {isBn ? 'অরিজিনাল পণ্যের বাস্তব ছবি দেখুন' : 'Inspect Every Detail Up Close'}
          </h2>
        </div>

        <div className="max-w-3xl mx-auto space-y-4">
          <div className="rounded-2xl overflow-hidden bg-slate-50 border border-slate-200 aspect-[16/10] flex items-center justify-center">
            {activePhotoUrl ? (
              <img
                src={activePhotoUrl}
                alt={isBn ? product.titleBn : product.titleEn}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain p-4"
              />
            ) : (
              <ProductPlateVisual product={product} lang={lang} className="w-full h-full" />
            )}
          </div>

          {vm.galleryImages.length > 1 && (
            <div className="flex items-center justify-center gap-2.5 flex-wrap">
              {vm.galleryImages.map((imgUrl, idx) => (
                <button
                  key={imgUrl}
                  type="button"
                  onClick={() => setActiveImageIdx(idx)}
                  aria-label={`${isBn ? 'ছবি' : 'Photo'} ${idx + 1}`}
                  className={`w-16 h-16 sm:w-20 sm:h-20 rounded-xl overflow-hidden border-2 transition-all cursor-pointer bg-white ${
                    activeImageIdx === idx
                      ? 'border-[#1A65C2] ring-2 ring-[#1A65C2]/20'
                      : 'border-slate-200 hover:border-slate-400'
                  }`}
                >
                  <img
                    src={imgUrl}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* SECTION 4: Optional Live Video Demo (Rendered ONLY when valid YouTube URL is set) */}
      {vm.videoEmbedUrl && (
        <section
          id="landing-video"
          className="bg-[#0B172A] text-white py-12 sm:py-16 scroll-mt-16"
        >
          <div className="max-w-[960px] mx-auto px-4 sm:px-6 space-y-6">
            <div className="text-center">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#FACC15]">
                {isBn ? 'লাইভ ডেমো ভিডিও' : 'Live Video Demo'}
              </p>
              <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-white mt-1">
                {vm.videoTitle}
              </h2>
            </div>
            <div className="rounded-2xl overflow-hidden border border-white/15 shadow-2xl aspect-video bg-black">
              <iframe
                src={vm.videoEmbedUrl}
                title={vm.videoTitle}
                loading="lazy"
                referrerPolicy="strict-origin-when-cross-origin"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className="w-full h-full border-0"
              />
            </div>
          </div>
        </section>
      )}

      {/* SECTION 5: Key Benefits 4-Card Grid */}
      <section
        id="landing-features"
        className="bg-[#F8FAFC] border-y border-slate-200/80 py-12 sm:py-16 scroll-mt-16"
      >
        <div className="max-w-[1140px] mx-auto px-4 sm:px-6 space-y-8">
          <div className="text-center max-w-2xl mx-auto">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#1A65C2]">
              {isBn ? 'মূল সুবিধাসমূহ' : 'Key Advantages'}
            </p>
            <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-[#0F172A] mt-1">
              {vm.featureSectionTitle}
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {vm.features.map((feat, idx) => (
              <div
                key={idx}
                className="bg-white border border-slate-200/90 rounded-xl p-5 space-y-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
              >
                <div className="w-9 h-9 rounded-lg bg-[#EFF6FF] text-[#1A65C2] flex items-center justify-center font-mono-tabular text-sm font-bold">
                  {formatPaddedNumber(idx + 1, lang)}
                </div>
                <h3 className="text-base font-bold text-[#0F172A] leading-snug">{feat.title}</h3>
                {feat.desc && (
                  <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">{feat.desc}</p>
                )}
              </div>
            ))}
          </div>

          <div className="text-center pt-2">
            <CommerceCtaButton
              variant="buy"
              size="lg"
              onClick={() => scrollToSection('landing-order-section')}
              className="min-w-[230px]"
            >
              {isBn ? 'অর্ডার ফর্মে যান' : 'PROCEED TO ORDER'}
            </CommerceCtaButton>
          </div>
        </div>
      </section>

      {/* SECTION 6: 2-Column Technical Specifications */}
      <section id="landing-specs" className="max-w-[1140px] mx-auto px-4 sm:px-6 py-12 sm:py-16 scroll-mt-16">
        <div className="text-center max-w-2xl mx-auto mb-8">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#1A65C2]">
            {isBn ? 'বিস্তারিত তথ্য' : 'Technical Specifications'}
          </p>
          <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-[#0F172A] mt-1">
            {isBn ? 'স্পেসিফিকেশন ও বিবরণ' : 'Specifications & Details'}
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-4xl mx-auto">
          {vm.specs.map((spec, idx) => (
            <div
              key={idx}
              className="flex items-start justify-between gap-4 p-4 rounded-xl bg-[#F8FAFC] border border-slate-200/80"
            >
              <span className="text-xs sm:text-sm font-medium text-slate-600">{spec.label}</span>
              <span className="text-xs sm:text-sm font-semibold text-[#0F172A] text-right">
                {spec.value}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* SECTION 7: Honest Side-by-Side Comparison */}
      <section
        id="landing-comparison"
        className="bg-[#F8FAFC] border-y border-slate-200/80 py-12 sm:py-16 scroll-mt-16"
      >
        <div className="max-w-[1040px] mx-auto px-4 sm:px-6 space-y-8">
          <div className="text-center max-w-2xl mx-auto">
            <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-[#0F172A]">
              {vm.comparison.title}
            </h2>
            <p className="text-sm text-slate-600 mt-1.5">{vm.comparison.subtitle}</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Ordinary Alternatives */}
            <div className="bg-white border border-rose-200 rounded-2xl p-6 space-y-4">
              <div className="flex items-center gap-2.5 pb-3 border-b border-rose-100">
                <XCircle className="w-5 h-5 text-rose-600 shrink-0" aria-hidden="true" />
                <h3 className="text-base font-bold text-rose-950">{vm.comparison.oldLabel}</h3>
              </div>
              <ul className="space-y-3">
                {vm.comparison.oldPoints.map((pt, i) => (
                  <li key={i} className="flex items-start gap-2.5 text-sm text-slate-700">
                    <XCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Our Verified Product */}
            <div className="bg-white border-2 border-emerald-500 rounded-2xl p-6 space-y-4 shadow-sm">
              <div className="flex items-center gap-2.5 pb-3 border-b border-emerald-100">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" aria-hidden="true" />
                <h3 className="text-base font-bold text-emerald-950">{vm.comparison.newLabel}</h3>
              </div>
              <ul className="space-y-3">
                {vm.comparison.newPoints.map((pt, i) => (
                  <li key={i} className="flex items-start gap-2.5 text-sm text-slate-800 font-medium">
                    <CheckCircle2
                      className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>{pt}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 8: Interactive FAQ Accordion */}
      <section id="landing-faq" className="max-w-[900px] mx-auto px-4 sm:px-6 py-12 sm:py-16 scroll-mt-16">
        <div className="text-center mb-8">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#1A65C2]">
            <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{isBn ? 'সাধারণ প্রশ্নাবলি' : 'Frequently Asked Questions'}</span>
          </div>
          <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-[#0F172A] mt-1">
            {isBn ? 'অর্ডার করার আগে যা জানতে চান' : 'Common Questions Answered'}
          </h2>
        </div>

        <div className="space-y-2.5">
          {vm.faqs.map((item, idx) => {
            const isOpen = openFaqIdx === idx;
            return (
              <div
                key={idx}
                className="border border-slate-200 rounded-xl bg-white overflow-hidden"
              >
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                  className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left cursor-pointer hover:bg-slate-50 transition-colors"
                >
                  <span className="text-sm font-semibold text-[#0F172A]">{item.q}</span>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>
                {isOpen && (
                  <div className="px-5 pb-4 text-sm text-slate-600 leading-relaxed border-t border-slate-100 pt-3">
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* SECTION 9: Embedded Express Order Form */}
      <section
        id="landing-order-section"
        className="bg-[#EEF2F7] border-t border-slate-200 py-12 sm:py-16 scroll-mt-14"
      >
        <div className="max-w-[1160px] mx-auto px-4 sm:px-6">
          <div className="text-center max-w-2xl mx-auto mb-8">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#DC2626]">
              <PackageCheck className="w-4 h-4" aria-hidden="true" />
              <span>{isBn ? 'এক্সপ্রেস অর্ডার ফর্ম' : 'Express Order Form'}</span>
            </span>
            <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-[#0F172A] mt-1">
              {vm.orderSectionTitle}
            </h2>
            <p className="text-sm text-slate-600 mt-1.5">{vm.orderSectionSubtitle}</p>
          </div>

          <form
            onSubmit={handleSubmitOrder}
            className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
          >
              {/* Left 7 Columns: Variant Selection + Customer & Delivery Form + Payment */}
              <div className="lg:col-span-7 bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 space-y-6 shadow-sm">
                {/* Step 1: Variant Selection */}
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-[#0B172A] text-white text-xs font-bold flex items-center justify-center font-mono-tabular">
                      {formatNumber(1, lang)}
                    </span>
                    <h3 className="text-sm font-bold text-[#0F172A]">
                      {isBn ? 'পণ্য / ভ্যারিয়েন্ট নির্বাচন করুন' : 'Choose Your Option / Variant'}
                    </h3>
                  </div>

                  <div
                    role="radiogroup"
                    aria-label={isBn ? 'পণ্য ভ্যারিয়েন্ট' : 'Product Variant'}
                    className="space-y-2.5"
                  >
                    {product.variants.map((v) => {
                      const vSelected = v.id === activeVariant?.id;
                      const vUnlimited = isVariantUnlimitedStock(product, v);
                      const vAvail = Math.max(0, v.stock - v.reservedStock);
                      const vInStock = vUnlimited || vAvail > 0;
                      const vSave =
                        v.compareAtBdt && v.compareAtBdt > v.priceBdt
                          ? v.compareAtBdt - v.priceBdt
                          : 0;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          role="radio"
                          aria-checked={vSelected}
                          disabled={!vInStock}
                          onClick={() => {
                            setSelectedVariantId(v.id);
                            setQuantity(1);
                          }}
                          className={`w-full p-3.5 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                            vSelected
                              ? 'border-[#1A65C2] bg-[#EFF6FF] ring-1 ring-[#1A65C2]/20'
                              : 'border-slate-200 hover:border-slate-300 bg-white'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                                vSelected ? 'border-[#1A65C2]' : 'border-slate-300'
                              }`}
                            >
                              {vSelected && (
                                <span className="w-2 h-2 rounded-full bg-[#1A65C2]" />
                              )}
                            </span>
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-[#0F172A] truncate">
                                {isBn ? v.labelBn || v.labelEn : v.labelEn}
                              </p>
                              <p className="text-[11px] text-slate-500">
                                {vInStock
                                  ? vUnlimited
                                    ? isBn
                                      ? 'ডিজিটাল ইনস্ট্যান্ট ডেলিভারি'
                                      : 'Instant Digital Delivery'
                                    : isBn
                                      ? 'স্টকে আছে'
                                      : 'In Stock'
                                  : isBn
                                    ? 'স্টক শেষ'
                                    : 'Out of Stock'}
                              </p>
                            </div>
                          </div>

                          <div className="text-right shrink-0">
                            <p className="text-sm font-bold text-[#0F172A] font-mono-tabular">
                              {formatCurrencyBdt(v.priceBdt, lang)}
                            </p>
                            {vSave > 0 && (
                              <p className="text-[11px] font-semibold text-emerald-700 font-mono-tabular">
                                {isBn
                                  ? `সাশ্রয় ${formatCurrencyBdt(vSave, 'bn')}`
                                  : `Save ${formatCurrencyBdt(vSave, 'en')}`}
                              </p>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Step 2: Customer Details & Bangladesh Address */}
                <div className="space-y-4 pt-4 border-t border-slate-100">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-[#0B172A] text-white text-xs font-bold flex items-center justify-center font-mono-tabular">
                      {formatNumber(2, lang)}
                    </span>
                    <h3 className="text-sm font-bold text-[#0F172A]">
                      {isBn ? 'আপনার ডেলিভারি তথ্য দিন' : 'Your Contact & Delivery Information'}
                    </h3>
                  </div>

                  {/* Mobile Number First for Instant Autofill */}
                  <div>
                    <label
                      htmlFor="land-phone"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      {isBn ? 'মোবাইল নম্বর (১১ ডিজিট) *' : 'BD Mobile Number (11 digits) *'}
                    </label>
                    <div className="relative">
                      <Phone
                        className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="land-phone"
                        type="tel"
                        required
                        value={form.phone}
                        onChange={(e) => {
                          setForm((prev) => ({ ...prev, phone: e.target.value }));
                          setFieldErrors((prev) => ({ ...prev, phone: undefined }));
                        }}
                        placeholder="01XXXXXXXXX"
                        className={`w-full h-11 pl-9 pr-10 rounded-lg border text-sm font-mono-tabular text-[#0F172A] focus:outline-none ${
                          fieldErrors.phone
                            ? 'border-rose-400 bg-rose-50/40'
                            : 'border-slate-300 focus:border-[#1A65C2]'
                        }`}
                      />
                      {autofillLoading && (
                        <Loader2
                          className="w-4 h-4 text-[#1A65C2] animate-spin absolute right-3 top-1/2 -translate-y-1/2"
                          aria-hidden="true"
                        />
                      )}
                    </div>
                    {autofilledPhone && (
                      <p className="text-[11px] text-emerald-700 font-medium mt-1">
                        {isBn
                          ? 'পূর্বের তথ্য স্বয়ংক্রিয়ভাবে পূরণ হয়েছে — প্রয়োজনে পরিবর্তন করতে পারবেন।'
                          : 'Saved customer profile auto-filled — you can edit any field below.'}
                      </p>
                    )}
                    {fieldErrors.phone && (
                      <p className="text-xs text-rose-600 mt-1">{fieldErrors.phone}</p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="land-first-name"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        {isBn ? 'আপনার নাম *' : 'First Name *'}
                      </label>
                      <div className="relative">
                        <User
                          className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                          aria-hidden="true"
                        />
                        <input
                          id="land-first-name"
                          type="text"
                          required
                          value={form.firstName}
                          onChange={(e) => {
                            setForm((prev) => ({ ...prev, firstName: e.target.value }));
                            setFieldErrors((prev) => ({ ...prev, firstName: undefined }));
                          }}
                          placeholder={isBn ? 'সম্পূর্ণ নাম' : 'Full name'}
                          className={`w-full h-10 pl-9 pr-3 rounded-lg border text-sm text-[#0F172A] focus:outline-none ${
                            fieldErrors.firstName
                              ? 'border-rose-400 bg-rose-50/40'
                              : 'border-slate-300 focus:border-[#1A65C2]'
                          }`}
                        />
                      </div>
                      {fieldErrors.firstName && (
                        <p className="text-xs text-rose-600 mt-1">{fieldErrors.firstName}</p>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="land-last-name"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        {isBn ? 'পদবি / শেষাংশ (ঐচ্ছিক)' : 'Last Name (Optional)'}
                      </label>
                      <input
                        id="land-last-name"
                        type="text"
                        value={form.lastName}
                        onChange={(e) => setForm((prev) => ({ ...prev, lastName: e.target.value }))}
                        placeholder={isBn ? 'ঐচ্ছিক' : 'Optional'}
                        className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm text-[#0F172A] focus:outline-none focus:border-[#1A65C2]"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="land-email"
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      {requiresShippingAddress
                        ? isBn
                          ? 'ইমেইল (ঐচ্ছিক — ইনভয়েসের জন্য)'
                          : 'Email (Optional — for invoice)'
                        : isBn
                          ? 'ইমেইল (ডাউনলোড লিংকের জন্য আবশ্যক) *'
                          : 'Email (Required for instant download) *'}
                    </label>
                    <div className="relative">
                      <Mail
                        className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="land-email"
                        type="email"
                        required={!requiresShippingAddress}
                        value={form.email}
                        onChange={(e) => {
                          setForm((prev) => ({ ...prev, email: e.target.value }));
                          setFieldErrors((prev) => ({ ...prev, email: undefined }));
                        }}
                        placeholder="you@example.com"
                        className={`w-full h-10 pl-9 pr-3 rounded-lg border text-sm text-[#0F172A] focus:outline-none ${
                          fieldErrors.email
                            ? 'border-rose-400 bg-rose-50/40'
                            : 'border-slate-300 focus:border-[#1A65C2]'
                        }`}
                      />
                    </div>
                    {fieldErrors.email && (
                      <p className="text-xs text-rose-600 mt-1">{fieldErrors.email}</p>
                    )}
                  </div>

                  {requiresShippingAddress && (
                    <div className="pt-1">
                      <BdAddressPicker
                        idPrefix="land-addr"
                        lang={lang}
                        value={form.bdAddress}
                        onChange={handleBdAddressChange}
                        errors={fieldErrors.bdAddress}
                      />
                    </div>
                  )}
                </div>

                {/* Step 3: Payment Method */}
                <div className="space-y-3 pt-4 border-t border-slate-100">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-[#0B172A] text-white text-xs font-bold flex items-center justify-center font-mono-tabular">
                      {formatNumber(3, lang)}
                    </span>
                    <h3 className="text-sm font-bold text-[#0F172A]">
                      {isBn ? 'পেমেন্ট মেথড নির্বাচন করুন' : 'Payment Method'}
                    </h3>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {paymentOptions
                      .filter((opt) => (opt.id === 'COD' ? codAllowed : true))
                      .map((opt) => {
                        const active = paymentMethod === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setPaymentMethod(opt.id)}
                            className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                              active
                                ? 'border-[#1A65C2] bg-[#EFF6FF]'
                                : 'border-slate-200 hover:border-slate-300 bg-white'
                            }`}
                          >
                            <div className="flex items-center gap-2">
                              <CreditCard
                                className={`w-4 h-4 shrink-0 ${
                                  active ? 'text-[#1A65C2]' : 'text-slate-400'
                                }`}
                                aria-hidden="true"
                              />
                              <span className="text-xs font-bold text-[#0F172A]">{opt.title}</span>
                            </div>
                            <p className="text-[11px] text-slate-500 mt-1">{opt.desc}</p>
                          </button>
                        );
                      })}
                  </div>
                </div>
              </div>

              {/* Right 5 Columns: Dark Bill Summary Card */}
              <div className="lg:col-span-5 bg-[#0B172A] text-white rounded-2xl p-5 sm:p-6 space-y-5 shadow-xl lg:sticky lg:top-16">
                <div className="flex items-center justify-between border-b border-white/10 pb-3.5">
                  <h3 className="text-base font-bold text-white">
                    {isBn ? 'আপনার অর্ডার সারাংশ' : 'Order Summary'}
                  </h3>
                  <span className="text-xs font-mono-tabular text-slate-400">
                    {productType === 'digital'
                      ? isBn
                        ? 'ডিজিটাল'
                        : 'Digital'
                      : form.division}
                  </span>
                </div>

                {/* Selected Item & Quantity Stepper */}
                <div className="flex items-start gap-3.5">
                  <div className="w-16 h-16 rounded-lg overflow-hidden bg-white shrink-0 border border-white/10">
                    {activePhotoUrl ? (
                      <img
                        src={activePhotoUrl}
                        alt={isBn ? product.titleBn : product.titleEn}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-contain p-1"
                      />
                    ) : (
                      <ProductPlateVisual product={product} lang={lang} className="w-full h-full" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-sm font-semibold text-white leading-snug line-clamp-2">
                      {isBn ? product.titleBn : product.titleEn}
                    </p>
                    <p className="text-xs text-slate-300">
                      {isBn
                        ? activeVariant?.labelBn || activeVariant?.labelEn
                        : activeVariant?.labelEn}
                    </p>
                    <div className="flex items-center gap-2 pt-1.5">
                      <button
                        type="button"
                        aria-label={isBn ? 'পরিমাণ কমান' : 'Decrease quantity'}
                        onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                        className="w-7 h-7 rounded-md bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <span className="w-7 text-center text-sm font-bold font-mono-tabular">
                        {formatNumber(quantity, lang)}
                      </span>
                      <button
                        type="button"
                        aria-label={isBn ? 'পরিমাণ বাড়ান' : 'Increase quantity'}
                        onClick={() =>
                          setQuantity((q) =>
                            isUnlimited ? Math.min(20, q + 1) : Math.min(Math.max(1, availableStock), q + 1)
                          )
                        }
                        className="w-7 h-7 rounded-md bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <span className="ml-auto text-sm font-bold font-mono-tabular text-[#FACC15]">
                        {formatCurrencyBdt(unitPrice * quantity, lang)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Optional Promo Code */}
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={promoDraft}
                    onChange={(e) => setPromoDraft(e.target.value.toUpperCase())}
                    placeholder={isBn ? 'প্রোমো কোড (যদি থাকে)' : 'Promo code (optional)'}
                    aria-label={isBn ? 'প্রোমো কোড' : 'Promo code'}
                    className="flex-1 h-9 px-3 rounded-lg bg-white/10 border border-white/15 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-[#FACC15]"
                  />
                  <button
                    type="button"
                    onClick={() => setAppliedPromo(promoDraft.trim().toUpperCase())}
                    className="h-9 px-3.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-semibold text-white cursor-pointer transition-colors"
                  >
                    {isBn ? 'প্রয়োগ' : 'Apply'}
                  </button>
                </div>
                {quoteError && (
                  <p className="text-xs text-amber-300">{quoteError}</p>
                )}

                {/* Itemized Totals */}
                <div className="space-y-2.5 text-sm border-t border-white/10 pt-4">
                  <div className="flex items-center justify-between text-slate-300">
                    <span>{isBn ? 'পণ্যের মূল্য' : 'Subtotal'}</span>
                    <span className="font-mono-tabular">
                      {formatCurrencyBdt(subtotalBdt, lang)}
                    </span>
                  </div>
                  {discountBdt > 0 && (
                    <div className="flex items-center justify-between text-emerald-400">
                      <span>{isBn ? 'ডিসকাউন্ট' : 'Discount'}</span>
                      <span className="font-mono-tabular">
                        -{formatCurrencyBdt(discountBdt, lang)}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between text-slate-300">
                    <span>{isBn ? 'ডেলিভারি চার্জ' : 'Delivery Charge'}</span>
                    <span className="font-mono-tabular">
                      {deliveryFeeBdt === 0
                        ? isBn
                          ? 'ফ্রি (৳০)'
                          : 'Free (৳0)'
                        : formatCurrencyBdt(deliveryFeeBdt, lang)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-base font-bold text-white border-t border-white/15 pt-3">
                    <span>{isBn ? 'সর্বমোট বিল' : 'Total Payable'}</span>
                    <span className="font-mono-tabular text-xl text-[#FACC15]">
                      {formatCurrencyBdt(grandTotalBdt, lang)}
                    </span>
                  </div>
                </div>

                {submitError && (
                  <div
                    role="alert"
                    className="p-3 rounded-lg bg-rose-500/20 border border-rose-400/40 text-xs text-rose-100"
                  >
                    {submitError}
                  </div>
                )}

                <CommerceCtaButton
                  type="submit"
                  variant="shop"
                  size="lg"
                  fullWidth
                  disabled={submitting || !canPurchase}
                >
                  {submitting
                    ? isBn
                      ? 'অর্ডার প্রসেস হচ্ছে...'
                      : 'Confirming Order...'
                    : !canPurchase
                      ? isBn
                        ? 'স্টক শেষ'
                        : 'Out of Stock'
                      : isBn
                        ? `অর্ডার কনফার্ম করুন · ${formatCurrencyBdt(grandTotalBdt, 'bn')}`
                        : `CONFIRM ORDER · ${formatCurrencyBdt(grandTotalBdt, 'en')}`}
                </CommerceCtaButton>

                <p className="text-[11px] text-slate-400 text-center leading-relaxed">
                  {isBn
                    ? 'অর্ডার কনফার্ম করলে সাথে সাথেই আপনার অর্ডার আইডি ও ইনভয়েস তৈরি হবে।'
                    : 'Your order number and invoice are generated immediately upon confirmation.'}
                </p>
              </div>
            </form>
        </div>
      </section>
    </main>
  );
}
