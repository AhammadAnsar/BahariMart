import { useEffect, useState } from 'react';
import { Download, FileText, PackageCheck, RotateCcw, Search } from 'lucide-react';
import type { Language } from '../shared/commerce';
import {
  formatCurrencyBdt,
  formatDateLocalized,
  formatNumber,
  localizeFileFormat,
  localizeFileSizeMb,
  localizePaymentLabel,
  localizeSellerName,
} from '../shared/localeFormat';
import type { OrderRecord, ReturnRequestRecord, SubOrderRecord } from '../types/commerce';
import { api } from '../lib/api';

interface TrackOrderViewProps {
  lang: Language;
  initialLookup: { orderNumber: string; phone: string } | null;
}

export function TrackOrderView({ lang, initialLookup }: TrackOrderViewProps) {
  const [orderNumber, setOrderNumber] = useState(initialLookup?.orderNumber || '');
  const [phone, setPhone] = useState(initialLookup?.phone || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    order: OrderRecord;
    subOrders: SubOrderRecord[];
    returns: ReturnRequestRecord[];
  } | null>(null);

  const [returnSubOrderId, setReturnSubOrderId] = useState('');
  const [returnReason, setReturnReason] = useState('');
  const [returnStatusMsg, setReturnStatusMsg] = useState<string | null>(null);

  const runLookup = async (num: string, ph: string) => {
    const cleanNum = num.trim();
    const cleanPhone = ph.trim();
    if (!cleanNum || !cleanPhone) return;
    setLoading(true);
    setError(null);
    setReturnStatusMsg(null);
    try {
      const res = await api.trackOrder(cleanNum, cleanPhone);
      setResult(res);
      const firstPhysical = res.subOrders.find((s) => s.fulfillmentType !== 'DIGITAL');
      setReturnSubOrderId(firstPhysical?.id ?? '');
    } catch (err) {
      setResult(null);
      setError(err instanceof Error ? err.message : 'Unable to find order');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialLookup?.orderNumber && initialLookup?.phone) {
      setOrderNumber(initialLookup.orderNumber);
      setPhone(initialLookup.phone);
      void runLookup(initialLookup.orderNumber, initialLookup.phone);
    }
  }, [initialLookup]);

  const handleReturnSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!result || !returnSubOrderId) return;
    setReturnStatusMsg(null);
    try {
      await api.requestReturn(result.order.orderNumber, phone, returnSubOrderId, returnReason);
      setReturnReason('');
      setReturnStatusMsg(
        lang === 'bn'
          ? 'রিটার্ন অনুরোধ জমা হয়েছে।'
          : 'Return request submitted for review.'
      );
      await runLookup(result.order.orderNumber, phone);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Return request failed');
    }
  };

  const physicalSubOrders = result
    ? result.subOrders.filter((s) => s.fulfillmentType !== 'DIGITAL')
    : [];
  const digitalDeliverables = result?.order.digitalDeliverables ?? [];

  return (
    <main className="max-w-[960px] mx-auto px-4 sm:px-6 py-10 sm:py-12 space-y-8">
      <div className="border-b border-zinc-200/80 pb-8 space-y-6">
        <div className="space-y-1">
          <h1 className="font-editorial text-2xl sm:text-3xl font-bold tracking-tight text-zinc-900">
            {lang === 'bn' ? 'অর্ডার ট্র্যাক করুন' : 'Track Order'}
          </h1>
          <p className="text-sm text-zinc-500">
            {lang === 'bn'
              ? 'অর্ডার নম্বর ও মোবাইল নম্বর দিয়ে শিপমেন্ট স্ট্যাটাস বা ডিজিটাল ফাইল দেখুন।'
              : 'Enter your order number and mobile number to check status or access downloads.'}
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runLookup(orderNumber, phone);
          }}
          className="grid grid-cols-1 sm:grid-cols-12 gap-3"
        >
          <div className="sm:col-span-5">
            <label htmlFor="track-order-num" className="block text-xs font-medium text-zinc-600 mb-1.5">
              {lang === 'bn' ? 'অর্ডার নম্বর' : 'Order Number'}
            </label>
            <input
              id="track-order-num"
              type="text"
              required
              value={orderNumber}
              onChange={(e) => setOrderNumber(e.target.value)}
              placeholder="BMDN-2612001"
              className="w-full h-11 px-3.5 bg-white border border-zinc-200 focus:border-zinc-900 rounded-xl text-sm font-mono-tabular text-zinc-900 placeholder:text-zinc-400 focus:outline-none transition-colors"
            />
          </div>
          <div className="sm:col-span-4">
            <label htmlFor="track-phone" className="block text-xs font-medium text-zinc-600 mb-1.5">
              {lang === 'bn' ? 'মোবাইল নম্বর' : 'Mobile Number'}
            </label>
            <input
              id="track-phone"
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="017XXXXXXXX"
              className="w-full h-11 px-3.5 bg-white border border-zinc-200 focus:border-zinc-900 rounded-xl text-sm font-mono-tabular text-zinc-900 placeholder:text-zinc-400 focus:outline-none transition-colors"
            />
          </div>
          <div className="sm:col-span-3 flex items-end">
            <button
              type="submit"
              disabled={loading}
              className="w-full h-11 px-4 bg-zinc-900 hover:bg-zinc-800 text-white text-sm font-medium rounded-xl inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Search className="w-4 h-4" aria-hidden="true" />
              <span>
                {loading
                  ? lang === 'bn'
                    ? 'খোঁজা হচ্ছে...'
                    : 'Searching...'
                  : lang === 'bn'
                    ? 'খুঁজুন'
                    : 'Look Up'}
              </span>
            </button>
          </div>
        </form>
      </div>

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
          {error}
        </div>
      )}

      {returnStatusMsg && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-sm text-emerald-800">
          {returnStatusMsg}
        </div>
      )}

      {result && (
        <div className="space-y-6">
          {digitalDeliverables.length > 0 && (
            <section className="bg-white border border-zinc-200/80 rounded-2xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Download className="w-4 h-4 text-zinc-900" aria-hidden="true" />
                  <h2 className="font-editorial text-base font-bold text-zinc-900">
                    {lang === 'bn' ? 'ডিজিটাল ডাউনলোড' : 'Digital Downloads'}
                  </h2>
                </div>
                <span className="text-xs font-mono-tabular font-medium text-emerald-700">
                  {result.order.digitalFulfillmentStatus ?? 'INSTANT_DELIVERED'}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {digitalDeliverables.map((item) => (
                  <div
                    key={item.itemId}
                    className="p-4 bg-zinc-50 border border-zinc-200/80 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-zinc-900 flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5 text-zinc-500 shrink-0" aria-hidden="true" />
                        <span className="truncate">
                          {lang === 'bn' ? item.titleBn : item.titleEn}
                        </span>
                      </p>
                      <p className="text-[11px] text-zinc-500 font-mono-tabular mt-1">
                        {localizeFileFormat(item.fileFormat, lang)} ·{' '}
                        {localizeFileSizeMb(item.fileSizeMb, lang)}
                      </p>
                    </div>
                    <a
                      href={api.getDigitalDownloadUrl(
                        result.order.orderNumber,
                        item.itemId,
                        result.order.phone
                      )}
                      download={item.fileName}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-medium rounded-lg shrink-0 whitespace-nowrap transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{lang === 'bn' ? 'ডাউনলোড' : 'Download'}</span>
                    </a>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="bg-white border border-zinc-200/80 rounded-2xl p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-zinc-200/80">
              <div>
                <p className="text-xs font-mono-tabular text-zinc-500">
                  {result.order.orderNumber}
                </p>
                <h2 className="font-editorial text-xl font-bold text-zinc-900 mt-0.5">
                  {result.order.customerName}
                  {result.order.cartComposition !== 'DIGITAL_ONLY'
                    ? ` · ${result.order.division}`
                    : ''}
                </h2>
                {result.order.address && (
                  <p className="text-xs text-zinc-500 mt-1">{result.order.address}</p>
                )}
              </div>
              <div className="text-left sm:text-right tabular-nums">
                <p className="text-xs text-zinc-500">
                  {localizePaymentLabel(result.order.paymentMethod, lang)} · {result.order.paymentStatus}
                </p>
                <p className="text-xl font-bold font-mono-tabular text-zinc-900 mt-0.5">
                  {formatCurrencyBdt(result.order.totalPayableBdt, lang)}
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <h3 className="text-xs font-medium text-zinc-500">
                {lang === 'bn' ? 'শিপমেন্ট তালিকা' : 'Shipments'}
              </h3>
              <div className="divide-y divide-zinc-200/80 border border-zinc-200/80 rounded-xl">
                {result.subOrders.map((sub) => (
                  <div
                    key={sub.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-zinc-900">
                        {sub.fulfillmentType === 'DIGITAL' ? (
                          <Download className="w-4 h-4 text-zinc-600" aria-hidden="true" />
                        ) : (
                          <PackageCheck className="w-4 h-4 text-zinc-600" aria-hidden="true" />
                        )}
                        <span>{localizeSellerName(sub.sellerName, undefined, lang)}</span>
                        <span className="font-mono-tabular text-xs font-normal text-zinc-500">
                          {sub.subOrderNumber}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-500">
                        {sub.items
                          .map(
                            (i) =>
                              `${lang === 'bn' ? i.titleBn || i.titleEn : i.titleEn} ×${formatNumber(i.quantity, lang)}`
                          )
                          .join(', ')}
                      </p>
                      <p className="text-xs font-mono-tabular text-zinc-500">
                        {sub.fulfillmentType === 'DIGITAL'
                          ? lang === 'bn'
                            ? 'তাৎক্ষণিক ডিজিটাল ডেলিভারি'
                            : 'Instant Digital Delivery'
                          : `${sub.courierName} · ${sub.trackingCode}`}
                      </p>
                    </div>

                    <div className="text-left sm:text-right shrink-0">
                      <span className="text-xs font-semibold text-zinc-900">{sub.status}</span>
                      <p className="text-sm font-mono-tabular text-zinc-700 mt-0.5">
                        {formatCurrencyBdt(sub.subtotalBdt, lang)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-5 border-t border-zinc-200/80 space-y-3">
              <h3 className="text-xs font-medium text-zinc-500">
                {lang === 'bn' ? 'অর্ডার টাইমলাইন' : 'Order Timeline'}
              </h3>
              <ul className="space-y-2.5 text-xs">
                {result.order.timeline.map((ev, idx) => (
                  <li key={idx} className="flex items-start justify-between gap-4">
                    <div>
                      <span className="font-semibold text-zinc-900">{ev.status}</span>
                      <span className="text-zinc-500 ml-2">{ev.note}</span>
                    </div>
                    <span className="font-mono-tabular text-zinc-400 shrink-0">
                      {formatDateLocalized(ev.at, lang)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {physicalSubOrders.length > 0 && (
            <section className="bg-white border border-zinc-200/80 rounded-2xl p-6 space-y-4">
              <div className="flex items-center gap-2">
                <RotateCcw className="w-4 h-4 text-zinc-700" aria-hidden="true" />
                <h3 className="font-editorial text-base font-bold text-zinc-900">
                  {lang === 'bn' ? 'রিটার্ন অনুরোধ' : 'Request Return'}
                </h3>
              </div>
              <form
                onSubmit={handleReturnSubmit}
                className="grid grid-cols-1 sm:grid-cols-12 gap-3"
              >
                <div className="sm:col-span-4">
                  <label htmlFor="ret-sub" className="block text-xs font-medium text-zinc-600 mb-1">
                    {lang === 'bn' ? 'শিপমেন্ট' : 'Shipment'}
                  </label>
                  <select
                    id="ret-sub"
                    value={returnSubOrderId}
                    onChange={(e) => setReturnSubOrderId(e.target.value)}
                    className="w-full h-10 px-3 bg-white border border-zinc-200 focus:border-zinc-900 rounded-lg text-xs text-zinc-900 focus:outline-none"
                  >
                    {physicalSubOrders.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.subOrderNumber} ({s.sellerName})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-5">
                  <label htmlFor="ret-reason" className="block text-xs font-medium text-zinc-600 mb-1">
                    {lang === 'bn' ? 'কারণ' : 'Reason'}
                  </label>
                  <input
                    id="ret-reason"
                    type="text"
                    required
                    value={returnReason}
                    onChange={(e) => setReturnReason(e.target.value)}
                    placeholder={
                      lang === 'bn'
                        ? 'যেমন: প্যাকিং ক্ষতিগ্রস্ত'
                        : 'e.g. Damaged item or wrong variant'
                    }
                    className="w-full h-10 px-3 border border-zinc-200 focus:border-zinc-900 rounded-lg text-xs text-zinc-900 focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-3 flex items-end">
                  <button
                    type="submit"
                    className="w-full h-10 px-4 bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-medium rounded-lg transition-colors cursor-pointer"
                  >
                    {lang === 'bn' ? 'জমা দিন' : 'Submit'}
                  </button>
                </div>
              </form>

              {result.returns.length > 0 && (
                <div className="pt-4 border-t border-zinc-200/80 space-y-2">
                  {result.returns.map((r) => (
                    <div key={r.id} className="flex items-center justify-between text-xs">
                      <span className="text-zinc-800">
                        {r.reason} ({formatCurrencyBdt(r.refundAmountBdt, lang)})
                      </span>
                      <span className="font-mono-tabular font-semibold text-zinc-900">
                        {r.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </main>
  );
}
