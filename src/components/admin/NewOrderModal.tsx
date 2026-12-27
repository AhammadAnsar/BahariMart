import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Banknote,
  BookOpen,
  CreditCard,
  FileDown,
  Minus,
  Package,
  Plus,
  Search,
  Wallet,
  X,
} from 'lucide-react';
import type { CustomerRecord, OfferRecord, OrderRecord, ProductRecord } from '../../types/commerce';
import {
  FREE_DELIVERY_THRESHOLD_BDT,
  calculateDeliveryFee,
  getProductType,
  getVariantFulfillmentMode,
  isVariantUnlimitedStock,
  type BangladeshDivision,
  type PaymentMethod,
} from '../../shared/commerce';
import { evaluateDynamicOffer } from '../../shared/cms';
import { api } from '../../lib/api';

const BANGLADESH_DIVISIONS: BangladeshDivision[] = [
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

interface NewOrderModalProps {
  open: boolean;
  products: ProductRecord[];
  customers?: CustomerRecord[];
  offers?: OfferRecord[];
  onClose: () => void;
  onOrderCreated: (order: OrderRecord) => Promise<void> | void;
}

export function NewOrderModal({
  open,
  products,
  customers = [],
  offers = [],
  onClose,
  onOrderCreated,
}: NewOrderModalProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<ProductRecord | null>(null);
  const [selectedVariantId, setSelectedVariantId] = useState<string>('');
  const [quantity, setQuantity] = useState(1);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('SSLCOMMERZ');
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [customerName, setCustomerName] = useState('Walk-in Customer');
  const [phone, setPhone] = useState('01711000000');
  const [division, setDivision] = useState<BangladeshDivision>('Dhaka Metro');
  const [address, setAddress] = useState('Dhanmondi, Dhaka');
  const [selectedOfferCode, setSelectedOfferCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const comboboxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (comboboxRef.current && !comboboxRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const activeProducts = useMemo(() => products.filter((p) => p.active), [products]);

  const matchingProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = !q
      ? activeProducts
      : activeProducts.filter(
          (p) =>
            p.titleEn.toLowerCase().includes(q) ||
            p.titleBn.toLowerCase().includes(q) ||
            p.categoryEn.toLowerCase().includes(q) ||
            p.variants.some((v) => v.sku.toLowerCase().includes(q))
        );
    return list.slice(0, 6);
  }, [activeProducts, searchQuery]);

  const selectedVariant = useMemo(() => {
    if (!selectedProduct) return null;
    return (
      selectedProduct.variants.find((v) => v.id === selectedVariantId) ??
      selectedProduct.variants[0] ??
      null
    );
  }, [selectedProduct, selectedVariantId]);

  const digitalOnly =
    selectedProduct && selectedVariant
      ? getVariantFulfillmentMode(selectedProduct, selectedVariant) === 'digital'
      : false;

  const unlimitedStock =
    selectedProduct && selectedVariant
      ? isVariantUnlimitedStock(selectedProduct, selectedVariant)
      : false;

  const availableStock = selectedVariant
    ? unlimitedStock
      ? 99
      : Math.max(0, selectedVariant.stock - selectedVariant.reservedStock)
    : 0;

  useEffect(() => {
    if (digitalOnly && paymentMethod === 'COD') {
      setPaymentMethod('BKASH');
    }
  }, [digitalOnly, paymentMethod]);

  const activeOffers = useMemo(() => offers.filter((o) => o.active), [offers]);

  const unitPrice = selectedVariant?.priceBdt ?? 0;
  const subtotal = unitPrice * quantity;
  const offerEval = useMemo(() => {
    if (!selectedProduct || !selectedOfferCode) return null;
    return evaluateDynamicOffer(selectedOfferCode, activeOffers, [
      {
        productId: selectedProduct.id,
        productType: getProductType(selectedProduct),
        lineTotalBdt: subtotal,
      },
    ]);
  }, [selectedProduct, selectedOfferCode, activeOffers, subtotal]);

  const promoDiscount = offerEval?.applied ? offerEval.discountBdt : 0;
  const shippingFee = !selectedProduct
    ? 0
    : digitalOnly
      ? 0
      : calculateDeliveryFee(division, subtotal).feeBdt;
  const grandTotal = Math.max(0, subtotal - promoDiscount + shippingFee);

  const handleSelectProduct = (prod: ProductRecord) => {
    setSelectedProduct(prod);
    const firstVar = prod.variants[0];
    setSelectedVariantId(firstVar?.id ?? '');
    setQuantity(1);
    setSearchQuery('');
    setDropdownOpen(false);
    setError(null);
  };

  const resetAndClose = () => {
    setSelectedProduct(null);
    setSelectedVariantId('');
    setQuantity(1);
    setSearchQuery('');
    setSelectedCustomerId('');
    setSelectedOfferCode('');
    setError(null);
    onClose();
  };

  const handlePickExistingCustomer = (cid: string) => {
    setSelectedCustomerId(cid);
    const found = customers.find((c) => c.id === cid);
    if (!found) return;
    setCustomerName(found.name);
    setPhone(found.phone);
    if (BANGLADESH_DIVISIONS.includes(found.division as BangladeshDivision)) {
      setDivision(found.division as BangladeshDivision);
    }
    if (found.address) setAddress(found.address);
  };

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProduct || !selectedVariant) {
      setError('Please select a product before placing an order.');
      return;
    }
    if (!customerName.trim() || !/^01[3-9]\d{8}$/.test(phone.trim())) {
      setError('Enter a valid customer name and 11-digit Bangladesh mobile number (e.g. 01711000000).');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await api.placeOrder({
        items: [
          {
            productId: selectedProduct.id,
            variantId: selectedVariant.id,
            quantity,
          },
        ],
        customerName: customerName.trim(),
        phone: phone.trim(),
        division: digitalOnly ? undefined : division,
        address: digitalOnly ? 'Instant Digital Delivery' : address.trim() || division,
        paymentMethod,
        promoCode: selectedOfferCode || undefined,
        idempotencyKey: `admin-ord-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      });
      await onOrderCreated(res.order);
      resetAndClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to place order');
    } finally {
      setSubmitting(false);
    }
  };

  const paymentOptions: Array<{
    id: PaymentMethod;
    label: string;
    icon: typeof CreditCard;
    disabled?: boolean;
  }> = [
    { id: 'SSLCOMMERZ', label: 'Card', icon: CreditCard },
    { id: 'COD', label: 'Cash on Delivery', icon: Banknote, disabled: digitalOnly },
    { id: 'BKASH', label: 'bKash Wallet', icon: Wallet },
  ];

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-4 py-6 overflow-y-auto bg-[#0F172A]/45 backdrop-blur-[2px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) resetAndClose();
          }}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="new-order-modal-title"
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-[490px] bg-white border border-[#E6EAF2] rounded-2xl shadow-2xl overflow-visible"
          >
            {/* Modal Header */}
            <div className="px-6 pt-5 pb-4 flex items-start justify-between gap-4">
              <div>
                <h2
                  id="new-order-modal-title"
                  className="text-[19px] font-semibold tracking-tight text-[#0F172A]"
                >
                  New Order
                </h2>
                <p className="text-[12.5px] text-[#64748B] mt-0.5">
                  Create and place an order in a few quick steps.
                </p>
              </div>
              <button
                type="button"
                onClick={resetAndClose}
                aria-label="Close New Order modal"
                className="h-8 w-8 rounded-lg text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A] flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handlePlaceOrder} className="px-6 pb-6 space-y-4">
              {error && (
                <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B]">
                  {error}
                </div>
              )}

              {/* Product Search / Selected Product */}
              <div ref={comboboxRef} className="relative">
                <label
                  htmlFor="new-order-product-search"
                  className="block text-[12px] font-medium text-[#334155] mb-1.5"
                >
                  Product
                </label>

                {!selectedProduct ? (
                  <div className="relative">
                    <Search
                      className="w-4 h-4 text-[#94A3B8] absolute left-3 top-3 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="new-order-product-search"
                      type="text"
                      value={searchQuery}
                      onFocus={() => setDropdownOpen(true)}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                        setDropdownOpen(true);
                      }}
                      placeholder="Search product by name or SKU..."
                      className="w-full h-10 pl-9 pr-3.5 bg-white border border-[#CBD5E1] focus:border-[#0F172A] rounded-lg text-[13px] text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none transition-colors"
                    />

                    {dropdownOpen && (
                      <div
                        role="listbox"
                        aria-label="Matching products"
                        className="absolute left-0 right-0 mt-1.5 bg-white border border-[#E6EAF2] rounded-xl shadow-xl py-1.5 z-30 max-h-60 overflow-y-auto"
                      >
                        {matchingProducts.length === 0 ? (
                          <p className="px-3.5 py-3 text-xs text-[#64748B]">
                            No active products match “{searchQuery}”.
                          </p>
                        ) : (
                          matchingProducts.map((prod) => {
                            const v0 = prod.variants[0];
                            const pType = getProductType(prod);
                            const isUnlim = v0 ? isVariantUnlimitedStock(prod, v0) : false;
                            const stk = v0 ? Math.max(0, v0.stock - v0.reservedStock) : 0;
                            return (
                              <button
                                key={prod.id}
                                type="button"
                                role="option"
                                aria-selected={false}
                                onClick={() => handleSelectProduct(prod)}
                                className="w-full text-left px-3 py-2 hover:bg-[#F8FAFC] flex items-center gap-3 transition-colors cursor-pointer"
                              >
                                {prod.imageUrl ? (
                                  <img
                                    src={prod.imageUrl}
                                    alt={prod.titleEn}
                                    referrerPolicy="no-referrer"
                                    className="h-9 w-9 rounded-lg object-cover border border-[#E6EAF2] shrink-0"
                                  />
                                ) : (
                                  <span className="h-9 w-9 rounded-lg bg-[#F1F5F9] text-[#64748B] flex items-center justify-center shrink-0">
                                    {pType === 'book' ? (
                                      <BookOpen className="w-4 h-4" aria-hidden="true" />
                                    ) : pType === 'digital' ? (
                                      <FileDown className="w-4 h-4" aria-hidden="true" />
                                    ) : (
                                      <Package className="w-4 h-4" aria-hidden="true" />
                                    )}
                                  </span>
                                )}
                                <div className="min-w-0 flex-1">
                                  <p className="text-[12.5px] font-medium text-[#0F172A] truncate">
                                    {prod.titleEn}
                                  </p>
                                  <p className="text-[11px] text-[#64748B] truncate">
                                    {prod.categoryEn} ·{' '}
                                    {isUnlim ? 'Instant Digital' : `${stk} in stock`}
                                  </p>
                                </div>
                                <span className="text-[12.5px] font-semibold tabular-nums text-[#0F172A] shrink-0">
                                  ৳{(v0?.priceBdt ?? 0).toLocaleString('en-US')}
                                </span>
                              </button>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="p-3 bg-[#F8FAFC] border border-[#E6EAF2] rounded-xl flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {selectedProduct.imageUrl ? (
                          <img
                            src={selectedProduct.imageUrl}
                            alt={selectedProduct.titleEn}
                            referrerPolicy="no-referrer"
                            className="h-10 w-10 rounded-lg object-cover border border-[#E6EAF2] shrink-0"
                          />
                        ) : (
                          <span className="h-10 w-10 rounded-lg bg-white border border-[#E6EAF2] text-[#64748B] flex items-center justify-center shrink-0">
                            <Package className="w-4 h-4" aria-hidden="true" />
                          </span>
                        )}
                        <div className="min-w-0">
                          <p className="text-[13px] font-semibold text-[#0F172A] truncate">
                            {selectedProduct.titleEn}
                          </p>
                          <p className="text-[11px] text-[#64748B] truncate font-mono-tabular">
                            {selectedProduct.categoryEn} · SKU: {selectedVariant?.sku ?? 'N/A'}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[11px] font-medium text-[#059669] bg-[#ECFDF5] px-2 py-0.5 rounded-md whitespace-nowrap">
                          {digitalOnly ? 'Instant Digital' : 'In stock'}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedProduct(null);
                            setSelectedVariantId('');
                          }}
                          aria-label="Change selected product"
                          className="h-7 w-7 rounded-md text-[#64748B] hover:bg-[#E2E8F0] hover:text-[#0F172A] flex items-center justify-center cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {selectedProduct.variants.length > 1 && (
                      <div className="flex flex-wrap gap-1.5">
                        {selectedProduct.variants.map((v) => {
                          const active = v.id === selectedVariant?.id;
                          return (
                            <button
                              key={v.id}
                              type="button"
                              onClick={() => setSelectedVariantId(v.id)}
                              className={`px-2.5 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                                active
                                  ? 'bg-[#0F172A] text-white border-[#0F172A]'
                                  : 'bg-white text-[#475569] border-[#E6EAF2] hover:border-[#94A3B8]'
                              }`}
                            >
                              {v.labelEn} · ৳{v.priceBdt.toLocaleString('en-US')}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Quantity Stepper + Unit Price */}
              <div className="grid grid-cols-2 gap-3.5">
                <div>
                  <span className="block text-[12px] font-medium text-[#334155] mb-1.5">
                    Quantity
                  </span>
                  <div className="h-10 px-2 bg-white border border-[#E6EAF2] rounded-lg flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                      disabled={quantity <= 1}
                      aria-label="Decrease quantity"
                      className="h-7 w-7 rounded-md text-[#475569] hover:bg-[#F1F5F9] flex items-center justify-center disabled:opacity-40 cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <span
                      data-testid="new-order-qty"
                      className="text-[13.5px] font-semibold tabular-nums text-[#0F172A]"
                    >
                      {quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setQuantity((q) => Math.min(Math.max(1, availableStock || 20), q + 1))
                      }
                      aria-label="Increase quantity"
                      className="h-7 w-7 rounded-md text-[#475569] hover:bg-[#F1F5F9] flex items-center justify-center cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div>
                  <span className="block text-[12px] font-medium text-[#334155] mb-1.5">
                    Unit price
                  </span>
                  <div className="h-10 px-3 bg-[#F8FAFC] border border-[#E6EAF2] rounded-lg flex items-center justify-between">
                    <span className="text-[13.5px] font-semibold tabular-nums text-[#0F172A]">
                      ৳{unitPrice.toLocaleString('en-US')}
                    </span>
                    <span className="text-[11px] font-medium text-[#94A3B8]">BDT</span>
                  </div>
                </div>
              </div>

              {/* Optional Existing Customer & Live Offer Selectors */}
              {(customers.length > 0 || activeOffers.length > 0) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {customers.length > 0 && (
                    <div>
                      <label
                        htmlFor="new-order-existing-customer"
                        className="block text-[12px] font-medium text-[#334155] mb-1"
                      >
                        Existing Customer
                      </label>
                      <select
                        id="new-order-existing-customer"
                        value={selectedCustomerId}
                        onChange={(e) => handlePickExistingCustomer(e.target.value)}
                        className="w-full h-9 px-2.5 bg-[#F8FAFC] border border-[#E6EAF2] focus:border-[#0F172A] rounded-lg text-xs text-[#0F172A] focus:outline-none"
                      >
                        <option value="">New / Walk-in Customer</option>
                        {customers.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} ({c.phone})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  {activeOffers.length > 0 && (
                    <div>
                      <label
                        htmlFor="new-order-offer-code"
                        className="block text-[12px] font-medium text-[#334155] mb-1"
                      >
                        Active Offer / Promo
                      </label>
                      <select
                        id="new-order-offer-code"
                        value={selectedOfferCode}
                        onChange={(e) => setSelectedOfferCode(e.target.value)}
                        className="w-full h-9 px-2.5 bg-[#F8FAFC] border border-[#E6EAF2] focus:border-[#0F172A] rounded-lg text-xs text-[#0F172A] focus:outline-none"
                      >
                        <option value="">No Offer Applied</option>
                        {activeOffers.map((o) => (
                          <option key={o.id} value={o.code}>
                            {o.code} (
                            {o.discountType === 'PERCENT'
                              ? `${o.discountValue}%`
                              : `৳${o.discountValue}`}
                            )
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              )}

              {/* Compact Customer & Shipping Row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="new-order-customer"
                    className="block text-[12px] font-medium text-[#334155] mb-1"
                  >
                    Customer Name
                  </label>
                  <input
                    id="new-order-customer"
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="w-full h-9 px-3 bg-white border border-[#E6EAF2] focus:border-[#0F172A] rounded-lg text-xs text-[#0F172A] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="new-order-phone"
                    className="block text-[12px] font-medium text-[#334155] mb-1"
                  >
                    Phone (BD)
                  </label>
                  <input
                    id="new-order-phone"
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="017XXXXXXXX"
                    className="w-full h-9 px-3 bg-white border border-[#E6EAF2] focus:border-[#0F172A] rounded-lg text-xs font-mono-tabular text-[#0F172A] focus:outline-none"
                  />
                </div>
              </div>

              {!digitalOnly && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="new-order-division"
                      className="block text-[12px] font-medium text-[#334155] mb-1"
                    >
                      Division
                    </label>
                    <select
                      id="new-order-division"
                      value={division}
                      onChange={(e) => setDivision(e.target.value as BangladeshDivision)}
                      className="w-full h-9 px-2.5 bg-white border border-[#E6EAF2] focus:border-[#0F172A] rounded-lg text-xs text-[#0F172A] focus:outline-none"
                    >
                      {BANGLADESH_DIVISIONS.map((div) => (
                        <option key={div} value={div}>
                          {div}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="new-order-address"
                      className="block text-[12px] font-medium text-[#334155] mb-1"
                    >
                      Delivery Address
                    </label>
                    <input
                      id="new-order-address"
                      type="text"
                      required
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      className="w-full h-9 px-3 bg-white border border-[#E6EAF2] focus:border-[#0F172A] rounded-lg text-xs text-[#0F172A] focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {/* Payment Method Cards (matching video 00:15 solid dark selected state) */}
              <div>
                <span className="block text-[12px] font-medium text-[#334155] mb-1.5">
                  Payment method
                </span>
                <div
                  role="radiogroup"
                  aria-label="Payment method"
                  className="grid grid-cols-3 gap-2"
                >
                  {paymentOptions.map((opt) => {
                    const Icon = opt.icon;
                    const active = paymentMethod === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        disabled={opt.disabled}
                        onClick={() => setPaymentMethod(opt.id)}
                        className={`h-10 px-2.5 rounded-lg border text-[12px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed ${
                          active
                            ? 'bg-[#111827] border-[#111827] text-white'
                            : 'bg-white border-[#E6EAF2] text-[#334155] hover:border-[#94A3B8]'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Shipping & Total Summary Box */}
              <div className="p-3.5 bg-[#F8FAFC] border border-[#EDF1F7] rounded-xl space-y-2">
                {promoDiscount > 0 && (
                  <div className="flex items-center justify-between text-[12.5px] text-[#059669]">
                    <span>Offer ({selectedOfferCode})</span>
                    <span className="font-semibold tabular-nums">
                      -৳{promoDiscount.toLocaleString('en-US')}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between text-[12.5px]">
                  <span className="text-[#64748B]">
                    Shipping
                    {!digitalOnly && subtotal > 0 && subtotal < FREE_DELIVERY_THRESHOLD_BDT
                      ? ` (${division})`
                      : ''}
                  </span>
                  <span
                    className={`font-semibold tabular-nums ${
                      shippingFee === 0 ? 'text-[#10B981]' : 'text-[#0F172A]'
                    }`}
                  >
                    {shippingFee === 0 ? 'Free' : `৳${shippingFee.toLocaleString('en-US')}`}
                  </span>
                </div>
                <div className="pt-2 border-t border-[#E6EAF2] flex items-center justify-between">
                  <span className="text-[13px] font-semibold text-[#0F172A]">Total</span>
                  <span
                    data-testid="new-order-total"
                    className="text-[17px] font-bold tracking-tight tabular-nums text-[#0F172A]"
                  >
                    ৳{grandTotal.toLocaleString('en-US')}
                  </span>
                </div>
              </div>

              {/* Footer Buttons */}
              <div className="pt-1 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={resetAndClose}
                  className="h-10 px-4 rounded-lg bg-white hover:bg-[#F8FAFC] border border-[#E6EAF2] text-[13px] font-medium text-[#334155] transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || !selectedProduct}
                  className="h-10 px-5 rounded-lg bg-[#111827] hover:bg-[#1F2937] text-white text-[13px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <span>{submitting ? 'Placing...' : 'Place Order'}</span>
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
