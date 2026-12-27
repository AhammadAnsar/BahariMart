import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  CreditCard,
  ExternalLink,
  FileText,
  Hash,
  Loader2,
  Mail,
  MapPin,
  MoreHorizontal,
  Package,
  Pencil,
  Phone,
  RotateCcw,
  Send,
  ShoppingBag,
  Trash2,
  Truck,
  User,
} from 'lucide-react';
import type {
  AdminOverviewPayload,
  CourierDispatchRecord,
  OrderRecord,
  SubOrderRecord,
} from '../../types/commerce';
import type { BangladeshDivision, OrderStatus, PaymentMethod } from '../../shared/commerce';
import type { OrderManagementRow } from '../../shared/orderManagement';
import { deriveOrderPaymentCategory, resolveOrderPaidAmountBdt } from '../../shared/orderIdFormat';
import { buildInvoiceForOrder, type InvoiceRecordView } from '../../shared/invoiceManagement';
import { api } from '../../lib/api';

interface AdminOrderDetailViewProps {
  order: OrderRecord;
  row: OrderManagementRow;
  overview: AdminOverviewPayload;
  activeCourierId: string;
  onSelectCourierId: (courierId: string) => void;
  hasPrev: boolean;
  hasNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  onBack: () => void;
  onRefresh: () => Promise<void>;
  onOpenInvoice: (invoice: InvoiceRecordView) => void;
  onOpenEditModal: (row: OrderManagementRow) => void;
  onRequestDelete: (order: OrderRecord) => void;
  onToast: (message: string) => void;
  onError: (message: string) => void;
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

function formatFullDateTime(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return 'Recently placed';
  const d = new Date(ts);
  const datePart = d.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
  const timePart = d.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
  return `${datePart} at ${timePart.toLowerCase()}`;
}

export function AdminOrderDetailView({
  order,
  row,
  overview,
  activeCourierId,
  onSelectCourierId,
  hasPrev,
  hasNext,
  onPrev,
  onNext,
  onBack,
  onRefresh,
  onOpenInvoice,
  onOpenEditModal,
  onRequestDelete,
  onToast,
  onError,
}: AdminOrderDetailViewProps) {
  const [itemsOpen, setItemsOpen] = useState(true);
  const [summaryOpen, setSummaryOpen] = useState(true);
  const [timelineOpen, setTimelineOpen] = useState(true);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);

  // Action busy states
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [copiedAddr, setCopiedAddr] = useState(false);

  // Inline Payment Collection state
  const [collectOpen, setCollectOpen] = useState(false);
  const paidAmountBdt = resolveOrderPaidAmountBdt(order);
  const balanceDueBdt = Math.max(0, order.totalPayableBdt - paidAmountBdt);
  const paymentCategory = deriveOrderPaymentCategory(order);

  const [collectMode, setCollectMode] = useState<'full' | 'partial'>(
    balanceDueBdt > 0 && paidAmountBdt === 0 ? 'partial' : 'full'
  );
  const [collectAmountInput, setCollectAmountInput] = useState<string>(
    String(balanceDueBdt > 0 ? balanceDueBdt : order.totalPayableBdt)
  );
  const [collectMethod, setCollectMethod] = useState<PaymentMethod>(order.paymentMethod);
  const [collectNote, setCollectNote] = useState('');

  // Inline Restock confirmation state
  const [restockConfirmOpen, setRestockConfirmOpen] = useState(false);

  // Inline right-column editors
  const [editingNotes, setEditingNotes] = useState(false);
  const [notesDraft, setNotesDraft] = useState(order.adminNotes || '');

  const [editingContact, setEditingContact] = useState(false);
  const [emailDraft, setEmailDraft] = useState(order.email || '');
  const [phoneDraft, setPhoneDraft] = useState(order.phone || '');

  const [editingShipping, setEditingShipping] = useState(false);
  const [shippingDraft, setShippingDraft] = useState(order.address || '');
  const [divisionDraft, setDivisionDraft] = useState<BangladeshDivision>(
    (order.division as BangladeshDivision) || 'Dhaka Metro'
  );

  const [editingBilling, setEditingBilling] = useState(false);
  const [billingDraft, setBillingDraft] = useState(order.billingAddress || '');

  // Timeline comment composer
  const [commentText, setCommentText] = useState('');

  const subOrders: SubOrderRecord[] = useMemo(
    () => overview.subOrders.filter((s) => s.orderId === order.id),
    [overview.subOrders, order.id]
  );

  const productById = useMemo(
    () => new Map(overview.products.map((p) => [p.id, p])),
    [overview.products]
  );

  const allItems = useMemo(
    () =>
      subOrders.flatMap((sub) =>
        sub.items.map((item) => ({
          ...item,
          sellerName: sub.sellerName,
          subOrderNumber: sub.subOrderNumber,
          subStatus: sub.status,
          product: productById.get(item.productId),
        }))
      ),
    [subOrders, productById]
  );

  const activeDispatch: CourierDispatchRecord | null = useMemo(() => {
    const matches = (overview.courierDispatches || []).filter(
      (d) =>
        (d.orderId && d.orderId === order.id) ||
        (d.orderNumber && d.orderNumber === order.orderNumber)
    );
    return (
      matches.find((d) => d.status.trim().toLowerCase() !== 'cancelled') ?? matches[0] ?? null
    );
  }, [overview.courierDispatches, order.id, order.orderNumber]);

  const hasLiveBooking =
    Boolean(activeDispatch) && activeDispatch!.status.trim().toLowerCase() !== 'cancelled';

  const customerRecord = useMemo(
    () =>
      overview.customers.find(
        (c) =>
          c.id === order.customerId ||
          c.phone === order.phone ||
          c.customerCode === order.phone
      ) ?? null,
    [overview.customers, order.customerId, order.phone]
  );

  const customerOrderCount = useMemo(
    () => overview.orders.filter((o) => o.phone === order.phone).length,
    [overview.orders, order.phone]
  );

  const invoiceRecord = useMemo(
    () => buildInvoiceForOrder(order, subOrders, overview.courierDispatches || []),
    [order, subOrders, overview.courierDispatches]
  );

  const timelineEntries = useMemo(() => {
    const base = [...(order.timeline || [])];
    return base.sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0));
  }, [order.timeline]);

  const paymentBadge = useMemo(() => {
    if (order.paymentStatus === 'REFUNDED') {
      return { label: 'Refunded', cls: 'bg-[#FFF1F2] text-[#BE123C]' };
    }
    if (order.paymentStatus === 'PAID' || order.paymentStatus === 'PAID_SANDBOX' || balanceDueBdt === 0) {
      return { label: 'Paid', cls: 'bg-[#ECFDF5] text-[#047857]' };
    }
    if (order.paymentStatus === 'PARTIAL_PAID' || paidAmountBdt > 0) {
      return { label: 'Partially paid', cls: 'bg-[#EFF6FF] text-[#1D4ED8]' };
    }
    return { label: 'Payment pending', cls: 'bg-[#FEF3C7] text-[#B45309]' };
  }, [order.paymentStatus, balanceDueBdt, paidAmountBdt]);

  const fulfillmentBadge = useMemo(() => {
    switch (row.rawStatus) {
      case 'DELIVERED':
        return { label: 'Fulfilled', cls: 'bg-[#ECFDF5] text-[#047857]' };
      case 'SHIPPED':
        return { label: 'Shipped', cls: 'bg-[#F0F9FF] text-[#0369A1]' };
      case 'PACKED':
      case 'CONFIRMED':
        return { label: 'Processing', cls: 'bg-[#EFF6FF] text-[#1D4ED8]' };
      case 'CANCELLED':
        return { label: 'Cancelled', cls: 'bg-[#FEF2F2] text-[#B91C1C]' };
      case 'REFUNDED':
        return { label: 'Refunded', cls: 'bg-[#FFF1F2] text-[#BE123C]' };
      default:
        return { label: 'Unfulfilled', cls: 'bg-[#FEE2E2] text-[#B91C1C]' };
    }
  }, [row.rawStatus]);

  const nextFulfillmentStep = useMemo<{ status: OrderStatus; label: string } | null>(() => {
    if (row.rawStatus === 'PENDING') {
      return { status: 'CONFIRMED', label: 'Fulfill item' };
    }
    if (row.rawStatus === 'CONFIRMED') {
      return { status: 'PACKED', label: 'Mark Packed' };
    }
    if (row.rawStatus === 'PACKED') {
      return { status: 'SHIPPED', label: 'Mark Shipped' };
    }
    if (row.rawStatus === 'SHIPPED') {
      return { status: 'DELIVERED', label: 'Mark Delivered' };
    }
    return null;
  }, [row.rawStatus]);

  const couriers = overview.couriers || [];
  const isPhysicalOrder = order.cartComposition !== 'DIGITAL_ONLY';
  const canDispatchCourier =
    isPhysicalOrder && row.rawStatus !== 'CANCELLED' && row.rawStatus !== 'REFUNDED';

  const handleFulfillStep = async (nextStatus: OrderStatus) => {
    setBusyAction('fulfill');
    setMoreMenuOpen(false);
    try {
      await api.updateAdminOrderStatus(order.id, nextStatus);
      await onRefresh();
      onToast(`Order ${order.orderNumber} updated to ${nextStatus}`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to update fulfillment status');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDispatchOrLabel = async () => {
    if (hasLiveBooking) {
      onOpenInvoice(invoiceRecord);
      return;
    }
    setBusyAction('courier');
    try {
      const res = await api.dispatchOrderToCourier(activeCourierId, { orderId: order.id });
      await onRefresh();
      onToast(
        `Booked with ${res.dispatch.courierName} (Consignment #${res.dispatch.consignmentId})`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Courier booking failed');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRestock = async () => {
    setBusyAction('restock');
    try {
      await api.updateAdminOrder(order.id, {
        restock: true,
        note: 'Order cancelled and physical inventory restocked from Order Detail view',
      });
      setRestockConfirmOpen(false);
      await onRefresh();
      onToast(`Order ${order.orderNumber} cancelled and stock restored`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to restock order');
    } finally {
      setBusyAction(null);
    }
  };

  const handleCollectPaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAdd = Math.max(0, Math.round(Number(collectAmountInput) || 0));
    const nextTotalPaid =
      collectMode === 'full'
        ? order.totalPayableBdt
        : Math.min(order.totalPayableBdt, paidAmountBdt + numericAdd);

    if (collectMode === 'partial' && numericAdd <= 0) {
      onError('Enter a payment amount greater than ৳0.');
      return;
    }

    setBusyAction('payment');
    try {
      await api.updateAdminOrder(order.id, {
        paidAmountBdt: nextTotalPaid,
        paymentMethod: collectMethod,
        note:
          collectNote.trim() ||
          (nextTotalPaid >= order.totalPayableBdt
            ? `Full payment recorded via ${collectMethod} (৳${nextTotalPaid.toLocaleString('en-US')})`
            : `Partial payment collected via ${collectMethod} (+৳${numericAdd.toLocaleString('en-US')}, total paid ৳${nextTotalPaid.toLocaleString('en-US')})`),
      });
      setCollectOpen(false);
      setCollectNote('');
      await onRefresh();
      onToast(
        nextTotalPaid >= order.totalPayableBdt
          ? `Full payment recorded for ${order.orderNumber}`
          : `Partial payment recorded (Paid ৳${nextTotalPaid.toLocaleString('en-US')})`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to record payment');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveNotes = async () => {
    setBusyAction('notes');
    try {
      await api.updateAdminOrder(order.id, { adminNotes: notesDraft.trim() });
      setEditingNotes(false);
      await onRefresh();
      onToast('Order notes saved');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to save notes');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveContact = async () => {
    setBusyAction('contact');
    try {
      await api.updateAdminOrder(order.id, {
        email: emailDraft.trim(),
        phone: phoneDraft.trim(),
      });
      setEditingContact(false);
      await onRefresh();
      onToast('Contact information updated');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to update contact information');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveShipping = async () => {
    setBusyAction('shipping');
    try {
      await api.updateAdminOrder(order.id, {
        address: shippingDraft.trim(),
        division: divisionDraft,
      });
      setEditingShipping(false);
      await onRefresh();
      onToast('Shipping address updated');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to update shipping address');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveBilling = async () => {
    setBusyAction('billing');
    try {
      await api.updateAdminOrder(order.id, {
        billingAddress: billingDraft.trim(),
      });
      setEditingBilling(false);
      await onRefresh();
      onToast('Billing address updated');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to update billing address');
    } finally {
      setBusyAction(null);
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = commentText.trim();
    if (!trimmed) return;
    setBusyAction('comment');
    try {
      await api.addAdminOrderTimelineComment(order.id, trimmed, 'COMMENT');
      setCommentText('');
      await onRefresh();
      onToast('Comment added to order timeline');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to post timeline comment');
    } finally {
      setBusyAction(null);
    }
  };

  const fullShippingText = [order.address, order.division, 'Bangladesh'].filter(Boolean).join(', ');
  const mapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fullShippingText)}`;

  const handleCopyAddress = async () => {
    try {
      await navigator.clipboard.writeText(`${order.customerName}\n${fullShippingText}\n${order.phone}`);
      setCopiedAddr(true);
      window.setTimeout(() => setCopiedAddr(false), 1800);
    } catch {
      // Clipboard unavailable in restricted iframe
    }
  };

  const customerInitials = useMemo(() => {
    const words = order.customerName.trim().split(/\s+/).filter(Boolean);
    if (words.length >= 2) return `${words[0][0]}${words[1][0]}`.toUpperCase();
    return (order.customerName.slice(0, 2) || 'BM').toUpperCase();
  }, [order.customerName]);

  return (
    <div className="max-w-[1440px] mx-auto space-y-5">
      {/* Top Breadcrumb + Header Bar matching reference layout */}
      <div className="space-y-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B] hover:text-[#0F172A] transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Back to Orders</span>
        </button>

        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-[20px] sm:text-[23px] font-semibold tracking-tight text-[#0F172A] font-mono-tabular">
                Order ID: {order.orderNumber}
              </h1>
              <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-[11.5px] font-medium ${paymentBadge.cls}`}
              >
                {paymentBadge.label}
              </span>
              <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-[11.5px] font-medium ${fulfillmentBadge.cls}`}
              >
                {fulfillmentBadge.label}
              </span>
            </div>
            <p className="text-[12.5px] text-[#64748B]">
              {formatFullDateTime(order.createdAt)} from{' '}
              <span className="text-[#334155] font-medium">
                {order.sourceLabel || 'Storefront Checkout'}
              </span>
            </p>
          </div>

          {/* Right Header Action Controls */}
          <div className="flex flex-wrap items-center gap-2">
            {row.rawStatus !== 'CANCELLED' && row.rawStatus !== 'REFUNDED' && (
              <button
                type="button"
                disabled={busyAction === 'restock'}
                onClick={() => setRestockConfirmOpen((v) => !v)}
                className="h-9 px-3.5 bg-white hover:bg-[#F8FAFC] border border-[#E6EAF2] text-[#334155] text-[12.5px] font-medium rounded-lg inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 text-[#64748B]" aria-hidden="true" />
                <span>Restock</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onOpenEditModal(row)}
              className="h-9 px-3.5 bg-white hover:bg-[#F8FAFC] border border-[#E6EAF2] text-[#334155] text-[12.5px] font-medium rounded-lg inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5 text-[#64748B]" aria-hidden="true" />
              <span>Edit</span>
            </button>

            <div className="relative">
              <button
                type="button"
                aria-expanded={moreMenuOpen}
                aria-haspopup="menu"
                onClick={() => setMoreMenuOpen((v) => !v)}
                className="h-9 px-3.5 bg-white hover:bg-[#F8FAFC] border border-[#E6EAF2] text-[#334155] text-[12.5px] font-medium rounded-lg inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <span>More actions</span>
                <ChevronDown className="w-3.5 h-3.5 text-[#64748B]" aria-hidden="true" />
              </button>

              {moreMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-1.5 w-52 bg-white border border-[#E6EAF2] rounded-xl shadow-lg py-1.5 z-30 text-xs"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      onOpenInvoice(invoiceRecord);
                    }}
                    className="w-full text-left px-3.5 py-2 hover:bg-[#F8FAFC] text-[#0F172A] flex items-center gap-2 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5 text-[#64748B]" aria-hidden="true" />
                    <span>View & Print A4 Invoice</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void handleFulfillStep('CONFIRMED')}
                    className="w-full text-left px-3.5 py-2 hover:bg-[#F8FAFC] text-[#334155] cursor-pointer"
                  >
                    Mark Processing
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void handleFulfillStep('SHIPPED')}
                    className="w-full text-left px-3.5 py-2 hover:bg-[#F8FAFC] text-[#334155] cursor-pointer"
                  >
                    Mark Shipped
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void handleFulfillStep('DELIVERED')}
                    className="w-full text-left px-3.5 py-2 hover:bg-[#F8FAFC] text-[#059669] font-medium cursor-pointer"
                  >
                    Mark Delivered
                  </button>
                  <div className="my-1 border-t border-[#F1F5F9]" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      onRequestDelete(order);
                    }}
                    className="w-full text-left px-3.5 py-2 hover:bg-[#FEF2F2] text-[#DC2626] flex items-center gap-2 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Delete Order</span>
                  </button>
                </div>
              )}
            </div>

            <div className="inline-flex items-center border border-[#E6EAF2] rounded-lg bg-white overflow-hidden">
              <button
                type="button"
                disabled={!hasPrev}
                onClick={onPrev}
                aria-label="Previous order"
                className="h-9 w-9 flex items-center justify-center text-[#475569] hover:bg-[#F8FAFC] disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed border-r border-[#E6EAF2]"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={!hasNext}
                onClick={onNext}
                aria-label="Next order"
                className="h-9 w-9 flex items-center justify-center text-[#475569] hover:bg-[#F8FAFC] disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
              >
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        {/* Inline Restock Confirmation Bar */}
        {restockConfirmOpen && (
          <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <p className="text-[#92400E]">
              Restocking cancels order <strong className="font-mono-tabular">{order.orderNumber}</strong> and
              returns all reserved physical item quantities back to catalog stock.
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setRestockConfirmOpen(false)}
                className="h-8 px-3 rounded-lg bg-white border border-[#E6EAF2] text-[#334155] font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyAction === 'restock'}
                onClick={() => void handleRestock()}
                className="h-8 px-3.5 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white font-medium cursor-pointer disabled:opacity-50"
              >
                {busyAction === 'restock' ? 'Restocking...' : 'Confirm Restock'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Main 8/4 Two-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN (Order Item + Order Summary + Timeline) */}
        <div className="lg:col-span-8 space-y-5">
          {/* 1. ORDER ITEM CARD */}
          <section className="bg-white border border-[#E6EAF2] rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.025)] overflow-hidden">
            <button
              type="button"
              onClick={() => setItemsOpen((v) => !v)}
              className="w-full px-5 py-4 flex items-center justify-between text-left cursor-pointer hover:bg-[#FAFBFD]"
            >
              <h2 className="text-[15px] font-semibold text-[#0F172A]">Order Item</h2>
              <ChevronDown
                className={`w-4 h-4 text-[#64748B] transition-transform ${itemsOpen ? '' : '-rotate-90'}`}
                aria-hidden="true"
              />
            </button>

            {itemsOpen && (
              <>
                <div className="px-5 pb-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-[11px] font-medium ${fulfillmentBadge.cls}`}
                      >
                        {fulfillmentBadge.label}
                      </span>
                      <span className="text-xs text-[#64748B]">
                        {allItems.length} line item{allItems.length === 1 ? '' : 's'} ·{' '}
                        {row.productTypeLabel} order
                      </span>
                    </div>
                    {subOrders.length > 0 && (
                      <span className="text-[11.5px] text-[#64748B] font-mono-tabular">
                        Vendor: {subOrders.map((s) => s.sellerName).join(', ')}
                      </span>
                    )}
                  </div>

                  {/* Line Items */}
                  <div className="divide-y divide-[#F1F5F9]">
                    {allItems.length === 0 ? (
                      <div className="py-4 text-xs text-[#64748B]">
                        No itemized lines recorded on this order.
                      </div>
                    ) : (
                      allItems.map((item, idx) => (
                        <div
                          key={`${item.subOrderNumber}-${item.productId}-${item.variantId}-${idx}`}
                          className="py-3.5 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3.5 min-w-0">
                            {item.product?.imageUrl ? (
                              <img
                                src={item.product.imageUrl}
                                alt={item.titleEn}
                                referrerPolicy="no-referrer"
                                className="h-14 w-14 rounded-lg object-cover border border-[#E6EAF2] shrink-0 bg-[#F8FAFC]"
                              />
                            ) : (
                              <span className="h-14 w-14 rounded-lg bg-[#F1F5F9] border border-[#E6EAF2] flex items-center justify-center text-[#64748B] shrink-0">
                                <Package className="w-5 h-5" aria-hidden="true" />
                              </span>
                            )}
                            <div className="min-w-0 space-y-0.5">
                              <p className="text-[11px] text-[#64748B]">
                                {item.product?.categoryEn || item.productType} · {item.sellerName}
                              </p>
                              <p className="text-[13.5px] font-semibold text-[#0F172A] truncate">
                                {item.titleEn}
                              </p>
                              <p className="text-[11.5px] text-[#64748B] flex flex-wrap items-center gap-2">
                                <span>{item.variantLabelEn}</span>
                                <span className="text-[#CBD5E1]">·</span>
                                <span className="font-mono-tabular">SKU: {item.sku}</span>
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                            <span className="px-3 py-1.5 rounded-lg border border-[#E6EAF2] bg-[#FAFBFD] text-xs font-mono-tabular text-[#334155]">
                              {item.quantity} × ৳{item.unitPriceBdt.toLocaleString('en-US')}
                            </span>
                            <span className="text-[13.5px] font-semibold font-mono-tabular text-[#0F172A] min-w-[78px] text-right">
                              ৳{item.lineTotalBdt.toLocaleString('en-US')}
                            </span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Order Item Action Footer */}
                <div className="px-5 py-3.5 bg-[#FAFBFD] border-t border-[#F1F5F9] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs text-[#64748B]">
                    {hasLiveBooking && activeDispatch ? (
                      <span className="inline-flex items-center gap-1.5 text-[#059669] font-medium">
                        <Truck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          Shipped via {activeDispatch.courierName} · Consignment{' '}
                          <span className="font-mono-tabular">#{activeDispatch.consignmentId}</span>
                        </span>
                      </span>
                    ) : isPhysicalOrder ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <span>Ready for dispatch via</span>
                        {couriers.length > 0 && (
                          <select
                            aria-label="Target courier"
                            value={activeCourierId}
                            onChange={(e) => onSelectCourierId(e.target.value)}
                            className="h-7 px-2 bg-white border border-[#E6EAF2] rounded-md text-xs text-[#0F172A] font-medium cursor-pointer"
                          >
                            {couriers.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    ) : (
                      <span>Digital item — delivered directly to customer dashboard.</span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {nextFulfillmentStep && (
                      <button
                        type="button"
                        disabled={busyAction === 'fulfill'}
                        onClick={() => void handleFulfillStep(nextFulfillmentStep.status)}
                        className="h-9 px-3.5 bg-white hover:bg-[#F8FAFC] border border-[#CBD5E1] text-[#0F172A] text-xs font-medium rounded-lg inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {busyAction === 'fulfill' && (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        )}
                        <span>{nextFulfillmentStep.label}</span>
                      </button>
                    )}

                    {canDispatchCourier && (
                      <button
                        type="button"
                        disabled={busyAction === 'courier'}
                        onClick={() => void handleDispatchOrLabel()}
                        className="h-9 px-4 bg-[#4F46E5] hover:bg-[#4338CA] text-white text-xs font-medium rounded-lg inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 shadow-2xs"
                      >
                        {busyAction === 'courier' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Truck className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>
                          {hasLiveBooking ? 'Print shipping label' : 'Create shipping label'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              </>
            )}
          </section>

          {/* 2. ORDER SUMMARY CARD */}
          <section className="bg-white border border-[#E6EAF2] rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.025)] overflow-hidden">
            <button
              type="button"
              onClick={() => setSummaryOpen((v) => !v)}
              className="w-full px-5 py-4 flex items-center justify-between text-left cursor-pointer hover:bg-[#FAFBFD]"
            >
              <h2 className="text-[15px] font-semibold text-[#0F172A]">Order Summary</h2>
              <ChevronDown
                className={`w-4 h-4 text-[#64748B] transition-transform ${summaryOpen ? '' : '-rotate-90'}`}
                aria-hidden="true"
              />
            </button>

            {summaryOpen && (
              <>
                <div className="px-5 pb-5 space-y-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-[11px] font-medium ${paymentBadge.cls}`}
                    >
                      {paymentBadge.label}
                    </span>
                    <span className="text-xs text-[#64748B]">
                      {paymentCategory} ({order.paymentMethod})
                    </span>
                  </div>

                  {/* Ledger rows */}
                  <div className="space-y-2.5 text-[13px]">
                    <div className="grid grid-cols-3 gap-2 text-[#475569]">
                      <span>Subtotal</span>
                      <span className="text-[#64748B]">
                        {row.totalQty} item{row.totalQty === 1 ? '' : 's'}
                      </span>
                      <span className="text-right font-mono-tabular text-[#0F172A]">
                        ৳{order.subtotalBdt.toLocaleString('en-US')}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-[#475569]">
                      <span>Discount</span>
                      <span className="text-[#64748B]">
                        {order.promoCodeApplied ? `Promo ${order.promoCodeApplied}` : 'None'}
                      </span>
                      <span className="text-right font-mono-tabular text-[#059669]">
                        {order.promoDiscountBdt > 0
                          ? `-৳${order.promoDiscountBdt.toLocaleString('en-US')}`
                          : '৳0'}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-[#475569]">
                      <span>Shipping</span>
                      <span className="text-[#64748B]">
                        {isPhysicalOrder ? order.division : 'Instant digital delivery'}
                      </span>
                      <span className="text-right font-mono-tabular text-[#0F172A]">
                        ৳{order.deliveryFeeBdt.toLocaleString('en-US')}
                      </span>
                    </div>

                    <div className="pt-2.5 border-t border-[#F1F5F9] grid grid-cols-3 gap-2 font-semibold text-[#0F172A]">
                      <span>Total</span>
                      <span />
                      <span className="text-right font-mono-tabular text-[14px]">
                        ৳{order.totalPayableBdt.toLocaleString('en-US')}
                      </span>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-[#E6EAF2] space-y-2 text-[13px]">
                    <div className="flex items-center justify-between text-[#475569]">
                      <span>Paid by customer</span>
                      <span className="font-mono-tabular font-medium text-[#059669]">
                        ৳{paidAmountBdt.toLocaleString('en-US')}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[#475569]">
                      <span>
                        {balanceDueBdt > 0
                          ? 'Balance due (collect on delivery or partial)'
                          : 'Payment settled in full'}
                      </span>
                      <div className="flex items-center gap-3">
                        <span
                          className={`font-mono-tabular font-semibold ${
                            balanceDueBdt > 0 ? 'text-[#B45309]' : 'text-[#059669]'
                          }`}
                        >
                          ৳{balanceDueBdt.toLocaleString('en-US')}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setCollectAmountInput(
                              String(balanceDueBdt > 0 ? balanceDueBdt : order.totalPayableBdt)
                            );
                            setCollectOpen((v) => !v);
                          }}
                          className="text-xs font-medium text-[#4F46E5] hover:underline cursor-pointer"
                        >
                          Edit
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Inline Collect Payment Panel (Partial or Full) */}
                  {collectOpen && (
                    <form
                      onSubmit={handleCollectPaymentSubmit}
                      className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-3 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <p className="font-semibold text-[#0F172A] inline-flex items-center gap-1.5">
                          <CreditCard className="w-3.5 h-3.5 text-[#4F46E5]" aria-hidden="true" />
                          <span>Collect Payment</span>
                        </p>
                        <div className="inline-flex rounded-md border border-[#CBD5E1] bg-white p-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              setCollectMode('partial');
                              if (balanceDueBdt > 0) {
                                setCollectAmountInput(String(Math.min(500, balanceDueBdt)));
                              }
                            }}
                            className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer ${
                              collectMode === 'partial'
                                ? 'bg-[#111827] text-white'
                                : 'text-[#475569]'
                            }`}
                          >
                            Partial Pay
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setCollectMode('full');
                              setCollectAmountInput(String(balanceDueBdt || order.totalPayableBdt));
                            }}
                            className={`px-2.5 py-1 rounded text-[11px] font-medium cursor-pointer ${
                              collectMode === 'full'
                                ? 'bg-[#111827] text-white'
                                : 'text-[#475569]'
                            }`}
                          >
                            Full Settlement
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div>
                          <label
                            htmlFor="collect-amount-bdt"
                            className="block text-[11px] font-medium text-[#475569] mb-1"
                          >
                            {collectMode === 'full' ? 'Total Settled (BDT)' : 'Receive Now (BDT)'}
                          </label>
                          <input
                            id="collect-amount-bdt"
                            type="number"
                            min={0}
                            max={order.totalPayableBdt}
                            disabled={collectMode === 'full'}
                            value={
                              collectMode === 'full' ? order.totalPayableBdt : collectAmountInput
                            }
                            onChange={(e) => setCollectAmountInput(e.target.value)}
                            className="w-full h-9 px-3 rounded-lg border border-[#CBD5E1] bg-white font-mono-tabular text-[#0F172A] disabled:bg-[#F1F5F9]"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="collect-method"
                            className="block text-[11px] font-medium text-[#475569] mb-1"
                          >
                            Channel
                          </label>
                          <select
                            id="collect-method"
                            value={collectMethod}
                            onChange={(e) => setCollectMethod(e.target.value as PaymentMethod)}
                            className="w-full h-9 px-2.5 rounded-lg border border-[#CBD5E1] bg-white text-[#0F172A]"
                          >
                            <option value="COD">COD / Cash</option>
                            <option value="BKASH">bKash</option>
                            <option value="NAGAD">Nagad</option>
                            <option value="SSLCOMMERZ">Card / SSLCommerz</option>
                          </select>
                        </div>
                        <div>
                          <label
                            htmlFor="collect-note"
                            className="block text-[11px] font-medium text-[#475569] mb-1"
                          >
                            Reference / TrxID
                          </label>
                          <input
                            id="collect-note"
                            type="text"
                            value={collectNote}
                            onChange={(e) => setCollectNote(e.target.value)}
                            placeholder="Optional reference..."
                            className="w-full h-9 px-3 rounded-lg border border-[#CBD5E1] bg-white text-[#0F172A]"
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setCollectOpen(false)}
                          className="h-8 px-3 rounded-lg border border-[#E6EAF2] bg-white text-[#475569] font-medium cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={busyAction === 'payment'}
                          className="h-8 px-4 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-white font-medium cursor-pointer disabled:opacity-50"
                        >
                          {busyAction === 'payment' ? 'Recording...' : 'Record Payment'}
                        </button>
                      </div>
                    </form>
                  )}
                </div>

                {/* Order Summary Footer */}
                <div className="px-5 py-3.5 bg-[#FAFBFD] border-t border-[#F1F5F9] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <p className="text-xs text-[#64748B]">
                    Review settlement details or issue an A4 invoice to the customer.
                  </p>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenInvoice(invoiceRecord)}
                      className="h-9 px-3.5 bg-white hover:bg-[#F8FAFC] border border-[#CBD5E1] text-[#0F172A] text-xs font-medium rounded-lg inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5 text-[#64748B]" aria-hidden="true" />
                      <span>Send invoice</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCollectAmountInput(
                          String(balanceDueBdt > 0 ? balanceDueBdt : order.totalPayableBdt)
                        );
                        setCollectOpen(true);
                      }}
                      className="h-9 px-4 bg-[#4F46E5] hover:bg-[#4338CA] text-white text-xs font-medium rounded-lg inline-flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
                    >
                      <CreditCard className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Collect payment</span>
                    </button>
                  </div>
                </div>
              </>
            )}
          </section>

          {/* 3. TIMELINE CARD */}
          <section className="bg-white border border-[#E6EAF2] rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.025)] overflow-hidden">
            <button
              type="button"
              onClick={() => setTimelineOpen((v) => !v)}
              className="w-full px-5 py-4 flex items-center justify-between text-left cursor-pointer hover:bg-[#FAFBFD]"
            >
              <h2 className="text-[15px] font-semibold text-[#0F172A]">Timeline</h2>
              <ChevronDown
                className={`w-4 h-4 text-[#64748B] transition-transform ${timelineOpen ? '' : '-rotate-90'}`}
                aria-hidden="true"
              />
            </button>

            {timelineOpen && (
              <div className="px-5 pb-5 space-y-4">
                <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-[#F8FAFC] border border-[#E6EAF2]">
                  <span className="h-5 w-5 rounded-full bg-[#F59E0B] text-white text-[10px] font-bold flex items-center justify-center">
                    {customerInitials}
                  </span>
                  <span className="text-xs font-medium text-[#334155]">{order.customerName}</span>
                </div>

                {/* Comment Input */}
                <form onSubmit={handlePostComment} className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder="Leave a comment..."
                    aria-label="Leave a comment on this order timeline"
                    className="flex-1 h-10 px-3.5 rounded-lg border border-[#E6EAF2] bg-[#FAFBFD] focus:bg-white focus:border-[#94A3B8] text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={busyAction === 'comment' || !commentText.trim()}
                    className="h-10 px-4 rounded-lg bg-[#111827] hover:bg-[#1F2937] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{busyAction === 'comment' ? 'Posting...' : 'Post'}</span>
                  </button>
                </form>

                {/* Timeline Events */}
                <ol className="relative border-l border-[#E6EAF2] ml-2.5 space-y-4 pt-1">
                  {timelineEntries.map((ev, idx) => (
                    <li key={`${ev.at}-${idx}`} className="pl-5 relative">
                      <span
                        aria-hidden="true"
                        className="absolute -left-[5px] top-1.5 h-2.5 w-2.5 rounded-full bg-white border-2 border-[#4F46E5]"
                      />
                      <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1">
                        <p className="text-xs text-[#0F172A] leading-relaxed">
                          <span className="font-semibold text-[#334155] mr-1.5">[{ev.status}]</span>
                          {ev.note}
                        </p>
                        <span className="text-[11px] font-mono-tabular text-[#94A3B8] shrink-0">
                          {formatFullDateTime(ev.at)}
                        </span>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </section>
        </div>

        {/* RIGHT COLUMN (Notes, Customers, Contact, Shipping, Billing, Conversion Summary) */}
        <div className="lg:col-span-4 space-y-4">
          {/* 1. NOTES */}
          <section className="bg-white border border-[#E6EAF2] rounded-xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.025)] space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-[14px] font-semibold text-[#0F172A]">Notes</h2>
              <button
                type="button"
                aria-label="Edit order notes"
                onClick={() => {
                  setNotesDraft(order.adminNotes || '');
                  setEditingNotes((v) => !v);
                }}
                className="h-7 w-7 rounded-md text-[#64748B] hover:text-[#0F172A] hover:bg-[#F8FAFC] flex items-center justify-center cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
            {editingNotes ? (
              <div className="space-y-2">
                <textarea
                  rows={3}
                  value={notesDraft}
                  onChange={(e) => setNotesDraft(e.target.value)}
                  placeholder="Add internal fulfillment or customer notes..."
                  className="w-full p-2.5 rounded-lg border border-[#CBD5E1] text-xs text-[#0F172A] focus:outline-none focus:border-[#4F46E5]"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingNotes(false)}
                    className="h-7 px-2.5 rounded-md border border-[#E6EAF2] text-xs text-[#475569] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={busyAction === 'notes'}
                    onClick={() => void handleSaveNotes()}
                    className="h-7 px-3 rounded-md bg-[#111827] text-white text-xs font-medium cursor-pointer disabled:opacity-50"
                  >
                    Save
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-[12.5px] text-[#475569] leading-relaxed">
                {order.adminNotes?.trim() ? order.adminNotes : 'No notes recorded for this order.'}
              </p>
            )}
          </section>

          {/* 2. CUSTOMERS */}
          <section className="bg-white border border-[#E6EAF2] rounded-xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.025)] space-y-2.5">
            <h2 className="text-[14px] font-semibold text-[#0F172A]">Customers</h2>
            <div className="space-y-2 text-[12.5px] text-[#334155]">
              <p className="flex items-center gap-2 font-medium text-[#0F172A]">
                <User className="w-3.5 h-3.5 text-[#64748B] shrink-0" aria-hidden="true" />
                <span>{order.customerName}</span>
              </p>
              <p className="flex items-center gap-2 font-mono-tabular text-[#475569]">
                <Hash className="w-3.5 h-3.5 text-[#64748B] shrink-0" aria-hidden="true" />
                <span>Customer ID: {customerRecord?.customerCode || order.phone}</span>
              </p>
              <p className="flex items-center gap-2 text-[#475569]">
                <ShoppingBag className="w-3.5 h-3.5 text-[#64748B] shrink-0" aria-hidden="true" />
                <span>
                  {customerOrderCount} Order{customerOrderCount === 1 ? '' : 's'}
                </span>
              </p>
              <p className="text-xs text-[#64748B] pt-0.5">
                {customerRecord?.hasPassword
                  ? `Dashboard account active · ${customerRecord.status}`
                  : 'Mobile Customer ID ready for dashboard sign-in'}
              </p>
            </div>
          </section>

          {/* 3. CONTACT INFORMATION */}
          <section className="bg-white border border-[#E6EAF2] rounded-xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.025)] space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-[14px] font-semibold text-[#0F172A]">Contact Information</h2>
              <button
                type="button"
                aria-label="Edit contact information"
                onClick={() => {
                  setEmailDraft(order.email || '');
                  setPhoneDraft(order.phone || '');
                  setEditingContact((v) => !v);
                }}
                className="h-7 w-7 rounded-md text-[#64748B] hover:text-[#0F172A] hover:bg-[#F8FAFC] flex items-center justify-center cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
            {editingContact ? (
              <div className="space-y-2 text-xs">
                <input
                  type="email"
                  value={emailDraft}
                  onChange={(e) => setEmailDraft(e.target.value)}
                  placeholder="customer@email.com"
                  className="w-full h-8.5 px-2.5 rounded-lg border border-[#CBD5E1]"
                />
                <input
                  type="tel"
                  value={phoneDraft}
                  onChange={(e) => setPhoneDraft(e.target.value)}
                  placeholder="01XXXXXXXXX"
                  className="w-full h-8.5 px-2.5 rounded-lg border border-[#CBD5E1] font-mono-tabular"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingContact(false)}
                    className="h-7 px-2.5 rounded-md border border-[#E6EAF2] text-[#475569] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={busyAction === 'contact'}
                    onClick={() => void handleSaveContact()}
                    className="h-7 px-3 rounded-md bg-[#111827] text-white font-medium cursor-pointer disabled:opacity-50"
                  >
                    Save
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2 text-[12.5px] text-[#475569]">
                <p className="flex items-center gap-2 break-all">
                  <Mail className="w-3.5 h-3.5 text-[#64748B] shrink-0" aria-hidden="true" />
                  <span>{order.email || 'No email address'}</span>
                </p>
                <p className="flex items-center gap-2 font-mono-tabular text-[#0F172A]">
                  <Phone className="w-3.5 h-3.5 text-[#64748B] shrink-0" aria-hidden="true" />
                  <span>{order.phone || 'No phone number'}</span>
                </p>
              </div>
            )}
          </section>

          {/* 4. SHIPPING ADDRESS */}
          <section className="bg-white border border-[#E6EAF2] rounded-xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.025)] space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-[14px] font-semibold text-[#0F172A]">Shipping address</h2>
              <button
                type="button"
                aria-label="Edit shipping address"
                onClick={() => {
                  setShippingDraft(order.address || '');
                  setDivisionDraft((order.division as BangladeshDivision) || 'Dhaka Metro');
                  setEditingShipping((v) => !v);
                }}
                className="h-7 w-7 rounded-md text-[#64748B] hover:text-[#0F172A] hover:bg-[#F8FAFC] flex items-center justify-center cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            {editingShipping ? (
              <div className="space-y-2 text-xs">
                <select
                  value={divisionDraft}
                  onChange={(e) => setDivisionDraft(e.target.value as BangladeshDivision)}
                  className="w-full h-8.5 px-2.5 rounded-lg border border-[#CBD5E1] bg-white"
                >
                  {DIVISIONS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                <textarea
                  rows={3}
                  value={shippingDraft}
                  onChange={(e) => setShippingDraft(e.target.value)}
                  className="w-full p-2.5 rounded-lg border border-[#CBD5E1]"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingShipping(false)}
                    className="h-7 px-2.5 rounded-md border border-[#E6EAF2] text-[#475569] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={busyAction === 'shipping'}
                    onClick={() => void handleSaveShipping()}
                    className="h-7 px-3 rounded-md bg-[#111827] text-white font-medium cursor-pointer disabled:opacity-50"
                  >
                    Save
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-1.5 text-[12.5px] text-[#475569]">
                <p className="flex items-center gap-2 font-medium text-[#0F172A]">
                  <User className="w-3.5 h-3.5 text-[#64748B] shrink-0" aria-hidden="true" />
                  <span>{order.customerName}</span>
                </p>
                <p className="leading-relaxed">
                  {isPhysicalOrder ? order.address : 'Instant Digital Delivery'}
                </p>
                {isPhysicalOrder && <p>{order.division}, Bangladesh</p>}
                <p className="font-mono-tabular text-[#334155]">{order.phone}</p>
                {isPhysicalOrder && (
                  <div className="pt-1.5 flex items-center gap-4 text-xs">
                    <a
                      href={mapUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-[#4F46E5] hover:underline"
                    >
                      <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>View Map</span>
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleCopyAddress()}
                      className="inline-flex items-center gap-1 font-medium text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                    >
                      {copiedAddr ? (
                        <Check className="w-3.5 h-3.5 text-[#059669]" aria-hidden="true" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>{copiedAddr ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* 5. BILLING ADDRESS */}
          <section className="bg-white border border-[#E6EAF2] rounded-xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.025)] space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-[14px] font-semibold text-[#0F172A]">Billing address</h2>
              <button
                type="button"
                aria-label="Edit billing address"
                onClick={() => {
                  setBillingDraft(order.billingAddress || '');
                  setEditingBilling((v) => !v);
                }}
                className="h-7 w-7 rounded-md text-[#64748B] hover:text-[#0F172A] hover:bg-[#F8FAFC] flex items-center justify-center cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
            {editingBilling ? (
              <div className="space-y-2 text-xs">
                <textarea
                  rows={2}
                  value={billingDraft}
                  onChange={(e) => setBillingDraft(e.target.value)}
                  placeholder="Leave blank to use shipping address..."
                  className="w-full p-2.5 rounded-lg border border-[#CBD5E1]"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingBilling(false)}
                    className="h-7 px-2.5 rounded-md border border-[#E6EAF2] text-[#475569] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={busyAction === 'billing'}
                    onClick={() => void handleSaveBilling()}
                    className="h-7 px-3 rounded-md bg-[#111827] text-white font-medium cursor-pointer disabled:opacity-50"
                  >
                    Save
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-[12.5px] text-[#475569] leading-relaxed">
                {order.billingAddress &&
                order.billingAddress.trim() &&
                order.billingAddress.trim() !== order.address.trim()
                  ? order.billingAddress
                  : 'Same as shipping address'}
              </p>
            )}
          </section>

          {/* 6. CONVERSION SUMMARY */}
          <section className="bg-white border border-[#E6EAF2] rounded-xl p-5 shadow-[0_1px_2px_rgba(15,23,42,0.025)] space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-[14px] font-semibold text-[#0F172A]">Conversion summary</h2>
              <MoreHorizontal className="w-4 h-4 text-[#94A3B8]" aria-hidden="true" />
            </div>
            <dl className="space-y-1.5 text-[12px]">
              <div className="flex justify-between gap-2">
                <dt className="text-[#64748B]">Source</dt>
                <dd className="text-[#0F172A] font-medium text-right">
                  {order.sourceLabel || 'Storefront Checkout'}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[#64748B]">Payment Type</dt>
                <dd className="text-[#0F172A] font-medium text-right">
                  {paymentCategory} ({order.paymentMethod})
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[#64748B]">Promo Code</dt>
                <dd className="font-mono-tabular text-[#0F172A] text-right">
                  {order.promoCodeApplied || 'Direct checkout'}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[#64748B]">Courier Consignment</dt>
                <dd className="font-mono-tabular text-[#0F172A] text-right">
                  {activeDispatch ? `#${activeDispatch.consignmentId}` : 'Pending dispatch'}
                </dd>
              </div>
            </dl>
          </section>
        </div>
      </div>
    </div>
  );
}
