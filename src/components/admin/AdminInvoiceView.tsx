import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  Plus,
  Printer,
  Search,
  Settings2,
  Truck,
} from 'lucide-react';
import type { AdminOverviewPayload, OrderRecord } from '../../types/commerce';
import type { PaymentMethod } from '../../shared/commerce';
import type { AdminTabRoute } from '../../shared/router';
import {
  buildInvoiceRecords,
  buildInvoicesCsv,
  computeInvoiceKpis,
  filterInvoices,
  type InvoiceRecordView,
  type InvoiceStatusFilter,
} from '../../shared/invoiceManagement';
import type { OrderDateRangeFilter } from '../../shared/orderManagement';
import { api } from '../../lib/api';
import { InvoicePrintModal } from './InvoicePrintModal';
import { NewOrderModal } from './NewOrderModal';

interface AdminInvoiceViewProps {
  overview: AdminOverviewPayload;
  onRefresh: () => Promise<void>;
  onOpenTab: (tab: AdminTabRoute) => void;
  onNotice: (message: string) => void;
  onError: (message: string) => void;
}

const INVOICE_STATUS_TEXT: Record<InvoiceRecordView['invoiceStatus'], string> = {
  Paid: 'text-[#059669]',
  'COD Due': 'text-[#D97706]',
  Refunded: 'text-[#E11D48]',
  Void: 'text-[#DC2626]',
};

export function AdminInvoiceView({
  overview,
  onRefresh,
  onOpenTab,
  onNotice,
  onError,
}: AdminInvoiceViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<InvoiceStatusFilter>('all');
  const [dateRange, setDateRange] = useState<OrderDateRangeFilter>('all');
  const [paymentFilter, setPaymentFilter] = useState<'all' | PaymentMethod>('all');
  const [selectedCourierId, setSelectedCourierId] = useState<string>(() => {
    const enabled = (overview.couriers || []).find((c) => c.enabled);
    return enabled?.id || overview.couriers?.[0]?.id || 'courier-steadfast';
  });
  const [previewInvoice, setPreviewInvoice] = useState<InvoiceRecordView | null>(null);
  const [newInvoiceModalOpen, setNewInvoiceModalOpen] = useState(false);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);

  const allInvoices = useMemo(() => buildInvoiceRecords(overview), [overview]);
  const kpis = useMemo(() => computeInvoiceKpis(allInvoices), [allInvoices]);

  const visibleInvoices = useMemo(
    () =>
      filterInvoices(allInvoices, {
        query: searchQuery,
        status: statusFilter,
        dateRange,
        paymentMethod: paymentFilter,
      }),
    [allInvoices, searchQuery, statusFilter, dateRange, paymentFilter]
  );

  const couriers = overview.couriers || [];
  const activeCourierId =
    couriers.find((c) => c.id === selectedCourierId)?.id ||
    couriers.find((c) => c.enabled)?.id ||
    couriers[0]?.id ||
    'courier-steadfast';

  const handleExportCsv = () => {
    const csv = buildInvoicesCsv(visibleInvoices);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `baharimart-invoices-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotice(`Exported ${visibleInvoices.length} invoice(s) to CSV.`);
  };

  const handleMarkPaid = async (inv: InvoiceRecordView) => {
    setBusyOrderId(inv.orderId);
    try {
      await api.updateAdminOrder(inv.orderId, { paymentStatus: 'PAID' });
      await onRefresh();
      onNotice(`Invoice ${inv.invoiceNumber} marked as Paid.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to mark invoice as paid');
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleSendToCourier = async (inv: InvoiceRecordView) => {
    setBusyOrderId(inv.orderId);
    try {
      const res = await api.dispatchOrderToCourier(activeCourierId, {
        orderId: inv.orderId,
      });
      await onRefresh();
      onNotice(
        `Invoice ${inv.invoiceNumber} booked with ${res.dispatch.courierName} (#${res.dispatch.consignmentId}).`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to book order with courier');
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleOrderCreated = async (order: OrderRecord) => {
    await onRefresh();
    setStatusFilter('all');
    setSearchQuery('');
    onNotice(`Invoice created for order ${order.orderNumber}.`);
  };

  return (
    <div className="max-w-[1480px] mx-auto space-y-5">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[22px] sm:text-[24px] font-semibold tracking-tight text-[#0F172A]">
            Invoices &amp; Billing
          </h1>
          <p className="text-[13px] text-[#64748B] mt-0.5">
            Print A4 tax invoices and 80mm thermal courier slips, reconcile COD payments, and dispatch unbooked parcels.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onOpenTab('couriers')}
            className="h-9 px-3.5 bg-white hover:bg-[#F8FAFC] border border-[#E6EAF2] text-[#334155] text-[12.5px] font-medium rounded-lg inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Settings2 className="w-3.5 h-3.5 text-[#64748B]" aria-hidden="true" />
            <span>Invoice Branding</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="h-9 px-3.5 bg-white hover:bg-[#F8FAFC] border border-[#E6EAF2] text-[#334155] text-[12.5px] font-medium rounded-lg inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 text-[#64748B]" aria-hidden="true" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={() => setNewInvoiceModalOpen(true)}
            className="h-9 px-4 bg-[#111827] hover:bg-[#1F2937] text-white text-[12.5px] font-medium rounded-lg inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-xs"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>New Invoice</span>
          </button>
        </div>
      </div>

      {/* 4-Card Billing KPI Strip */}
      <section
        aria-label="Invoice billing summary"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5"
      >
        <div className="bg-white border border-[#E6EAF2] rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.025)] space-y-2">
          <p className="text-[12px] font-medium text-[#64748B]">Total Invoices</p>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[24px] font-semibold font-mono-tabular text-[#0F172A]">
              {kpis.totalInvoices}
            </span>
            <span className="text-[11.5px] font-mono-tabular text-[#475569]">
              {kpis.paidCount} paid · {kpis.dueCount} COD due
            </span>
          </div>
        </div>

        <div className="bg-white border border-[#E6EAF2] rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.025)] space-y-2">
          <p className="text-[12px] font-medium text-[#64748B]">Gross Billed</p>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[24px] font-semibold font-mono-tabular text-[#0F172A]">
              ৳{kpis.grossBilledBdt.toLocaleString('en-US')}
            </span>
            <span className="text-[11.5px] text-[#64748B]">Active orders</span>
          </div>
        </div>

        <div className="bg-white border border-[#E6EAF2] rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.025)] space-y-2">
          <p className="text-[12px] font-medium text-[#64748B]">Paid &amp; Settled</p>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[24px] font-semibold font-mono-tabular text-[#059669]">
              ৳{kpis.collectedBdt.toLocaleString('en-US')}
            </span>
            <span className="text-[11.5px] font-mono-tabular text-[#059669]">
              {kpis.paidCount} settled
            </span>
          </div>
        </div>

        <div className="bg-white border border-[#E6EAF2] rounded-xl p-4 shadow-[0_1px_2px_rgba(15,23,42,0.025)] space-y-2">
          <p className="text-[12px] font-medium text-[#64748B]">COD Receivable</p>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[24px] font-semibold font-mono-tabular text-[#D97706]">
              ৳{kpis.dueReceivableBdt.toLocaleString('en-US')}
            </span>
            <span className="text-[11.5px] font-mono-tabular text-[#D97706]">
              {kpis.dueCount} pending
            </span>
          </div>
        </div>
      </section>

      {/* Invoices Table Container */}
      <section className="bg-white border border-[#E6EAF2] rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.025)]">
        <div className="p-4 sm:px-5 border-b border-[#E6EAF2] flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          {/* Status Tabs */}
          <div
            role="tablist"
            aria-label="Filter invoices by billing status"
            className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#F4F6FA] rounded-lg"
          >
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'paid', label: 'Paid' },
                { id: 'due_cod', label: 'COD Due' },
                { id: 'cancelled_refunded', label: 'Void / Refunded' },
              ] as Array<{ id: InvoiceStatusFilter; label: string }>
            ).map((tabItem) => {
              const active = statusFilter === tabItem.id;
              return (
                <button
                  key={tabItem.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStatusFilter(tabItem.id)}
                  className={`px-3 py-1.5 rounded-md text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-white text-[#0F172A] shadow-2xs'
                      : 'text-[#64748B] hover:text-[#0F172A]'
                  }`}
                >
                  {tabItem.label}
                </button>
              );
            })}
          </div>

          {/* Search, Filters & Courier Selector */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:flex-initial min-w-[210px]">
              <Search
                className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-2.5 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search Invoice #, Order, Customer..."
                aria-label="Search invoices"
                className="w-full sm:w-60 h-8.5 pl-8 pr-3 bg-[#F8FAFC] focus:bg-white border border-[#E6EAF2] focus:border-[#94A3B8] rounded-lg text-[12px] text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none transition-colors"
              />
            </div>

            <select
              aria-label="Filter invoices by date range"
              value={dateRange}
              onChange={(e) => setDateRange(e.target.value as OrderDateRangeFilter)}
              className="h-8.5 px-2.5 bg-white border border-[#E6EAF2] hover:border-[#CBD5E1] rounded-lg text-[12px] font-medium text-[#334155] focus:outline-none cursor-pointer"
            >
              <option value="all">All Dates</option>
              <option value="today">Last 24 Hours</option>
              <option value="7d">Last 7 Days</option>
              <option value="30d">Last 30 Days</option>
            </select>

            <select
              aria-label="Filter invoices by payment method"
              value={paymentFilter}
              onChange={(e) => setPaymentFilter(e.target.value as 'all' | PaymentMethod)}
              className="h-8.5 px-2.5 bg-white border border-[#E6EAF2] hover:border-[#CBD5E1] rounded-lg text-[12px] font-medium text-[#334155] focus:outline-none cursor-pointer"
            >
              <option value="all">All Payments</option>
              <option value="COD">COD</option>
              <option value="BKASH">bKash</option>
              <option value="NAGAD">Nagad</option>
              <option value="SSLCOMMERZ">Card / SSL</option>
            </select>

            {couriers.length > 0 && (
              <select
                aria-label="Default courier for booking from invoices"
                value={activeCourierId}
                onChange={(e) => setSelectedCourierId(e.target.value)}
                className="h-8.5 px-2.5 bg-[#F8FAFC] border border-[#E6EAF2] hover:border-[#CBD5E1] rounded-lg text-[12px] font-medium text-[#334155] focus:outline-none cursor-pointer"
              >
                {couriers.map((c) => (
                  <option key={c.id} value={c.id}>
                    Courier: {c.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-[12px] min-w-[760px]">
            <thead className="bg-[#FAFBFD] border-b border-[#E6EAF2] text-[#64748B]">
              <tr>
                <th className="py-3 pl-4 pr-2.5 font-medium">Invoice</th>
                <th className="py-3 px-2.5 font-medium">Date</th>
                <th className="py-3 px-2.5 font-medium">Customer</th>
                <th className="py-3 px-2.5 font-medium">Items</th>
                <th className="py-3 px-2.5 font-medium text-right">Total</th>
                <th className="py-3 px-2.5 font-medium text-right">Due</th>
                <th className="py-3 px-2.5 font-medium">Courier</th>
                <th className="py-3 px-2.5 font-medium">Status</th>
                <th className="py-3 pl-2.5 pr-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {visibleInvoices.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 px-5 text-center text-[#64748B]">
                    <p className="text-sm font-medium text-[#334155]">No invoices match your filters</p>
                    <p className="text-xs mt-1">
                      Adjust the search or create a new billed order with the New Invoice button.
                    </p>
                  </td>
                </tr>
              ) : (
                visibleInvoices.map((inv) => {
                  const isBusy = busyOrderId === inv.orderId;
                  const canBookCourier =
                    inv.isPhysical &&
                    !inv.dispatch &&
                    inv.orderStatus !== 'CANCELLED' &&
                    inv.orderStatus !== 'REFUNDED';

                  return (
                    <tr key={inv.id} className="hover:bg-[#FAFBFD] transition-colors">
                      <td className="py-3 pl-4 pr-2.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setPreviewInvoice(inv)}
                          className="font-mono-tabular font-semibold text-[#2563EB] hover:underline inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5 text-[#64748B] shrink-0" aria-hidden="true" />
                          <span>{inv.invoiceNumber}</span>
                        </button>
                        <p className="text-[11px] font-mono-tabular text-[#64748B] pl-5">
                          {inv.orderNumber}
                        </p>
                      </td>

                      <td className="py-3 px-2.5 whitespace-nowrap font-mono-tabular text-[#334155]">
                        {inv.formattedDate}
                      </td>

                      <td className="py-3 px-2.5 max-w-[155px]">
                        <p className="font-medium text-[#0F172A] truncate">{inv.customerName}</p>
                        <p className="text-[11px] font-mono-tabular text-[#64748B] truncate">
                          {inv.customerPhone}
                        </p>
                      </td>

                      <td className="py-3 px-2.5 max-w-[155px]">
                        <p className="text-[#334155] truncate">
                          {inv.items[0]?.titleEn ?? inv.orderNumber}
                        </p>
                        <p className="text-[11px] font-mono-tabular text-[#64748B] truncate">
                          {inv.totalItemsQty} unit{inv.totalItemsQty === 1 ? '' : 's'} · {inv.paymentMethod}
                        </p>
                      </td>

                      <td className="py-3 px-2.5 text-right font-mono-tabular font-semibold text-[#0F172A] whitespace-nowrap">
                        ৳{inv.totalBdt.toLocaleString('en-US')}
                      </td>

                      <td className="py-3 px-2.5 text-right font-mono-tabular whitespace-nowrap">
                        {inv.dueAmountBdt > 0 ? (
                          <span className="font-semibold text-[#D97706]">
                            ৳{inv.dueAmountBdt.toLocaleString('en-US')}
                          </span>
                        ) : (
                          <span className="text-[#64748B]">৳0</span>
                        )}
                      </td>

                      <td className="py-3 px-2.5 whitespace-nowrap">
                        {inv.dispatch ? (
                          <button
                            type="button"
                            onClick={() => onOpenTab('couriers')}
                            className="text-left group cursor-pointer"
                          >
                            <span className="block text-[11.5px] font-medium text-[#0F172A] group-hover:text-[#2563EB]">
                              {inv.dispatch.courierName}
                            </span>
                            <span className="block text-[11px] font-mono-tabular text-[#64748B]">
                              #{inv.dispatch.consignmentId}
                            </span>
                          </button>
                        ) : canBookCourier ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleSendToCourier(inv)}
                            className="h-7 px-2 bg-white hover:bg-[#EEF5FF] border border-[#CBD5E1] hover:border-[#93C5FD] text-[#1D4ED8] text-[11px] font-medium rounded-md inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
                          >
                            {isBusy ? (
                              <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                            ) : (
                              <Truck className="w-3 h-3" aria-hidden="true" />
                            )}
                            <span>Send to Courier</span>
                          </button>
                        ) : (
                          <span className="text-[11.5px] text-[#94A3B8]">
                            {inv.isPhysical ? 'Closed' : 'Digital'}
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-2.5 whitespace-nowrap">
                        <span className={`text-[12px] font-semibold ${INVOICE_STATUS_TEXT[inv.invoiceStatus]}`}>
                          {inv.invoiceStatus}
                        </span>
                      </td>

                      <td className="py-3 pl-2.5 pr-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {inv.invoiceStatus === 'COD Due' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleMarkPaid(inv)}
                              className="h-7 px-2 bg-white hover:bg-[#ECFDF5] border border-[#E6EAF2] hover:border-[#A7F3D0] text-[#059669] text-[11px] font-medium rounded-md inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                            >
                              <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                              <span>Mark Paid</span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setPreviewInvoice(inv)}
                            className="h-7 px-2.5 bg-[#111827] hover:bg-[#1F2937] text-white text-[11px] font-medium rounded-md inline-flex items-center gap-1 transition-colors cursor-pointer"
                          >
                            <Printer className="w-3 h-3" aria-hidden="true" />
                            <span>Print</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <InvoicePrintModal
        invoice={previewInvoice}
        settings={overview.courierInvoiceSettings}
        onClose={() => setPreviewInvoice(null)}
      />

      <NewOrderModal
        open={newInvoiceModalOpen}
        products={overview.products}
        customers={overview.customers}
        offers={overview.offers}
        onClose={() => setNewInvoiceModalOpen(false)}
        onOrderCreated={handleOrderCreated}
      />
    </div>
  );
}
