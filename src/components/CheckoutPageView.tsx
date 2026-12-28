import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  CreditCard,
  Loader2,
  Mail,
  MapPin,
  Percent,
  ShieldCheck,
  ShoppingBag,
  User,
  X,
} from 'lucide-react';
import {
  getVariantFulfillmentMode,
  validateBdPhone,
  type Language,
  type PaymentMethod,
} from '../shared/commerce';
import { createEmptyBdAddress, type BdAddressSelection } from '../shared/bdAddress';
import {
  composeCustomerName,
  composeFullDeliveryAddress,
  normalizeBdPhone,
  resolveDeliveryZoneFromAddress,
  resolveEffectivePaymentMethod,
  validateShippingStep,
  type CheckoutFormInput,
  type CheckoutValidationResult,
} from '../shared/checkoutFlow';
import { mergeAutofillIntoCheckoutForm } from '../shared/customerAutofill';
import type { AppRoute } from '../shared/router';
import type {
  CartLine,
  CheckoutQuoteResult,
  OfferRecord,
  OrderRecord,
  SubOrderRecord,
} from '../types/commerce';
import { formatCurrencyBdt, formatNumber } from '../shared/localeFormat';
import { api, type PublicStudioPayload } from '../lib/api';
import { CommerceCtaLink } from './CommerceCtaButton';
import { BdAddressPicker } from './BdAddressPicker';
import { useDeliveryLocation } from './DeliveryLocationContext';
import { OrderConfirmationCard } from './OrderConfirmationCard';

interface CheckoutPageViewProps {
  lang: Language;
  cart: CartLine[];
  offers: OfferRecord[];
  onOpenCart: () => void;
  onClearCart: () => void;
  onOrderSuccess: (order: OrderRecord, subOrders: SubOrderRecord[]) => void;
  onNavigate: (route: AppRoute) => void;
  publicStudio?: PublicStudioPayload | null;
  preferredPromo?: { code: string; seq: number } | null;
}

export function CheckoutPageView({
  lang,
  cart,
  offers,
  onOpenCart,
  onClearCart,
  onOrderSuccess,
  onNavigate,
  publicStudio,
  preferredPromo,
}: CheckoutPageViewProps) {
  const deliveryLocation = useDeliveryLocation();
  const [form, setForm] = useState<CheckoutFormInput>({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    bdAddress: createEmptyBdAddress(),
    division: deliveryLocation.division,
  });
  useEffect(() => {
    if (!form.bdAddress.divisionId && form.division !== deliveryLocation.division) {
      setForm((prev) => ({ ...prev, division: deliveryLocation.division }));
    }
  }, [deliveryLocation.division, form.bdAddress.divisionId, form.division]);
  const [fieldErrors, setFieldErrors] = useState<CheckoutValidationResult['errors']>({});
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('COD');
  const [promoDraft, setPromoDraft] = useState('');
  const [appliedPromo, setAppliedPromo] = useState('');
  const [quote, setQuote] = useState<CheckoutQuoteResult | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{ order: OrderRecord; subOrders: SubOrderRecord[] } | null>(
    null
  );
  const [autofillLoading, setAutofillLoading] = useState(false);
  const [autofilledPhone, setAutofilledPhone] = useState<string | null>(null);
  const [riskPreview, setRiskPreview] = useState<{
    codAllowed: boolean;
    requiresVerification: boolean;
    noticeEn: string | null;
    noticeBn: string | null;
  } | null>(null);
  const lastLookedUpPhoneRef = useRef<string>('');
  const lastCapturedSigRef = useRef<string>('');

  // Sync claimed flash-sale promo code when triggered from storefront banner
  useEffect(() => {
    const code = preferredPromo?.code?.trim().toUpperCase();
    if (!code) return;
    setPromoDraft(code);
    setAppliedPromo(code);
  }, [preferredPromo]);

  // Automatic editable customer autofill when a valid 11-digit BD mobile number is entered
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

  const { physicalCount, digitalCount } = useMemo(() => {
    let physical = 0;
    let digital = 0;
    for (const line of cart) {
      const variant = line.product.variants.find((v) => v.id === line.variantId);
      if (!variant) continue;
      if (getVariantFulfillmentMode(line.product, variant) === 'digital') {
        digital += 1;
      } else {
        physical += 1;
      }
    }
    return { physicalCount: physical, digitalCount: digital };
  }, [cart]);

  const requiresShippingAddress = quote ? quote.requiresShippingAddress : physicalCount > 0;
  const hasDigitalInCart = quote ? quote.hasDigitalItems : digitalCount > 0;
  const codAllowedByCart = quote ? quote.allowedPaymentMethods.includes('COD') : !hasDigitalInCart;
  const codAllowed = codAllowedByCart && (riskPreview ? riskPreview.codAllowed : true);

  // HelloSquare Parity: Live Incomplete Checkout capture & non-PII COD Risk Preview
  useEffect(() => {
    if (cart.length === 0 || receipt) return;
    const phoneCheck = validateBdPhone(form.phone);
    if (!phoneCheck.valid) {
      setRiskPreview(null);
      return;
    }

    const subtotalEstimate = cart.reduce((sum, line) => {
      const v = line.product.variants.find((item) => item.id === line.variantId);
      return sum + (v?.priceBdt ?? 0) * line.quantity;
    }, 0);

    const payloadSig = JSON.stringify([
      phoneCheck.normalized,
      form.firstName.trim(),
      form.lastName.trim(),
      form.division,
      form.bdAddress.districtName,
      form.bdAddress.upazilaName,
      form.bdAddress.village,
      form.bdAddress.houseName,
      cart.map((c) => `${c.product.id}:${c.variantId}:${c.quantity}`),
    ]);

    let cancelled = false;
    const timer = window.setTimeout(() => {
      api
        .getCheckoutRiskPreview(phoneCheck.normalized, subtotalEstimate)
        .then((res) => {
          if (!cancelled) setRiskPreview(res);
        })
        .catch(() => {
          // Risk preview is advisory; server enforces on submit
        });

      if (lastCapturedSigRef.current !== payloadSig) {
        lastCapturedSigRef.current = payloadSig;
        void api
          .recordIncompleteCheckout({
            phone: phoneCheck.normalized,
            customerName: composeCustomerName(form.firstName, form.lastName),
            email: form.email.trim() || undefined,
            division: form.division,
            district: form.bdAddress.districtName || undefined,
            thana: form.bdAddress.upazilaName || undefined,
            address: composeFullDeliveryAddress(form.bdAddress, lang) || undefined,
            items: cart.map((c) => ({
              productId: c.product.id,
              variantId: c.variantId,
              quantity: c.quantity,
            })),
          })
          .catch(() => {
            // Silently ignore incomplete-capture network errors
          });
      }
    }, 550);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [cart, form, lang, receipt]);

  const paymentOptions = useMemo(() => {
    const fallback = [
      {
        id: 'COD' as PaymentMethod,
        title: lang === 'bn' ? 'ক্যাশ অন ডেলিভারি' : 'Cash on Delivery',
        desc: lang === 'bn' ? 'পণ্য হাতে পেয়ে পরিশোধ' : 'Pay upon parcel delivery',
        instructions: '',
        minOrderBdt: 0,
        maxOrderBdt: null as number | null,
      },
      {
        id: 'BKASH' as PaymentMethod,
        title: lang === 'bn' ? 'বিকাশ' : 'bKash',
        desc: lang === 'bn' ? 'তাৎক্ষণিক মোবাইল পেমেন্ট' : 'Instant mobile wallet',
        instructions: '',
        minOrderBdt: 0,
        maxOrderBdt: null as number | null,
      },
      {
        id: 'NAGAD' as PaymentMethod,
        title: lang === 'bn' ? 'নগদ' : 'Nagad',
        desc: lang === 'bn' ? 'দ্রুত ডিজিটাল পেমেন্ট' : 'Fast digital checkout',
        instructions: '',
        minOrderBdt: 0,
        maxOrderBdt: null as number | null,
      },
      {
        id: 'SSLCOMMERZ' as PaymentMethod,
        title: lang === 'bn' ? 'কার্ড / এসএসএলকমার্জ' : 'Card / SSLCommerz',
        desc: lang === 'bn' ? 'ভিসা, মাস্টারকার্ড, অ্যামেক্স' : 'Visa, Mastercard, Amex',
        instructions: '',
        minOrderBdt: 0,
        maxOrderBdt: null as number | null,
      },
    ];
    const configured = publicStudio?.paymentGateways;
    if (!configured || configured.length === 0) return fallback;
    return configured.map((g) => ({
      id: g.id,
      title: lang === 'bn' ? g.nameBn || g.nameEn : g.nameEn || g.nameBn,
      desc:
        g.channelType === 'CASH'
          ? lang === 'bn'
            ? 'হাতে পেয়ে পরিশোধ'
            : 'Pay on parcel delivery'
          : g.channelType === 'MFS'
            ? lang === 'bn'
              ? 'তাৎক্ষণিক মোবাইল পেমেন্ট'
              : 'Instant mobile wallet'
            : 'Visa, Mastercard, Amex',
      instructions: lang === 'bn' ? g.instructionsBn || g.instructionsEn : g.instructionsEn || g.instructionsBn,
      minOrderBdt: g.minOrderBdt ?? 0,
      maxOrderBdt: g.maxOrderBdt ?? null,
    }));
  }, [publicStudio?.paymentGateways, lang]);

  useEffect(() => {
    const allowedSet = new Set(quote ? quote.allowedPaymentMethods : paymentOptions.map((o) => o.id));
    if (!codAllowed) allowedSet.delete('COD');
    const available = paymentOptions.filter((o) => allowedSet.has(o.id));
    if (available.length > 0 && !available.some((o) => o.id === paymentMethod)) {
      setPaymentMethod(available[0].id);
    } else if (!codAllowed && paymentMethod === 'COD') {
      setPaymentMethod('BKASH');
    }
  }, [codAllowed, paymentMethod, paymentOptions, quote]);

  useEffect(() => {
    if (cart.length === 0) {
      setQuote(null);
      return;
    }
    let cancelled = false;
    api
      .quoteCheckout(
        cart.map((c) => ({
          productId: c.product.id,
          variantId: c.variantId,
          quantity: c.quantity,
        })),
        form.division,
        appliedPromo
      )
      .then((res) => {
        if (!cancelled) {
          setQuote(res);
          setQuoteError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setQuoteError(err instanceof Error ? err.message : 'Unable to calculate order total');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [cart, form.division, appliedPromo]);

  const updateField = (
    key: 'firstName' | 'lastName' | 'email' | 'phone',
    value: string
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handleAddressChange = (nextAddr: BdAddressSelection) => {
    const resolvedZone = resolveDeliveryZoneFromAddress(nextAddr);
    setForm((prev) => ({
      ...prev,
      bdAddress: nextAddr,
      division: resolvedZone,
    }));
    if (nextAddr.divisionId) {
      deliveryLocation.setDivision(resolvedZone);
    }
    setFieldErrors((prev) => {
      if (!prev.bdAddress) return prev;
      const next = { ...prev };
      delete next.bdAddress;
      return next;
    });
  };

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    const check = validateShippingStep(form, { requiresShippingAddress, lang });
    if (!check.valid) {
      setFieldErrors(check.errors);
      return;
    }
    setFieldErrors({});
    setSubmitting(true);
    try {
      const effectiveMethod = resolveEffectivePaymentMethod(paymentMethod, codAllowed);
      const fullName = composeCustomerName(form.firstName, form.lastName);
      const fullAddress = requiresShippingAddress
        ? composeFullDeliveryAddress(form.bdAddress, lang)
        : '';

      const result = await api.placeOrder({
        items: cart.map((c) => ({
          productId: c.product.id,
          variantId: c.variantId,
          quantity: c.quantity,
        })),
        customerName: fullName,
        phone: normalizeBdPhone(form.phone),
        email: form.email.trim() || undefined,
        division: requiresShippingAddress ? form.division : 'Dhaka Metro',
        address: fullAddress,
        bdAddress: requiresShippingAddress ? form.bdAddress : undefined,
        paymentMethod: effectiveMethod,
        promoCode: appliedPromo,
        idempotencyKey: `web-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      });
      setReceipt(result);
      onClearCart();
      onOrderSuccess(result.order, result.subOrders);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unable to submit order');
    } finally {
      setSubmitting(false);
    }
  };

  // Post-order state: Serene centered OrderConfirmationCard (@kavikatiyar/order-confirmation-card)
  if (receipt) {
    return (
      <main className="min-h-[75vh] bg-[#F8FAFC] py-6 sm:py-9 px-4 sm:px-6 pb-28 md:pb-12 flex items-center justify-center">
        <OrderConfirmationCard
          order={receipt.order}
          subOrders={receipt.subOrders}
          lang={lang}
          storeName={publicStudio?.general?.storeName || 'BahariMart'}
          supportWhatsappNumber={
            publicStudio?.marketing?.whatsappBusinessNumber ||
            publicStudio?.studio?.footer?.supportPhone
          }
          onTrackOrder={(orderNumber, phone) =>
            onNavigate({ kind: 'track', orderNumber, phone })
          }
          onContinueShopping={() => onNavigate({ kind: 'home' })}
        />
      </main>
    );
  }

  // Empty cart state
  if (cart.length === 0) {
    return (
      <main className="min-h-[65vh] bg-[#FAFAFA] py-16 px-4 sm:px-6 flex items-center justify-center">
        <div className="max-w-md w-full bg-white border border-zinc-200/80 rounded-2xl p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-zinc-100 text-zinc-500 flex items-center justify-center mx-auto">
            <ShoppingBag className="w-5 h-5" aria-hidden="true" />
          </div>
          <h1 className="font-editorial text-xl font-bold text-zinc-900">
            {lang === 'bn' ? 'আপনার শপিং ব্যাগ খালি' : 'Your cart is empty'}
          </h1>
          <p className="text-sm text-zinc-500">
            {lang === 'bn'
              ? 'চেকআউট শুরু করতে শপ থেকে পণ্য যোগ করুন।'
              : 'Add items from the shop before proceeding to checkout.'}
          </p>
          <CommerceCtaLink
            variant="shop"
            size="md"
            to={{ kind: 'shop' }}
            onNavigate={onNavigate}
          >
            {lang === 'bn' ? 'শপে ফিরুন' : 'Return to Shop'}
          </CommerceCtaLink>
        </div>
      </main>
    );
  }

  const rawMerchandiseSubtotal = cart.reduce((sum, line) => {
    const v = line.product.variants.find((item) => item.id === line.variantId);
    return sum + (v?.priceBdt ?? 0) * line.quantity;
  }, 0);

  return (
    <main className="bg-[#FAFAF8] py-7 sm:py-9 pb-20">
      <div className="max-w-[1160px] mx-auto px-4 sm:px-6 space-y-6">
        {/* Centered Checkout Header + Breadcrumb + Account Prompt */}
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={onOpenCart}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#52525B] hover:text-[#14532D] transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{lang === 'bn' ? 'কার্ট এডিট করুন' : 'Edit Cart'}</span>
            </button>

            <div className="inline-flex items-center gap-1.5 text-xs text-[#52525B]">
              <button
                type="button"
                onClick={() => onNavigate({ kind: 'home' })}
                className="hover:text-[#14532D] cursor-pointer"
              >
                {lang === 'bn' ? 'হোম' : 'Home'}
              </button>
              <ChevronRight className="w-3.5 h-3.5 text-[#A1A1AA]" aria-hidden="true" />
              <span className="font-semibold text-[#18181B]">
                {lang === 'bn' ? 'চেকআউট' : 'Checkout'}
              </span>
            </div>
          </div>

          <div className="text-center space-y-1.5">
            <h1 className="font-editorial text-2xl sm:text-3xl font-bold tracking-tight text-[#18181B]">
              {lang === 'bn' ? 'চেকআউট' : 'Checkout'}
            </h1>
            <p className="text-xs sm:text-sm text-[#52525B]">
              {lang === 'bn'
                ? 'ডেলিভারি ঠিকানা ও পেমেন্ট পদ্ধতি দিয়ে কয়েক সেকেন্ডেই অর্ডার সম্পন্ন করুন'
                : 'Complete your shipping address and payment method in one fast step'}
            </p>
          </div>

          <div className="bg-white border border-[#E5E4DF] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="text-[#52525B]">
              {lang === 'bn'
                ? 'আগে থেকেই অ্যাকাউন্ট আছে? দ্রুত অর্ডার ও ট্র্যাকিংয়ের জন্য লগইন করুন।'
                : 'Have an account? Sign in for saved addresses & instant tracking.'}
            </span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate({ kind: 'account' })}
                className="font-semibold text-[#14532D] hover:underline cursor-pointer"
              >
                {lang === 'bn' ? 'লগইন / রেজিস্টার' : 'Login / Register'}
              </button>
              <span className="inline-flex items-center gap-1 text-[#15803D] font-semibold">
                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>SSL Secured</span>
              </span>
            </div>
          </div>
        </div>

        {/* 2-Column Split: Left Shipping + Payment | Right Sticky Order Summary */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT COLUMN: Delivery & Payment Together on One Page */}
          <form
            onSubmit={handlePlaceOrder}
            noValidate
            className="lg:col-span-7 xl:col-span-8 space-y-5"
          >
            {/* SECTION 1: Delivery / Contact Information */}
            <section className="bg-white border border-[#E5E4DF] rounded-2xl p-5 sm:p-7 space-y-5">
              <div className="flex items-center gap-2.5 pb-2 border-b border-[#E5E4DF]/70">
                <MapPin className="w-4 h-4 text-[#14532D]" aria-hidden="true" />
                <h2 className="font-editorial text-base sm:text-lg font-bold text-[#18181B]">
                  {requiresShippingAddress
                    ? lang === 'bn'
                      ? '১. ডেলিভারি ঠিকানা ও যোগাযোগ'
                      : '1. Shipping Address & Contact'
                    : lang === 'bn'
                      ? '১. ডিজিটাল ডেলিভারি ও যোগাযোগ'
                      : '1. Contact & Instant Delivery'}
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="chk-phone"
                    className="block text-xs font-semibold text-[#18181B] mb-1.5"
                  >
                    {lang === 'bn' ? 'মোবাইল নম্বর *' : 'Mobile Number *'}
                  </label>
                  <div className="relative flex items-center">
                    <span className="h-11 px-3 rounded-l-lg border border-r-0 border-[#E5E4DF] bg-[#F3F2EE] text-xs font-bold font-mono-tabular text-[#18181B] inline-flex items-center shrink-0">
                      +88
                    </span>
                    <input
                      id="chk-phone"
                      type="tel"
                      required
                      value={form.phone}
                      onChange={(e) => updateField('phone', e.target.value)}
                      placeholder="017XXXXXXXX"
                      className={`w-full h-11 px-3 pr-9 rounded-r-lg border text-sm font-mono-tabular text-[#18181B] placeholder:text-[#A1A1AA] focus:outline-none transition-colors ${
                        fieldErrors.phone
                          ? 'border-red-400 focus:border-red-600'
                          : 'border-[#E5E4DF] focus:border-[#14532D]'
                      }`}
                    />
                    {autofillLoading && (
                      <Loader2
                        className="w-4 h-4 text-[#14532D] animate-spin absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  {fieldErrors.phone ? (
                    <p className="mt-1 text-xs text-red-600">{fieldErrors.phone}</p>
                  ) : autofilledPhone ? (
                    <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-emerald-700">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        {lang === 'bn'
                          ? 'পূর্বের সংরক্ষিত তথ্য স্বয়ংক্রিয়ভাবে পূরণ হয়েছে — প্রয়োজনে পরিবর্তন করুন।'
                          : 'Saved customer details filled automatically — feel free to edit.'}
                      </span>
                    </p>
                  ) : (
                    <p className="mt-1 text-[11px] text-zinc-500">
                      {lang === 'bn'
                        ? 'পূর্বের কাস্টমার হলে মোবাইল নম্বর দিলেই নাম ও ঠিকানা চলে আসবে।'
                        : 'Returning customer? Enter your mobile number to auto-fill details.'}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="chk-email"
                    className="block text-xs font-medium text-zinc-700 mb-1.5"
                  >
                    {requiresShippingAddress
                      ? lang === 'bn'
                        ? 'ইমেইল (ঐচ্ছিক)'
                        : 'Email (Optional)'
                      : lang === 'bn'
                        ? 'ইমেইল *'
                        : 'Email *'}
                  </label>
                  <div className="relative">
                    <Mail
                      className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="chk-email"
                      type="email"
                      required={!requiresShippingAddress}
                      value={form.email}
                      onChange={(e) => updateField('email', e.target.value)}
                      placeholder="you@example.com"
                      className={`w-full h-11 pl-9 pr-3.5 rounded-lg border text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none transition-colors ${
                        fieldErrors.email
                          ? 'border-red-400 focus:border-red-600'
                          : 'border-zinc-200 focus:border-zinc-900'
                      }`}
                    />
                  </div>
                  {fieldErrors.email && (
                    <p className="mt-1 text-xs text-red-600">{fieldErrors.email}</p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="chk-first-name"
                    className="block text-xs font-medium text-zinc-700 mb-1.5"
                  >
                    {lang === 'bn' ? 'প্রথম নাম *' : 'First Name *'}
                  </label>
                  <div className="relative">
                    <User
                      className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="chk-first-name"
                      type="text"
                      required
                      value={form.firstName}
                      onChange={(e) => updateField('firstName', e.target.value)}
                      placeholder={lang === 'bn' ? 'যেমন: মাহমুদুল' : 'Mahmudul'}
                      className={`w-full h-11 pl-9 pr-3.5 rounded-lg border text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none transition-colors ${
                        fieldErrors.firstName
                          ? 'border-red-400 focus:border-red-600'
                          : 'border-zinc-200 focus:border-zinc-900'
                      }`}
                    />
                  </div>
                  {fieldErrors.firstName && (
                    <p className="mt-1 text-xs text-red-600">{fieldErrors.firstName}</p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="chk-last-name"
                    className="block text-xs font-medium text-zinc-700 mb-1.5"
                  >
                    {lang === 'bn' ? 'শেষ নাম' : 'Last Name'}
                  </label>
                  <input
                    id="chk-last-name"
                    type="text"
                    value={form.lastName}
                    onChange={(e) => updateField('lastName', e.target.value)}
                    placeholder={lang === 'bn' ? 'যেমন: হাসান' : 'Hasan'}
                    className="w-full h-11 px-3.5 rounded-lg border border-zinc-200 focus:border-zinc-900 text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none transition-colors"
                  />
                </div>
              </div>

              {requiresShippingAddress ? (
                <BdAddressPicker
                  idPrefix="chk"
                  lang={lang}
                  value={form.bdAddress}
                  onChange={handleAddressChange}
                  errors={fieldErrors.bdAddress}
                />
              ) : (
                <div className="p-4 rounded-xl bg-zinc-50 border border-zinc-200/80 text-xs text-zinc-600">
                  {lang === 'bn'
                    ? 'ডিজিটাল অর্ডারে কুরিয়ার ঠিকানার প্রয়োজন নেই—পেমেন্টের সাথে সাথেই ফাইল ডাউনলোড আনলক হবে (৳০ ডেলিভারি চার্জ)।'
                    : 'No physical shipping address required. Your digital files unlock immediately after payment (৳0 delivery).'}
                </div>
              )}
            </section>

            {/* SECTION 2: Payment Method & Submit */}
            <section className="bg-white border border-[#E5E4DF] rounded-2xl p-5 sm:p-7 space-y-5">
              <div className="flex items-center gap-2.5 pb-2 border-b border-[#E5E4DF]/70">
                <CreditCard className="w-4 h-4 text-[#14532D]" aria-hidden="true" />
                <h2 className="font-editorial text-base sm:text-lg font-bold text-[#18181B]">
                  {lang === 'bn' ? '২. পেমেন্ট পদ্ধতি' : '2. Payment Method'}
                </h2>
              </div>

              {riskPreview && (riskPreview.noticeEn || riskPreview.noticeBn) && (
                <div
                  className={`p-3.5 rounded-lg border text-xs flex items-start gap-2.5 ${
                    !riskPreview.codAllowed
                      ? 'bg-red-50 border-red-200 text-red-800'
                      : 'bg-[#FEF6EC] border-[#F5D5AD] text-[#9A4206]'
                  }`}
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{lang === 'bn' ? riskPreview.noticeBn : riskPreview.noticeEn}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {paymentOptions.map((opt) => {
                  const zoneDisabled = quote ? !quote.allowedPaymentMethods.includes(opt.id) : false;
                  const amountOutOfRange =
                    (opt.minOrderBdt > 0 && rawMerchandiseSubtotal < opt.minOrderBdt) ||
                    (opt.maxOrderBdt !== null && rawMerchandiseSubtotal > opt.maxOrderBdt);
                  const disabled = (opt.id === 'COD' && !codAllowed) || zoneDisabled || amountOutOfRange;
                  const selected = paymentMethod === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => !disabled && setPaymentMethod(opt.id)}
                      className={`p-4 rounded-xl border text-left transition-all flex items-start justify-between gap-3 ${
                        disabled
                          ? 'border-[#E5E4DF] bg-[#F3F2EE] text-[#A1A1AA] opacity-60 cursor-not-allowed'
                          : selected
                            ? 'border-[#14532D] bg-[#EDF5F0] text-[#18181B] cursor-pointer shadow-2xs'
                            : 'border-[#E5E4DF] bg-white hover:border-[#14532D]/60 text-[#18181B] cursor-pointer'
                      }`}
                    >
                      <div>
                        <p className="text-sm font-bold">{opt.title}</p>
                        <p className="text-xs mt-0.5 text-[#52525B]">{opt.desc}</p>
                      </div>
                      <span
                        className={`w-4 h-4 rounded-full border mt-0.5 flex items-center justify-center shrink-0 ${
                          selected ? 'border-[#14532D] bg-[#14532D]' : 'border-[#CFCBC2]'
                        }`}
                      >
                        {selected && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                      </span>
                    </button>
                  );
                })}
              </div>

              {(() => {
                const activeOpt = paymentOptions.find((o) => o.id === paymentMethod);
                if (!activeOpt?.instructions) return null;
                return (
                  <p className="text-xs text-[#52525B] bg-[#F3F2EE] border border-[#E5E4DF] rounded-lg px-4 py-2.5">
                    {activeOpt.instructions}
                  </p>
                );
              })()}

              {!codAllowedByCart && (
                <p className="text-xs text-[#9A4206] bg-[#FEF6EC] border border-[#F5D5AD] rounded-lg px-4 py-3">
                  {lang === 'bn'
                    ? 'কার্টে ডিজিটাল পণ্য বা ই-বুক থাকায় ক্যাশ অন ডেলিভারি (COD) প্রযোজ্য নয়। অনলাইন পেমেন্ট নির্বাচন করুন।'
                    : 'Cash on Delivery is unavailable because your cart contains digital items. Please choose an online payment method.'}
                </p>
              )}

              {quote && quote.vendorSplits.length > 1 && (
                <p className="text-xs text-[#52525B]">
                  {lang === 'bn'
                    ? `অর্ডারটি ${formatNumber(quote.vendorSplits.length, 'bn')}টি ভেন্ডরের মাধ্যমে আলাদাভাবে প্রসেস হবে।`
                    : `This order will be fulfilled across ${quote.vendorSplits.length} verified vendors.`}
                </p>
              )}

              {submitError && (
                <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                  {submitError}
                </div>
              )}

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={submitting || !quote}
                  className="w-full py-3.5 px-7 bg-[#14532D] hover:bg-[#0F3F22] text-white text-sm font-bold tracking-wide rounded-lg transition-colors cursor-pointer disabled:opacity-50 shadow-xs"
                >
                  {submitting
                    ? lang === 'bn'
                      ? 'অর্ডার জমা হচ্ছে...'
                      : 'Submitting Order...'
                    : `${lang === 'bn' ? 'অর্ডার কনফার্ম করুন' : 'Confirm Order'} · ${formatCurrencyBdt(
                        quote?.totalPayableBdt ?? rawMerchandiseSubtotal,
                        lang
                      )}`}
                </button>
              </div>
            </section>
          </form>

          {/* RIGHT COLUMN: Sticky Order Summary (@preetsuthar17/checkout-block) */}
          <aside className="lg:col-span-5 xl:col-span-4 lg:sticky lg:top-24 bg-white border border-zinc-200/80 rounded-2xl p-6 space-y-5">
            <div className="flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-zinc-900" aria-hidden="true" />
              <h2 className="font-editorial text-base font-bold text-zinc-900">
                {lang === 'bn' ? 'অর্ডার সামারি' : 'Order Summary'}
              </h2>
            </div>

            {/* Itemized List with Corner Quantity Badge */}
            <div className="space-y-3.5">
              {cart.map((line) => {
                const variant = line.product.variants.find((v) => v.id === line.variantId);
                if (!variant) return null;
                const lineTotal = variant.priceBdt * line.quantity;
                return (
                  <div
                    key={`${line.product.id}:${line.variantId}`}
                    className="flex items-center gap-3.5"
                  >
                    <div className="relative w-12 h-12 rounded-lg bg-zinc-100 border border-zinc-200/80 shrink-0">
                      {line.product.imageUrl ? (
                        <img
                          src={line.product.imageUrl}
                          alt={lang === 'bn' ? line.product.titleBn : line.product.titleEn}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover rounded-lg"
                        />
                      ) : (
                        <div className="w-full h-full rounded-lg flex items-center justify-center text-xs font-bold text-zinc-400">
                          {(line.product.titleEn || 'BM').slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <span className="absolute -top-1.5 -right-1.5 min-w-5 h-5 px-1 rounded-md bg-zinc-900 text-white text-[10px] font-mono-tabular font-semibold flex items-center justify-center">
                        {formatNumber(line.quantity, lang)}
                      </span>
                    </div>

                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-zinc-900 truncate">
                        {lang === 'bn' ? line.product.titleBn : line.product.titleEn}
                      </p>
                      <p className="text-xs font-mono-tabular text-zinc-500">
                        {formatCurrencyBdt(variant.priceBdt, lang)}
                        {variant.compareAtBdt && variant.compareAtBdt > variant.priceBdt && (
                          <span className="ml-1.5 line-through text-zinc-400">
                            {formatCurrencyBdt(variant.compareAtBdt, lang)}
                          </span>
                        )}
                      </p>
                    </div>

                    <span className="text-sm font-semibold font-mono-tabular text-zinc-900 shrink-0">
                      {formatCurrencyBdt(lineTotal, lang)}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Promo / Coupon Code Section */}
            <div className="pt-2 space-y-2.5">
              {appliedPromo && quote?.promoCodeApplied ? (
                <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200/80 text-emerald-800 text-xs font-medium">
                  <span className="inline-flex items-center gap-2 font-mono-tabular">
                    <Percent className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                    <span>{quote.promoCodeApplied}</span>
                  </span>
                  <button
                    type="button"
                    aria-label="Remove promo code"
                    onClick={() => {
                      setAppliedPromo('');
                      setPromoDraft('');
                    }}
                    className="p-0.5 text-emerald-700 hover:text-emerald-950 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <label htmlFor="checkout-promo" className="sr-only">
                    {lang === 'bn' ? 'প্রোমো কোড' : 'Promo code'}
                  </label>
                  <input
                    id="checkout-promo"
                    type="text"
                    value={promoDraft}
                    onChange={(e) => setPromoDraft(e.target.value)}
                    placeholder={
                      offers[0]
                        ? lang === 'bn'
                          ? `প্রোমো কোড (যেমন: ${offers[0].code})`
                          : `Promo code (e.g. ${offers[0].code})`
                        : lang === 'bn'
                          ? 'প্রোমো কোড লিখুন'
                          : 'Enter promo code'
                    }
                    className="flex-1 h-10 px-3 rounded-lg border border-zinc-200 focus:border-zinc-900 text-xs text-zinc-900 placeholder:text-zinc-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setAppliedPromo(promoDraft.trim())}
                    className="px-3.5 h-10 rounded-lg border border-zinc-200 bg-zinc-50 hover:bg-zinc-100 text-xs font-medium text-zinc-900 transition-colors cursor-pointer"
                  >
                    {lang === 'bn' ? 'প্রয়োগ' : 'Apply'}
                  </button>
                </div>
              )}

              {offers.length > 0 && !quote?.promoCodeApplied && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-500">
                  <span>{lang === 'bn' ? 'অফার:' : 'Available:'}</span>
                  {offers.slice(0, 3).map((offer) => (
                    <button
                      key={offer.id}
                      type="button"
                      onClick={() => {
                        setPromoDraft(offer.code);
                        setAppliedPromo(offer.code);
                      }}
                      className="font-mono-tabular font-medium text-zinc-700 hover:text-zinc-900 underline underline-offset-2 cursor-pointer"
                    >
                      {offer.code}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {quoteError && (
              <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {quoteError}
              </p>
            )}

            {/* Totals Breakdown */}
            <div className="pt-4 border-t border-zinc-200/80 space-y-2 text-sm tabular-nums">
              <div className="flex items-center justify-between text-zinc-600">
                <span>{lang === 'bn' ? 'সাবটোটাল' : 'Subtotal'}</span>
                <span className="font-mono-tabular">
                  {formatCurrencyBdt(quote?.subtotalBdt ?? rawMerchandiseSubtotal, lang)}
                </span>
              </div>

              {quote && quote.promoDiscountBdt > 0 && (
                <div className="flex items-center justify-between text-emerald-700 font-medium">
                  <span>{lang === 'bn' ? 'ডিসকাউন্ট' : 'Discount'}</span>
                  <span className="font-mono-tabular">
                    -{formatCurrencyBdt(quote.promoDiscountBdt, lang)}
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between text-zinc-600">
                <span>
                  {requiresShippingAddress
                    ? `${lang === 'bn' ? 'ডেলিভারি' : 'Shipping'} (${
                        quote?.shippingZoneName || form.division
                      })`
                    : lang === 'bn'
                      ? 'ডিজিটাল ডেলিভারি'
                      : 'Digital Delivery'}
                </span>
                <span className="font-mono-tabular">
                  {!requiresShippingAddress
                    ? lang === 'bn'
                      ? 'ফ্রি (৳০)'
                      : 'Free (৳0)'
                    : quote?.freeDeliveryApplied
                      ? lang === 'bn'
                        ? 'ফ্রি'
                        : 'Free'
                      : formatCurrencyBdt(quote?.deliveryFeeBdt ?? 60, lang)}
                </span>
              </div>

              {(quote?.taxAmountBdt ?? 0) > 0 && (
                <div className="flex items-center justify-between text-zinc-600">
                  <span>{lang === 'bn' ? 'ভ্যাট / ট্যাক্স' : 'VAT / Tax'}</span>
                  <span className="font-mono-tabular">
                    {formatCurrencyBdt(quote?.taxAmountBdt ?? 0, lang)}
                  </span>
                </div>
              )}

              <div className="pt-3 border-t border-zinc-200/80 flex items-center justify-between text-base font-bold text-zinc-900">
                <span>{lang === 'bn' ? 'সর্বমোট' : 'Total'}</span>
                <span className="font-mono-tabular">
                  {formatCurrencyBdt(quote?.totalPayableBdt ?? rawMerchandiseSubtotal, lang)}
                </span>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </main>
  );
}
