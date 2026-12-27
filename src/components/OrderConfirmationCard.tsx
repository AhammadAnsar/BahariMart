import { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  Home,
  MessageCircle,
  PackageSearch,
  PhoneCall,
} from 'lucide-react';
import { motion } from 'motion/react';
import type { Language } from '../shared/commerce';
import {
  buildConfirmationWhatsappHref,
  buildOrderConfirmationSummary,
  extractConfirmationItems,
} from '../shared/checkoutFlow';
import {
  formatNumber,
  localizeBrandName,
  localizeDigits,
  localizeFileFormat,
  localizeFileSizeMb,
} from '../shared/localeFormat';
import type { OrderRecord, SubOrderRecord } from '../types/commerce';
import { api } from '../lib/api';

interface OrderConfirmationCardProps {
  order: OrderRecord;
  subOrders: SubOrderRecord[];
  lang: Language;
  onTrackOrder: (orderNumber: string, phone: string) => void;
  onContinueShopping: () => void;
  storeName?: string;
  supportWhatsappNumber?: string;
  onPlaceAnotherOrder?: () => void;
}

export function OrderConfirmationCard({
  order,
  subOrders,
  lang,
  onTrackOrder,
  onContinueShopping,
  storeName = 'BahariMart',
  supportWhatsappNumber,
  onPlaceAnotherOrder,
}: OrderConfirmationCardProps) {
  const isBn = lang === 'bn';
  const [copiedId, setCopiedId] = useState(false);
  const displayStoreName =
    isBn && storeName.trim().toLowerCase() === 'baharimart'
      ? localizeBrandName('bn')
      : storeName;

  const summary = buildOrderConfirmationSummary(order, lang);
  const lineItems = extractConfirmationItems(subOrders, lang);
  const deliverables = order.digitalDeliverables ?? [];
  const whatsappHref = buildConfirmationWhatsappHref(
    summary.orderId,
    summary.totalFormatted,
    displayStoreName,
    supportWhatsappNumber,
    lang
  );

  const handleCopyOrderId = async () => {
    try {
      await navigator.clipboard.writeText(summary.orderId);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // Clipboard unavailable in restricted context
    }
  };

  return (
    <motion.section
      aria-label={isBn ? 'অর্ডার নিশ্চিতকরণ' : 'Order confirmation'}
      initial={{ opacity: 0, y: 14, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
      className="w-full max-w-[500px] mx-auto bg-white border border-slate-200/90 rounded-[24px] shadow-[0_18px_44px_rgba(15,23,42,0.08)] p-5 sm:p-7"
    >
      {/* Top Success Check Icon & Editorial Greeting */}
      <div className="flex flex-col items-center text-center">
        <motion.div
          initial={{ scale: 0.8, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.24, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
          className="w-14 h-14 rounded-full bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600"
        >
          <CheckCircle2 className="w-8 h-8 stroke-[2]" aria-hidden="true" />
        </motion.div>

        <h1
          className="mt-3 font-editorial text-2xl font-bold tracking-tight text-slate-900 leading-snug"
          style={{ textWrap: 'balance' }}
        >
          {isBn ? 'অভিনন্দন!' : 'Order Confirmed!'}
        </h1>
        <p className="mt-1 text-sm text-slate-600 leading-relaxed max-w-sm">
          {isBn
            ? `${displayStoreName}-এ আপনার অর্ডারটি সফলভাবে গ্রহণ করা হয়েছে।`
            : `Your order at ${displayStoreName} has been successfully received.`}
        </p>
      </div>

      {/* Prominent Order Number & Total Bill Spotlight Box */}
      <div className="mt-4 bg-slate-50/90 border border-slate-200/90 rounded-2xl p-3.5 sm:p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            {isBn ? 'অর্ডার নম্বর' : 'Order Number'}
          </p>
          <div className="mt-0.5 flex items-center gap-1.5">
            <p className="font-mono-tabular text-lg sm:text-xl font-extrabold text-[#1A65C2] tracking-tight truncate">
              {summary.orderId}
            </p>
            <button
              type="button"
              onClick={() => void handleCopyOrderId()}
              aria-label={isBn ? 'অর্ডার নম্বর কপি করুন' : 'Copy order number'}
              title={isBn ? 'কপি করুন' : 'Copy'}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors cursor-pointer shrink-0"
            >
              {copiedId ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        <div className="sm:border-l sm:border-slate-200/90 sm:pl-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            {isBn ? 'মোট বিল' : 'Total Bill'}
          </p>
          <p className="mt-0.5 font-mono-tabular text-lg sm:text-xl font-extrabold text-emerald-700 tracking-tight">
            {summary.totalFormatted}
          </p>
        </div>
      </div>

      {/* Hairline Receipt Details */}
      <dl className="mt-4 divide-y divide-slate-200/75 text-[13px] sm:text-sm">
        <div className="py-2.5 flex items-center justify-between gap-4">
          <dt className="text-slate-500 shrink-0">{isBn ? 'কাস্টমার' : 'Customer'}</dt>
          <dd className="font-medium text-slate-900 text-right truncate">{order.customerName}</dd>
        </div>

        <div className="py-2.5 flex items-center justify-between gap-4">
          <dt className="text-slate-500 shrink-0">{isBn ? 'কাস্টমার আইডি' : 'Customer ID'}</dt>
          <dd className="font-mono-tabular font-medium text-slate-900 text-right">
            {localizeDigits(order.phone, lang)}
          </dd>
        </div>

        <div className="py-2.5 flex items-center justify-between gap-4">
          <dt className="text-slate-500 shrink-0">
            {isBn ? 'পেমেন্ট মাধ্যম' : 'Payment Method'}
          </dt>
          <dd className="font-medium text-slate-900 text-right">{summary.paymentMethodLabel}</dd>
        </div>

        <div className="py-2.5 flex items-center justify-between gap-4">
          <dt className="text-slate-500 shrink-0">{isBn ? 'তারিখ ও সময়' : 'Date & Time'}</dt>
          <dd className="font-mono-tabular font-medium text-slate-900 text-right">
            {summary.dateTimeLabel}
          </dd>
        </div>

        {lineItems.length > 0 && (
          <div className="py-2.5 space-y-1">
            <dt className="text-slate-500">{isBn ? 'অর্ডারকৃত পণ্য' : 'Ordered Items'}</dt>
            <dd className="space-y-1">
              {lineItems.map((item) => (
                <div
                  key={item.key}
                  className="flex items-start justify-between gap-3 text-xs sm:text-[13px]"
                >
                  <span className="text-slate-800 font-medium leading-snug">
                    {item.title}
                    {item.variantLabel ? (
                      <span className="text-slate-500 font-normal"> · {item.variantLabel}</span>
                    ) : null}
                  </span>
                  <span className="font-mono-tabular text-slate-600 shrink-0">
                    ×{formatNumber(item.quantity, lang)}
                  </span>
                </div>
              ))}
            </dd>
          </div>
        )}

        {!summary.isDigitalOnly && order.address && (
          <div className="py-2.5 flex items-start justify-between gap-4">
            <dt className="text-slate-500 shrink-0">
              {isBn ? 'ডেলিভারি ঠিকানা' : 'Delivery Address'}
            </dt>
            <dd className="text-xs text-slate-700 text-right leading-relaxed max-w-[260px]">
              {order.address}
            </dd>
          </div>
        )}
      </dl>

      {/* Instant Digital Deliverables (shown cleanly only when order contains digital files) */}
      {deliverables.length > 0 && (
        <div className="mt-4 pt-4 border-t border-slate-200/80 space-y-2">
          <p className="text-xs font-semibold text-slate-600">
            {isBn ? 'তাৎক্ষণিক ডাউনলোড' : 'Instant Downloads'}
          </p>
          <div className="space-y-2">
            {deliverables.map((item) => (
              <div
                key={item.itemId}
                className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200/80"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 truncate">
                    {isBn ? item.titleBn : item.titleEn}
                  </p>
                  <p className="text-[11px] font-mono-tabular text-slate-500">
                    {localizeFileFormat(item.fileFormat, lang)} ·{' '}
                    {localizeFileSizeMb(item.fileSizeMb, lang)}
                  </p>
                </div>
                <a
                  href={api.getDigitalDownloadUrl(order.orderNumber, item.itemId, order.phone)}
                  download={item.fileName}
                  className="inline-flex items-center gap-1.5 px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium rounded-lg shrink-0 whitespace-nowrap transition-colors"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{isBn ? 'ডাউনলোড' : 'Download'}</span>
                </a>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Representative Callback / Fulfillment Expectation Notice */}
      <div className="mt-4 pt-3.5 border-t border-slate-100 flex items-start justify-center gap-2 text-center">
        {!summary.isDigitalOnly && (
          <PhoneCall className="w-4 h-4 text-[#1A65C2] shrink-0 mt-0.5" aria-hidden="true" />
        )}
        <p className="text-xs sm:text-[13px] text-slate-600 leading-relaxed">
          {summary.isDigitalOnly
            ? isBn
              ? 'আপনার ডিজিটাল ফাইলগুলো উপরে তাৎক্ষণিক ডাউনলোডের জন্য প্রস্তুত রয়েছে।'
              : 'Your digital files are ready for immediate download above.'
            : isBn
              ? 'কিছুক্ষণের মধ্যে আমাদের একজন প্রতিনিধি আপনাকে কল করে অর্ডারটি কনফার্ম করবেন।'
              : 'One of our representatives will call you shortly to confirm your order.'}
        </p>
      </div>

      {/* Primary & Secondary Actions */}
      <div className="mt-4 space-y-2">
        <button
          type="button"
          onClick={() => onTrackOrder(order.orderNumber, order.phone)}
          className="w-full h-11 px-5 bg-[#1A65C2] hover:bg-[#1553A0] text-white text-sm font-semibold rounded-xl shadow-sm transition-colors duration-150 flex items-center justify-center gap-2 cursor-pointer"
        >
          <PackageSearch className="w-4 h-4" aria-hidden="true" />
          <span>{isBn ? 'অর্ডার ট্র্যাক করুন' : 'Track My Order'}</span>
        </button>

        <button
          type="button"
          onClick={onContinueShopping}
          className="w-full h-11 px-5 bg-slate-100 hover:bg-slate-200/80 text-slate-900 text-sm font-semibold rounded-xl transition-colors duration-150 flex items-center justify-center gap-2 cursor-pointer"
        >
          <Home className="w-4 h-4 text-slate-700" aria-hidden="true" />
          <span>{isBn ? 'ঠিক আছে · শপিং চালিয়ে যান' : 'Done · Continue Shopping'}</span>
        </button>

        {(whatsappHref || onPlaceAnotherOrder) && (
          <div className="pt-1.5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs">
            {whatsappHref && (
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-medium text-emerald-700 hover:text-emerald-800 hover:underline"
              >
                <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isBn ? 'WhatsApp-এ যোগাযোগ' : 'Message on WhatsApp'}</span>
              </a>
            )}
            {onPlaceAnotherOrder && (
              <button
                type="button"
                onClick={onPlaceAnotherOrder}
                className="font-medium text-slate-500 hover:text-slate-900 hover:underline cursor-pointer"
              >
                {isBn ? 'আরেকটি অর্ডার করুন' : 'Place another order'}
              </button>
            )}
          </div>
        )}
      </div>
    </motion.section>
  );
}
