import { useState } from 'react';
import { Check, Copy, FileText, Printer, Tag, Truck, X } from 'lucide-react';
import type { CourierInvoiceSettings } from '../../types/commerce';
import type { InvoiceRecordView } from '../../shared/invoiceManagement';

interface InvoicePrintModalProps {
  invoice: InvoiceRecordView | null;
  settings: CourierInvoiceSettings;
  onClose: () => void;
}

export function InvoicePrintModal({ invoice, settings, onClose }: InvoicePrintModalProps) {
  const [layoutMode, setLayoutMode] = useState<'a4' | 'thermal'>('a4');
  const [copiedInv, setCopiedInv] = useState(false);

  if (!invoice) return null;

  const handleCopyNumber = async () => {
    try {
      await navigator.clipboard.writeText(invoice.invoiceNumber);
      setCopiedInv(true);
      setTimeout(() => setCopiedInv(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="bm-invoice-modal-title"
      className="fixed inset-0 z-50 bg-[#0F172A]/50 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`bg-white border border-[#E6EAF2] rounded-xl shadow-2xl w-full overflow-hidden my-auto transition-all ${
          layoutMode === 'thermal' ? 'max-w-md' : 'max-w-3xl'
        }`}
      >
        {/* Top Modal Controls (hidden when printing) */}
        <div className="px-5 py-3.5 border-b border-[#E6EAF2] flex flex-wrap items-center justify-between gap-3 bg-[#FAFBFD] print:hidden">
          <div className="flex items-center gap-2.5">
            <h2 id="bm-invoice-modal-title" className="text-sm font-semibold text-[#0F172A]">
              Invoice {invoice.invoiceNumber}
            </h2>
            <button
              type="button"
              onClick={handleCopyNumber}
              aria-label={`Copy invoice number ${invoice.invoiceNumber}`}
              className="text-xs font-mono-tabular text-[#64748B] hover:text-[#0F172A] inline-flex items-center gap-1 cursor-pointer"
            >
              {copiedInv ? (
                <Check className="w-3.5 h-3.5 text-[#059669]" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{copiedInv ? 'Copied' : invoice.orderNumber}</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex items-center p-0.5 bg-[#E2E8F0]/70 rounded-md">
              <button
                type="button"
                onClick={() => setLayoutMode('a4')}
                className={`h-7 px-2.5 rounded text-xs font-medium inline-flex items-center gap-1 cursor-pointer ${
                  layoutMode === 'a4'
                    ? 'bg-white text-[#0F172A] shadow-2xs'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                <FileText className="w-3 h-3" aria-hidden="true" />
                A4 Invoice
              </button>
              <button
                type="button"
                onClick={() => setLayoutMode('thermal')}
                className={`h-7 px-2.5 rounded text-xs font-medium inline-flex items-center gap-1 cursor-pointer ${
                  layoutMode === 'thermal'
                    ? 'bg-white text-[#0F172A] shadow-2xs'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                <Tag className="w-3 h-3" aria-hidden="true" />
                Courier Slip
              </button>
            </div>

            <button
              type="button"
              onClick={() => window.print()}
              className="h-8 px-3.5 bg-[#111827] hover:bg-[#1F2937] text-white rounded-md text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              Print
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close invoice preview"
              className="h-8 w-8 rounded-md text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Printable Invoice Canvas */}
        <div id="bm-printable-invoice" className="p-6 sm:p-8 text-[#0F172A] bg-white">
          {layoutMode === 'a4' ? (
            <div className="space-y-6">
              {/* Business Header & Invoice Meta */}
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-[#E2E8F0]">
                <div className="flex items-start gap-3.5">
                  {settings.businessLogoUrl && (
                    <img
                      src={settings.businessLogoUrl}
                      alt={settings.businessName}
                      className="w-14 h-14 object-contain border border-[#E2E8F0] rounded p-1 shrink-0"
                    />
                  )}
                  <div>
                    <h3 className="text-xl font-bold tracking-tight text-[#0F172A]">
                      {settings.businessName || 'BahariMart'}
                    </h3>
                    <p className="text-xs text-[#475569] mt-0.5 max-w-sm">
                      {settings.businessAddress}
                    </p>
                    <p className="text-xs text-[#475569] font-mono-tabular mt-0.5">
                      {settings.businessNumber} · {settings.businessEmail}
                    </p>
                  </div>
                </div>

                <div className="sm:text-right shrink-0 space-y-0.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                    Sales Invoice
                  </p>
                  <p className="text-lg font-bold font-mono-tabular text-[#0F172A]">
                    {invoice.invoiceNumber}
                  </p>
                  <p className="text-xs text-[#475569] font-mono-tabular">
                    Order: {invoice.orderNumber} · Issued: {invoice.formattedDate}
                  </p>
                  <p
                    className={`text-xs font-semibold ${
                      invoice.invoiceStatus === 'Paid'
                        ? 'text-[#059669]'
                        : invoice.invoiceStatus === 'COD Due'
                          ? 'text-[#D97706]'
                          : 'text-[#DC2626]'
                    }`}
                  >
                    Status: {invoice.invoiceStatus} ({invoice.paymentMethod})
                  </p>
                </div>
              </div>

              {/* Billing / Shipping + Courier Info */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div className="border border-[#E2E8F0] rounded-md p-4 space-y-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                    Bill & Ship To
                  </p>
                  <p className="text-sm font-semibold text-[#0F172A]">{invoice.customerName}</p>
                  <p className="font-mono-tabular text-[#334155]">{invoice.customerPhone}</p>
                  {invoice.customerEmail && (
                    <p className="text-[#64748B]">{invoice.customerEmail}</p>
                  )}
                  <p className="text-[#475569] pt-1">
                    {invoice.shippingAddress}
                    {invoice.division ? `, ${invoice.division}` : ''}
                  </p>
                </div>

                <div className="border border-[#E2E8F0] rounded-md p-4 space-y-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                    Courier & Settlement
                  </p>
                  {invoice.dispatch ? (
                    <>
                      <p className="text-sm font-semibold text-[#0F172A] flex items-center gap-1.5">
                        <Truck className="w-3.5 h-3.5 text-[#059669]" aria-hidden="true" />
                        {invoice.dispatch.courierName}
                      </p>
                      <p className="font-mono-tabular text-[#334155]">
                        Consignment: #{invoice.dispatch.consignmentId}
                      </p>
                      <p className="font-mono-tabular text-[#64748B]">
                        Tracking: {invoice.dispatch.trackingCode}
                      </p>
                    </>
                  ) : (
                    <p className="text-[#64748B]">
                      {invoice.isPhysical ? 'Pending courier booking' : 'Instant digital delivery'}
                    </p>
                  )}
                  <p className="text-[#64748B] pt-1">Due: {invoice.dueDateLabel}</p>
                </div>
              </div>

              {/* Line Items Table */}
              <div className="border border-[#E2E8F0] rounded-md overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#475569]">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">#</th>
                      <th className="py-2.5 px-3 font-semibold">Item Description</th>
                      <th className="py-2.5 px-3 font-semibold">SKU</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Qty</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Unit Price</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Line Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {invoice.items.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-4 px-3 text-center text-[#64748B]">
                          Order {invoice.orderNumber} items
                        </td>
                      </tr>
                    ) : (
                      invoice.items.map((item, idx) => (
                        <tr key={`${item.sku}-${idx}`}>
                          <td className="py-2.5 px-3 font-mono-tabular text-[#64748B]">
                            {idx + 1}
                          </td>
                          <td className="py-2.5 px-3">
                            <p className="font-medium text-[#0F172A]">{item.titleEn}</p>
                            <p className="text-[11px] text-[#64748B]">
                              {item.variantLabelEn} · {item.sellerName}
                            </p>
                          </td>
                          <td className="py-2.5 px-3 font-mono-tabular text-[#475569]">
                            {item.sku}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-tabular">
                            {item.quantity}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-tabular">
                            ৳{item.unitPriceBdt.toLocaleString('en-US')}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-tabular font-semibold text-[#0F172A]">
                            ৳{item.lineTotalBdt.toLocaleString('en-US')}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Financial Summary */}
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pt-2">
                <div className="text-[11px] text-[#64748B] max-w-md">
                  {settings.termsAndConditions.trim() && (
                    <>
                      <p className="font-semibold text-[#334155] uppercase tracking-wider text-[10px] mb-1">
                        Terms & Conditions
                      </p>
                      <p className="whitespace-pre-line leading-relaxed">
                        {settings.termsAndConditions}
                      </p>
                    </>
                  )}
                </div>

                <div className="w-full sm:w-64 space-y-1.5 text-xs border border-[#E2E8F0] rounded-md p-3.5 bg-[#FAFBFD]">
                  <div className="flex justify-between text-[#475569]">
                    <span>Subtotal</span>
                    <span className="font-mono-tabular">
                      ৳{invoice.subtotalBdt.toLocaleString('en-US')}
                    </span>
                  </div>
                  {invoice.promoDiscountBdt > 0 && (
                    <div className="flex justify-between text-[#059669]">
                      <span>
                        Discount{invoice.promoCodeApplied ? ` (${invoice.promoCodeApplied})` : ''}
                      </span>
                      <span className="font-mono-tabular">
                        -৳{invoice.promoDiscountBdt.toLocaleString('en-US')}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-[#475569]">
                    <span>Delivery Charge</span>
                    <span className="font-mono-tabular">
                      ৳{invoice.deliveryFeeBdt.toLocaleString('en-US')}
                    </span>
                  </div>
                  <div className="pt-2 border-t border-[#E2E8F0] flex justify-between font-bold text-sm text-[#0F172A]">
                    <span>Total Payable</span>
                    <span className="font-mono-tabular">
                      ৳{invoice.totalBdt.toLocaleString('en-US')}
                    </span>
                  </div>
                  <div className="flex justify-between text-[11px] pt-1">
                    <span className="text-[#64748B]">Amount Due</span>
                    <span
                      className={`font-mono-tabular font-semibold ${
                        invoice.dueAmountBdt > 0 ? 'text-[#D97706]' : 'text-[#059669]'
                      }`}
                    >
                      ৳{invoice.dueAmountBdt.toLocaleString('en-US')}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* 80mm / 4x6 Thermal Courier Packing Slip */
            <div className="border-2 border-dashed border-[#CBD5E1] rounded-md p-5 space-y-4 text-xs">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#E2E8F0]">
                <div>
                  <p className="text-base font-bold text-[#0F172A]">
                    {settings.businessName || 'BahariMart'}
                  </p>
                  <p className="text-[11px] text-[#475569]">{settings.businessNumber}</p>
                </div>
                <div className="text-right">
                  <p className="font-bold font-mono-tabular text-[#0F172A]">
                    {invoice.invoiceNumber}
                  </p>
                  <p className="text-[11px] text-[#64748B] font-mono-tabular">
                    {invoice.formattedDate}
                  </p>
                </div>
              </div>

              {invoice.dispatch && (
                <div className="bg-[#F8FAFC] border border-[#E2E8F0] rounded p-2.5 text-center space-y-0.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                    {invoice.dispatch.courierName}
                  </p>
                  <p className="text-lg font-bold font-mono-tabular tracking-wide text-[#0F172A]">
                    #{invoice.dispatch.consignmentId}
                  </p>
                  <p className="text-[11px] font-mono-tabular text-[#475569]">
                    Tracking: {invoice.dispatch.trackingCode}
                  </p>
                </div>
              )}

              <div className="space-y-1">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                  Deliver To
                </p>
                <p className="text-sm font-bold text-[#0F172A]">{invoice.customerName}</p>
                <p className="font-mono-tabular font-semibold text-[#0F172A]">
                  {invoice.customerPhone}
                </p>
                <p className="text-[#334155] leading-snug">
                  {invoice.shippingAddress}
                  {invoice.division ? `, ${invoice.division}` : ''}
                </p>
              </div>

              <div className="border-y border-[#E2E8F0] py-2.5 space-y-1">
                {invoice.items.map((it, i) => (
                  <div key={`${it.sku}-${i}`} className="flex justify-between gap-2">
                    <span className="truncate text-[#334155]">
                      {it.titleEn} × {it.quantity}
                    </span>
                    <span className="font-mono-tabular shrink-0">
                      ৳{it.lineTotalBdt.toLocaleString('en-US')}
                    </span>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between pt-1">
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-[#64748B] font-semibold">
                    {invoice.dueAmountBdt > 0 ? 'Collect Cash (COD)' : 'Prepaid / Settled'}
                  </p>
                  <p className="text-xl font-bold font-mono-tabular text-[#0F172A]">
                    ৳{invoice.dueAmountBdt.toLocaleString('en-US')}
                  </p>
                </div>
                <span className="font-mono-tabular text-[11px] font-semibold text-[#475569]">
                  Qty: {invoice.totalItemsQty}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
