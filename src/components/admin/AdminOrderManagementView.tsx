import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowUpDown,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  FileDown,
  FileText,
  Loader2,
  MessageCircle,
  MoreVertical,
  Package,
  PackageCheck,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShoppingBag,
  SlidersHorizontal,
  Trash2,
  Truck,
  X,
  XCircle,
} from 'lucide-react';
import type {
  AdminOverviewPayload,
  CourierDispatchRecord,
  OrderRecord,
} from '../../types/commerce';
import type { BangladeshDivision, OrderStatus, PaymentMethod, ProductType } from '../../shared/commerce';
import type { AdminTabRoute } from '../../shared/router';
import {
  buildOrderManagementRows,
  buildOrdersCsv,
  computeOrderKpis,
  filterAndSortOrders,
  type OrderDateRangeFilter,
  type OrderKpiBucket,
  type OrderManagementRow,
  type OrderSortField,
  type SortDirection,
} from '../../shared/orderManagement';
import {
  buildInvoiceRecords,
  findActiveDispatchForOrder,
  type InvoiceRecordView,
} from '../../shared/invoiceManagement';
import type { OrderPaymentCategory } from '../../shared/orderIdFormat';
import { api } from '../../lib/api';
import { NewOrderModal } from './NewOrderModal';
import { InvoicePrintModal } from './InvoicePrintModal';
import { AdminOrderDetailView } from './AdminOrderDetailView';

interface AdminOrderManagementViewProps {
  overview: AdminOverviewPayload;
  initialSubView?: 'orders' | 'incomplete' | 'returns' | 'downloads';
  onRefresh: () => Promise<void>;
  onOpenTab?: (tab: AdminTabRoute) => void;
  onCheckPhoneFraud?: (phone: string) => void;
  onNotice: (message: string) => void;
  onError: (message: string) => void;
}

/** Smooth per-digit odometer counter matching the video's rolling KPI numbers. */
function RollingCounter({ value }: { value: number }) {
  const formatted = value.toLocaleString('en-US');
  return (
    <span className="inline-flex items-baseline overflow-hidden tabular-nums font-semibold text-[25px] leading-none tracking-tight text-[#0F172A]">
      {formatted.split('').map((char, idx) => (
        <span key={`${idx}-${formatted.length}`} className="relative inline-block overflow-hidden">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={char}
              initial={{ y: '65%', opacity: 0 }}
              animate={{ y: '0%', opacity: 1 }}
              exit={{ y: '-65%', opacity: 0 }}
              transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
              className="inline-block"
            >
              {char}
            </motion.span>
          </AnimatePresence>
        </span>
      ))}
    </span>
  );
}

const KPI_ICONS: Record<OrderKpiBucket, typeof ShoppingBag> = {
  all: ShoppingBag,
  pending_payment: Clock,
  processing: RefreshCw,
  shipped: Truck,
  delivered: PackageCheck,
  cancelled: XCircle,
  refunded: RotateCcw,
  pending_review: AlertCircle,
};

const STATUS_BADGE_CLASSES: Record<OrderManagementRow['statusDisplay'], { dot: string; wrap: string }> = {
  Delivered: { dot: 'bg-[#10B981]', wrap: 'bg-[#ECFDF5] text-[#059669]' },
  Pending: { dot: 'bg-[#F59E0B]', wrap: 'bg-[#FFFBEB] text-[#D97706]' },
  Processing: { dot: 'bg-[#3B82F6]', wrap: 'bg-[#EFF6FF] text-[#2563EB]' },
  Shipped: { dot: 'bg-[#0EA5E9]', wrap: 'bg-[#F0F9FF] text-[#0284C7]' },
  Cancelled: { dot: 'bg-[#EF4444]', wrap: 'bg-[#FEF2F2] text-[#DC2626]' },
  Refunded: { dot: 'bg-[#F43F5E]', wrap: 'bg-[#FFF1F2] text-[#E11D48]' },
  Review: { dot: 'bg-[#8B5CF6]', wrap: 'bg-[#F5F3FF] text-[#7C3AED]' },
};

export function AdminOrderManagementView({
  overview,
  initialSubView,
  onRefresh,
  onOpenTab,
  onCheckPhoneFraud,
  onNotice,
  onError,
}: AdminOrderManagementViewProps) {
  const [subView, setSubView] = useState<'orders' | 'incomplete' | 'returns' | 'downloads'>(
    initialSubView || 'orders'
  );
  const [busyIncompleteId, setBusyIncompleteId] = useState<string | null>(null);
  const [selectedDetailOrderId, setSelectedDetailOrderId] = useState<string | null>(null);

  useEffect(() => {
    if (initialSubView) {
      setSubView(initialSubView);
    }
  }, [initialSubView]);

  const incompleteCheckouts = overview.incompleteCheckouts || [];
  const activeIncompleteCount = useMemo(
    () =>
      incompleteCheckouts.filter((c) => c.status === 'STARTED' || c.status === 'CONTACTED').length,
    [incompleteCheckouts]
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [activeBucket, setActiveBucket] = useState<OrderKpiBucket>('all');
  const [dateRange, setDateRange] = useState<OrderDateRangeFilter>('all');
  const [productTypeFilter, setProductTypeFilter] = useState<'all' | ProductType>('all');
  const [paymentCategoryFilter, setPaymentCategoryFilter] = useState<'all' | OrderPaymentCategory>('all');
  const [paymentFilter, setPaymentFilter] = useState<'all' | PaymentMethod>('all');
  const [sortField, setSortField] = useState<OrderSortField>('date');
  const [sortDir, setSortDir] = useState<SortDirection>('desc');

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectedCourierId, setSelectedCourierId] = useState<string>(() => {
    const enabled = (overview.couriers || []).find((c) => c.enabled);
    return enabled?.id || overview.couriers?.[0]?.id || 'courier-steadfast';
  });
  const [dispatchingOrderId, setDispatchingOrderId] = useState<string | null>(null);
  const [bulkDispatching, setBulkDispatching] = useState(false);
  const [previewInvoice, setPreviewInvoice] = useState<InvoiceRecordView | null>(null);
  const [inspectedOrder, setInspectedOrder] = useState<{
    id: string;
    top: number;
    left: number;
  } | null>(null);
  const [actionMenu, setActionMenu] = useState<{
    id: string;
    top: number;
    left: number;
  } | null>(null);
  const [moreFilterOpen, setMoreFilterOpen] = useState(false);
  const [showReportsDrawer, setShowReportsDrawer] = useState(false);
  const [newOrderOpen, setNewOrderOpen] = useState(false);
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Full Order Edit & Delete states
  const [editOrder, setEditOrder] = useState<OrderRecord | null>(null);
  const [editForm, setEditForm] = useState<{
    customerName: string;
    phone: string;
    email: string;
    division: string;
    address: string;
    paymentMethod: PaymentMethod;
    paymentStatus: OrderRecord['paymentStatus'];
    paidAmountBdt: number;
    status: OrderStatus;
    note: string;
  }>({
    customerName: '',
    phone: '',
    email: '',
    division: 'Dhaka Metro',
    address: '',
    paymentMethod: 'COD',
    paymentStatus: 'PENDING_COD',
    paidAmountBdt: 0,
    status: 'PENDING',
    note: '',
  });
  const [savingEdit, setSavingEdit] = useState(false);
  const [deleteOrderTarget, setDeleteOrderTarget] = useState<OrderRecord | null>(null);
  const [deletingOrder, setDeletingOrder] = useState(false);

  const moreFilterRef = useRef<HTMLDivElement>(null);
  const actionMenuRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!toastMessage) return;
    const t = window.setTimeout(() => setToastMessage(null), 4200);
    return () => window.clearTimeout(t);
  }, [toastMessage]);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (moreFilterRef.current && !moreFilterRef.current.contains(target)) {
        setMoreFilterOpen(false);
      }
      if (actionMenuRef.current && !actionMenuRef.current.contains(target)) {
        setActionMenu(null);
      }
      if (popoverRef.current && !popoverRef.current.contains(target)) {
        setInspectedOrder(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setInspectedOrder(null);
        setActionMenu(null);
        setMoreFilterOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const allRows = useMemo(() => buildOrderManagementRows(overview), [overview]);
  const kpiCards = useMemo(() => computeOrderKpis(allRows), [allRows]);

  const couriers = overview.couriers || [];
  const activeCourierId =
    couriers.find((c) => c.id === selectedCourierId)?.id ||
    couriers.find((c) => c.enabled)?.id ||
    couriers[0]?.id ||
    'courier-steadfast';

  const dispatchByOrderId = useMemo(() => {
    const map = new Map<string, CourierDispatchRecord>();
    const dispatches = overview.courierDispatches || [];
    for (const row of allRows) {
      const found = findActiveDispatchForOrder(dispatches, {
        id: row.id,
        orderNumber: row.orderNumber,
      });
      if (found) map.set(row.id, found);
    }
    return map;
  }, [allRows, overview.courierDispatches]);

  const invoiceByOrderId = useMemo(() => {
    const map = new Map<string, InvoiceRecordView>();
    for (const inv of buildInvoiceRecords(overview)) {
      map.set(inv.orderId, inv);
    }
    return map;
  }, [overview]);

  const isRowDispatchable = (row: OrderManagementRow): boolean =>
    row.cartComposition !== 'DIGITAL_ONLY' &&
    row.rawStatus !== 'CANCELLED' &&
    row.rawStatus !== 'REFUNDED';

  const visibleRows = useMemo(() => {
    const base = filterAndSortOrders(allRows, {
      query: searchQuery,
      bucket: activeBucket,
      dateRange,
      productType: productTypeFilter,
      paymentMethod: paymentFilter,
      sortField,
      sortDir,
    });
    if (paymentCategoryFilter === 'all') return base;
    return base.filter((r) => r.paymentCategory === paymentCategoryFilter);
  }, [
    allRows,
    searchQuery,
    activeBucket,
    dateRange,
    productTypeFilter,
    paymentFilter,
    paymentCategoryFilter,
    sortField,
    sortDir,
  ]);

  const selectedUnbookedRows = useMemo(
    () =>
      visibleRows.filter((r) => {
        if (!selectedIds.has(r.id) || !isRowDispatchable(r)) return false;
        const d = dispatchByOrderId.get(r.id);
        return !d || d.status.trim().toLowerCase() === 'cancelled';
      }),
    [visibleRows, selectedIds, dispatchByOrderId]
  );

  const allVisibleSelected =
    visibleRows.length > 0 && visibleRows.every((r) => selectedIds.has(r.id));

  const toggleSort = (field: OrderSortField) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('desc');
    }
  };

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(visibleRows.map((r) => r.id)));
    }
  };

  const toggleRowSelection = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleExportCsv = () => {
    const targetRows =
      selectedIds.size > 0
        ? visibleRows.filter((r) => selectedIds.has(r.id))
        : visibleRows;
    const csv = buildOrdersCsv(targetRows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `baharimart-orders-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setToastMessage(`Exported ${targetRows.length} order${targetRows.length === 1 ? '' : 's'} to CSV`);
  };

  const handleUpdateOrderStatus = async (row: OrderManagementRow, nextStatus: OrderStatus) => {
    setUpdatingOrderId(row.id);
    setActionMenu(null);
    try {
      await api.updateAdminOrderStatus(row.id, nextStatus);
      await onRefresh();
      setToastMessage(`Order ${row.orderNumber} updated to ${nextStatus}`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update order status');
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const handleSendToCourier = async (row: OrderManagementRow, force = false) => {
    setDispatchingOrderId(row.id);
    setActionMenu(null);
    try {
      const res = await api.dispatchOrderToCourier(activeCourierId, {
        orderId: row.id,
        force,
      });
      await onRefresh();
      setToastMessage(
        `Order ${row.orderNumber} booked with ${res.dispatch.courierName} (#${res.dispatch.consignmentId})`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to send order to courier');
    } finally {
      setDispatchingOrderId(null);
    }
  };

  const handleBulkSendToCourier = async () => {
    if (selectedUnbookedRows.length === 0) return;
    setBulkDispatching(true);
    let bookedCount = 0;
    try {
      for (const row of selectedUnbookedRows) {
        await api.dispatchOrderToCourier(activeCourierId, { orderId: row.id });
        bookedCount += 1;
      }
      setSelectedIds(new Set());
      await onRefresh();
      const courierName = couriers.find((c) => c.id === activeCourierId)?.name || 'Courier';
      setToastMessage(
        `Booked ${bookedCount} order${bookedCount === 1 ? '' : 's'} with ${courierName}`
      );
    } catch (err) {
      if (bookedCount > 0) await onRefresh();
      onError(err instanceof Error ? err.message : 'Bulk courier dispatch failed');
    } finally {
      setBulkDispatching(false);
    }
  };

  const openEditOrderModal = (row: OrderManagementRow) => {
    const raw = overview.orders.find((o) => o.id === row.id);
    if (!raw) return;
    setActionMenu(null);
    setEditOrder(raw);
    setEditForm({
      customerName: raw.customerName,
      phone: raw.phone,
      email: raw.email || '',
      division: raw.division || 'Dhaka Metro',
      address: raw.address || '',
      paymentMethod: raw.paymentMethod,
      paymentStatus: raw.paymentStatus,
      paidAmountBdt: row.paidAmountBdt,
      status: row.rawStatus,
      note: '',
    });
  };

  const handleSaveOrderEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editOrder) return;
    setSavingEdit(true);
    try {
      await api.updateAdminOrder(editOrder.id, editForm);
      const ordNo = editOrder.orderNumber;
      setEditOrder(null);
      await onRefresh();
      setToastMessage(`Order ${ordNo} updated successfully`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to update order');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDeleteOrder = async () => {
    if (!deleteOrderTarget) return;
    setDeletingOrder(true);
    try {
      const ordNo = deleteOrderTarget.orderNumber;
      const deletedId = deleteOrderTarget.id;
      await api.deleteAdminOrder(deletedId);
      setDeleteOrderTarget(null);
      if (selectedDetailOrderId === deletedId) {
        setSelectedDetailOrderId(null);
      }
      await onRefresh();
      setToastMessage(`Order ${ordNo} deleted and stock restored`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to delete order');
    } finally {
      setDeletingOrder(false);
    }
  };

  const openActionMenu = (rowId: string, anchorEl: HTMLElement) => {
    setInspectedOrder(null);
    setActionMenu((cur) => {
      if (cur?.id === rowId) return null;
      const rect = anchorEl.getBoundingClientRect();
      const menuWidth = 200;
      const menuHeight = 326;
      const left = Math.max(12, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 12));
      const fitsBelow = rect.bottom + 6 + menuHeight <= window.innerHeight - 12;
      const top = fitsBelow ? rect.bottom + 6 : Math.max(12, rect.top - menuHeight - 6);
      return { id: rowId, top, left };
    });
  };

  const inspectedRow = useMemo(
    () => (inspectedOrder ? allRows.find((r) => r.id === inspectedOrder.id) ?? null : null),
    [allRows, inspectedOrder]
  );

  const actionMenuRow = useMemo(
    () => (actionMenu ? allRows.find((r) => r.id === actionMenu.id) ?? null : null),
    [allRows, actionMenu]
  );

  const handleOrderCreated = async (order: OrderRecord) => {
    await onRefresh();
    setActiveBucket('all');
    setSearchQuery('');
    setToastMessage(`Order ${order.orderNumber} placed successfully`);
  };

  const activeExtraFiltersCount =
    (productTypeFilter !== 'all' ? 1 : 0) +
    (paymentFilter !== 'all' ? 1 : 0) +
    (paymentCategoryFilter !== 'all' ? 1 : 0);

  const detailOrder = useMemo(
    () => (selectedDetailOrderId ? overview.orders.find((o) => o.id === selectedDetailOrderId) ?? null : null),
    [overview.orders, selectedDetailOrderId]
  );

  const detailRow = useMemo(
    () => (selectedDetailOrderId ? allRows.find((r) => r.id === selectedDetailOrderId) ?? null : null),
    [allRows, selectedDetailOrderId]
  );

  const detailIndex = useMemo(
    () => (selectedDetailOrderId ? visibleRows.findIndex((r) => r.id === selectedDetailOrderId) : -1),
    [visibleRows, selectedDetailOrderId]
  );

  return (
    <div className="max-w-[1480px] mx-auto space-y-5 relative">
      {/* Sleek Dark Floating Top-Center Toast (matching video 00:17–00:18) */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="fixed top-4 left-1/2 -translate-x-1/2 z-50 bg-[#111827] text-white px-4 py-2.5 rounded-xl shadow-xl border border-white/10 flex items-center gap-2.5 text-[12.5px] font-medium whitespace-nowrap"
          >
            <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0" aria-hidden="true" />
            <span>{toastMessage}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Dedicated Order Detail Page when an order is selected */}
      {detailOrder && detailRow ? (
        <AdminOrderDetailView
          order={detailOrder}
          row={detailRow}
          overview={overview}
          activeCourierId={activeCourierId}
          onSelectCourierId={setSelectedCourierId}
          hasPrev={detailIndex > 0}
          hasNext={detailIndex >= 0 && detailIndex < visibleRows.length - 1}
          onPrev={() => {
            if (detailIndex > 0) setSelectedDetailOrderId(visibleRows[detailIndex - 1].id);
          }}
          onNext={() => {
            if (detailIndex >= 0 && detailIndex < visibleRows.length - 1) {
              setSelectedDetailOrderId(visibleRows[detailIndex + 1].id);
            }
          }}
          onBack={() => setSelectedDetailOrderId(null)}
          onRefresh={onRefresh}
          onOpenInvoice={(inv) => setPreviewInvoice(inv)}
          onOpenEditModal={(r) => openEditOrderModal(r)}
          onRequestDelete={(ord) => setDeleteOrderTarget(ord)}
          onToast={(msg) => setToastMessage(msg)}
          onError={onError}
        />
      ) : (
        <>
      {/* Top Header & Primary Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[22px] sm:text-[24px] font-semibold tracking-tight text-[#0F172A]">
            Order Management
          </h1>
          <p className="text-[13px] text-[#64748B] mt-0.5">
            Monitor orders, payments, and fulfillment in one place.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {selectedUnbookedRows.length > 0 && (
            <button
              type="button"
              disabled={bulkDispatching}
              onClick={() => void handleBulkSendToCourier()}
              className="h-9 px-3.5 bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-[12.5px] font-medium rounded-lg inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              {bulkDispatching ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Truck className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>Send to Courier ({selectedUnbookedRows.length})</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleExportCsv}
            className="h-9 px-3.5 bg-white hover:bg-[#F8FAFC] border border-[#E6EAF2] text-[#334155] text-[12.5px] font-medium rounded-lg inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-[#64748B]" aria-hidden="true" />
            <span>
              Export CSV{selectedIds.size > 0 ? ` (${selectedIds.size})` : ''}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShowReportsDrawer((v) => !v)}
            className={`h-9 px-3.5 border text-[12.5px] font-medium rounded-lg inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              showReportsDrawer
                ? 'bg-[#EEF5FF] border-[#93C5FD] text-[#1D4ED8]'
                : 'bg-white hover:bg-[#F8FAFC] border-[#E6EAF2] text-[#334155]'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{showReportsDrawer ? 'Hide Reports' : 'View Reports'}</span>
          </button>

          <button
            type="button"
            onClick={() => setNewOrderOpen(true)}
            className="h-9 px-4 bg-[#2D49CE] hover:bg-[#1B2B85] text-white text-[12.5px] font-semibold rounded-lg inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shadow-xs"
          >
            <span>New Order</span>
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Unified Commerce Operations Tabs: Orders | Incomplete Checkouts | Returns & Refunds | Digital Downloads */}
      <div
        role="tablist"
        aria-label="Commerce order sections"
        className="inline-flex max-w-full overflow-x-auto items-center gap-1 p-1 bg-[#E6E9F2] rounded-lg"
      >
        {(
          [
            { id: 'orders', label: 'Orders', count: overview.orders.length, alert: false },
            {
              id: 'incomplete',
              label: 'Incomplete Checkouts',
              count: activeIncompleteCount,
              alert: activeIncompleteCount > 0,
            },
            { id: 'returns', label: 'Returns & Refunds', count: overview.returns.length, alert: false },
            {
              id: 'downloads',
              label: 'Digital Deliverables',
              count: overview.orders.filter((o) => o.cartComposition !== 'PHYSICAL_ONLY').length,
              alert: false,
            },
          ] as const
        ).map((t) => {
          const active = subView === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSubView(t.id)}
              className={`h-8 px-3.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
                active ? 'bg-white text-[#02061D] shadow-xs' : 'text-[#444B5E] hover:text-[#02061D]'
              }`}
            >
              <span>{t.label}</span>
              {t.alert ? (
                <span className="min-w-[18px] h-[18px] px-1.5 rounded-full bg-[#F2852A] text-white font-mono-tabular text-[10px] font-bold inline-flex items-center justify-center">
                  {t.count}
                </span>
              ) : (
                <span className="font-mono-tabular text-[11px] opacity-75">({t.count})</span>
              )}
            </button>
          );
        })}
      </div>

      {subView === 'incomplete' && (
        <section className="bg-white border border-[#E3E6EE] rounded-xl shadow-[0_1px_2px_rgba(2,6,29,0.03)] overflow-x-auto">
          <div className="px-5 py-3.5 border-b border-[#E3E6EE] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#02061D]">
                Incomplete Checkouts Recovery Desk
              </h2>
              <p className="text-xs text-[#636B7D]">
                Live checkout sessions captured automatically when shoppers enter their phone number
                — call or WhatsApp to recover abandoned orders.
              </p>
            </div>
            <span className="text-xs font-mono-tabular text-[#636B7D]">
              {activeIncompleteCount} active · {incompleteCheckouts.length} total
            </span>
          </div>

          <table className="w-full text-left text-xs min-w-[780px]">
            <thead className="bg-[#F5F6FA] border-b border-[#E3E6EE] text-[#636B7D]">
              <tr>
                <th className="py-3 px-5 font-medium">Customer &amp; Phone</th>
                <th className="py-3 px-4 font-medium">Location</th>
                <th className="py-3 px-4 font-medium">Cart Items</th>
                <th className="py-3 px-4 font-medium text-right">Subtotal</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-5 font-medium text-right">Recovery Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F3F8]">
              {incompleteCheckouts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 px-5 text-center text-[#636B7D]">
                    No incomplete checkouts captured yet. When a shopper enters their phone number on
                    the checkout page, it appears here live.
                  </td>
                </tr>
              ) : (
                incompleteCheckouts.map((entry) => {
                  const waDigits = `88${entry.phone.replace(/^(\+?88)/, '')}`;
                  const isBusy = busyIncompleteId === entry.id;
                  const statusClass =
                    entry.status === 'CONVERTED'
                      ? 'bg-[#E9F9F1] text-[#0B7A52]'
                      : entry.status === 'CONTACTED'
                        ? 'bg-[#E7ECFE] text-[#2D49CE]'
                        : entry.status === 'DISMISSED'
                          ? 'bg-[#F1F3F8] text-[#636B7D]'
                          : 'bg-[#FFF4EB] text-[#9A4A00]';
                  return (
                    <tr key={entry.id} className="hover:bg-[#FAFBFD]">
                      <td className="py-3 px-5">
                        <p className="font-semibold text-[#02061D]">
                          {entry.customerName || 'Guest Shopper'}
                        </p>
                        <div className="mt-1 flex items-center gap-1.5">
                          <span className="font-mono-tabular text-[#444B5E]">{entry.phone}</span>
                          <a
                            href={`tel:${entry.phone}`}
                            title="Call customer"
                            className="p-1 rounded bg-[#EEF1FF] text-[#1F3C8C] hover:bg-[#DDE4FF]"
                          >
                            <Phone className="w-3 h-3" aria-hidden="true" />
                          </a>
                          <a
                            href={`https://wa.me/${waDigits}?text=${encodeURIComponent(
                              `Assalamu Alaikum ${entry.customerName || ''}, we saw your items waiting at BahariMart. Would you like us to confirm your order?`
                            )}`}
                            target="_blank"
                            rel="noreferrer"
                            title="WhatsApp customer"
                            className="p-1 rounded bg-[#E9F9F1] text-[#0B7A52] hover:bg-[#D1F3E2]"
                          >
                            <MessageCircle className="w-3 h-3" aria-hidden="true" />
                          </a>
                          {onCheckPhoneFraud && (
                            <button
                              type="button"
                              onClick={() => onCheckPhoneFraud(entry.phone)}
                              title="Run Fraud Check"
                              className="p-1 rounded bg-[#FFF4EB] text-[#9A4A00] hover:bg-[#FFE5CE] cursor-pointer"
                            >
                              <ShieldAlert className="w-3 h-3" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-[#444B5E] max-w-[180px]">
                        <p className="truncate">
                          {[entry.thana, entry.district, entry.division].filter(Boolean).join(', ') ||
                            '—'}
                        </p>
                        {entry.address && (
                          <p className="text-[11px] text-[#636B7D] truncate">{entry.address}</p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-[#444B5E] max-w-[230px]">
                        {entry.items.slice(0, 2).map((item, idx) => (
                          <p key={idx} className="truncate">
                            {item.quantity}x {item.titleEn}
                          </p>
                        ))}
                        {entry.items.length > 2 && (
                          <p className="text-[11px] text-[#636B7D]">
                            +{entry.items.length - 2} more item(s)
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-[#02061D] whitespace-nowrap">
                        ৳{entry.subtotalBdt.toLocaleString('en-US')}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold ${statusClass}`}
                        >
                          {entry.status}
                        </span>
                        {entry.convertedOrderNumber && (
                          <span className="block font-mono-tabular text-[10.5px] text-[#0B7A52] mt-0.5">
                            {entry.convertedOrderNumber}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-5 text-right whitespace-nowrap space-x-1.5">
                        {entry.status === 'STARTED' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={async () => {
                              setBusyIncompleteId(entry.id);
                              try {
                                await api.updateIncompleteCheckout(entry.id, {
                                  status: 'CONTACTED',
                                });
                                onNotice(`Marked ${entry.phone} as Contacted.`);
                                await onRefresh();
                              } catch (err) {
                                onError(
                                  err instanceof Error
                                    ? err.message
                                    : 'Unable to update checkout status.'
                                );
                              } finally {
                                setBusyIncompleteId(null);
                              }
                            }}
                            className="px-2.5 py-1.5 rounded-md bg-[#2D49CE] hover:bg-[#1B2B85] text-white font-medium cursor-pointer disabled:opacity-50"
                          >
                            Mark Contacted
                          </button>
                        )}
                        {(entry.status === 'STARTED' || entry.status === 'CONTACTED') && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={async () => {
                              setBusyIncompleteId(entry.id);
                              try {
                                await api.updateIncompleteCheckout(entry.id, {
                                  status: 'DISMISSED',
                                });
                                onNotice(`Dismissed incomplete checkout for ${entry.phone}.`);
                                await onRefresh();
                              } catch (err) {
                                onError(
                                  err instanceof Error ? err.message : 'Unable to dismiss entry.'
                                );
                              } finally {
                                setBusyIncompleteId(null);
                              }
                            }}
                            className="px-2.5 py-1.5 rounded-md border border-[#E3E6EE] bg-white hover:bg-[#F5F6FA] text-[#444B5E] font-medium cursor-pointer disabled:opacity-50"
                          >
                            Dismiss
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={async () => {
                            setBusyIncompleteId(entry.id);
                            try {
                              await api.deleteIncompleteCheckout(entry.id);
                              onNotice(`Deleted incomplete checkout record.`);
                              await onRefresh();
                            } catch (err) {
                              onError(
                                err instanceof Error ? err.message : 'Unable to delete entry.'
                              );
                            } finally {
                              setBusyIncompleteId(null);
                            }
                          }}
                          aria-label={`Delete incomplete checkout for ${entry.phone}`}
                          className="p-1.5 rounded-md border border-[#E3E6EE] bg-white hover:bg-[#FDECEC] text-[#636B7D] hover:text-[#C42B31] cursor-pointer disabled:opacity-50 align-middle"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </section>
      )}

      {subView === 'returns' && (
        <section className="bg-white border border-[#E6EAF2] rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.025)] overflow-x-auto">
          <div className="px-5 py-3.5 border-b border-[#E6EAF2] flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A]">Returns &amp; Refunds Queue</h2>
              <p className="text-xs text-[#64748B]">
                Approve or reject customer return requests and reconcile order refunds.
              </p>
            </div>
            <span className="text-xs font-mono-tabular text-[#64748B]">
              {overview.returns.length} request{overview.returns.length === 1 ? '' : 's'}
            </span>
          </div>
          <table className="w-full text-left text-xs min-w-[660px]">
            <thead className="bg-[#FAFBFD] border-b border-[#E6EAF2] text-[#64748B]">
              <tr>
                <th className="py-3 px-5 font-medium">Order</th>
                <th className="py-3 px-4 font-medium">Reason</th>
                <th className="py-3 px-4 font-medium text-right">Refund Amount</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-5 font-medium text-right">Decision</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {overview.returns.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 px-5 text-center text-[#64748B]">
                    No customer return or refund requests have been submitted yet.
                  </td>
                </tr>
              ) : (
                overview.returns.map((ret) => (
                  <tr key={ret.id} className="hover:bg-[#FAFBFD]">
                    <td className="py-3 px-5 font-mono-tabular font-semibold text-[#0F172A]">
                      {ret.orderNumber}
                    </td>
                    <td className="py-3 px-4 text-[#475569]">{ret.reason}</td>
                    <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-[#0F172A]">
                      ৳{ret.refundAmountBdt.toLocaleString('en-US')}
                    </td>
                    <td className="py-3 px-4 font-semibold text-[#2563EB]">{ret.status}</td>
                    <td className="py-3 px-5 text-right space-x-1.5 whitespace-nowrap">
                      {ret.status === 'PENDING' ? (
                        <>
                          <button
                            type="button"
                            onClick={async () => {
                              await api.resolveReturnRequest(ret.id, 'APPROVED');
                              setToastMessage('Return approved and refund ledger updated.');
                              await onRefresh();
                            }}
                            className="px-2.5 py-1.5 bg-[#111827] hover:bg-[#1F2937] text-white font-medium rounded-md cursor-pointer"
                          >
                            Approve Refund
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await api.resolveReturnRequest(ret.id, 'REJECTED');
                              setToastMessage('Return rejected.');
                              await onRefresh();
                            }}
                            className="px-2.5 py-1.5 bg-white hover:bg-[#F8FAFC] border border-[#E6EAF2] text-[#334155] font-medium rounded-md cursor-pointer"
                          >
                            Reject
                          </button>
                        </>
                      ) : (
                        <span className="text-[#94A3B8]">Resolved</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </section>
      )}

      {subView === 'downloads' && (
        <section className="bg-white border border-[#E6EAF2] rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.025)] overflow-x-auto">
          <div className="px-5 py-3.5 border-b border-[#E6EAF2] flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-[#0F172A]">Digital Deliverables &amp; Tokens</h2>
              <p className="text-xs text-[#64748B]">
                Orders containing digital files/e-books and issued license keys.
              </p>
            </div>
            {onOpenTab && (
              <button
                type="button"
                onClick={() => onOpenTab('integrations')}
                className="text-xs font-medium text-[#2563EB] hover:underline cursor-pointer"
              >
                Manage License Keys
              </button>
            )}
          </div>
          <table className="w-full text-left text-xs min-w-[660px]">
            <thead className="bg-[#FAFBFD] border-b border-[#E6EAF2] text-[#64748B]">
              <tr>
                <th className="py-3 px-5 font-medium">Order</th>
                <th className="py-3 px-4 font-medium">Customer</th>
                <th className="py-3 px-4 font-medium">Composition</th>
                <th className="py-3 px-4 font-medium">Payment</th>
                <th className="py-3 px-5 font-medium text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {overview.orders
                .filter((o) => o.cartComposition !== 'PHYSICAL_ONLY')
                .map((ord) => (
                  <tr key={ord.id} className="hover:bg-[#FAFBFD]">
                    <td className="py-3 px-5 font-mono-tabular font-semibold text-[#2563EB]">
                      {ord.orderNumber}
                    </td>
                    <td className="py-3 px-4 text-[#0F172A]">
                      {ord.customerName}
                      <span className="block font-mono-tabular text-[11px] text-[#64748B]">
                        {ord.email || ord.phone}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-[#475569]">{ord.cartComposition}</td>
                    <td className="py-3 px-4 font-mono-tabular text-[#059669]">
                      {ord.paymentStatus}
                    </td>
                    <td className="py-3 px-5 text-right font-mono-tabular font-semibold text-[#0F172A]">
                      ৳{ord.totalPayableBdt.toLocaleString('en-US')}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </section>
      )}

      {subView === 'orders' && (
        <>

      {/* 8-Card Live Metric Grid (2 rows x 4 cols on desktop) */}
      <section
        aria-label="Order fulfillment status metrics"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5"
      >
        {kpiCards.map((card) => {
          const Icon = KPI_ICONS[card.id];
          const isActive = activeBucket === card.id;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() =>
                setActiveBucket((cur) => (cur === card.id && card.id !== 'all' ? 'all' : card.id))
              }
              aria-pressed={isActive}
              className={`text-left bg-white rounded-xl p-4 border transition-colors cursor-pointer flex flex-col justify-between gap-4 shadow-[0_1px_2px_rgba(15,23,42,0.025)] ${
                isActive && card.id !== 'all'
                  ? 'border-[#2563EB] ring-1 ring-[#DBEAFE]'
                  : 'border-[#E6EAF2] hover:border-[#CBD5E1]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-[12.5px] font-medium text-[#475569]">
                  <Icon className="w-4 h-4 text-[#64748B]" aria-hidden="true" />
                  <span>{card.label}</span>
                </span>
                <ArrowUpRight className="w-4 h-4 text-[#94A3B8] shrink-0" aria-hidden="true" />
              </div>

              <div className="flex items-end justify-between gap-2">
                <RollingCounter value={card.count} />
                <span
                  className={`text-[11.5px] font-medium font-mono-tabular whitespace-nowrap ${
                    card.count === 0
                      ? 'text-[#94A3B8]'
                      : card.isPositive
                        ? 'text-[#059669]'
                        : 'text-[#DC2626]'
                  }`}
                >
                  {card.deltaPct}%{card.id === 'all' ? ' live' : ' share'}
                </span>
              </div>
            </button>
          );
        })}
      </section>

      {/* All Orders Table Container */}
      <section className="bg-white border border-[#E6EAF2] rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.025)]">
        {/* Table Toolbar */}
        <div className="p-4 sm:px-5 border-b border-[#E6EAF2] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h2 className="text-[15px] font-semibold text-[#0F172A]">All Orders</h2>
            {activeBucket !== 'all' && (
              <button
                type="button"
                onClick={() => setActiveBucket('all')}
                className="text-[11px] font-medium text-[#2563EB] hover:underline cursor-pointer"
              >
                Clear filter
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Search input */}
            <div className="relative flex-1 sm:flex-initial min-w-[200px]">
              <Search
                className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-2.5 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by name, Order Id..."
                aria-label="Search orders by product, customer, or Order ID"
                className="w-full sm:w-56 h-8.5 pl-8 pr-3 bg-[#F8FAFC] focus:bg-white border border-[#E6EAF2] focus:border-[#94A3B8] rounded-lg text-[12px] text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none transition-colors"
              />
            </div>

            {/* Date Range Select */}
            <div className="relative inline-flex items-center">
              <Calendar
                className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 pointer-events-none"
                aria-hidden="true"
              />
              <select
                aria-label="Filter by date range"
                value={dateRange}
                onChange={(e) => setDateRange(e.target.value as OrderDateRangeFilter)}
                className="h-8.5 pl-8 pr-6 bg-white border border-[#E6EAF2] hover:border-[#CBD5E1] rounded-lg text-[12px] font-medium text-[#334155] focus:outline-none cursor-pointer"
              >
                <option value="all">All Dates</option>
                <option value="today">Last 24 Hours</option>
                <option value="7d">Last 7 Days</option>
                <option value="30d">Last 30 Days</option>
              </select>
            </div>

            {/* Status Filter Select */}
            <select
              aria-label="Filter by order status"
              value={activeBucket}
              onChange={(e) => setActiveBucket(e.target.value as OrderKpiBucket)}
              className="h-8.5 px-3 bg-white border border-[#E6EAF2] hover:border-[#CBD5E1] rounded-lg text-[12px] font-medium text-[#334155] focus:outline-none cursor-pointer"
            >
              <option value="all">All Status</option>
              <option value="pending_payment">Pending Payment</option>
              <option value="processing">Processing</option>
              <option value="shipped">Shipped</option>
              <option value="delivered">Delivered</option>
              <option value="cancelled">Order Cancel</option>
              <option value="refunded">Refunds</option>
              <option value="pending_review">Pending Review</option>
            </select>

            {/* Target Courier Select for One-Click Send to Courier */}
            {couriers.length > 0 && (
              <select
                aria-label="Select courier for Send to Courier"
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

            {/* More Filter Popover */}
            <div ref={moreFilterRef} className="relative">
              <button
                type="button"
                onClick={() => setMoreFilterOpen((v) => !v)}
                aria-expanded={moreFilterOpen}
                className={`h-8.5 px-3 border rounded-lg text-[12px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  activeExtraFiltersCount > 0 || moreFilterOpen
                    ? 'bg-[#EEF5FF] border-[#93C5FD] text-[#1D4ED8]'
                    : 'bg-white hover:bg-[#F8FAFC] border-[#E6EAF2] text-[#334155]'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  More Filter{activeExtraFiltersCount > 0 ? ` (${activeExtraFiltersCount})` : ''}
                </span>
              </button>

              {moreFilterOpen && (
                <div className="absolute right-0 mt-1.5 w-64 bg-white border border-[#E6EAF2] rounded-xl shadow-xl p-4 z-30 space-y-3">
                  <div>
                    <label
                      htmlFor="filter-product-system"
                      className="block text-[11px] font-semibold text-[#475569] mb-1"
                    >
                      Product System
                    </label>
                    <select
                      id="filter-product-system"
                      value={productTypeFilter}
                      onChange={(e) => setProductTypeFilter(e.target.value as 'all' | ProductType)}
                      className="w-full h-8.5 px-2.5 bg-[#F8FAFC] border border-[#E6EAF2] rounded-lg text-xs text-[#0F172A]"
                    >
                      <option value="all">All Systems</option>
                      <option value="book">Books & E-Books</option>
                      <option value="digital">Digital Products</option>
                      <option value="physical">Physical Goods</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="filter-payment-category"
                      className="block text-[11px] font-semibold text-[#475569] mb-1"
                    >
                      Payment Type
                    </label>
                    <select
                      id="filter-payment-category"
                      value={paymentCategoryFilter}
                      onChange={(e) =>
                        setPaymentCategoryFilter(e.target.value as 'all' | OrderPaymentCategory)
                      }
                      className="w-full h-8.5 px-2.5 bg-[#F8FAFC] border border-[#E6EAF2] rounded-lg text-xs text-[#0F172A]"
                    >
                      <option value="all">All Payment Types</option>
                      <option value="COD">COD</option>
                      <option value="Digital Pay">Digital Pay</option>
                      <option value="Partial Pay">Partial Pay</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="filter-payment-method"
                      className="block text-[11px] font-semibold text-[#475569] mb-1"
                    >
                      Payment Channel
                    </label>
                    <select
                      id="filter-payment-method"
                      value={paymentFilter}
                      onChange={(e) => setPaymentFilter(e.target.value as 'all' | PaymentMethod)}
                      className="w-full h-8.5 px-2.5 bg-[#F8FAFC] border border-[#E6EAF2] rounded-lg text-xs text-[#0F172A]"
                    >
                      <option value="all">All Channels</option>
                      <option value="COD">Cash on Delivery</option>
                      <option value="BKASH">bKash</option>
                      <option value="NAGAD">Nagad</option>
                      <option value="SSLCOMMERZ">Card / SSLCommerz</option>
                    </select>
                  </div>
                  {activeExtraFiltersCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setProductTypeFilter('all');
                        setPaymentCategoryFilter('all');
                        setPaymentFilter('all');
                      }}
                      className="w-full py-1.5 text-xs font-medium text-[#2563EB] hover:bg-[#EEF5FF] rounded-lg cursor-pointer"
                    >
                      Reset Extra Filters
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Mobile Responsive Order Cards (< md, zero horizontal scroll) */}
        <div className="md:hidden divide-y divide-[#F1F5F9]">
          {visibleRows.length === 0 ? (
            <div className="py-12 px-5 text-center text-[#64748B]">
              <p className="text-sm font-medium text-[#334155]">No matching orders found</p>
              <p className="text-xs mt-1">Try clearing filters or create a new order.</p>
            </div>
          ) : (
            visibleRows.map((row) => {
              const statusTone = STATUS_BADGE_CLASSES[row.statusDisplay];
              const activeDispatch = dispatchByOrderId.get(row.id);
              const hasLiveBooking =
                Boolean(activeDispatch) &&
                activeDispatch!.status.trim().toLowerCase() !== 'cancelled';
              const canBookCourier = isRowDispatchable(row) && !hasLiveBooking;
              const isBooking = dispatchingOrderId === row.id;

              return (
                <div key={row.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => setSelectedDetailOrderId(row.id)}
                        className="font-mono-tabular text-xs font-semibold text-[#4F46E5] hover:underline cursor-pointer"
                      >
                        {row.orderNumber}
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedDetailOrderId(row.id)}
                        className="block text-left text-sm font-semibold text-[#0F172A] hover:text-[#4F46E5] mt-0.5 cursor-pointer"
                      >
                        {row.customerName}
                      </button>
                      <p className="text-[11px] font-mono-tabular text-[#64748B]">
                        ID: {row.customerIdCode} · {row.formattedDate}
                      </p>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-medium shrink-0 ${statusTone.wrap}`}
                    >
                      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${statusTone.dot}`} />
                      <span>{row.statusDisplay}</span>
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs bg-[#FAFBFD] border border-[#F1F5F9] rounded-lg p-2.5">
                    <div>
                      <span className="text-[10.5px] text-[#64748B] block">Total Bill</span>
                      <span className="font-mono-tabular font-semibold text-[#0F172A]">
                        ৳{row.totalPayableBdt.toLocaleString('en-US')}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10.5px] text-[#64748B] block">Payment</span>
                      <span className="font-medium text-[#0F172A]">
                        {row.paymentCategory}
                      </span>
                      <span className="text-[10.5px] text-[#64748B] ml-1">({row.paymentMethod})</span>
                    </div>
                    <div>
                      <span className="text-[10.5px] text-[#64748B] block">Product Type</span>
                      <span className="text-[#334155]">
                        {row.productTypeLabel} ({row.totalQty})
                      </span>
                    </div>
                    <div>
                      <span className="text-[10.5px] text-[#64748B] block">Shipped Via</span>
                      <span className="text-[#334155] font-mono-tabular truncate block">
                        {hasLiveBooking && activeDispatch
                          ? `${activeDispatch.courierName} #${activeDispatch.consignmentId}`
                          : row.cartComposition === 'DIGITAL_ONLY'
                            ? 'Instant Digital'
                            : 'Not Dispatched'}
                      </span>
                    </div>
                  </div>

                  <p className="text-[11.5px] text-[#475569] line-clamp-2">{row.shippingAddress}</p>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSelectedDetailOrderId(row.id)}
                        className="h-9 px-3 rounded-lg border border-[#E3E6EE] bg-white text-xs font-medium text-[#02061D] cursor-pointer"
                      >
                        Details
                      </button>
                      {row.phone && (
                        <>
                          <a
                            href={`tel:${row.phone}`}
                            aria-label={`Call ${row.customerName}`}
                            className="h-9 w-9 rounded-lg border border-[#E3E6EE] bg-white text-[#1F3C8C] flex items-center justify-center"
                          >
                            <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                          </a>
                          <a
                            href={`https://wa.me/88${row.phone.replace(/^(\+?88)/, '')}`}
                            target="_blank"
                            rel="noreferrer"
                            aria-label={`WhatsApp ${row.customerName}`}
                            className="h-9 w-9 rounded-lg border border-[#BDEFD6] bg-[#E9F9F1] text-[#0B7A52] flex items-center justify-center"
                          >
                            <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          </a>
                          {onCheckPhoneFraud && (
                            <button
                              type="button"
                              onClick={() => onCheckPhoneFraud(row.phone)}
                              aria-label={`Fraud check ${row.phone}`}
                              className="h-9 w-9 rounded-lg border border-[#FDD6B5] bg-[#FFF4EB] text-[#9A4A00] flex items-center justify-center cursor-pointer"
                            >
                              <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {canBookCourier && (
                        <button
                          type="button"
                          disabled={isBooking}
                          onClick={() => void handleSendToCourier(row)}
                          className="h-9 px-3 rounded-lg bg-[#E7ECFE] border border-[#C9D3FC] text-[#2D49CE] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <Truck className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{isBooking ? 'Booking...' : 'Courier'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => openActionMenu(row.id, e.currentTarget)}
                        aria-label={`Actions for order ${row.orderNumber}`}
                        className="h-9 w-9 rounded-lg border border-[#E3E6EE] bg-white text-[#636B7D] flex items-center justify-center cursor-pointer"
                      >
                        <MoreVertical className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Orders Table — Exact 10 Columns */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-[12px] min-w-[960px]">
            <thead className="bg-[#FAFBFD] border-b border-[#E6EAF2] text-[#64748B] text-[11.5px]">
              <tr>
                <th className="py-3 pl-3.5 pr-1.5 w-8">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={toggleSelectAll}
                    aria-label="Select all visible orders"
                    className="h-3.5 w-3.5 rounded border-[#CBD5E1] accent-[#111827] cursor-pointer"
                  />
                </th>
                <th className="py-3 px-2 font-medium whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort('orderNumber')}
                    className="inline-flex items-center gap-1 hover:text-[#0F172A] cursor-pointer"
                  >
                    <span>Order ID</span>
                    <ArrowUpDown className="w-3 h-3 opacity-60" aria-hidden="true" />
                  </button>
                </th>
                <th className="py-3 px-2 font-medium whitespace-nowrap">Customer Name</th>
                <th className="py-3 px-2 font-medium whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort('date')}
                    className="inline-flex items-center gap-1 hover:text-[#0F172A] cursor-pointer"
                  >
                    <span>Order Date</span>
                    <ArrowUpDown className="w-3 h-3 opacity-60" aria-hidden="true" />
                  </button>
                </th>
                <th className="py-3 px-2 font-medium whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort('price')}
                    className="inline-flex items-center gap-1 hover:text-[#0F172A] cursor-pointer"
                  >
                    <span>Total Bill</span>
                    <ArrowUpDown className="w-3 h-3 opacity-60" aria-hidden="true" />
                  </button>
                </th>
                <th className="py-3 px-2 font-medium whitespace-nowrap">Product Type</th>
                <th className="py-3 px-2 font-medium whitespace-nowrap">Payment Method</th>
                <th className="py-3 px-2 font-medium">Shipping Address</th>
                <th className="py-3 px-2 font-medium leading-tight">
                  Shipped Via
                  <span className="block text-[10px] font-normal text-[#94A3B8]">(ConsignmentID)</span>
                </th>
                <th className="py-3 px-2 font-medium whitespace-nowrap">Status</th>
                <th className="py-3 pl-2 pr-3.5 font-medium text-right whitespace-nowrap">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {visibleRows.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-12 px-5 text-center text-[#64748B]">
                    <p className="text-sm font-medium text-[#334155]">No matching orders found</p>
                    <p className="text-xs mt-1">
                      Try clearing your filters or create a new order directly.
                    </p>
                  </td>
                </tr>
              ) : (
                visibleRows.map((row) => {
                  const isChecked = selectedIds.has(row.id);
                  const isMenuOpen = actionMenu?.id === row.id;
                  const statusTone = STATUS_BADGE_CLASSES[row.statusDisplay];
                  const activeDispatch = dispatchByOrderId.get(row.id);
                  const hasLiveBooking =
                    Boolean(activeDispatch) &&
                    activeDispatch!.status.trim().toLowerCase() !== 'cancelled';
                  const canBookCourier = isRowDispatchable(row) && !hasLiveBooking;
                  const isBooking = dispatchingOrderId === row.id;

                  return (
                    <tr
                      key={row.id}
                      className={`transition-colors ${
                        isChecked ? 'bg-[#F8FAFC]' : 'hover:bg-[#FAFBFD]'
                      }`}
                    >
                      <td className="py-3 pl-3.5 pr-1.5">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleRowSelection(row.id)}
                          aria-label={`Select order ${row.orderNumber}`}
                          className="h-3.5 w-3.5 rounded border-[#CBD5E1] accent-[#111827] cursor-pointer"
                        />
                      </td>

                      {/* 1. Order ID */}
                      <td className="py-3 px-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setSelectedDetailOrderId(row.id)}
                          className="font-mono-tabular text-[11.5px] font-semibold text-[#0F172A] hover:text-[#4F46E5] hover:underline cursor-pointer"
                        >
                          {row.orderNumber}
                        </button>
                      </td>

                      {/* 2. Customer Name + HelloSquare One-Click Call / WhatsApp / Fraud Check */}
                      <td className="py-3 px-2 max-w-[165px]">
                        <button
                          type="button"
                          onClick={() => setSelectedDetailOrderId(row.id)}
                          className="text-left group cursor-pointer max-w-full"
                        >
                          <span className="block font-semibold text-[#02061D] group-hover:text-[#2D49CE] group-hover:underline truncate">
                            {row.customerName}
                          </span>
                          <span className="block text-[10.5px] font-mono-tabular text-[#636B7D]">
                            {row.phone || row.customerIdCode}
                          </span>
                        </button>
                        {row.phone && (
                          <div className="mt-1 flex items-center gap-1">
                            <a
                              href={`tel:${row.phone}`}
                              title={`Call ${row.phone}`}
                              className="p-1 rounded bg-[#F5F6FA] hover:bg-[#E7ECFE] text-[#1F3C8C]"
                            >
                              <Phone className="w-3 h-3" aria-hidden="true" />
                            </a>
                            <a
                              href={`https://wa.me/88${row.phone.replace(/^(\+?88)/, '')}`}
                              target="_blank"
                              rel="noreferrer"
                              title={`WhatsApp ${row.phone}`}
                              className="p-1 rounded bg-[#E9F9F1] hover:bg-[#D2F4E3] text-[#0B7A52]"
                            >
                              <MessageCircle className="w-3 h-3" aria-hidden="true" />
                            </a>
                            {onCheckPhoneFraud && (
                              <button
                                type="button"
                                onClick={() => onCheckPhoneFraud(row.phone)}
                                title={`Check fraud risk for ${row.phone}`}
                                className="p-1 rounded bg-[#FFF4EB] hover:bg-[#FFE5CE] text-[#9A4A00] cursor-pointer"
                              >
                                <ShieldAlert className="w-3 h-3" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        )}
                      </td>

                      {/* 3. Order Date */}
                      <td className="py-3 px-2 tabular-nums text-[11.5px] text-[#475569] whitespace-nowrap">
                        {row.formattedDate}
                      </td>

                      {/* 4. Total Bill */}
                      <td className="py-3 px-2 tabular-nums whitespace-nowrap">
                        <span className="font-semibold text-[#0F172A] block">
                          ৳{row.totalPayableBdt.toLocaleString('en-US')}
                        </span>
                        <span className="text-[10px] text-[#64748B]">
                          {row.totalQty} item{row.totalQty === 1 ? '' : 's'}
                        </span>
                      </td>

                      {/* 5. Product Type */}
                      <td className="py-3 px-2 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 text-[11.5px] text-[#334155] font-medium">
                          {row.productType === 'book' ? (
                            <BookOpen className="w-3.5 h-3.5 text-[#64748B]" aria-hidden="true" />
                          ) : row.productType === 'digital' ? (
                            <FileDown className="w-3.5 h-3.5 text-[#64748B]" aria-hidden="true" />
                          ) : (
                            <Package className="w-3.5 h-3.5 text-[#64748B]" aria-hidden="true" />
                          )}
                          <span>{row.productTypeLabel}</span>
                        </span>
                      </td>

                      {/* 6. Payment Method (COD | Digital Pay | Partial Pay) */}
                      <td className="py-3 px-2 whitespace-nowrap">
                        <span
                          className={`inline-block font-semibold text-[11.5px] ${
                            row.paymentCategory === 'Digital Pay'
                              ? 'text-[#059669]'
                              : row.paymentCategory === 'Partial Pay'
                                ? 'text-[#2563EB]'
                                : 'text-[#B45309]'
                          }`}
                        >
                          {row.paymentCategory}
                        </span>
                        <span className="block text-[10px] font-mono-tabular text-[#64748B]">
                          {row.paymentCategory === 'Partial Pay'
                            ? `Paid ৳${row.paidAmountBdt.toLocaleString('en-US')} · Due ৳${row.dueAmountBdt.toLocaleString('en-US')}`
                            : row.paymentMethod}
                        </span>
                      </td>

                      {/* 7. Shipping Address */}
                      <td className="py-3 px-2 max-w-[155px]">
                        <p
                          className="text-[11.5px] text-[#475569] line-clamp-2 leading-snug"
                          title={row.shippingAddress}
                        >
                          {row.shippingAddress}
                        </p>
                      </td>

                      {/* 8. Shipped Via (ConsignmentID) */}
                      <td className="py-3 px-2 whitespace-nowrap">
                        {hasLiveBooking && activeDispatch ? (
                          <button
                            type="button"
                            onClick={() => onOpenTab?.('couriers')}
                            className="text-left group cursor-pointer"
                            title="Open Courier Dashboard"
                          >
                            <span className="block text-[11px] font-medium text-[#059669] group-hover:underline">
                              {activeDispatch.courierName}
                            </span>
                            <span className="block text-[10.5px] font-mono-tabular text-[#475569]">
                              #{activeDispatch.consignmentId}
                            </span>
                          </button>
                        ) : canBookCourier ? (
                          <button
                            type="button"
                            disabled={isBooking}
                            onClick={() => void handleSendToCourier(row)}
                            className="h-7 px-2 bg-white hover:bg-[#EEF5FF] border border-[#CBD5E1] hover:border-[#93C5FD] text-[#1D4ED8] text-[11px] font-medium rounded-md inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
                          >
                            {isBooking ? (
                              <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                            ) : (
                              <Truck className="w-3 h-3" aria-hidden="true" />
                            )}
                            <span>{isBooking ? 'Booking...' : 'Send to Courier'}</span>
                          </button>
                        ) : (
                          <span className="text-[11px] text-[#94A3B8]">
                            {row.cartComposition === 'DIGITAL_ONLY' ? 'Instant Digital' : 'Closed'}
                          </span>
                        )}
                      </td>

                      {/* 9. Status */}
                      <td className="py-3 px-2 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-medium ${statusTone.wrap}`}
                        >
                          <span
                            aria-hidden="true"
                            className={`h-1.5 w-1.5 rounded-full ${statusTone.dot}`}
                          />
                          <span>{row.statusDisplay}</span>
                        </span>
                      </td>

                      {/* 10. Action */}
                      <td className="py-3 pl-2 pr-3.5 text-right">
                        <button
                          type="button"
                          disabled={updatingOrderId === row.id}
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={(e) => openActionMenu(row.id, e.currentTarget)}
                          aria-label={`Actions for order ${row.orderNumber}`}
                          aria-expanded={isMenuOpen}
                          aria-haspopup="menu"
                          className="h-7 w-7 rounded-md border border-[#E6EAF2] bg-white hover:bg-[#F8FAFC] text-[#64748B] hover:text-[#0F172A] inline-flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <MoreVertical className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Expandable Operations Reports (Sub-Orders, Seller Payouts & Returns) */}
      <AnimatePresence>
        {showReportsDrawer && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={{ duration: 0.18 }}
            className="space-y-5"
          >
            <section className="bg-white border border-[#E6EAF2] rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.025)] overflow-x-auto">
              <div className="px-5 py-3.5 border-b border-[#E6EAF2] flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#0F172A]">Vendor Sub-Order Splits</h2>
                <span className="text-xs font-mono-tabular text-[#64748B]">
                  {overview.subOrders.length} splits
                </span>
              </div>
              <table className="w-full text-left text-xs min-w-[660px]">
                <thead className="bg-[#FAFBFD] border-b border-[#E6EAF2] text-[#64748B]">
                  <tr>
                    <th className="py-3 px-5 font-medium">Sub-Order</th>
                    <th className="py-3 px-5 font-medium">Vendor</th>
                    <th className="py-3 px-5 font-medium">Fulfillment</th>
                    <th className="py-3 px-5 font-medium text-right">Net Payout</th>
                    <th className="py-3 px-5 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {overview.subOrders.map((sub) => (
                    <tr key={sub.id} className="hover:bg-[#FAFBFD]">
                      <td className="py-3 px-5 font-mono-tabular font-semibold text-[#2563EB]">
                        {sub.subOrderNumber}
                      </td>
                      <td className="py-3 px-5 text-[#0F172A]">{sub.sellerName}</td>
                      <td className="py-3 px-5 text-[#475569]">
                        {sub.fulfillmentType === 'DIGITAL'
                          ? 'Instant Digital Delivery'
                          : sub.courierName}
                      </td>
                      <td className="py-3 px-5 text-right font-mono-tabular font-semibold text-[#0F172A]">
                        ৳{sub.netSellerPayoutBdt.toLocaleString('en-US')}
                      </td>
                      <td className="py-3 px-5 font-semibold text-[#059669]">{sub.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <section className="bg-white border border-[#E6EAF2] rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.025)] overflow-x-auto">
                <div className="px-5 py-3.5 border-b border-[#E6EAF2]">
                  <h2 className="text-sm font-semibold text-[#0F172A]">Seller Payout Requests</h2>
                </div>
                <table className="w-full text-left text-xs">
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {overview.settlements.length === 0 ? (
                      <tr>
                        <td className="py-8 px-5 text-center text-[#64748B]">
                          No payout requests recorded yet.
                        </td>
                      </tr>
                    ) : (
                      overview.settlements.map((st) => (
                        <tr key={st.id} className="hover:bg-[#FAFBFD]">
                          <td className="py-3 px-5 font-medium text-[#0F172A]">
                            {st.sellerName}
                            <span className="block font-mono-tabular text-[11px] text-[#64748B]">
                              {st.bankOrWalletRef}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-[#0F172A]">
                            ৳{st.amountBdt.toLocaleString('en-US')}
                          </td>
                          <td className="py-3 px-4 font-semibold text-[#059669]">{st.status}</td>
                          <td className="py-3 px-5 text-right">
                            {st.status === 'REQUESTED' && (
                              <button
                                type="button"
                                onClick={async () => {
                                  await api.markSettlementPaid(st.id);
                                  onNotice('Settlement marked as PAID.');
                                  await onRefresh();
                                }}
                                className="px-3 py-1.5 bg-[#111827] hover:bg-[#1F2937] text-white font-medium rounded-md cursor-pointer whitespace-nowrap"
                              >
                                Mark Paid
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </section>

              <section className="bg-white border border-[#E6EAF2] rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.025)] overflow-x-auto">
                <div className="px-5 py-3.5 border-b border-[#E6EAF2]">
                  <h2 className="text-sm font-semibold text-[#0F172A]">
                    Customer Return & Refund Queue
                  </h2>
                </div>
                <table className="w-full text-left text-xs">
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {overview.returns.length === 0 ? (
                      <tr>
                        <td className="py-8 px-5 text-center text-[#64748B]">
                          No pending return requests.
                        </td>
                      </tr>
                    ) : (
                      overview.returns.map((ret) => (
                        <tr key={ret.id} className="hover:bg-[#FAFBFD]">
                          <td className="py-3 px-5">
                            <span className="font-mono-tabular font-semibold text-[#0F172A]">
                              {ret.orderNumber}
                            </span>
                            <span className="block text-[11px] text-[#64748B]">{ret.reason}</span>
                          </td>
                          <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-[#0F172A]">
                            ৳{ret.refundAmountBdt.toLocaleString('en-US')}
                          </td>
                          <td className="py-3 px-4 font-semibold text-[#059669]">{ret.status}</td>
                          <td className="py-3 px-5 text-right space-x-1.5 whitespace-nowrap">
                            {ret.status === 'PENDING' && (
                              <>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await api.resolveReturnRequest(ret.id, 'APPROVED');
                                    onNotice('Return approved and refund ledger updated.');
                                    await onRefresh();
                                  }}
                                  className="px-2.5 py-1.5 bg-[#111827] text-white font-medium rounded-md cursor-pointer"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await api.resolveReturnRequest(ret.id, 'REJECTED');
                                    onNotice('Return rejected.');
                                    await onRefresh();
                                  }}
                                  className="px-2.5 py-1.5 bg-white border border-[#E6EAF2] text-[#334155] font-medium rounded-md cursor-pointer"
                                >
                                  Reject
                                </button>
                              </>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </section>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
        </>
      )}
        </>
      )}

      {/* Viewport-Fixed Floating Order Details Quick Popover (unclipped by table overflow) */}
      <AnimatePresence>
        {inspectedOrder && inspectedRow && (
          <motion.div
            ref={popoverRef}
            role="dialog"
            aria-label="Order Details"
            initial={{ opacity: 0, y: 6, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.98 }}
            transition={{ duration: 0.15 }}
            style={{ top: inspectedOrder.top, left: inspectedOrder.left }}
            className="fixed z-40 w-[300px] bg-white border border-[#E6EAF2] rounded-xl shadow-[0_14px_34px_rgba(15,23,42,0.12)] p-3.5"
          >
            <div className="flex items-center justify-between pb-2.5 border-b border-[#F1F5F9]">
              <span className="text-[12.5px] font-semibold text-[#0F172A]">Order Details</span>
              <button
                type="button"
                onClick={() => setInspectedOrder(null)}
                aria-label="Close Order Details"
                className="h-6 w-6 rounded-md text-[#94A3B8] hover:text-[#0F172A] hover:bg-[#F8FAFC] flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="py-3 flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                {inspectedRow.primaryProductImage ? (
                  <img
                    src={inspectedRow.primaryProductImage}
                    alt={inspectedRow.primaryProductTitle}
                    referrerPolicy="no-referrer"
                    className="h-10 w-10 rounded-lg object-cover border border-[#E6EAF2] shrink-0"
                  />
                ) : (
                  <span className="h-10 w-10 rounded-lg bg-[#F8FAFC] border border-[#E6EAF2] flex items-center justify-center shrink-0 text-[#64748B]">
                    <Package className="w-4 h-4" aria-hidden="true" />
                  </span>
                )}
                <div className="min-w-0">
                  <p className="text-[12.5px] font-semibold text-[#0F172A] truncate">
                    {inspectedRow.primaryProductTitle}
                  </p>
                  <p className="text-[11px] text-[#64748B] truncate">
                    {inspectedRow.categoryLabel}
                  </p>
                  <p className="text-[12px] font-semibold tabular-nums text-[#0F172A] mt-0.5">
                    ৳{inspectedRow.primaryUnitPriceBdt.toLocaleString('en-US')}
                  </p>
                </div>
              </div>
              <span className="text-[12px] tabular-nums font-semibold text-[#475569] shrink-0">
                ×{inspectedRow.totalQty}
              </span>
            </div>

            <div className="pt-2.5 border-t border-[#F1F5F9] flex items-center justify-between gap-2 text-[11px]">
              <div className="min-w-0">
                <p className="tabular-nums font-semibold text-[#334155]">
                  {inspectedRow.orderNumber}
                </p>
                <p className="text-[#64748B] truncate">
                  {inspectedRow.formattedDate} · {inspectedRow.customerName}
                </p>
              </div>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold whitespace-nowrap ${
                  inspectedRow.paymentStatus === 'PAID' || inspectedRow.paymentStatus === 'PAID_SANDBOX'
                    ? 'bg-[#ECFDF5] text-[#059669]'
                    : inspectedRow.paymentStatus === 'REFUNDED'
                      ? 'bg-[#FEF2F2] text-[#DC2626]'
                      : 'bg-[#FFFBEB] text-[#D97706]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`h-1.5 w-1.5 rounded-full ${
                    inspectedRow.paymentStatus === 'PAID' || inspectedRow.paymentStatus === 'PAID_SANDBOX'
                      ? 'bg-[#10B981]'
                      : inspectedRow.paymentStatus === 'REFUNDED'
                        ? 'bg-[#EF4444]'
                        : 'bg-[#F59E0B]'
                  }`}
                />
                <span>
                  {inspectedRow.paymentStatus === 'PAID' || inspectedRow.paymentStatus === 'PAID_SANDBOX'
                    ? 'Paid'
                    : inspectedRow.paymentStatus === 'REFUNDED'
                      ? 'Refunded'
                      : 'COD Pending'}
                </span>
              </span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Viewport-Fixed Row Action Dropdown Menu (unclipped by table overflow) */}
      <AnimatePresence>
        {actionMenu && actionMenuRow && (
          <motion.div
            ref={actionMenuRef}
            role="menu"
            aria-label={`Actions for ${actionMenuRow.orderNumber}`}
            initial={{ opacity: 0, y: 4, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 3, scale: 0.98 }}
            transition={{ duration: 0.12 }}
            style={{ top: actionMenu.top, left: actionMenu.left }}
            className="fixed z-40 w-48 bg-white border border-[#E6EAF2] rounded-xl shadow-[0_12px_30px_rgba(15,23,42,0.12)] py-1.5 text-left text-xs"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setSelectedDetailOrderId(actionMenuRow.id);
                setActionMenu(null);
              }}
              className="w-full text-left px-3 py-1.5 hover:bg-[#F8FAFC] text-[#4F46E5] font-semibold cursor-pointer"
            >
              Open Order Details
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => openEditOrderModal(actionMenuRow)}
              className="w-full text-left px-3 py-1.5 hover:bg-[#F8FAFC] text-[#0F172A] font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5 text-[#64748B]" aria-hidden="true" />
              <span>Edit Order</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const inv = invoiceByOrderId.get(actionMenuRow.id) ?? null;
                setActionMenu(null);
                if (inv) setPreviewInvoice(inv);
              }}
              className="w-full text-left px-3 py-1.5 hover:bg-[#F8FAFC] text-[#0F172A] font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-[#64748B]" aria-hidden="true" />
              <span>View Invoice</span>
            </button>
            {isRowDispatchable(actionMenuRow) && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  const existing = dispatchByOrderId.get(actionMenuRow.id);
                  const shouldForce =
                    Boolean(existing) &&
                    existing!.status.trim().toLowerCase() !== 'cancelled';
                  void handleSendToCourier(actionMenuRow, shouldForce);
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-[#EEF5FF] text-[#1D4ED8] font-medium flex items-center gap-1.5 cursor-pointer"
              >
                <Truck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {dispatchByOrderId.get(actionMenuRow.id) &&
                  dispatchByOrderId.get(actionMenuRow.id)!.status.trim().toLowerCase() !==
                    'cancelled'
                    ? 'Re-send to Courier'
                    : 'Send to Courier'}
                </span>
              </button>
            )}
            <div className="my-1 border-t border-[#F1F5F9]" />
            {(
              [
                { status: 'CONFIRMED', label: 'Mark Processing' },
                { status: 'SHIPPED', label: 'Mark Shipped' },
                { status: 'DELIVERED', label: 'Mark Delivered' },
                { status: 'CANCELLED', label: 'Cancel Order' },
              ] as Array<{ status: OrderStatus; label: string }>
            ).map((act) => (
              <button
                key={act.status}
                type="button"
                role="menuitem"
                onClick={() => void handleUpdateOrderStatus(actionMenuRow, act.status)}
                className={`w-full text-left px-3 py-1.5 hover:bg-[#F8FAFC] cursor-pointer ${
                  act.status === 'CANCELLED' ? 'text-[#DC2626]' : 'text-[#334155]'
                }`}
              >
                {act.label}
              </button>
            ))}
            <div className="my-1 border-t border-[#F1F5F9]" />
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const raw = overview.orders.find((o) => o.id === actionMenuRow.id) || null;
                setActionMenu(null);
                setDeleteOrderTarget(raw);
              }}
              className="w-full text-left px-3 py-1.5 hover:bg-[#FEF2F2] text-[#DC2626] font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Delete Order</span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Edit Order Modal */}
      {editOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F172A]/45 backdrop-blur-[2px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !savingEdit) setEditOrder(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-order-title"
            className="w-full max-w-lg bg-white border border-[#E6EAF2] rounded-xl shadow-2xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-[#E6EAF2] flex items-center justify-between">
              <div>
                <h2 id="edit-order-title" className="text-base font-semibold text-[#0F172A]">
                  Edit Order {editOrder.orderNumber}
                </h2>
                <p className="text-xs text-[#64748B]">
                  Update customer details, fulfillment status, and payment state.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditOrder(null)}
                aria-label="Close Edit Order modal"
                className="h-8 w-8 rounded-lg text-[#64748B] hover:bg-[#F1F5F9] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={handleSaveOrderEdit} className="p-6 space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="eo-name" className="block font-medium text-[#334155] mb-1">
                    Customer Name *
                  </label>
                  <input
                    id="eo-name"
                    type="text"
                    required
                    value={editForm.customerName}
                    onChange={(e) => setEditForm((f) => ({ ...f, customerName: e.target.value }))}
                    className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="eo-phone" className="block font-medium text-[#334155] mb-1">
                    Phone *
                  </label>
                  <input
                    id="eo-phone"
                    type="tel"
                    required
                    value={editForm.phone}
                    onChange={(e) => setEditForm((f) => ({ ...f, phone: e.target.value }))}
                    className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label htmlFor="eo-email" className="block font-medium text-[#334155] mb-1">
                    Email
                  </label>
                  <input
                    id="eo-email"
                    type="email"
                    value={editForm.email}
                    onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))}
                    className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="eo-div" className="block font-medium text-[#334155] mb-1">
                    Division
                  </label>
                  <select
                    id="eo-div"
                    value={editForm.division}
                    onChange={(e) =>
                      setEditForm((f) => ({ ...f, division: e.target.value as BangladeshDivision }))
                    }
                    className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg bg-white"
                  >
                    {[
                      'Dhaka Metro',
                      'Dhaka Sub-Urban',
                      'Chattogram',
                      'Sylhet',
                      'Rajshahi',
                      'Khulna',
                      'Barishal',
                      'Rangpur',
                      'Mymensingh',
                    ].map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="eo-addr" className="block font-medium text-[#334155] mb-1">
                    Shipping Address
                  </label>
                  <input
                    id="eo-addr"
                    type="text"
                    value={editForm.address}
                    onChange={(e) => setEditForm((f) => ({ ...f, address: e.target.value }))}
                    className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="eo-status" className="block font-medium text-[#334155] mb-1">
                    Fulfillment Status
                  </label>
                  <select
                    id="eo-status"
                    value={editForm.status}
                    onChange={(e) =>
                      setEditForm((f) => ({ ...f, status: e.target.value as OrderStatus }))
                    }
                    className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg bg-white"
                  >
                    <option value="PLACED">PLACED</option>
                    <option value="CONFIRMED">CONFIRMED (Processing)</option>
                    <option value="PACKED">PACKED</option>
                    <option value="SHIPPED">SHIPPED</option>
                    <option value="DELIVERED">DELIVERED</option>
                    <option value="CANCELLED">CANCELLED</option>
                    <option value="RETURN_REQUESTED">RETURN_REQUESTED</option>
                    <option value="REFUNDED">REFUNDED</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="eo-paystatus" className="block font-medium text-[#334155] mb-1">
                    Payment Status
                  </label>
                  <select
                    id="eo-paystatus"
                    value={editForm.paymentStatus}
                    onChange={(e) => {
                      const next = e.target.value as OrderRecord['paymentStatus'];
                      setEditForm((f) => ({
                        ...f,
                        paymentStatus: next,
                        paidAmountBdt:
                          next === 'PAID' || next === 'PAID_SANDBOX'
                            ? editOrder.totalPayableBdt
                            : next === 'PENDING_COD' || next === 'REFUNDED' || next === 'FAILED'
                              ? 0
                              : f.paidAmountBdt,
                      }));
                    }}
                    className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg bg-white"
                  >
                    <option value="PENDING_COD">COD Pending</option>
                    <option value="PAYMENT_PENDING">Gateway Payment Pending</option>
                    <option value="PARTIAL_PAID">Partial Pay</option>
                    <option value="PAID">Paid (Verified / Settled)</option>
                    <option value="REFUNDED">Refunded</option>
                    <option value="FAILED">Payment Failed</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="eo-paid-bdt" className="block font-medium text-[#334155] mb-1">
                    Paid Amount (BDT) — Total: ৳{editOrder.totalPayableBdt.toLocaleString('en-US')}
                  </label>
                  <input
                    id="eo-paid-bdt"
                    type="number"
                    min={0}
                    max={editOrder.totalPayableBdt}
                    value={editForm.paidAmountBdt}
                    onChange={(e) =>
                      setEditForm((f) => ({
                        ...f,
                        paidAmountBdt: Math.max(0, Math.round(Number(e.target.value) || 0)),
                      }))
                    }
                    className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg font-mono-tabular"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-[#E6EAF2] flex justify-end gap-2.5">
                <button
                  type="button"
                  disabled={savingEdit}
                  onClick={() => setEditOrder(null)}
                  className="h-9 px-4 rounded-lg border border-[#E6EAF2] bg-white hover:bg-[#F8FAFC] text-[#334155] font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="h-9 px-5 rounded-lg bg-[#111827] hover:bg-[#1F2937] text-white font-medium cursor-pointer disabled:opacity-50"
                >
                  {savingEdit ? 'Saving...' : 'Save Order Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Order Confirmation Modal */}
      {deleteOrderTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F172A]/45 backdrop-blur-[2px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !deletingOrder) setDeleteOrderTarget(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-order-title"
            className="w-full max-w-md bg-white border border-[#E6EAF2] rounded-xl shadow-2xl p-6 space-y-4"
          >
            <div className="space-y-1">
              <h2 id="delete-order-title" className="text-base font-semibold text-[#0F172A]">
                Delete Order {deleteOrderTarget.orderNumber}?
              </h2>
              <p className="text-xs text-[#64748B] leading-relaxed">
                This will permanently remove the order, cascade-delete its vendor sub-orders and
                return records, and restore reserved physical inventory stock.
              </p>
            </div>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={deletingOrder}
                onClick={() => setDeleteOrderTarget(null)}
                className="h-9 px-4 rounded-lg border border-[#E6EAF2] bg-white hover:bg-[#F8FAFC] text-xs font-medium text-[#334155] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingOrder}
                onClick={() => void handleConfirmDeleteOrder()}
                className="h-9 px-4 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-medium cursor-pointer disabled:opacity-50"
              >
                {deletingOrder ? 'Deleting...' : 'Delete Order'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Animated New Order Modal */}
      <NewOrderModal
        open={newOrderOpen}
        products={overview.products}
        customers={overview.customers}
        offers={overview.offers}
        onClose={() => setNewOrderOpen(false)}
        onOrderCreated={handleOrderCreated}
      />

      {/* Printable A4 Invoice & 80mm Courier Packing Slip */}
      <InvoicePrintModal
        invoice={previewInvoice}
        settings={overview.courierInvoiceSettings}
        onClose={() => setPreviewInvoice(null)}
      />
    </div>
  );
}
