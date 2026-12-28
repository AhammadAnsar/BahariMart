import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileText,
  Heart,
  KeyRound,
  LayoutDashboard,
  Loader2,
  LogOut,
  MapPin,
  Package,
  Phone,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Truck,
  User,
} from 'lucide-react';
import type { BangladeshDivision, Language, ProductRecord } from '../shared/commerce';
import type { AppRoute } from '../shared/router';
import {
  createEmptyBdAddress,
  formatBdFullAddress,
  mapBdGeoToDeliveryZone,
  type BdAddressSelection,
} from '../shared/bdAddress';
import { deriveOrderPaymentCategory } from '../shared/orderIdFormat';
import type { InvoiceRecordView } from '../shared/invoiceManagement';
import {
  api,
  ApiRequestError,
  getCustomerToken,
  setCustomerToken,
  type CustomerDashboardPayload,
} from '../lib/api';
import { useWishlist } from './WishlistContext';
import { BdAddressPicker } from './BdAddressPicker';
import { InvoicePrintModal } from './admin/InvoicePrintModal';
import {
  formatCurrencyBdt,
  formatDateLocalized,
  formatNumber,
  localizeDigits,
  localizeFileFormat,
  localizeFileSizeMb,
  localizeLocationText,
  localizePaymentLabel,
} from '../shared/localeFormat';

export type CustomerDashboardTab =
  | 'overview'
  | 'orders'
  | 'invoices'
  | 'downloads'
  | 'saved'
  | 'profile';

interface CustomerDashboardViewProps {
  lang: Language;
  initialTab?: CustomerDashboardTab;
  initialPhone?: string;
  allProducts: ProductRecord[];
  onAddToCart: (product: ProductRecord, variantId: string) => void;
  onOpenCart: () => void;
  onApplyPromoCode: (code: string) => void;
  onNavigate: (route: AppRoute) => void;
}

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

function formatDateShort(iso: string, lang: Language): string {
  return formatDateLocalized(iso, lang);
}

function getOrderStageIndex(order: CustomerDashboardPayload['orders'][number]): number {
  const subs = order.subOrders || [];
  if (subs.some((s) => s.status === 'CANCELLED' || s.status === 'REFUNDED')) return -1;
  if (subs.length > 0 && subs.every((s) => s.status === 'DELIVERED')) return 4;
  if (subs.some((s) => s.status === 'SHIPPED')) return 3;
  if (subs.some((s) => s.status === 'PACKED')) return 2;
  if (subs.some((s) => s.status === 'CONFIRMED')) return 1;
  return 0;
}

function getOrderStatusLabel(
  order: CustomerDashboardPayload['orders'][number],
  lang: Language
): { label: string; tone: string } {
  const subs = order.subOrders || [];
  if (order.paymentStatus === 'REFUNDED' || subs.some((s) => s.status === 'REFUNDED')) {
    return {
      label: lang === 'bn' ? 'রিফান্ড সম্পন্ন' : 'Refunded',
      tone: 'bg-rose-50 text-rose-700 border-rose-200',
    };
  }
  if (subs.length > 0 && subs.every((s) => s.status === 'CANCELLED')) {
    return {
      label: lang === 'bn' ? 'বাতিল' : 'Cancelled',
      tone: 'bg-zinc-100 text-zinc-600 border-zinc-200',
    };
  }
  if (subs.length > 0 && subs.every((s) => s.status === 'DELIVERED')) {
    return {
      label: lang === 'bn' ? 'ডেলিভারি সম্পন্ন' : 'Delivered',
      tone: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    };
  }
  if (subs.some((s) => s.status === 'SHIPPED')) {
    return {
      label: lang === 'bn' ? 'কুরিয়ারে পথে আছে' : 'In Transit',
      tone: 'bg-sky-50 text-sky-700 border-sky-200',
    };
  }
  if (subs.some((s) => s.status === 'PACKED' || s.status === 'CONFIRMED')) {
    return {
      label: lang === 'bn' ? 'প্রস্তুত হচ্ছে' : 'Processing',
      tone: 'bg-blue-50 text-blue-700 border-blue-200',
    };
  }
  return {
    label: lang === 'bn' ? 'অর্ডার গৃহীত' : 'Order Placed',
    tone: 'bg-amber-50 text-amber-800 border-amber-200',
  };
}

export function CustomerDashboardView({
  lang,
  initialTab = 'overview',
  initialPhone = '',
  allProducts,
  onAddToCart,
  onOpenCart,
  onApplyPromoCode,
  onNavigate,
}: CustomerDashboardViewProps) {
  const { ids: wishlistIds, toggleWishlist } = useWishlist();

  const [tokenReady, setTokenReady] = useState<boolean>(() => Boolean(getCustomerToken()));
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'reset'>(initialPhone ? 'register' : 'login');
  const [authPhone, setAuthPhone] = useState(initialPhone);
  const [authPassword, setAuthPassword] = useState('');
  const [authName, setAuthName] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [otpRequired, setOtpRequired] = useState(false);
  const [authOtpCode, setAuthOtpCode] = useState('');
  const [otpBusy, setOtpBusy] = useState(false);
  const [otpStatusMessage, setOtpStatusMessage] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [dashboard, setDashboard] = useState<CustomerDashboardPayload | null>(null);
  const [loadingDash, setLoadingDash] = useState<boolean>(() => Boolean(getCustomerToken()));
  const [dashError, setDashError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<CustomerDashboardTab>(initialTab);
  const [notice, setNotice] = useState<string | null>(null);

  // Orders view state
  const [orderFilter, setOrderFilter] = useState<'all' | 'active' | 'delivered' | 'cancelled'>('all');
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [returnTargetOrder, setReturnTargetOrder] = useState<string | null>(null);
  const [returnReason, setReturnReason] = useState('');
  const [returnBusy, setReturnBusy] = useState(false);

  // Invoice print modal
  const [activeInvoice, setActiveInvoice] = useState<InvoiceRecordView | null>(null);

  // Download busy state
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);

  // Copied ID feedback
  const [copiedId, setCopiedId] = useState(false);

  // Profile & Address editing
  const [profileName, setProfileName] = useState('');
  const [profileEmail, setProfileEmail] = useState('');
  const [profileDivision, setProfileDivision] = useState<BangladeshDivision>('Dhaka Metro');
  const [profileAddress, setProfileAddress] = useState('');
  const [profileBusy, setProfileBusy] = useState(false);
  const [showBdPicker, setShowBdPicker] = useState(false);
  const [bdSelection, setBdSelection] = useState<BdAddressSelection>(() => createEmptyBdAddress());

  // Password change
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordBusy, setPasswordBusy] = useState(false);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (initialPhone && !authPhone) {
      setAuthPhone(initialPhone);
    }
  }, [initialPhone, authPhone]);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 4000);
    return () => window.clearTimeout(t);
  }, [notice]);

  const loadDashboard = useCallback(async () => {
    setLoadingDash(true);
    setDashError(null);
    try {
      const data = await api.getCustomerDashboard();
      setDashboard(data);
      setProfileName(data.customer.name || '');
      setProfileEmail(data.customer.email || '');
      setProfileDivision((data.customer.division as BangladeshDivision) || 'Dhaka Metro');
      setProfileAddress(data.customer.address || '');
      setTokenReady(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Session expired';
      setCustomerToken(null);
      setTokenReady(false);
      setDashboard(null);
      setDashError(msg);
    } finally {
      setLoadingDash(false);
    }
  }, []);

  useEffect(() => {
    if (getCustomerToken()) {
      void loadDashboard();
    }
  }, [loadDashboard]);

  const handleRequestOtp = async (purpose: 'CUSTOMER_CLAIM' | 'PASSWORD_RESET' = 'CUSTOMER_CLAIM') => {
    setOtpBusy(true);
    setAuthError(null);
    setOtpStatusMessage(null);
    try {
      const otpRes = await api.requestCustomerOtp(authPhone, purpose);
      setOtpRequired(true);
      setOtpStatusMessage(
        otpRes.devOtpCode
          ? lang === 'bn'
            ? `ভেরিফিকেশন কোড পাঠানো হয়েছে (ডেভ কোড: ${otpRes.devOtpCode})।`
            : `Verification code dispatched (dev preview: ${otpRes.devOtpCode}).`
          : lang === 'bn'
            ? 'আপনার মোবাইল নম্বরে ৬ সংখ্যার ভেরিফিকেশন কোড পাঠানো হয়েছে।'
            : otpRes.message || 'A 6-digit verification code has been sent to your mobile number.'
      );
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to send verification code');
    } finally {
      setOtpBusy(false);
    }
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      if (authMode === 'login') {
        const res = await api.customerLogin(authPhone, authPassword);
        setCustomerToken(res.token);
        setAuthPassword('');
        await loadDashboard();
      } else if (authMode === 'reset') {
        const cleanOtp = authOtpCode
          .replace(/[০-৯]/g, (ch) => String(ch.charCodeAt(0) - 0x09e6))
          .trim();
        await api.customerPasswordReset({
          phone: authPhone,
          otpCode: cleanOtp,
          newPassword: authPassword,
        });
        setAuthMode('login');
        setAuthPassword('');
        setAuthOtpCode('');
        setOtpRequired(false);
        setOtpStatusMessage(
          lang === 'bn'
            ? 'পাসওয়ার্ড আপডেট হয়েছে। নতুন পাসওয়ার্ড দিয়ে লগইন করুন।'
            : 'Password updated successfully. Please sign in with your new password.'
        );
      } else {
        const cleanOtp = authOtpCode
          .replace(/[০-৯]/g, (ch) => String(ch.charCodeAt(0) - 0x09e6))
          .trim();
        const res = await api.customerRegister({
          phone: authPhone,
          password: authPassword,
          otpCode: cleanOtp || undefined,
          name: authName.trim() || undefined,
          email: authEmail.trim() || undefined,
        });
        setCustomerToken(res.token);
        setOtpRequired(false);
        setAuthOtpCode('');
        setOtpStatusMessage(null);
        setAuthPassword('');
        await loadDashboard();
      }
    } catch (err) {
      if (authMode === 'register' && err instanceof ApiRequestError && err.requiresOtp) {
        setOtpRequired(true);
        setAuthError(
          lang === 'bn'
            ? 'এই মোবাইল নম্বরটি যাচাই করতে ৬ সংখ্যার ওটিপি (OTP) কোড প্রয়োজন। নিচের বাটনে ক্লিক করে কোড পাঠান।'
            : err.message
        );
      } else {
        setAuthError(err instanceof Error ? err.message : 'Authentication failed');
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = () => {
    void api.logoutSession('CUSTOMER');
    setCustomerToken(null);
    setTokenReady(false);
    setDashboard(null);
    setAuthPassword('');
    setNotice(null);
  };

  const handleCopyCustomerId = async () => {
    const code = dashboard?.customer.customerCode || dashboard?.customer.phone;
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleReorder = (order: CustomerDashboardPayload['orders'][number]) => {
    let addedCount = 0;
    const productById = new Map(allProducts.map((p) => [p.id, p]));
    for (const sub of order.subOrders || []) {
      for (const item of sub.items || []) {
        const prod = productById.get(item.productId);
        if (prod && prod.active) {
          const variant = prod.variants.find((v) => v.id === item.variantId) || prod.variants[0];
          if (variant) {
            for (let i = 0; i < Math.min(item.quantity, 5); i += 1) {
              onAddToCart(prod, variant.id);
            }
            addedCount += 1;
          }
        }
      }
    }
    if (addedCount > 0) {
      setNotice(
        lang === 'bn'
          ? 'পণ্যগুলো আপনার শপিং ব্যাগে যুক্ত করা হয়েছে।'
          : 'Items added back to your shopping bag.'
      );
      onOpenCart();
    } else {
      setNotice(
        lang === 'bn'
          ? 'এই অর্ডারের পণ্যগুলো বর্তমানে স্টকে নেই।'
          : 'Items from this order are currently unavailable.'
      );
    }
  };

  const handleDownloadDigital = async (
    orderNumber: string,
    itemId: string,
    fileName: string
  ) => {
    const key = `${orderNumber}:${itemId}`;
    setDownloadingKey(key);
    try {
      await api.downloadCustomerDigitalAsset(orderNumber, itemId, fileName);
      setNotice(
        lang === 'bn' ? `"${fileName}" ডাউনলোড শুরু হয়েছে।` : `Downloading "${fileName}"...`
      );
    } catch (err) {
      setDashError(err instanceof Error ? err.message : 'Download failed');
    } finally {
      setDownloadingKey(null);
    }
  };

  const handleSubmitReturn = async (
    orderNumber: string,
    subOrderId?: string
  ) => {
    if (returnReason.trim().length < 5) {
      setDashError(
        lang === 'bn'
          ? 'অনুগ্রহ করে কমপক্ষে ৫ অক্ষরের কারণ লিখুন।'
          : 'Please describe the return reason (at least 5 characters).'
      );
      return;
    }
    setReturnBusy(true);
    setDashError(null);
    try {
      await api.submitCustomerReturn(orderNumber, {
        subOrderId,
        reason: returnReason.trim(),
      });
      setReturnTargetOrder(null);
      setReturnReason('');
      await loadDashboard();
      setNotice(
        lang === 'bn'
          ? 'রিটার্ন অনুরোধ সফলভাবে জমা হয়েছে।'
          : 'Return request submitted for review.'
      );
    } catch (err) {
      setDashError(err instanceof Error ? err.message : 'Unable to submit return request');
    } finally {
      setReturnBusy(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileBusy(true);
    setDashError(null);
    try {
      const formattedPicker =
        showBdPicker && bdSelection.divisionId ? formatBdFullAddress(bdSelection, lang) : '';
      const resolvedDivision =
        showBdPicker && bdSelection.divisionId
          ? mapBdGeoToDeliveryZone(
              bdSelection.divisionName,
              bdSelection.districtName,
              bdSelection.upazilaKind
            )
          : profileDivision;
      const resolvedAddress = formattedPicker || profileAddress.trim();

      await api.updateCustomerProfile({
        name: profileName.trim(),
        email: profileEmail.trim(),
        division: resolvedDivision,
        address: resolvedAddress,
      });
      setShowBdPicker(false);
      await loadDashboard();
      setNotice(
        lang === 'bn' ? 'প্রোফাইল ও ঠিকানা সংরক্ষণ করা হয়েছে।' : 'Profile and address saved.'
      );
    } catch (err) {
      setDashError(err instanceof Error ? err.message : 'Unable to save profile');
    } finally {
      setProfileBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setDashError(null);
    if (newPassword.length < 8) {
      setDashError(
        lang === 'bn'
          ? 'নতুন পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।'
          : 'New password must be at least 8 characters.'
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      setDashError(
        lang === 'bn' ? 'নতুন পাসওয়ার্ড দুটি মেলেনি।' : 'New passwords do not match.'
      );
      return;
    }
    setPasswordBusy(true);
    try {
      await api.changeCustomerPassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setNotice(
        lang === 'bn'
          ? 'আপনার পাসওয়ার্ড নিরাপদে আপডেট করা হয়েছে।'
          : 'Your password has been updated securely.'
      );
    } catch (err) {
      setDashError(err instanceof Error ? err.message : 'Unable to change password');
    } finally {
      setPasswordBusy(false);
    }
  };

  const savedProducts = useMemo(() => {
    const idSet = new Set(wishlistIds);
    return allProducts.filter((p) => idSet.has(p.id));
  }, [allProducts, wishlistIds]);

  const digitalLibraryItems = useMemo(() => {
    if (!dashboard) return [];
    const list: Array<{
      orderNumber: string;
      createdAt: string;
      itemId: string;
      titleEn: string;
      titleBn: string;
      fileName: string;
      fileFormat: string;
      fileSizeMb: number;
      unlocked: boolean;
    }> = [];
    for (const ord of dashboard.orders) {
      for (const dl of ord.digitalDeliverables || []) {
        list.push({
          orderNumber: ord.orderNumber,
          createdAt: ord.createdAt,
          itemId: dl.itemId,
          titleEn: dl.titleEn,
          titleBn: dl.titleBn,
          fileName: dl.fileName,
          fileFormat: dl.fileFormat,
          fileSizeMb: dl.fileSizeMb,
          unlocked: dl.unlocked,
        });
      }
    }
    return list;
  }, [dashboard]);

  const filteredOrders = useMemo(() => {
    if (!dashboard) return [];
    return dashboard.orders.filter((ord) => {
      const stage = getOrderStageIndex(ord);
      if (orderFilter === 'active') return stage >= 0 && stage < 4;
      if (orderFilter === 'delivered') return stage === 4;
      if (orderFilter === 'cancelled') return stage === -1;
      return true;
    });
  }, [dashboard, orderFilter]);

  const activeSpotlightOrder = useMemo(() => {
    if (!dashboard) return null;
    return (
      dashboard.orders.find((o) => {
        const s = getOrderStageIndex(o);
        return s >= 0 && s < 4;
      }) || dashboard.orders[0] || null
    );
  }, [dashboard]);

  // =========================================================================
  // 1. UNAUTHENTICATED PORTAL (Mobile Number Customer ID + Password)
  // =========================================================================
  if (!tokenReady || !dashboard) {
    if (loadingDash) {
      return (
        <main className="max-w-[1040px] mx-auto px-4 sm:px-6 py-16 flex flex-col items-center justify-center gap-3 text-zinc-500">
          <Loader2 className="w-6 h-6 animate-spin text-[#14532D]" aria-hidden="true" />
          <p className="text-sm">
            {lang === 'bn' ? 'আপনার অ্যাকাউন্ট লোড হচ্ছে...' : 'Loading your account...'}
          </p>
        </main>
      );
    }

    return (
      <main className="max-w-[400px] mx-auto px-4 py-14 sm:py-24">
        <div className="bg-white border border-zinc-200/90 rounded-2xl shadow-[0_8px_28px_rgba(28,46,63,0.05)] p-6 sm:p-8 space-y-5">
          <h1 className="font-editorial text-2xl font-bold text-[#14532D] text-center">
            {authMode === 'login'
              ? lang === 'bn'
                ? 'লগইন'
                : 'Sign In'
              : authMode === 'reset'
                ? lang === 'bn'
                  ? 'পাসওয়ার্ড রিসেট'
                  : 'Reset Password'
                : lang === 'bn'
                  ? 'রেজিস্টার'
                  : 'Register'}
          </h1>

          {(authError || dashError) && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 leading-relaxed space-y-2"
            >
              <p>{authError || dashError}</p>
              {authMode === 'login' && authError && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('register');
                      setAuthError(null);
                      setOtpRequired(false);
                      setAuthOtpCode('');
                      setOtpStatusMessage(null);
                    }}
                    className="font-semibold text-[#14532D] underline underline-offset-2 hover:text-[#0F3F22] cursor-pointer"
                  >
                    {lang === 'bn'
                      ? 'নতুন অ্যাকাউন্ট তৈরি করুন →'
                      : 'Create an account →'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode('reset');
                      setAuthError(null);
                      setOtpRequired(true);
                      setAuthOtpCode('');
                      setOtpStatusMessage(null);
                    }}
                    className="font-semibold text-[#B45309] underline underline-offset-2 hover:text-[#92400E] cursor-pointer"
                  >
                    {lang === 'bn'
                      ? 'পাসওয়ার্ড ভুলে গেছেন?'
                      : 'Forgot password?'}
                  </button>
                </div>
              )}
            </div>
          )}

          {otpStatusMessage && (
            <div
              role="status"
              className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 leading-relaxed"
            >
              {otpStatusMessage}
            </div>
          )}

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="cust-auth-phone"
                className="block text-xs font-semibold text-zinc-700 mb-1.5"
              >
                {lang === 'bn' ? 'মোবাইল নম্বর' : 'Mobile Number'}
              </label>
              <div className="relative">
                <Phone
                  className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="cust-auth-phone"
                  type="tel"
                  required
                  autoComplete="tel"
                  value={authPhone}
                  onChange={(e) => setAuthPhone(e.target.value)}
                  placeholder="017XXXXXXXX"
                  className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-zinc-200 focus:border-[#14532D] bg-[#FAFAF8] focus:bg-white text-sm font-mono-tabular text-zinc-900 focus:outline-none transition-colors"
                />
              </div>
            </div>

            {authMode === 'register' && (
              <>
                <div>
                  <label
                    htmlFor="cust-auth-name"
                    className="block text-xs font-semibold text-zinc-700 mb-1.5"
                  >
                    {lang === 'bn' ? 'নাম' : 'Full Name'}
                  </label>
                  <input
                    id="cust-auth-name"
                    type="text"
                    autoComplete="name"
                    value={authName}
                    onChange={(e) => setAuthName(e.target.value)}
                    placeholder={lang === 'bn' ? 'আপনার নাম' : 'Your name'}
                    className="w-full h-11 px-3.5 rounded-xl border border-zinc-200 focus:border-[#14532D] bg-[#FAFAF8] focus:bg-white text-sm text-zinc-900 focus:outline-none transition-colors"
                  />
                </div>
                <div>
                  <label
                    htmlFor="cust-auth-email"
                    className="block text-xs font-semibold text-zinc-700 mb-1.5"
                  >
                    {lang === 'bn' ? 'ইমেইল (ঐচ্ছিক)' : 'Email (Optional)'}
                  </label>
                  <input
                    id="cust-auth-email"
                    type="email"
                    autoComplete="email"
                    value={authEmail}
                    onChange={(e) => setAuthEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full h-11 px-3.5 rounded-xl border border-zinc-200 focus:border-[#14532D] bg-[#FAFAF8] focus:bg-white text-sm text-zinc-900 focus:outline-none transition-colors"
                  />
                </div>
              </>
            )}

            <div>
              <label
                htmlFor="cust-auth-password"
                className="block text-xs font-semibold text-zinc-700 mb-1.5"
              >
                {authMode === 'reset'
                  ? lang === 'bn'
                    ? 'নতুন পাসওয়ার্ড'
                    : 'New Password'
                  : lang === 'bn'
                    ? 'পাসওয়ার্ড'
                    : 'Password'}
              </label>
              <div className="relative">
                <KeyRound
                  className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="cust-auth-password"
                  type="password"
                  required
                  minLength={authMode === 'login' ? 1 : 8}
                  autoComplete={authMode === 'login' ? 'current-password' : 'new-password'}
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-zinc-200 focus:border-[#14532D] bg-[#FAFAF8] focus:bg-white text-sm text-zinc-900 focus:outline-none transition-colors"
                />
              </div>
              {authMode !== 'login' && (
                <p className="mt-1 text-[11px] text-zinc-500">
                  {lang === 'bn'
                    ? 'কমপক্ষে ৮ অক্ষরের শক্তিশালী পাসওয়ার্ড ব্যবহার করুন।'
                    : 'Use at least 8 characters with a strong passphrase.'}
                </p>
              )}
            </div>

            {((authMode === 'register' && otpRequired) || authMode === 'reset') && (
              <div className="p-3.5 rounded-xl bg-[#FAFAF8] border border-zinc-200 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="cust-auth-otp"
                    className="block text-xs font-semibold text-zinc-700"
                  >
                    {lang === 'bn' ? '৬ সংখ্যার ওটিপি (OTP) কোড' : '6-Digit Verification Code (OTP)'}
                  </label>
                  <button
                    type="button"
                    disabled={otpBusy}
                    onClick={() =>
                      void handleRequestOtp(authMode === 'reset' ? 'PASSWORD_RESET' : 'CUSTOMER_CLAIM')
                    }
                    className="text-xs font-semibold text-[#14532D] hover:underline cursor-pointer disabled:opacity-50"
                  >
                    {otpBusy
                      ? lang === 'bn'
                        ? 'পাঠানো হচ্ছে...'
                        : 'Sending...'
                      : lang === 'bn'
                        ? 'কোড পাঠান'
                        : 'Send Code'}
                  </button>
                </div>
                <input
                  id="cust-auth-otp"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required={authMode === 'reset'}
                  maxLength={6}
                  value={authOtpCode}
                  onChange={(e) => setAuthOtpCode(e.target.value)}
                  placeholder="123456"
                  className="w-full h-11 px-3.5 rounded-xl border border-zinc-200 focus:border-[#14532D] bg-white text-sm font-mono-tabular tracking-[0.25em] text-zinc-900 focus:outline-none transition-colors"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={authBusy}
              className="w-full h-11 rounded-xl bg-[#14532D] hover:bg-[#0F3F22] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
            >
              {authBusy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
              <span>
                {authMode === 'login'
                  ? lang === 'bn'
                    ? 'লগইন করুন'
                    : 'Sign In'
                  : authMode === 'reset'
                    ? lang === 'bn'
                      ? 'পাসওয়ার্ড আপডেট করুন'
                      : 'Update Password'
                    : otpRequired
                      ? lang === 'bn'
                        ? 'যাচাই ও রেজিস্টার করুন'
                        : 'Verify & Register'
                      : lang === 'bn'
                        ? 'রেজিস্টার করুন'
                        : 'Register'}
              </span>
            </button>
          </form>

          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-center">
            <button
              type="button"
              onClick={() => {
                setAuthMode(authMode === 'login' ? 'register' : 'login');
                setAuthError(null);
                setOtpRequired(false);
                setAuthOtpCode('');
                setOtpStatusMessage(null);
              }}
              className="text-xs font-medium text-zinc-500 hover:text-[#14532D] transition-colors cursor-pointer"
            >
              {authMode === 'login'
                ? lang === 'bn'
                  ? 'নতুন অ্যাকাউন্ট তৈরি করুন'
                  : 'Create an account'
                : lang === 'bn'
                  ? 'লগইন এ ফিরে যান'
                  : 'Back to Sign In'}
            </button>
            {authMode === 'login' && (
              <button
                type="button"
                onClick={() => {
                  setAuthMode('reset');
                  setAuthError(null);
                  setOtpRequired(true);
                  setAuthOtpCode('');
                  setOtpStatusMessage(null);
                }}
                className="text-xs font-medium text-zinc-500 hover:text-[#B45309] transition-colors cursor-pointer"
              >
                {lang === 'bn' ? 'পাসওয়ার্ড ভুলে গেছেন?' : 'Forgot password?'}
              </button>
            )}
          </div>
        </div>
      </main>
    );
  }

  // =========================================================================
  // 2. AUTHENTICATED CUSTOMER DASHBOARD
  // =========================================================================
  const { customer, stats, orders, invoiceSettings, availableOffers } = dashboard;
  const customerIdCode = customer.customerCode || customer.phone;
  const initials = (customer.name || 'BM')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

  const navTabs: Array<{
    id: CustomerDashboardTab;
    label: string;
    icon: typeof LayoutDashboard;
    count?: number;
  }> = [
    {
      id: 'overview',
      label: lang === 'bn' ? 'ওভারভিউ' : 'Overview',
      icon: LayoutDashboard,
    },
    {
      id: 'orders',
      label: lang === 'bn' ? 'আমার অর্ডার' : 'My Orders',
      icon: ShoppingBag,
      count: orders.length,
    },
    {
      id: 'invoices',
      label: lang === 'bn' ? 'ইনভয়েস' : 'Invoices',
      icon: FileText,
      count: orders.length,
    },
    {
      id: 'downloads',
      label: lang === 'bn' ? 'ডিজিটাল লাইব্রেরি' : 'Digital Library',
      icon: BookOpen,
      count: digitalLibraryItems.length,
    },
    {
      id: 'saved',
      label: lang === 'bn' ? 'পছন্দ ও ঠিকানা' : 'Saved & Address',
      icon: Heart,
      count: savedProducts.length,
    },
    {
      id: 'profile',
      label: lang === 'bn' ? 'প্রোফাইল ও নিরাপত্তা' : 'Profile & Security',
      icon: User,
    },
  ];

  const trackingSteps = [
    lang === 'bn' ? 'অর্ডার গৃহীত' : 'Placed',
    lang === 'bn' ? 'নিশ্চিত' : 'Confirmed',
    lang === 'bn' ? 'প্যাকিং' : 'Packed',
    lang === 'bn' ? 'কুরিয়ারে' : 'Shipped',
    lang === 'bn' ? 'ডেলিভারড' : 'Delivered',
  ];

  return (
    <main className="max-w-[1240px] mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-6 pb-24 md:pb-12">
      {/* Feedback Toast Banner */}
      {notice && (
        <div
          role="status"
          aria-live="polite"
          className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs sm:text-sm font-medium flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {dashError && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs sm:text-sm"
        >
          {dashError}
        </div>
      )}

      {/* Dignified Personal Welcome Header */}
      <section className="bg-white border border-zinc-200/90 rounded-2xl p-5 sm:p-7 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div
              aria-hidden="true"
              className="w-13 h-13 sm:w-14 sm:h-14 rounded-2xl bg-[#14532D] text-white font-editorial text-lg font-bold flex items-center justify-center shrink-0"
            >
              {initials}
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-editorial text-xl sm:text-2xl font-bold tracking-tight text-zinc-900 truncate">
                  {lang === 'bn' ? `স্বাগতম, ${customer.name}` : `Welcome back, ${customer.name}`}
                </h1>
                <span className="text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-[#F3F2EE] border border-zinc-200 text-[#14532D]">
                  {customer.status === 'VIP'
                    ? lang === 'bn'
                      ? 'ভিআইপি মেম্বার'
                      : 'VIP Member'
                    : lang === 'bn'
                      ? 'ভেরিফায়েড কাস্টমার'
                      : 'Verified Member'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
                <button
                  type="button"
                  onClick={() => void handleCopyCustomerId()}
                  className="inline-flex items-center gap-1.5 font-mono-tabular font-semibold text-zinc-800 hover:text-[#B45309] cursor-pointer"
                >
                  <span>
                    {lang === 'bn' ? 'কাস্টমার আইডি:' : 'Customer ID:'} {customerIdCode}
                  </span>
                  {copiedId ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
                  )}
                </button>
                {customer.division && (
                  <>
                    <span className="text-zinc-300">·</span>
                    <span>{customer.division}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate({ kind: 'home' })}
              className="h-10 px-4 rounded-xl bg-[#14532D] hover:bg-[#0F3F22] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <ShoppingBag className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{lang === 'bn' ? 'শপিং করুন' : 'Shop Now'}</span>
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="h-10 px-3.5 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{lang === 'bn' ? 'লগআউট' : 'Sign Out'}</span>
            </button>
          </div>
        </div>

        {/* Calm 4-Metric Hairline Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 pt-5 border-t border-zinc-100">
          <div className="space-y-0.5">
            <p className="text-[11px] font-medium text-zinc-500">
              {lang === 'bn' ? 'মোট অর্ডার' : 'Total Orders'}
            </p>
            <p className="text-xl sm:text-2xl font-bold font-mono-tabular text-zinc-900">
              {formatNumber(stats.totalOrders, lang)}
            </p>
          </div>
          <div className="space-y-0.5">
            <p className="text-[11px] font-medium text-zinc-500">
              {lang === 'bn' ? 'চলমান ডেলিভারি' : 'Active Shipments'}
            </p>
            <p className="text-xl sm:text-2xl font-bold font-mono-tabular text-[#14532D]">
              {formatNumber(stats.activeOrders, lang)}
            </p>
          </div>
          <div className="space-y-0.5">
            <p className="text-[11px] font-medium text-zinc-500">
              {lang === 'bn' ? 'মোট ব্যয়' : 'Total Spent'}
            </p>
            <p className="text-xl sm:text-2xl font-bold font-mono-tabular text-zinc-900">
              {formatCurrencyBdt(stats.totalSpentBdt, lang)}
            </p>
          </div>
          <div className="space-y-0.5">
            <p className="text-[11px] font-medium text-zinc-500">
              {lang === 'bn' ? 'কুপন সাশ্রয় ও ডিজিটাল' : 'Savings & Library'}
            </p>
            <p className="text-xl sm:text-2xl font-bold font-mono-tabular text-emerald-700">
              {formatCurrencyBdt(stats.totalSavedBdt, lang)}
              <span className="text-xs font-normal text-zinc-500 ml-1.5">
                ({formatNumber(stats.digitalDownloadsCount, lang)} {lang === 'bn' ? 'ফাইল' : 'files'})
              </span>
            </p>
          </div>
        </div>
      </section>

      {/* Mobile Horizontal Navigation Bar */}
      <div className="lg:hidden -mx-4 px-4 overflow-x-auto no-scrollbar">
        <div role="tablist" aria-label="Customer dashboard sections" className="inline-flex items-center gap-2 pb-1">
          {navTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`h-11 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#14532D] text-white'
                    : 'bg-white border border-zinc-200 text-zinc-700'
                }`}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{tab.label}</span>
                {typeof tab.count === 'number' && tab.count > 0 && (
                  <span
                    className={`font-mono-tabular text-[11px] ${
                      active ? 'text-white/80' : 'text-zinc-400'
                    }`}
                  >
                    ({formatNumber(tab.count, lang)})
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main 3/9 Desktop Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Desktop Left Navigation Rail */}
        <aside className="hidden lg:block lg:col-span-3 sticky top-20">
          <nav
            aria-label="Customer dashboard sections"
            className="bg-white border border-zinc-200/90 rounded-2xl p-2.5 space-y-1"
          >
            {navTabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`w-full h-11 px-3.5 rounded-xl text-xs font-semibold flex items-center justify-between transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#14532D] text-white'
                      : 'text-zinc-700 hover:bg-[#F3F2EE]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Icon className="w-4 h-4" aria-hidden="true" />
                    <span>{tab.label}</span>
                  </span>
                  {typeof tab.count === 'number' && (
                    <span
                      className={`font-mono-tabular text-[11px] ${
                        active ? 'text-white/80' : 'text-zinc-400'
                      }`}
                    >
                      {formatNumber(tab.count, lang)}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Active Tab Workspace */}
        <div className="lg:col-span-9 space-y-6">
          {/* ============================================================= */}
          {/* TAB 1: OVERVIEW                                               */}
          {/* ============================================================= */}
          {activeTab === 'overview' && (
            <>
              {/* Active Order Progress Spotlight */}
              {activeSpotlightOrder ? (
                <section className="bg-white border border-zinc-200/90 rounded-2xl p-5 sm:p-6 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#B45309]">
                        {lang === 'bn' ? 'সর্বশেষ অর্ডার আপডেট' : 'Latest Order Status'}
                      </p>
                      <h2 className="text-base sm:text-lg font-bold text-zinc-900 font-mono-tabular mt-0.5">
                        {activeSpotlightOrder.orderNumber}
                      </h2>
                      <p className="text-xs text-zinc-500 font-mono-tabular">
                        {formatDateShort(activeSpotlightOrder.createdAt, lang)} ·{' '}
                        {formatCurrencyBdt(activeSpotlightOrder.totalPayableBdt, lang)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setActiveInvoice(activeSpotlightOrder.invoice)}
                        className="h-9 px-3.5 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-50 text-xs font-semibold text-zinc-800 inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{lang === 'bn' ? 'ইনভয়েস দেখুন' : 'View Invoice'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('orders');
                          setExpandedOrderId(activeSpotlightOrder.id);
                        }}
                        className="h-9 px-3.5 rounded-xl bg-[#14532D] hover:bg-[#0F3F22] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <span>{lang === 'bn' ? 'বিস্তারিত' : 'Order Details'}</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {/* 5-Step Progress Rail */}
                  {getOrderStageIndex(activeSpotlightOrder) >= 0 && (
                    <div className="pt-2">
                      <ol className="grid grid-cols-5 gap-1 sm:gap-2">
                        {trackingSteps.map((stepLabel, idx) => {
                          const currentStage = getOrderStageIndex(activeSpotlightOrder);
                          const completed = idx <= currentStage;
                          return (
                            <li key={stepLabel} className="space-y-1.5">
                              <div
                                className={`h-1.5 rounded-full transition-colors ${
                                  completed ? 'bg-[#14532D]' : 'bg-zinc-200'
                                }`}
                              />
                              <p
                                className={`text-[10.5px] sm:text-xs font-medium truncate ${
                                  completed ? 'text-zinc-900' : 'text-zinc-400'
                                }`}
                              >
                                {stepLabel}
                              </p>
                            </li>
                          );
                        })}
                      </ol>
                    </div>
                  )}

                  {/* Courier Info Row */}
                  {activeSpotlightOrder.dispatch && (
                    <div className="p-3.5 rounded-xl bg-[#FAFAF8] border border-zinc-200/80 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-2 font-medium text-zinc-800">
                        <Truck className="w-4 h-4 text-[#14532D]" aria-hidden="true" />
                        <span>{activeSpotlightOrder.dispatch.courierName}</span>
                      </span>
                      <span className="font-mono-tabular text-zinc-600">
                        Consignment #{activeSpotlightOrder.dispatch.consignmentId} ·{' '}
                        {activeSpotlightOrder.dispatch.trackingCode}
                      </span>
                    </div>
                  )}
                </section>
              ) : (
                <section className="bg-white border border-zinc-200/90 rounded-2xl p-8 text-center space-y-3">
                  <ShoppingBag className="w-8 h-8 text-zinc-400 mx-auto" aria-hidden="true" />
                  <h2 className="font-editorial text-lg font-bold text-zinc-900">
                    {lang === 'bn' ? 'এখনো কোনো অর্ডার নেই' : 'No orders yet'}
                  </h2>
                  <p className="text-xs text-zinc-500 max-w-md mx-auto">
                    {lang === 'bn'
                      ? 'আপনার প্রথম অর্ডারটি সম্পন্ন করলে সেটি স্বয়ংক্রিয়ভাবে এখানে এবং আপনার ইনভয়েস তালিকায় যুক্ত হবে।'
                      : 'Once you place your first order, live delivery tracking and invoices will appear right here.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigate({ kind: 'home' })}
                    className="h-10 px-5 rounded-xl bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
                  >
                    {lang === 'bn' ? 'পণ্য দেখুন' : 'Explore Storefront'}
                  </button>
                </section>
              )}

              {/* Active Member Promo Offers */}
              {availableOffers.length > 0 && (
                <section className="bg-white border border-zinc-200/90 rounded-2xl p-5 sm:p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold text-zinc-900 inline-flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-[#B45309]" aria-hidden="true" />
                      <span>
                        {lang === 'bn' ? 'সদস্যদের জন্য চালু অফার ও কুপন' : 'Active Member Offers'}
                      </span>
                    </h2>
                    <button
                      type="button"
                      onClick={() => onNavigate({ kind: 'offers' })}
                      className="text-xs font-semibold text-[#14532D] hover:underline cursor-pointer"
                    >
                      {lang === 'bn' ? 'সব দেখুন' : 'See all'}
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {availableOffers.slice(0, 4).map((offer) => (
                      <div
                        key={offer.id}
                        className="p-4 rounded-xl bg-[#FAFAF8] border border-zinc-200/80 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="font-mono-tabular text-xs font-bold text-[#B45309]">
                            {offer.code}
                          </p>
                          <p className="text-xs font-semibold text-zinc-900 truncate mt-0.5">
                            {lang === 'bn' ? offer.titleBn || offer.titleEn : offer.titleEn}
                          </p>
                          <p className="text-[11px] text-zinc-500 font-mono-tabular">
                            {lang === 'bn'
                              ? `সর্বনিম্ন অর্ডার ${formatCurrencyBdt(offer.minOrderBdt, 'bn')}`
                              : `Min order ${formatCurrencyBdt(offer.minOrderBdt, 'en')}`}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            onApplyPromoCode(offer.code);
                            setNotice(
                              lang === 'bn'
                                ? `কুপন ${offer.code} চেকআউটের জন্য প্রস্তুত।`
                                : `Promo code ${offer.code} applied for checkout.`
                            );
                          }}
                          className="h-9 px-3 rounded-lg bg-white border border-zinc-300 hover:border-zinc-900 text-xs font-semibold text-zinc-900 shrink-0 cursor-pointer"
                        >
                          {lang === 'bn' ? 'ব্যবহার' : 'Apply'}
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}

          {/* ============================================================= */}
          {/* TAB 2: MY ORDERS                                              */}
          {/* ============================================================= */}
          {activeTab === 'orders' && (
            <section className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h2 className="font-editorial text-xl font-bold text-zinc-900">
                  {lang === 'bn' ? 'আমার অর্ডার তালিকা' : 'My Orders'}
                </h2>
                <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-white border border-zinc-200">
                  {(
                    [
                      { id: 'all', label: lang === 'bn' ? 'সব' : 'All' },
                      { id: 'active', label: lang === 'bn' ? 'চলমান' : 'Active' },
                      { id: 'delivered', label: lang === 'bn' ? 'ডেলিভারড' : 'Delivered' },
                      { id: 'cancelled', label: lang === 'bn' ? 'বাতিল' : 'Cancelled' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setOrderFilter(f.id)}
                      className={`h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                        orderFilter === f.id
                          ? 'bg-[#14532D] text-white'
                          : 'text-zinc-600 hover:text-zinc-900'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredOrders.length === 0 ? (
                <div className="bg-white border border-zinc-200 rounded-2xl p-10 text-center text-sm text-zinc-500">
                  {lang === 'bn'
                    ? 'এই ক্যাটাগরিতে কোনো অর্ডার পাওয়া যায়নি।'
                    : 'No orders match this filter.'}
                </div>
              ) : (
                <div className="space-y-4">
                  {filteredOrders.map((ord) => {
                    const isExpanded = expandedOrderId === ord.id || filteredOrders.length === 1;
                    const badge = getOrderStatusLabel(ord, lang);
                    const payCat = deriveOrderPaymentCategory(ord);
                    const dueBdt = Math.max(0, ord.totalPayableBdt - ord.paidAmountBdt);
                    const allItems = ord.subOrders.flatMap((s) => s.items);
                    const physicalSub = ord.subOrders.find((s) => s.fulfillmentType !== 'DIGITAL');

                    return (
                      <article
                        key={ord.id}
                        className="bg-white border border-zinc-200/90 rounded-2xl overflow-hidden"
                      >
                        <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono-tabular text-sm font-bold text-zinc-900">
                                {ord.orderNumber}
                              </span>
                              <span
                                className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border ${badge.tone}`}
                              >
                                {badge.label}
                              </span>
                              <span className="text-[11px] font-medium text-zinc-500">
                                {localizePaymentLabel(ord.paymentMethod, lang)}
                                {lang === 'en' ? ` (${payCat})` : ''}
                              </span>
                            </div>
                            <p className="text-xs text-zinc-500">
                              {formatDateShort(ord.createdAt, lang)} ·{' '}
                              {formatNumber(allItems.length, lang)}{' '}
                              {lang === 'bn' ? 'টি আইটেম' : 'item(s)'}
                              {ord.dispatch
                                ? ` · ${ord.dispatch.courierName} #${ord.dispatch.consignmentId}`
                                : ''}
                            </p>
                          </div>

                          <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                            <div className="text-left sm:text-right">
                              <p className="font-mono-tabular text-base font-bold text-zinc-900">
                                {formatCurrencyBdt(ord.totalPayableBdt, lang)}
                              </p>
                              {dueBdt > 0 && ord.paidAmountBdt > 0 && (
                                <p className="text-[11px] font-mono-tabular text-blue-700">
                                  {lang === 'bn' ? 'পরিশোধ' : 'Paid'}{' '}
                                  {formatCurrencyBdt(ord.paidAmountBdt, lang)} ·{' '}
                                  {lang === 'bn' ? 'বাকি' : 'Due'}{' '}
                                  {formatCurrencyBdt(dueBdt, lang)}
                                </p>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={() =>
                                setExpandedOrderId((cur) => (cur === ord.id ? null : ord.id))
                              }
                              aria-label={isExpanded ? 'Collapse order' : 'Expand order'}
                              className="h-9 w-9 rounded-xl border border-zinc-200 hover:bg-zinc-50 flex items-center justify-center text-zinc-600 cursor-pointer"
                            >
                              {isExpanded ? (
                                <ChevronUp className="w-4 h-4" aria-hidden="true" />
                              ) : (
                                <ChevronDown className="w-4 h-4" aria-hidden="true" />
                              )}
                            </button>
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="border-t border-zinc-100 px-4 sm:px-5 py-4 space-y-4 bg-[#FAFAF8]/60">
                            {/* Line Items */}
                            <div className="divide-y divide-zinc-200/60 bg-white rounded-xl border border-zinc-200/70 px-4">
                              {allItems.map((it, idx) => (
                                <div
                                  key={`${ord.id}-${it.productId}-${it.variantId}-${idx}`}
                                  className="py-3 flex items-center justify-between gap-3 text-xs"
                                >
                                  <div className="min-w-0">
                                    <p className="font-semibold text-zinc-900 truncate">
                                      {lang === 'bn' ? it.titleBn || it.titleEn : it.titleEn}
                                    </p>
                                    <p className="text-[11px] text-zinc-500 font-mono-tabular">
                                      {it.variantLabelEn} · {formatNumber(it.quantity, lang)} ×{' '}
                                      {formatCurrencyBdt(it.unitPriceBdt, lang)}
                                    </p>
                                  </div>
                                  <span className="font-mono-tabular font-semibold text-zinc-900 shrink-0">
                                    {formatCurrencyBdt(it.lineTotalBdt, lang)}
                                  </span>
                                </div>
                              ))}
                            </div>

                            {/* Shipping & Actions */}
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                              <p className="text-zinc-600 inline-flex items-start gap-1.5">
                                <MapPin
                                  className="w-3.5 h-3.5 text-zinc-400 mt-0.5 shrink-0"
                                  aria-hidden="true"
                                />
                                <span>
                                  {ord.cartComposition === 'DIGITAL_ONLY'
                                    ? lang === 'bn'
                                      ? 'তাৎক্ষণিক ডিজিটাল ডেলিভারি'
                                      : 'Instant Digital Delivery'
                                    : `${ord.address}, ${localizeLocationText(ord.division, lang)}`}
                                </span>
                              </p>

                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleReorder(ord)}
                                  className="h-9 px-3 rounded-xl bg-white border border-zinc-300 hover:border-zinc-900 text-zinc-900 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>{lang === 'bn' ? 'আবার অর্ডার' : 'Reorder'}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setActiveInvoice(ord.invoice)}
                                  className="h-9 px-3 rounded-xl bg-[#14532D] hover:bg-[#0F3F22] text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                  <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>{lang === 'bn' ? 'A4 ইনভয়েস' : 'Invoice'}</span>
                                </button>
                                {physicalSub &&
                                  (physicalSub.status === 'DELIVERED' ||
                                    physicalSub.status === 'SHIPPED') &&
                                  ord.returnRequests.length === 0 && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setReturnTargetOrder((cur) =>
                                          cur === ord.orderNumber ? null : ord.orderNumber
                                        );
                                        setReturnReason('');
                                      }}
                                      className="h-9 px-3 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700 font-medium inline-flex items-center gap-1.5 cursor-pointer"
                                    >
                                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                                      <span>{lang === 'bn' ? 'রিটার্ন' : 'Return'}</span>
                                    </button>
                                  )}
                              </div>
                            </div>

                            {/* Inline Return Request Form */}
                            {returnTargetOrder === ord.orderNumber && physicalSub && (
                              <div className="p-3.5 rounded-xl bg-white border border-zinc-200 space-y-2.5 text-xs">
                                <label
                                  htmlFor={`ret-reason-${ord.id}`}
                                  className="block font-semibold text-zinc-800"
                                >
                                  {lang === 'bn'
                                    ? 'রিটার্নের কারণ লিখুন'
                                    : 'Describe why you are requesting a return'}
                                </label>
                                <textarea
                                  id={`ret-reason-${ord.id}`}
                                  rows={2}
                                  value={returnReason}
                                  onChange={(e) => setReturnReason(e.target.value)}
                                  placeholder={
                                    lang === 'bn'
                                      ? 'যেমন: ভুল সাইজ বা ড্যামেজড প্রোডাক্ট...'
                                      : 'e.g. Damaged packaging or wrong item received...'
                                  }
                                  className="w-full p-2.5 rounded-lg border border-zinc-200 focus:border-[#14532D] focus:outline-none"
                                />
                                <div className="flex justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setReturnTargetOrder(null)}
                                    className="h-8 px-3 rounded-lg border border-zinc-200 text-zinc-600 cursor-pointer"
                                  >
                                    {lang === 'bn' ? 'বাতিল' : 'Cancel'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={returnBusy}
                                    onClick={() =>
                                      void handleSubmitReturn(ord.orderNumber, physicalSub.id)
                                    }
                                    className="h-8 px-3.5 rounded-lg bg-[#14532D] text-white font-semibold cursor-pointer disabled:opacity-50"
                                  >
                                    {returnBusy
                                      ? lang === 'bn'
                                        ? 'জমা হচ্ছে...'
                                        : 'Submitting...'
                                      : lang === 'bn'
                                        ? 'রিটার্ন জমা দিন'
                                        : 'Submit Return'}
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* ============================================================= */}
          {/* TAB 3: INVOICES                                               */}
          {/* ============================================================= */}
          {activeTab === 'invoices' && (
            <section className="bg-white border border-zinc-200/90 rounded-2xl overflow-hidden">
              <div className="p-5 border-b border-zinc-100">
                <h2 className="font-editorial text-xl font-bold text-zinc-900">
                  {lang === 'bn' ? 'আমার ইনভয়েস সমূহ' : 'My Invoices'}
                </h2>
                <p className="text-xs text-zinc-500 mt-0.5">
                  {lang === 'bn'
                    ? 'যেকোনো অর্ডারের অফিসিয়াল A4 ইনভয়েস প্রিন্ট বা PDF হিসেবে সংরক্ষণ করুন।'
                    : 'Preview, print, or save official A4 invoices for any of your orders.'}
                </p>
              </div>

              {orders.length === 0 ? (
                <div className="p-10 text-center text-sm text-zinc-500">
                  {lang === 'bn' ? 'এখনো কোনো ইনভয়েস তৈরি হয়নি।' : 'No invoices available yet.'}
                </div>
              ) : (
                <div className="divide-y divide-zinc-100">
                  {orders.map((ord) => {
                    const inv = ord.invoice;
                    return (
                      <div
                        key={inv.id}
                        className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-0.5">
                          <p className="font-mono-tabular text-sm font-bold text-zinc-900">
                            {inv.invoiceNumber}
                          </p>
                          <p className="text-xs text-zinc-500 font-mono-tabular">
                            {lang === 'bn' ? 'অর্ডার:' : 'Order:'} {inv.orderNumber} ·{' '}
                            {localizeDigits(inv.formattedDate, lang)}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center justify-between sm:justify-end gap-4">
                          <div className="text-left sm:text-right">
                            <p className="font-mono-tabular text-sm font-bold text-zinc-900">
                              {formatCurrencyBdt(inv.totalBdt, lang)}
                            </p>
                            <p
                              className={`text-[11px] font-semibold font-mono-tabular ${
                                inv.invoiceStatus === 'Paid'
                                  ? 'text-emerald-700'
                                  : inv.invoiceStatus === 'COD Due'
                                    ? 'text-amber-700'
                                    : 'text-zinc-500'
                              }`}
                            >
                              {lang === 'bn'
                                ? inv.invoiceStatus === 'Paid'
                                  ? 'পরিশোধিত'
                                  : inv.invoiceStatus === 'COD Due'
                                    ? 'সিওডি বাকি'
                                    : inv.invoiceStatus
                                : inv.invoiceStatus}
                              {inv.dueAmountBdt > 0
                                ? lang === 'bn'
                                  ? ` · বাকি ${formatCurrencyBdt(inv.dueAmountBdt, 'bn')}`
                                  : ` · Due ${formatCurrencyBdt(inv.dueAmountBdt, 'en')}`
                                : ''}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() => setActiveInvoice(inv)}
                            className="h-9 px-3.5 rounded-xl bg-[#14532D] hover:bg-[#0F3F22] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{lang === 'bn' ? 'ইনভয়েস দেখুন' : 'View / Print'}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* ============================================================= */}
          {/* TAB 4: DIGITAL LIBRARY                                        */}
          {/* ============================================================= */}
          {activeTab === 'downloads' && (
            <section className="bg-white border border-zinc-200/90 rounded-2xl overflow-hidden">
              <div className="p-5 border-b border-zinc-100">
                <h2 className="font-editorial text-xl font-bold text-zinc-900">
                  {lang === 'bn' ? 'আমার ডিজিটাল লাইব্রেরি' : 'Digital Library'}
                </h2>
                <p className="text-xs text-zinc-500 mt-0.5">
                  {lang === 'bn'
                    ? 'আপনার কেনা ই-বুক, টেমপ্লেট ও ডিজিটাল ফাইলগুলো সরাসরি ডাউনলোড করুন।'
                    : 'Direct authenticated downloads for all purchased e-books and digital files.'}
                </p>
              </div>

              {digitalLibraryItems.length === 0 ? (
                <div className="p-10 text-center space-y-3">
                  <BookOpen className="w-8 h-8 text-zinc-300 mx-auto" aria-hidden="true" />
                  <p className="text-sm text-zinc-500">
                    {lang === 'bn'
                      ? 'আপনার ডিজিটাল লাইব্রেরিতে এখনো কোনো ফাইল নেই।'
                      : 'No digital downloads in your library yet.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => onNavigate({ kind: 'product-type', productType: 'digital' })}
                    className="h-9 px-4 rounded-xl bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
                  >
                    {lang === 'bn' ? 'ডিজিটাল কালেকশন দেখুন' : 'Browse Digital Products'}
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-zinc-100">
                  {digitalLibraryItems.map((dl) => {
                    const key = `${dl.orderNumber}:${dl.itemId}`;
                    const busy = downloadingKey === key;
                    return (
                      <div
                        key={key}
                        className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-sm font-semibold text-zinc-900 truncate">
                            {lang === 'bn' ? dl.titleBn || dl.titleEn : dl.titleEn}
                          </p>
                          <p className="text-xs font-mono-tabular text-zinc-500">
                            {localizeFileFormat(dl.fileFormat, lang)} ·{' '}
                            {localizeFileSizeMb(dl.fileSizeMb, lang)} ·{' '}
                            {lang === 'bn' ? 'অর্ডার' : 'Order'} {dl.orderNumber}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={!dl.unlocked || busy}
                          onClick={() =>
                            void handleDownloadDigital(dl.orderNumber, dl.itemId, dl.fileName)
                          }
                          className="h-9 px-4 rounded-xl bg-[#14532D] hover:bg-[#0F3F22] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 shrink-0"
                        >
                          {busy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Download className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span>
                            {dl.unlocked
                              ? lang === 'bn'
                                ? 'ডাউনলোড'
                                : 'Download'
                              : lang === 'bn'
                                ? 'পেমেন্ট বাকি'
                                : 'Locked'}
                          </span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* ============================================================= */}
          {/* TAB 5: SAVED ITEMS & ADDRESS                                  */}
          {/* ============================================================= */}
          {activeTab === 'saved' && (
            <div className="space-y-6">
              {/* Saved Delivery Address */}
              <section className="bg-white border border-zinc-200/90 rounded-2xl p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="font-editorial text-lg font-bold text-zinc-900">
                      {lang === 'bn' ? 'সংরক্ষিত ডেলিভারি ঠিকানা' : 'Saved Delivery Address'}
                    </h2>
                    <p className="text-xs text-zinc-500">
                      {lang === 'bn'
                        ? 'বাংলাদেশের বিভাগ, জেলা, উপজেলা ও বিস্তারিত ঠিকানা সংরক্ষণ করুন।'
                        : 'Keep your default Bangladesh shipping address updated.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowBdPicker((v) => !v)}
                    className="h-9 px-3.5 rounded-xl border border-zinc-200 hover:bg-zinc-50 text-xs font-semibold text-zinc-800 cursor-pointer shrink-0"
                  >
                    {showBdPicker
                      ? lang === 'bn'
                        ? 'বন্ধ করুন'
                        : 'Close Picker'
                      : lang === 'bn'
                        ? 'ঠিকানা পরিবর্তন'
                        : 'Update Address'}
                  </button>
                </div>

                <div className="p-4 rounded-xl bg-[#FAFAF8] border border-zinc-200/70 text-xs space-y-1">
                  <p className="font-semibold text-zinc-900">{customer.name}</p>
                  <p className="text-zinc-600">
                    {customer.address || (lang === 'bn' ? 'ঠিকানা যুক্ত করা হয়নি' : 'No address saved yet')}
                  </p>
                  <p className="text-zinc-500">
                    {localizeLocationText(customer.division, lang)} ·{' '}
                    <span className="font-mono-tabular">{customerIdCode}</span>
                  </p>
                </div>

                {showBdPicker && (
                  <form onSubmit={handleSaveProfile} className="space-y-4 pt-2">
                    <BdAddressPicker
                      idPrefix="cust-dash-addr"
                      lang={lang}
                      value={bdSelection}
                      onChange={setBdSelection}
                      compact
                    />
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={profileBusy}
                        className="h-10 px-5 rounded-xl bg-[#14532D] hover:bg-[#0F3F22] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {profileBusy
                          ? lang === 'bn'
                            ? 'সংরক্ষণ হচ্ছে...'
                            : 'Saving...'
                          : lang === 'bn'
                            ? 'নতুন ঠিকানা সংরক্ষণ করুন'
                            : 'Save New Address'}
                      </button>
                    </div>
                  </form>
                )}
              </section>

              {/* Saved Wishlist Grid */}
              <section className="bg-white border border-zinc-200/90 rounded-2xl p-5 sm:p-6 space-y-4">
                <h2 className="font-editorial text-lg font-bold text-zinc-900">
                  {lang === 'bn' ? 'পছন্দের তালিকা (উইশলিস্ট)' : 'Saved Items'} (
                  {formatNumber(savedProducts.length, lang)})
                </h2>

                {savedProducts.length === 0 ? (
                  <p className="text-xs text-zinc-500 py-4">
                    {lang === 'bn'
                      ? 'এখনো কোনো পণ্য পছন্দের তালিকায় যুক্ত করেননি।'
                      : 'You have not saved any products yet.'}
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {savedProducts.map((prod) => {
                      const defaultVar = prod.variants[0];
                      return (
                        <div
                          key={prod.id}
                          className="p-3.5 rounded-xl border border-zinc-200/80 flex items-center gap-3.5"
                        >
                          {prod.imageUrl ? (
                            <img
                              src={prod.imageUrl}
                              alt={lang === 'bn' ? prod.titleBn : prod.titleEn}
                              referrerPolicy="no-referrer"
                              className="w-16 h-16 rounded-lg object-cover border border-zinc-100 shrink-0"
                            />
                          ) : (
                            <span className="w-16 h-16 rounded-lg bg-[#F3F2EE] border border-zinc-200 flex items-center justify-center text-zinc-400 shrink-0">
                              <Package className="w-5 h-5" aria-hidden="true" />
                            </span>
                          )}
                          <div className="min-w-0 flex-1 space-y-1">
                            <button
                              type="button"
                              onClick={() => onNavigate({ kind: 'product', slug: prod.slug })}
                              className="text-left text-xs font-semibold text-zinc-900 hover:underline line-clamp-1 cursor-pointer"
                            >
                              {lang === 'bn' ? prod.titleBn : prod.titleEn}
                            </button>
                            <p className="text-xs font-mono-tabular font-bold text-[#14532D]">
                              {formatCurrencyBdt(defaultVar?.priceBdt ?? 0, lang)}
                            </p>
                            <div className="flex items-center gap-2 pt-0.5">
                              {defaultVar && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onAddToCart(prod, defaultVar.id);
                                    setNotice(
                                      lang === 'bn'
                                        ? 'পণ্যটি ব্যাগে যুক্ত হয়েছে।'
                                        : 'Added to shopping bag.'
                                    );
                                  }}
                                  className="h-7 px-2.5 rounded-lg bg-[#14532D] text-white text-[11px] font-semibold cursor-pointer"
                                >
                                  {lang === 'bn' ? 'ব্যাগে যোগ করুন' : 'Add to Bag'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => toggleWishlist(prod.id)}
                                className="h-7 px-2 rounded-lg text-[11px] text-zinc-500 hover:text-red-600 cursor-pointer"
                              >
                                {lang === 'bn' ? 'মুছুন' : 'Remove'}
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* ============================================================= */}
          {/* TAB 6: PROFILE & SECURITY                                     */}
          {/* ============================================================= */}
          {activeTab === 'profile' && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              {/* Personal Details Form */}
              <section className="bg-white border border-zinc-200/90 rounded-2xl p-5 sm:p-6 space-y-4">
                <div>
                  <h2 className="font-editorial text-lg font-bold text-zinc-900">
                    {lang === 'bn' ? 'প্রোফাইল তথ্য' : 'Profile Details'}
                  </h2>
                  <p className="text-xs text-zinc-500">
                    {lang === 'bn'
                      ? 'আপনার নাম, ইমেইল ও ডিফল্ট ঠিকানা আপডেট করুন।'
                      : 'Keep your personal contact details up to date.'}
                  </p>
                </div>

                <form onSubmit={handleSaveProfile} className="space-y-3.5 text-xs">
                  <div>
                    <label className="block font-semibold text-zinc-600 mb-1">
                      {lang === 'bn' ? 'কাস্টমার আইডি (মোবাইল)' : 'Customer ID (Mobile)'}
                    </label>
                    <input
                      type="text"
                      disabled
                      value={customerIdCode}
                      className="w-full h-10 px-3 rounded-xl border border-zinc-200 bg-zinc-50 font-mono-tabular font-semibold text-zinc-500"
                    />
                  </div>

                  <div>
                    <label htmlFor="prof-name" className="block font-semibold text-zinc-700 mb-1">
                      {lang === 'bn' ? 'পূর্ণ নাম' : 'Full Name'}
                    </label>
                    <input
                      id="prof-name"
                      type="text"
                      required
                      value={profileName}
                      onChange={(e) => setProfileName(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl border border-zinc-200 focus:border-[#14532D] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="prof-email" className="block font-semibold text-zinc-700 mb-1">
                      {lang === 'bn' ? 'ইমেইল' : 'Email'}
                    </label>
                    <input
                      id="prof-email"
                      type="email"
                      value={profileEmail}
                      onChange={(e) => setProfileEmail(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl border border-zinc-200 focus:border-[#14532D] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="prof-div" className="block font-semibold text-zinc-700 mb-1">
                      {lang === 'bn' ? 'ডেলিভারি জোন / বিভাগ' : 'Delivery Zone / Division'}
                    </label>
                    <select
                      id="prof-div"
                      value={profileDivision}
                      onChange={(e) => setProfileDivision(e.target.value as BangladeshDivision)}
                      className="w-full h-10 px-3 rounded-xl border border-zinc-200 bg-white focus:border-[#14532D] focus:outline-none"
                    >
                      {DIVISIONS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="prof-addr" className="block font-semibold text-zinc-700 mb-1">
                      {lang === 'bn' ? 'বিস্তারিত ঠিকানা' : 'Full Shipping Address'}
                    </label>
                    <textarea
                      id="prof-addr"
                      rows={2}
                      value={profileAddress}
                      onChange={(e) => setProfileAddress(e.target.value)}
                      className="w-full p-3 rounded-xl border border-zinc-200 focus:border-[#14532D] focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={profileBusy}
                    className="h-10 px-5 rounded-xl bg-[#14532D] hover:bg-[#0F3F22] text-white font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {profileBusy
                      ? lang === 'bn'
                        ? 'সংরক্ষণ হচ্ছে...'
                        : 'Saving...'
                      : lang === 'bn'
                        ? 'প্রোফাইল সংরক্ষণ করুন'
                        : 'Save Profile'}
                  </button>
                </form>
              </section>

              {/* Security / Change Password Form */}
              <section className="bg-white border border-zinc-200/90 rounded-2xl p-5 sm:p-6 space-y-4">
                <div>
                  <h2 className="font-editorial text-lg font-bold text-zinc-900">
                    {lang === 'bn' ? 'পাসওয়ার্ড পরিবর্তন' : 'Password & Security'}
                  </h2>
                  <p className="text-xs text-zinc-500">
                    {lang === 'bn'
                      ? 'আপনার অ্যাকাউন্ট সুরক্ষিত রাখতে শক্তিশালী পাসওয়ার্ড ব্যবহার করুন।'
                      : 'Use a strong password of at least 8 characters to protect your account.'}
                  </p>
                </div>

                <form onSubmit={handleChangePassword} className="space-y-3.5 text-xs">
                  <div>
                    <label htmlFor="sec-cur-pass" className="block font-semibold text-zinc-700 mb-1">
                      {lang === 'bn' ? 'বর্তমান পাসওয়ার্ড' : 'Current Password'}
                    </label>
                    <input
                      id="sec-cur-pass"
                      type="password"
                      required
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl border border-zinc-200 focus:border-[#14532D] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="sec-new-pass" className="block font-semibold text-zinc-700 mb-1">
                      {lang === 'bn' ? 'নতুন পাসওয়ার্ড (কমপক্ষে ৮ অক্ষর)' : 'New Password (min 8 chars)'}
                    </label>
                    <input
                      id="sec-new-pass"
                      type="password"
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl border border-zinc-200 focus:border-[#14532D] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="sec-conf-pass" className="block font-semibold text-zinc-700 mb-1">
                      {lang === 'bn' ? 'নতুন পাসওয়ার্ড নিশ্চিত করুন' : 'Confirm New Password'}
                    </label>
                    <input
                      id="sec-conf-pass"
                      type="password"
                      required
                      minLength={8}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl border border-zinc-200 focus:border-[#14532D] focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={passwordBusy}
                    className="h-10 px-5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {passwordBusy
                      ? lang === 'bn'
                        ? 'আপডেট হচ্ছে...'
                        : 'Updating...'
                      : lang === 'bn'
                        ? 'পাসওয়ার্ড আপডেট করুন'
                        : 'Update Password'}
                  </button>
                </form>
              </section>
            </div>
          )}
        </div>
      </div>

      {/* Shared Printable A4 Invoice Modal */}
      <InvoicePrintModal
        invoice={activeInvoice}
        settings={invoiceSettings}
        onClose={() => setActiveInvoice(null)}
      />
    </main>
  );
}
