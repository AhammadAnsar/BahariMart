import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  Loader2,
  Mail,
  MapPin,
  Maximize2,
  Minus,
  Percent,
  Phone,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Trash2,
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
import { BdAddressPicker } from './BdAddressPicker';
import { useDeliveryLocation } from './DeliveryLocationContext';
import { OrderConfirmationCard } from './OrderConfirmationCard';

interface CartCheckoutDrawerProps {
  open: boolean;
  onClose: () => void;
  lang: Language;
  cart: CartLine[];
  offers: OfferRecord[];
  onUpdateQty: (productId: string, variantId: string, qty: number) => void;
  onRemoveItem: (productId: string, variantId: string) => void;
  onClearCart: () => void;
  onOrderSuccess: (order: OrderRecord, subOrders: SubOrderRecord[]) => void;
  onNavigate: (route: AppRoute) => void;
  onOpenFullCheckout: () => void;
  publicStudio?: PublicStudioPayload | null;
  preferredPromo?: { code: string; seq: number } | null;
}

export function CartCheckoutDrawer({
  open,
  onClose,
  lang,
  cart,
  offers,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  onOrderSuccess,
  onNavigate,
  onOpenFullCheckout,
  publicStudio,
  preferredPromo,
}: CartCheckoutDrawerProps) {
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
  const lastLookedUpPhoneRef = useRef<string>('');

  // Sync claimed flash-sale promo code when triggered from storefront banner
  useEffect(() => {
    const code = preferredPromo?.code?.trim().toUpperCase();
    if (!code) return;
    setPromoDraft(code);
    setAppliedPromo(code);
  }, [preferredPromo]);

  // Automatic editable customer autofill when a valid 11-digit BD mobile number is entered
  useEffect(() => {
    if (!open) return;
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
  }, [open, form.phone, autofilledPhone]);

  // Clear previous confirmation receipt whenever drawer opens with items in cart
  useEffect(() => {
    if (open && cart.length > 0 && receipt) {
      setReceipt(null);
      setSubmitError(null);
    }
  }, [open, cart.length, receipt]);

  // Close drawer on Escape key
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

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
  const codAllowed = quote ? quote.allowedPaymentMethods.includes('COD') : !hasDigitalInCart;

  const paymentOptions = useMemo(() => {
    const fallback = [
      {
        id: 'COD' as PaymentMethod,
        title: lang === 'bn' ? 'ক্যাশ অন ডেলিভারি' : 'Cash on Delivery',
        desc: lang === 'bn' ? 'হাতে পেয়ে পরিশোধ' : 'Pay on delivery',
        instructions: '',
        minOrderBdt: 0,
        maxOrderBdt: null as number | null,
      },
      {
        id: 'BKASH' as PaymentMethod,
        title: lang === 'bn' ? 'বিকাশ' : 'bKash',
        desc: lang === 'bn' ? 'মোবাইল ওয়ালেট' : 'Mobile wallet',
        instructions: '',
        minOrderBdt: 0,
        maxOrderBdt: null as number | null,
      },
      {
        id: 'NAGAD' as PaymentMethod,
        title: lang === 'bn' ? 'নগদ' : 'Nagad',
        desc: lang === 'bn' ? 'দ্রুত পেমেন্ট' : 'Fast checkout',
        instructions: '',
        minOrderBdt: 0,
        maxOrderBdt: null as number | null,
      },
      {
        id: 'SSLCOMMERZ' as PaymentMethod,
        title: lang === 'bn' ? 'কার্ড / এসএসএল' : 'Card / SSL',
        desc: lang === 'bn' ? 'ভিসা, মাস্টারকার্ড' : 'Visa, Mastercard',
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
            : 'Pay on delivery'
          : g.channelType === 'MFS'
            ? lang === 'bn'
              ? 'মোবাইল ওয়ালেট'
              : 'Mobile wallet'
            : 'Visa, Mastercard',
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
    if (!open || cart.length === 0) {
      if (cart.length === 0) setQuote(null);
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
  }, [open, cart, form.division, appliedPromo]);

  if (!open) return null;

  const subtotalBdt = cart.reduce((sum, line) => {
    const variant = line.product.variants.find((v) => v.id === line.variantId);
    return sum + (variant?.priceBdt ?? 0) * line.quantity;
  }, 0);

  const totalItems = cart.reduce((sum, line) => sum + line.quantity, 0);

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
        idempotencyKey: `drawer-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      });
      setReceipt(result);
      onClearCart();
      onOrderSuccess(result.order, result.subOrders);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unable to submit order');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={lang === 'bn' ? 'সাইডবার চেকআউট' : 'Sidebar Checkout'}
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex justify-end"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white w-full max-w-[520px] h-full flex flex-col border-l border-zinc-200 shadow-2xl">
        {/* Top Sticky Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-zinc-200/80 flex items-center justify-between gap-3 shrink-0 bg-white">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="font-editorial text-lg font-bold text-zinc-900 truncate">
              {receipt
                ? lang === 'bn'
                  ? 'অর্ডার নিশ্চিত'
                  : 'Order Confirmed'
                : lang === 'bn'
                  ? 'দ্রুত চেকআউট'
                  : 'Quick Checkout'}
            </h2>
            {!receipt && (
              <span className="text-xs font-mono-tabular text-zinc-500">
                ({formatNumber(totalItems, lang)})
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!receipt && cart.length > 0 && (
              <button
                type="button"
                onClick={onOpenFullCheckout}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-200 hover:border-zinc-900 text-xs font-medium text-zinc-700 hover:text-zinc-900 transition-colors cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{lang === 'bn' ? 'ফুল পেইজ' : 'Full page'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close checkout sidebar"
              className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 bg-[#FAFAFA]">
          {receipt ? (
            <div className="py-2">
              <OrderConfirmationCard
                order={receipt.order}
                subOrders={receipt.subOrders}
                lang={lang}
                onTrackOrder={(orderNumber, phone) => {
                  onClose();
                  onNavigate({ kind: 'track', orderNumber, phone });
                }}
                onContinueShopping={() => {
                  setReceipt(null);
                  onClose();
                }}
              />
            </div>
          ) : cart.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12 space-y-3">
              <div className="w-12 h-12 rounded-full bg-zinc-100 text-zinc-400 flex items-center justify-center">
                <ShoppingBag className="w-5 h-5" aria-hidden="true" />
              </div>
              <p className="font-editorial text-base font-semibold text-zinc-900">
                {lang === 'bn' ? 'আপনার ব্যাগ খালি' : 'Your bag is empty'}
              </p>
              <p className="text-xs text-zinc-500 max-w-xs">
                {lang === 'bn'
                  ? 'ক্যাটালগ থেকে পণ্য যোগ করুন অথবা এখনই কিনুন বাটনে ক্লিক করুন।'
                  : 'Add products to your bag or click Buy now for instant checkout.'}
              </p>
            </div>
          ) : (
            <form
              id="sidebar-checkout-form"
              onSubmit={handlePlaceOrder}
              noValidate
              className="space-y-5"
            >
              {/* 1. Cart Line Items */}
              <section className="bg-white border border-zinc-200/80 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                    {lang === 'bn' ? 'অর্ডার আইটেম' : 'Order Items'}
                  </h3>
                  <span className="text-xs font-mono-tabular text-zinc-500">
                    {formatNumber(totalItems, lang)} {lang === 'bn' ? 'টি' : 'items'}
                  </span>
                </div>

                <ul className="divide-y divide-zinc-200/70">
                  {cart.map((line) => {
                    const variant = line.product.variants.find((v) => v.id === line.variantId);
                    if (!variant) return null;
                    const isDigital =
                      getVariantFulfillmentMode(line.product, variant) === 'digital';
                    return (
                      <li
                        key={`${line.product.id}:${line.variantId}`}
                        className="py-3 first:pt-0 last:pb-0 flex items-center gap-3"
                      >
                        <div className="w-12 h-12 rounded-lg bg-zinc-100 border border-zinc-200/80 overflow-hidden shrink-0">
                          {line.product.imageUrl ? (
                            <img
                              src={line.product.imageUrl}
                              alt={lang === 'bn' ? line.product.titleBn : line.product.titleEn}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-[11px] font-bold text-zinc-400">
                              {(line.product.titleEn || 'BM').slice(0, 2).toUpperCase()}
                            </div>
                          )}
                        </div>

                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-semibold text-zinc-900 truncate">
                            {lang === 'bn' ? line.product.titleBn : line.product.titleEn}
                          </p>
                          <p className="text-[11px] text-zinc-500 truncate">
                            {lang === 'bn' ? variant.labelBn : variant.labelEn}
                            {isDigital
                              ? lang === 'bn'
                                ? ' · ডিজিটাল'
                                : ' · Digital'
                              : ''}
                          </p>
                          <div className="mt-1.5 flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold font-mono-tabular text-zinc-900">
                              {formatCurrencyBdt(variant.priceBdt * line.quantity, lang)}
                            </span>

                            <div className="flex items-center gap-1">
                              {isDigital ? (
                                <span className="text-[11px] font-mono-tabular text-zinc-500 px-1.5">
                                  ×{formatNumber(line.quantity, lang)}
                                </span>
                              ) : (
                                <div className="inline-flex items-center border border-zinc-200 rounded-md bg-white">
                                  <button
                                    type="button"
                                    aria-label={`Decrease quantity for ${line.product.titleEn}`}
                                    onClick={() =>
                                      onUpdateQty(line.product.id, line.variantId, line.quantity - 1)
                                    }
                                    className="p-1 text-zinc-600 hover:text-zinc-900 cursor-pointer"
                                  >
                                    <Minus className="w-3 h-3" />
                                  </button>
                                  <span className="px-1.5 text-[11px] font-mono-tabular text-zinc-900">
                                    {formatNumber(line.quantity, lang)}
                                  </span>
                                  <button
                                    type="button"
                                    aria-label={`Increase quantity for ${line.product.titleEn}`}
                                    onClick={() =>
                                      onUpdateQty(line.product.id, line.variantId, line.quantity + 1)
                                    }
                                    className="p-1 text-zinc-600 hover:text-zinc-900 cursor-pointer"
                                  >
                                    <Plus className="w-3 h-3" />
                                  </button>
                                </div>
                              )}
                              <button
                                type="button"
                                aria-label={`Remove ${line.product.titleEn}`}
                                onClick={() => onRemoveItem(line.product.id, line.variantId)}
                                className="p-1 text-zinc-400 hover:text-red-600 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>

                {/* Promo Code */}
                <div className="pt-3 border-t border-zinc-100 space-y-2">
                  {appliedPromo && quote?.promoCodeApplied ? (
                    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200/80 text-emerald-800 text-xs font-medium">
                      <span className="inline-flex items-center gap-1.5 font-mono-tabular">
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
                      <label htmlFor="sidebar-promo-code" className="sr-only">
                        {lang === 'bn' ? 'প্রোমো কোড' : 'Promo code'}
                      </label>
                      <input
                        id="sidebar-promo-code"
                        type="text"
                        value={promoDraft}
                        onChange={(e) => setPromoDraft(e.target.value)}
                        placeholder={
                          offers[0]
                            ? lang === 'bn'
                              ? `প্রোমো কোড (যেমন: ${offers[0].code})`
                              : `Promo code (e.g. ${offers[0].code})`
                            : lang === 'bn'
                              ? 'প্রোমো কোড'
                              : 'Promo code'
                        }
                        className="flex-1 h-9 px-3 rounded-lg border border-zinc-200 focus:border-zinc-900 text-xs text-zinc-900 placeholder:text-zinc-400 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setAppliedPromo(promoDraft.trim())}
                        className="px-3 h-9 rounded-lg border border-zinc-200 bg-zinc-50 hover:bg-zinc-100 text-xs font-medium text-zinc-900 transition-colors cursor-pointer"
                      >
                        {lang === 'bn' ? 'প্রয়োগ' : 'Apply'}
                      </button>
                    </div>
                  )}

                  {offers.length > 0 && !quote?.promoCodeApplied && (
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-500">
                      <span>{lang === 'bn' ? 'অফার:' : 'Offers:'}</span>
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
              </section>

              {/* 2. Delivery & Contact Information */}
              <section className="bg-white border border-zinc-200/80 rounded-2xl p-4 space-y-3.5">
                <div className="flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-zinc-900" aria-hidden="true" />
                  <h3 className="font-editorial text-sm font-bold text-zinc-900">
                    {requiresShippingAddress
                      ? lang === 'bn'
                        ? 'ডেলিভারি তথ্য'
                        : 'Delivery Information'
                      : lang === 'bn'
                        ? 'যোগাযোগ ও ডিজিটাল ডেলিভারি'
                        : 'Contact & Instant Delivery'}
                  </h3>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="sb-phone"
                      className="block text-[11px] font-medium text-zinc-700 mb-1"
                    >
                      {lang === 'bn' ? 'মোবাইল নম্বর *' : 'Phone *'}
                    </label>
                    <div className="relative">
                      <Phone
                        className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="sb-phone"
                        type="tel"
                        required
                        value={form.phone}
                        onChange={(e) => updateField('phone', e.target.value)}
                        placeholder="017XXXXXXXX"
                        className={`w-full h-10 pl-8 pr-8 rounded-lg border text-xs font-mono-tabular text-zinc-900 placeholder:text-zinc-400 focus:outline-none transition-colors ${
                          fieldErrors.phone
                            ? 'border-red-400 focus:border-red-600'
                            : 'border-zinc-200 focus:border-zinc-900'
                        }`}
                      />
                      {autofillLoading && (
                        <Loader2
                          className="w-3.5 h-3.5 text-zinc-400 animate-spin absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                          aria-hidden="true"
                        />
                      )}
                    </div>
                    {fieldErrors.phone ? (
                      <p className="mt-1 text-[11px] text-red-600">{fieldErrors.phone}</p>
                    ) : autofilledPhone ? (
                      <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-emerald-700">
                        <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span>
                          {lang === 'bn'
                            ? 'পূর্বের তথ্য পূরণ হয়েছে — প্রয়োজনে বদলান'
                            : 'Saved info filled — editable'}
                        </span>
                      </p>
                    ) : (
                      <p className="mt-1 text-[10.5px] text-zinc-500">
                        {lang === 'bn'
                          ? 'নম্বর দিলে পূর্বের নাম ও ঠিকানা চলে আসবে'
                          : 'Auto-fills saved customer info'}
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="sb-email"
                      className="block text-[11px] font-medium text-zinc-700 mb-1"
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
                        className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="sb-email"
                        type="email"
                        required={!requiresShippingAddress}
                        value={form.email}
                        onChange={(e) => updateField('email', e.target.value)}
                        placeholder="you@example.com"
                        className={`w-full h-10 pl-8 pr-3 rounded-lg border text-xs text-zinc-900 placeholder:text-zinc-400 focus:outline-none transition-colors ${
                          fieldErrors.email
                            ? 'border-red-400 focus:border-red-600'
                            : 'border-zinc-200 focus:border-zinc-900'
                        }`}
                      />
                    </div>
                    {fieldErrors.email && (
                      <p className="mt-1 text-[11px] text-red-600">{fieldErrors.email}</p>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="sb-first-name"
                      className="block text-[11px] font-medium text-zinc-700 mb-1"
                    >
                      {lang === 'bn' ? 'প্রথম নাম *' : 'First Name *'}
                    </label>
                    <div className="relative">
                      <User
                        className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="sb-first-name"
                        type="text"
                        required
                        value={form.firstName}
                        onChange={(e) => updateField('firstName', e.target.value)}
                        placeholder={lang === 'bn' ? 'যেমন: মাহমুদুল' : 'Mahmudul'}
                        className={`w-full h-10 pl-8 pr-3 rounded-lg border text-xs text-zinc-900 placeholder:text-zinc-400 focus:outline-none transition-colors ${
                          fieldErrors.firstName
                            ? 'border-red-400 focus:border-red-600'
                            : 'border-zinc-200 focus:border-zinc-900'
                        }`}
                      />
                    </div>
                    {fieldErrors.firstName && (
                      <p className="mt-1 text-[11px] text-red-600">{fieldErrors.firstName}</p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="sb-last-name"
                      className="block text-[11px] font-medium text-zinc-700 mb-1"
                    >
                      {lang === 'bn' ? 'শেষ নাম' : 'Last Name'}
                    </label>
                    <input
                      id="sb-last-name"
                      type="text"
                      value={form.lastName}
                      onChange={(e) => updateField('lastName', e.target.value)}
                      placeholder={lang === 'bn' ? 'যেমন: হাসান' : 'Hasan'}
                      className="w-full h-10 px-3 rounded-lg border border-zinc-200 focus:border-zinc-900 text-xs text-zinc-900 placeholder:text-zinc-400 focus:outline-none transition-colors"
                    />
                  </div>
                </div>

                {requiresShippingAddress ? (
                  <BdAddressPicker
                    idPrefix="sb"
                    lang={lang}
                    value={form.bdAddress}
                    onChange={handleAddressChange}
                    errors={fieldErrors.bdAddress}
                    compact
                  />
                ) : (
                  <p className="p-3 rounded-xl bg-zinc-50 border border-zinc-200/80 text-[11px] text-zinc-600">
                    {lang === 'bn'
                      ? 'ডিজিটাল পণ্যে কুরিয়ার ঠিকানা লাগবে না—পেমেন্টেই ফাইল ডাউনলোড আনলক হবে (৳০ ডেলিভারি)।'
                      : 'No physical address needed—files unlock immediately after payment (৳0 shipping).'}
                  </p>
                )}
              </section>

              {/* 3. Payment Method (Same One-Page View) */}
              <section className="bg-white border border-zinc-200/80 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <CreditCard className="w-4 h-4 text-zinc-900" aria-hidden="true" />
                    <h3 className="font-editorial text-sm font-bold text-zinc-900">
                      {lang === 'bn' ? 'পেমেন্ট পদ্ধতি' : 'Payment Method'}
                    </h3>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] text-zinc-500">
                    <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>SSL</span>
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  {paymentOptions.map((opt) => {
                    const zoneDisabled = quote ? !quote.allowedPaymentMethods.includes(opt.id) : false;
                    const amountOutOfRange =
                      (opt.minOrderBdt > 0 && subtotalBdt < opt.minOrderBdt) ||
                      (opt.maxOrderBdt !== null && subtotalBdt > opt.maxOrderBdt);
                    const disabled = (opt.id === 'COD' && !codAllowed) || zoneDisabled || amountOutOfRange;
                    const selected = paymentMethod === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={disabled}
                        onClick={() => !disabled && setPaymentMethod(opt.id)}
                        className={`p-3 rounded-xl border text-left transition-colors flex items-start justify-between gap-2 ${
                          disabled
                            ? 'border-[#E5E4DF] bg-[#F3F2EE] text-[#A1A1AA] opacity-60 cursor-not-allowed'
                            : selected
                              ? 'border-[#14532D] bg-[#14532D] text-white cursor-pointer'
                              : 'border-[#E5E4DF] bg-white hover:border-[#14532D]/60 text-[#18181B] cursor-pointer'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold truncate">{opt.title}</p>
                          <p
                            className={`text-[11px] mt-0.5 truncate ${
                              selected ? 'text-white/80' : 'text-[#71717A]'
                            }`}
                          >
                            {opt.desc}
                          </p>
                        </div>
                        <span
                          className={`w-3.5 h-3.5 rounded-full border mt-0.5 flex items-center justify-center shrink-0 ${
                            selected ? 'border-white bg-white' : 'border-[#CFCBC2]'
                          }`}
                        >
                          {selected && <span className="w-1.5 h-1.5 rounded-full bg-[#14532D]" />}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {(() => {
                  const activeOpt = paymentOptions.find((o) => o.id === paymentMethod);
                  if (!activeOpt?.instructions) return null;
                  return (
                    <p className="text-[11px] text-zinc-600 bg-zinc-50 border border-zinc-200/80 rounded-lg px-3 py-2">
                      {activeOpt.instructions}
                    </p>
                  );
                })()}

                {!codAllowed && (
                  <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200/80 rounded-lg px-3 py-2">
                    {lang === 'bn'
                      ? 'ডিজিটাল পণ্য থাকায় ক্যাশ অন ডেলিভারি প্রযোজ্য নয়। অনলাইন পেমেন্ট বাছাই করুন।'
                      : 'Cash on Delivery is disabled for carts containing digital items.'}
                  </p>
                )}
              </section>

              {(quoteError || submitError) && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                  {submitError || quoteError}
                </div>
              )}
            </form>
          )}
        </div>

        {/* Sticky Bottom Totals & Primary Submit Button */}
        {!receipt && cart.length > 0 && (
          <div className="px-5 sm:px-6 py-4 border-t border-zinc-200/80 bg-white shrink-0 space-y-3">
            <div className="space-y-1 text-xs tabular-nums">
              <div className="flex items-center justify-between text-zinc-500">
                <span>{lang === 'bn' ? 'সাবটোটাল' : 'Subtotal'}</span>
                <span className="font-mono-tabular">
                  {formatCurrencyBdt(quote?.subtotalBdt ?? subtotalBdt, lang)}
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

              <div className="flex items-center justify-between text-zinc-500">
                <span>
                  {requiresShippingAddress
                    ? `${lang === 'bn' ? 'ডেলিভারি' : 'Delivery'} (${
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
                <div className="flex items-center justify-between text-zinc-500">
                  <span>{lang === 'bn' ? 'ভ্যাট / ট্যাক্স' : 'VAT / Tax'}</span>
                  <span className="font-mono-tabular">
                    {formatCurrencyBdt(quote?.taxAmountBdt ?? 0, lang)}
                  </span>
                </div>
              )}

              <div className="pt-2 border-t border-zinc-100 flex items-center justify-between text-sm font-bold text-zinc-900">
                <span>{lang === 'bn' ? 'সর্বমোট' : 'Total'}</span>
                <span className="font-mono-tabular text-base">
                  {formatCurrencyBdt(quote?.totalPayableBdt ?? subtotalBdt, lang)}
                </span>
              </div>
            </div>

            <button
              type="submit"
              form="sidebar-checkout-form"
              disabled={submitting || !quote}
              className="w-full py-3.5 px-5 bg-[#14532D] hover:bg-[#0F3F22] text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-50"
            >
              {submitting
                ? lang === 'bn'
                  ? 'অর্ডার জমা হচ্ছে...'
                  : 'Placing Order...'
                : `${lang === 'bn' ? 'অর্ডার নিশ্চিত করুন' : 'Place Order'} · ${formatCurrencyBdt(
                    quote?.totalPayableBdt ?? subtotalBdt,
                    lang
                  )}`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
