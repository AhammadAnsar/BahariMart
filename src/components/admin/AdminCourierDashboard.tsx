import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  Check,
  ChevronRight,
  Copy,
  CreditCard,
  LayoutDashboard,
  MapPin,
  Package,
  PackagePlus,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Settings,
  Truck,
  Wallet,
  X,
} from 'lucide-react';
import { api } from '../../lib/api';
import {
  PARCEL_STATUS_TABS,
  buildDefaultBangladeshPoliceStations,
  computeCourierDashboardMetrics,
  computeLocalPaymentReconciliation,
  estimateBdCourierDeliveryChargeBdt,
  filterCourierDispatches,
  getParcelStatusPresentation,
  matchesParcelFilterTab,
  type CourierParcelFilterTab,
  type CourierPaymentRecord,
  type CourierPoliceStationRecord,
  type CourierSearchField,
  type SteadfastCreateParcelInput,
} from '../../shared/courierDashboard';
import type {
  AdminOverviewPayload,
  CourierDispatchRecord,
  OrderRecord,
} from '../../types/commerce';
import { AdminCourierView } from './AdminCourierView';

type CourierWorkspaceTab =
  | 'dashboard'
  | 'consignments'
  | 'add-parcel'
  | 'pickup'
  | 'zones'
  | 'returns'
  | 'payments'
  | 'settings';

interface AdminCourierDashboardProps {
  overview: AdminOverviewPayload;
  onRefresh: () => Promise<void>;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

function formatDateSplit(iso: string): { date: string; time: string } {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return { date: '—', time: '' };
  return {
    date: dt.toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }),
    time: dt.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }),
  };
}

function getToneClasses(tone: 'emerald' | 'blue' | 'red' | 'amber' | 'slate'): {
  dot: string;
  text: string;
  bg: string;
} {
  switch (tone) {
    case 'emerald':
      return { dot: 'bg-[#10B981]', text: 'text-[#047857]', bg: 'bg-[#ECFDF5]' };
    case 'blue':
      return { dot: 'bg-[#2563EB]', text: 'text-[#1D4ED8]', bg: 'bg-[#EFF6FF]' };
    case 'red':
      return { dot: 'bg-[#EF4444]', text: 'text-[#B91C1C]', bg: 'bg-[#FEF2F2]' };
    case 'amber':
      return { dot: 'bg-[#F59E0B]', text: 'text-[#B45309]', bg: 'bg-[#FFFBEB]' };
    default:
      return { dot: 'bg-[#64748B]', text: 'text-[#475569]', bg: 'bg-[#F1F5F9]' };
  }
}

export function AdminCourierDashboard({
  overview,
  onRefresh,
  onNotice,
  onError,
}: AdminCourierDashboardProps) {
  const couriers = overview.couriers || [];
  const dispatches = overview.courierDispatches || [];
  const returnRequests = overview.courierReturnRequests || [];
  const pickupRequests = overview.courierPickupRequests || [];
  const invoiceSettings = overview.courierInvoiceSettings;

  const [activeSubTab, setActiveSubTab] = useState<CourierWorkspaceTab>('consignments');
  const [selectedCourierId, setSelectedCourierId] = useState<string>(
    couriers.find((c) => c.slug === 'steadfast')?.id || couriers[0]?.id || 'courier-steadfast'
  );

  // Top utility bar: Search + Check Balance
  const [searchField, setSearchField] = useState<CourierSearchField>('consignment_id');
  const [searchQuery, setSearchQuery] = useState('');
  const [checkingBalance, setCheckingBalance] = useState(false);
  const [balanceState, setBalanceState] = useState<{
    revealed: boolean;
    amountBdt: number;
    mode: 'live' | 'sandbox';
    checkedAt: string;
  } | null>(null);
  const [checkingRemoteStatus, setCheckingRemoteStatus] = useState(false);

  // Parcels table filters
  const [statusTab, setStatusTab] = useState<CourierParcelFilterTab>('all');
  const [dateFilterOpen, setDateFilterOpen] = useState(false);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Parcel detail drawer & printable invoice modal
  const [viewedDispatchId, setViewedDispatchId] = useState<string | null>(null);
  const [drawerSyncing, setDrawerSyncing] = useState(false);
  const [drawerUpdating, setDrawerUpdating] = useState(false);
  const [drawerReturnReason, setDrawerReturnReason] = useState('');
  const [drawerReturnOpen, setDrawerReturnOpen] = useState(false);
  const [invoiceModalDispatch, setInvoiceModalDispatch] =
    useState<CourierDispatchRecord | null>(null);

  // Add Parcel (Single + Bulk) state
  const [parcelMode, setParcelMode] = useState<'single' | 'bulk'>('single');
  const [prefillOrderId, setPrefillOrderId] = useState<string>('');
  const [parcelForm, setParcelForm] = useState<SteadfastCreateParcelInput>({
    invoice: '',
    recipientName: '',
    recipientPhone: '',
    alternativePhone: '',
    recipientEmail: '',
    recipientAddress: '',
    codAmountBdt: 0,
    note: '',
    itemDescription: '',
    totalLot: 1,
    deliveryType: 0,
  });
  const [submittingParcel, setSubmittingParcel] = useState(false);
  const [selectedBulkOrderIds, setSelectedBulkOrderIds] = useState<string[]>([]);
  const [submittingBulk, setSubmittingBulk] = useState(false);

  // Return requests tab state
  const [returnLookupType, setReturnLookupType] = useState<'consignmentId' | 'invoice' | 'trackingCode'>('consignmentId');
  const [returnLookupValue, setReturnLookupValue] = useState('');
  const [returnReason, setReturnReason] = useState('');
  const [submittingReturn, setSubmittingReturn] = useState(false);
  const [syncingReturns, setSyncingReturns] = useState(false);

  // Pickup & Police stations state
  const [pickupAddress, setPickupAddress] = useState(invoiceSettings.businessAddress || '');
  const [pickupContactName, setPickupContactName] = useState(invoiceSettings.businessName || '');
  const [pickupContactPhone, setPickupContactPhone] = useState(invoiceSettings.businessNumber || '');
  const [pickupParcelsCount, setPickupParcelsCount] = useState(5);
  const [pickupSlot, setPickupSlot] = useState('Today · 3:00 PM – 6:00 PM');
  const [pickupNote, setPickupNote] = useState('');
  const [submittingPickup, setSubmittingPickup] = useState(false);
  const [policeStations, setPoliceStations] = useState<CourierPoliceStationRecord[]>(() =>
    buildDefaultBangladeshPoliceStations()
  );
  const [stationsMode, setStationsMode] = useState<'live' | 'directory'>('directory');
  const [loadingStations, setLoadingStations] = useState(false);
  const [stationSearch, setStationSearch] = useState('');

  // Payments tab state
  const [livePayments, setLivePayments] = useState<CourierPaymentRecord[] | null>(
    overview.courierPayments && overview.courierPayments.length > 0
      ? overview.courierPayments
      : null
  );
  const [syncingPayments, setSyncingPayments] = useState(false);

  // Shipping Zones & Delivery Rates state
  const shippingZones = overview.shippingZones || [];
  const [zoneForm, setZoneForm] = useState<{
    name: string;
    regionsText: string;
    baseFeeBdt: number;
    freeOverBdt: number;
    estimatedDays: string;
    codAllowed: boolean;
  }>({
    name: '',
    regionsText: '',
    baseFeeBdt: 110,
    freeOverBdt: 1800,
    estimatedDays: '2-4 days',
    codAllowed: true,
  });
  const [savingZone, setSavingZone] = useState(false);

  const activeCourier = useMemo(
    () => couriers.find((c) => c.id === selectedCourierId) || couriers[0],
    [couriers, selectedCourierId]
  );

  const viewedDispatch = useMemo(
    () => (viewedDispatchId ? dispatches.find((d) => d.id === viewedDispatchId) || null : null),
    [viewedDispatchId, dispatches]
  );

  const metrics = useMemo(
    () => computeCourierDashboardMetrics(dispatches, returnRequests, couriers),
    [dispatches, returnRequests, couriers]
  );

  const filteredDispatches = useMemo(
    () =>
      filterCourierDispatches(dispatches, {
        tab: statusTab,
        searchField,
        query: searchQuery,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
      }),
    [dispatches, statusTab, searchField, searchQuery, dateFrom, dateTo]
  );

  const tabCounts = useMemo(() => {
    const map: Record<CourierParcelFilterTab, number> = {
      all: dispatches.length,
      pending: 0,
      approval_pending: 0,
      delivered: 0,
      partly_delivered: 0,
      cancelled: 0,
      in_review: 0,
      exceptional: 0,
      pick_n_drop: 0,
    };
    for (const d of dispatches) {
      for (const t of PARCEL_STATUS_TABS) {
        if (t.id !== 'all' && matchesParcelFilterTab(d, t.id)) {
          map[t.id] += 1;
        }
      }
    }
    return map;
  }, [dispatches]);

  const physicalOrders = useMemo(
    () => overview.orders.filter((o) => o.cartComposition !== 'DIGITAL_ONLY'),
    [overview.orders]
  );

  const dispatchedOrderIds = useMemo(
    () => new Set(dispatches.map((d) => d.orderId).filter(Boolean)),
    [dispatches]
  );

  const unshippedPhysicalOrders = useMemo(
    () => physicalOrders.filter((o) => !dispatchedOrderIds.has(o.id)),
    [physicalOrders, dispatchedOrderIds]
  );

  const displayedPayments = useMemo(
    () => livePayments ?? computeLocalPaymentReconciliation(dispatches),
    [livePayments, dispatches]
  );

  const filteredStations = useMemo(() => {
    const q = stationSearch.trim().toLowerCase();
    if (!q) return policeStations;
    return policeStations.filter(
      (s) =>
        s.thana.toLowerCase().includes(q) ||
        s.district.toLowerCase().includes(q) ||
        s.division.toLowerCase().includes(q) ||
        s.hubCode.toLowerCase().includes(q)
    );
  }, [policeStations, stationSearch]);

  useEffect(() => {
    setPickupAddress((prev) => prev || invoiceSettings.businessAddress || '');
    setPickupContactName((prev) => prev || invoiceSettings.businessName || '');
    setPickupContactPhone((prev) => prev || invoiceSettings.businessNumber || '');
  }, [invoiceSettings]);

  const estimatedParcelCharge = useMemo(
    () =>
      estimateBdCourierDeliveryChargeBdt(
        parcelForm.recipientAddress || 'Dhaka',
        Number(parcelForm.codAmountBdt || 0),
        parcelForm.deliveryType ?? 0
      ),
    [parcelForm.recipientAddress, parcelForm.codAmountBdt, parcelForm.deliveryType]
  );

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 1600);
    } catch {
      onError('Copy failed. Please copy manually.');
    }
  };

  const handleCheckBalance = async () => {
    if (!activeCourier) return;
    setCheckingBalance(true);
    try {
      const res = await api.checkCourierBalance(activeCourier.id);
      setBalanceState({
        revealed: true,
        amountBdt: res.balanceBdt,
        mode: res.mode,
        checkedAt: res.checkedAt,
      });
      onNotice(res.message);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to check balance.');
    } finally {
      setCheckingBalance(false);
    }
  };

  const handleLiveStatusLookup = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!activeCourier || !searchQuery.trim()) return;
    if (searchField === 'phone') {
      setActiveSubTab('consignments');
      return;
    }
    setCheckingRemoteStatus(true);
    try {
      const by =
        searchField === 'invoice'
          ? 'invoice'
          : searchField === 'tracking_code'
            ? 'tracking_code'
            : 'cid';
      const res = await api.checkCourierParcelStatus(activeCourier.id, {
        by,
        value: searchQuery.trim(),
      });
      await onRefresh();
      setActiveSubTab('consignments');
      if (res.dispatch) {
        setViewedDispatchId(res.dispatch.id);
      }
      onNotice(
        `Status (${res.mode === 'live' ? 'Live SteadFast' : 'Local'}): ${res.deliveryStatus.replace(/_/g, ' ')}`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Status lookup failed.');
    } finally {
      setCheckingRemoteStatus(false);
    }
  };

  const applyOrderPrefill = (orderId: string) => {
    setPrefillOrderId(orderId);
    const ord: OrderRecord | undefined = physicalOrders.find((o) => o.id === orderId);
    if (!ord) return;
    const sub = overview.subOrders.find((s) => s.orderId === ord.id);
    const itemDesc = sub
      ? sub.items.map((i) => `${i.titleEn} x${i.quantity}`).join(', ').slice(0, 180)
      : `BahariMart Order ${ord.orderNumber}`;
    const totalLot = sub ? sub.items.reduce((s, i) => s + i.quantity, 0) : 1;
    setParcelForm({
      orderId: ord.id,
      invoice: ord.orderNumber,
      recipientName: ord.customerName,
      recipientPhone: ord.phone,
      alternativePhone: '',
      recipientEmail: ord.email || '',
      recipientAddress: `${ord.address}, ${ord.division}`,
      codAmountBdt: ord.paymentMethod === 'COD' ? ord.totalPayableBdt : 0,
      note: `Order ${ord.orderNumber}`,
      itemDescription: itemDesc,
      totalLot: Math.max(1, totalLot),
      deliveryType: 0,
    });
  };

  const handleSubmitSingleParcel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCourier) return;
    setSubmittingParcel(true);
    try {
      const res = await api.createCourierParcel(activeCourier.id, parcelForm);
      await onRefresh();
      setParcelForm({
        invoice: '',
        recipientName: '',
        recipientPhone: '',
        alternativePhone: '',
        recipientEmail: '',
        recipientAddress: '',
        codAmountBdt: 0,
        note: '',
        itemDescription: '',
        totalLot: 1,
        deliveryType: 0,
      });
      setPrefillOrderId('');
      setActiveSubTab('consignments');
      setViewedDispatchId(res.dispatch.id);
      onNotice(
        `Parcel #${res.dispatch.consignmentId} created via ${activeCourier.name} (${res.mode === 'live' ? 'Live API' : 'Sandbox'}).`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to create parcel.');
    } finally {
      setSubmittingParcel(false);
    }
  };

  const handleSubmitBulkOrders = async () => {
    if (!activeCourier || selectedBulkOrderIds.length === 0) return;
    setSubmittingBulk(true);
    try {
      const items: SteadfastCreateParcelInput[] = selectedBulkOrderIds
        .map((id) => physicalOrders.find((o) => o.id === id))
        .filter((o): o is OrderRecord => Boolean(o))
        .map((ord) => {
          const sub = overview.subOrders.find((s) => s.orderId === ord.id);
          return {
            orderId: ord.id,
            invoice: ord.orderNumber,
            recipientName: ord.customerName,
            recipientPhone: ord.phone,
            recipientEmail: ord.email || undefined,
            recipientAddress: `${ord.address}, ${ord.division}`,
            codAmountBdt: ord.paymentMethod === 'COD' ? ord.totalPayableBdt : 0,
            note: `Bulk Order ${ord.orderNumber}`,
            itemDescription: sub
              ? sub.items.map((i) => `${i.titleEn} x${i.quantity}`).join(', ').slice(0, 180)
              : ord.orderNumber,
            totalLot: sub ? Math.max(1, sub.items.reduce((s, i) => s + i.quantity, 0)) : 1,
            deliveryType: 0 as const,
          };
        });

      const res = await api.createCourierParcelsBulk(activeCourier.id, items);
      setSelectedBulkOrderIds([]);
      await onRefresh();
      setActiveSubTab('consignments');
      onNotice(
        `Bulk dispatched ${res.count} parcel(s) via ${activeCourier.name} (${res.mode === 'live' ? 'Live API' : 'Sandbox'}).`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Bulk dispatch failed.');
    } finally {
      setSubmittingBulk(false);
    }
  };

  const handleSyncDrawerParcel = async (dispatch: CourierDispatchRecord) => {
    setDrawerSyncing(true);
    try {
      const res = await api.checkCourierParcelStatus(dispatch.courierId, {
        by: 'cid',
        value: dispatch.consignmentId,
      });
      await onRefresh();
      onNotice(
        `Consignment #${dispatch.consignmentId} status: ${res.deliveryStatus.replace(/_/g, ' ')} (${res.mode})`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to sync parcel status.');
    } finally {
      setDrawerSyncing(false);
    }
  };

  const handleUpdateDrawerDispatch = async (
    dispatchId: string,
    payload: { status?: string; settlementStatus?: 'pending' | 'cleared' }
  ) => {
    setDrawerUpdating(true);
    try {
      await api.updateCourierDispatch(dispatchId, payload);
      await onRefresh();
      onNotice('Consignment updated.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to update consignment.');
    } finally {
      setDrawerUpdating(false);
    }
  };

  const handleCreateReturnFromDrawer = async (dispatch: CourierDispatchRecord) => {
    setSubmittingReturn(true);
    try {
      const res = await api.createCourierReturnRequest(dispatch.courierId, {
        consignmentId: dispatch.consignmentId,
        invoice: dispatch.orderNumber,
        trackingCode: dispatch.trackingCode,
        reason: drawerReturnReason.trim() || 'Merchant initiated return request',
      });
      setDrawerReturnReason('');
      setDrawerReturnOpen(false);
      await onRefresh();
      onNotice(
        `Return request created for #${dispatch.consignmentId} (${res.mode === 'live' ? 'Live API' : 'Sandbox'}).`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Return request failed.');
    } finally {
      setSubmittingReturn(false);
    }
  };

  const handleCreateReturnForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCourier || !returnLookupValue.trim()) return;
    setSubmittingReturn(true);
    try {
      const payload = {
        [returnLookupType]: returnLookupValue.trim(),
        reason: returnReason.trim() || 'Merchant initiated return request',
      };
      const res = await api.createCourierReturnRequest(activeCourier.id, payload);
      setReturnLookupValue('');
      setReturnReason('');
      await onRefresh();
      onNotice(
        `Return request logged (${res.mode === 'live' ? 'Live SteadFast API' : 'Sandbox'}).`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to submit return request.');
    } finally {
      setSubmittingReturn(false);
    }
  };

  const handleSyncReturns = async () => {
    if (!activeCourier) return;
    setSyncingReturns(true);
    try {
      const res = await api.syncCourierReturnRequests(activeCourier.id);
      await onRefresh();
      onNotice(res.message);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to sync return requests.');
    } finally {
      setSyncingReturns(false);
    }
  };

  const handleSyncPayments = async () => {
    if (!activeCourier) return;
    setSyncingPayments(true);
    try {
      const res = await api.syncCourierPayments(activeCourier.id);
      setLivePayments(res.payments);
      await onRefresh();
      onNotice(res.message);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to sync payment statements.');
    } finally {
      setSyncingPayments(false);
    }
  };

  const handleFetchPoliceStations = async () => {
    if (!activeCourier) return;
    setLoadingStations(true);
    try {
      const res = await api.getCourierPoliceStations(activeCourier.id);
      setPoliceStations(res.stations);
      setStationsMode(res.mode);
      onNotice(
        res.mode === 'live'
          ? `Loaded ${res.stations.length} live SteadFast police stations.`
          : `Showing ${res.stations.length} Bangladesh courier coverage hubs.`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to load coverage stations.');
    } finally {
      setLoadingStations(false);
    }
  };

  const handleCreatePickup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCourier) return;
    setSubmittingPickup(true);
    try {
      await api.createCourierPickupRequest(activeCourier.id, {
        pickupAddress,
        contactName: pickupContactName,
        contactPhone: pickupContactPhone,
        estimatedParcels: pickupParcelsCount,
        preferredSlot: pickupSlot,
        note: pickupNote,
      });
      setPickupNote('');
      await onRefresh();
      onNotice(`Pickup request scheduled with ${activeCourier.name}.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to schedule pickup request.');
    } finally {
      setSubmittingPickup(false);
    }
  };

  const handleUpdatePickupStatus = async (
    id: string,
    status: 'scheduled' | 'picked_up' | 'cancelled'
  ) => {
    try {
      await api.updateCourierPickupStatus(id, status);
      await onRefresh();
      onNotice(`Pickup status updated to ${status.replace(/_/g, ' ')}.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to update pickup status.');
    }
  };

  const navItems: Array<{
    id: CourierWorkspaceTab;
    label: string;
    icon: typeof LayoutDashboard;
    count?: number;
  }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'consignments', label: 'Consignments', icon: Package, count: dispatches.length },
    { id: 'add-parcel', label: 'Add parcel', icon: PackagePlus },
    { id: 'pickup', label: 'Pickup & Hubs', icon: Truck, count: pickupRequests.length || undefined },
    { id: 'zones', label: 'Shipping Zones', icon: MapPin, count: shippingZones.length },
    { id: 'returns', label: 'Returns', icon: RotateCcw, count: returnRequests.length || undefined },
    { id: 'payments', label: 'Payments', icon: CreditCard },
    { id: 'settings', label: 'Settings & API', icon: Settings },
  ];

  return (
    <div className="max-w-[1480px] mx-auto space-y-4">
      {/* Top Courier Operations Bar (Mirrors SteadFast Merchant Console Search + Check Balance) */}
      <div className="bg-white border border-[#E6EAF2] rounded-md px-4 py-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1 min-w-0">
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-sm font-semibold text-[#0F172A]">Courier</span>
            <select
              aria-label="Active courier provider"
              value={selectedCourierId}
              onChange={(e) => {
                setSelectedCourierId(e.target.value);
                setBalanceState(null);
              }}
              className="h-9 px-2.5 bg-[#F8FAFC] border border-[#E2E8F0] rounded-md text-xs font-medium text-[#0F172A] focus:outline-none focus:border-[#059669]"
            >
              {couriers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.enabled ? '(Live)' : '(Setup)'}
                </option>
              ))}
            </select>
          </div>

          {/* Search by Parcel ID / Invoice / Tracking Code / Phone */}
          <form
            onSubmit={handleLiveStatusLookup}
            className="flex items-center flex-1 max-w-xl bg-white border border-[#E2E8F0] rounded-md overflow-hidden focus-within:border-[#059669]"
          >
            <select
              aria-label="Search field"
              value={searchField}
              onChange={(e) => setSearchField(e.target.value as CourierSearchField)}
              className="h-9 pl-2.5 pr-2 bg-[#F8FAFC] border-r border-[#E2E8F0] text-xs font-medium text-[#334155] focus:outline-none shrink-0"
            >
              <option value="consignment_id">Parcel ID</option>
              <option value="invoice">Invoice</option>
              <option value="tracking_code">Tracking Code</option>
              <option value="phone">Phone</option>
            </select>
            <div className="relative flex-1 min-w-0">
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  searchField === 'consignment_id'
                    ? 'Parcel ID, e.g. 323453082'
                    : searchField === 'invoice'
                      ? 'Invoice, e.g. BM-2026-1001'
                      : searchField === 'tracking_code'
                        ? 'Tracking code, e.g. STF-...'
                        : 'Recipient phone or name'
                }
                className="w-full h-9 pl-3 pr-8 text-xs text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none"
              />
              <Search
                className="w-3.5 h-3.5 text-[#94A3B8] absolute right-2.5 top-2.5 pointer-events-none"
                aria-hidden="true"
              />
            </div>
            <button
              type="submit"
              disabled={checkingRemoteStatus || !searchQuery.trim()}
              className="h-9 px-3 bg-[#F8FAFC] hover:bg-[#ECFDF5] border-l border-[#E2E8F0] text-xs font-medium text-[#047857] whitespace-nowrap transition-colors cursor-pointer disabled:opacity-40"
            >
              {checkingRemoteStatus ? 'Checking...' : 'Track'}
            </button>
          </form>
        </div>

        {/* Right: Check Balance Interactive Pill-Free Action Button */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCheckBalance}
            disabled={checkingBalance}
            className="h-9 px-3.5 bg-white hover:bg-[#ECFDF5] border border-[#D1FAE5] text-[#047857] rounded-md text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer disabled:opacity-60"
          >
            <Wallet className="w-3.5 h-3.5 text-[#059669]" aria-hidden="true" />
            {checkingBalance ? (
              'Checking balance...'
            ) : balanceState?.revealed ? (
              <span className="font-mono-tabular">
                ৳{balanceState.amountBdt.toLocaleString()}{' '}
                <span className="font-sans font-normal text-[11px] text-[#059669]">
                  ({balanceState.mode === 'live' ? 'Live' : 'Est. COD'})
                </span>
              </span>
            ) : (
              'Check Balance'
            )}
          </button>
        </div>
      </div>

      {/* Horizontal Sub-Navigation Strip (Matches Screenshot Quick-Nav Bar) */}
      <nav
        aria-label="Courier workspace sections"
        className="flex items-center gap-1.5 overflow-x-auto pb-0.5"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeSubTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveSubTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`h-9 px-3.5 rounded-md border text-xs font-medium inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                isActive
                  ? 'bg-[#ECFDF5] border-[#059669] text-[#047857] font-semibold'
                  : 'bg-white border-[#E6EAF2] text-[#475569] hover:text-[#0F172A] hover:bg-[#F8FAFC]'
              }`}
            >
              <Icon
                className={`w-3.5 h-3.5 ${isActive ? 'text-[#059669]' : 'text-[#64748B]'}`}
                aria-hidden="true"
              />
              <span>{item.label}</span>
              {typeof item.count === 'number' && (
                <span
                  className={`font-mono-tabular text-[11px] ${
                    isActive ? 'text-[#047857]' : 'text-[#94A3B8]'
                  }`}
                >
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* ===================================================================== */}
      {/* TAB 1: DASHBOARD (KPI Summary + Status Breakdown + Quick Actions)     */}
      {/* ===================================================================== */}
      {activeSubTab === 'dashboard' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h1 className="text-xl font-semibold text-[#0F172A]">Courier Overview</h1>
              <p className="text-xs text-[#64748B] mt-0.5">
                Live consignment metrics, COD collections, and SteadFast API operational status.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setParcelMode('bulk');
                  setActiveSubTab('add-parcel');
                }}
                className="h-9 px-3.5 bg-white hover:bg-[#F8FAFC] border border-[#E6EAF2] rounded-md text-xs font-medium text-[#334155] whitespace-nowrap cursor-pointer"
              >
                Bulk Send ({unshippedPhysicalOrders.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setParcelMode('single');
                  setActiveSubTab('add-parcel');
                }}
                className="h-9 px-3.5 bg-[#059669] hover:bg-[#047857] text-white rounded-md text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <PackagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                Add parcel
              </button>
            </div>
          </div>

          {/* 4-Column Flat KPI Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="bg-white border border-[#E6EAF2] rounded-md p-4">
              <p className="text-[11px] font-medium text-[#64748B] uppercase tracking-[0.04em]">
                Total Consignments
              </p>
              <p className="text-2xl font-semibold font-mono-tabular text-[#0F172A] mt-1.5">
                {metrics.totalParcels}
              </p>
              <p className="text-[11px] text-[#64748B] mt-1 font-mono-tabular">
                {metrics.deliveredCount} delivered · {metrics.inReviewCount + metrics.pendingCount} in transit
              </p>
            </div>

            <div className="bg-white border border-[#E6EAF2] rounded-md p-4">
              <p className="text-[11px] font-medium text-[#64748B] uppercase tracking-[0.04em]">
                Total COD Volume
              </p>
              <p className="text-2xl font-semibold font-mono-tabular text-[#0F172A] mt-1.5">
                ৳{metrics.totalCodBdt.toLocaleString()}
              </p>
              <p className="text-[11px] text-[#059669] mt-1 font-mono-tabular">
                Cleared: ৳{metrics.clearedCodBdt.toLocaleString()}
              </p>
            </div>

            <div className="bg-white border border-[#E6EAF2] rounded-md p-4">
              <p className="text-[11px] font-medium text-[#64748B] uppercase tracking-[0.04em]">
                Delivery Success Rate
              </p>
              <p className="text-2xl font-semibold font-mono-tabular text-[#0F172A] mt-1.5">
                {metrics.deliverySuccessRatePct}%
              </p>
              <p className="text-[11px] text-[#64748B] mt-1 font-mono-tabular">
                {metrics.cancelledCount} cancelled · {metrics.partlyDeliveredCount} partial
              </p>
            </div>

            <div className="bg-white border border-[#E6EAF2] rounded-md p-4">
              <p className="text-[11px] font-medium text-[#64748B] uppercase tracking-[0.04em]">
                Delivery Charges & Returns
              </p>
              <p className="text-2xl font-semibold font-mono-tabular text-[#0F172A] mt-1.5">
                ৳{metrics.totalDeliveryChargeBdt.toLocaleString()}
              </p>
              <p className="text-[11px] text-[#64748B] mt-1 font-mono-tabular">
                {metrics.openReturnRequestsCount} open return(s) · {unshippedPhysicalOrders.length} ready to book
              </p>
            </div>
          </div>

          {/* Two-Column Breakdown: Status Matrix + Ready-to-Dispatch Orders */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <section className="bg-white border border-[#E6EAF2] rounded-md overflow-hidden">
              <div className="px-4 py-3 border-b border-[#E6EAF2] flex items-center justify-between">
                <h2 className="text-xs font-semibold text-[#0F172A] uppercase tracking-[0.04em]">
                  Parcels by Status
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveSubTab('consignments')}
                  className="text-xs font-medium text-[#059669] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  Open Parcels <ArrowRight className="w-3 h-3" aria-hidden="true" />
                </button>
              </div>
              <div className="divide-y divide-[#F1F5F9]">
                {PARCEL_STATUS_TABS.filter((t) => t.id !== 'all').map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setStatusTab(t.id);
                      setActiveSubTab('consignments');
                    }}
                    className="w-full px-4 py-2.5 flex items-center justify-between text-xs hover:bg-[#F8FAFC] transition-colors cursor-pointer"
                  >
                    <span className="text-[#334155] font-medium">{t.label}</span>
                    <span className="font-mono-tabular font-semibold text-[#0F172A]">
                      {tabCounts[t.id]}
                    </span>
                  </button>
                ))}
              </div>
            </section>

            <section className="bg-white border border-[#E6EAF2] rounded-md overflow-hidden">
              <div className="px-4 py-3 border-b border-[#E6EAF2] flex items-center justify-between">
                <h2 className="text-xs font-semibold text-[#0F172A] uppercase tracking-[0.04em]">
                  Orders Ready for SteadFast Dispatch
                </h2>
                <span className="font-mono-tabular text-[11px] text-[#64748B]">
                  {unshippedPhysicalOrders.length} waiting
                </span>
              </div>
              {unshippedPhysicalOrders.length === 0 ? (
                <div className="px-4 py-8 text-center">
                  <p className="text-xs font-medium text-[#334155]">
                    All physical store orders have been assigned a consignment
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setParcelMode('single');
                      setActiveSubTab('add-parcel');
                    }}
                    className="mt-3 h-8 px-3 bg-[#059669] hover:bg-[#047857] text-white rounded text-xs font-medium cursor-pointer"
                  >
                    Create Manual Parcel
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-[#F1F5F9]">
                  {unshippedPhysicalOrders.slice(0, 6).map((ord) => (
                    <div
                      key={ord.id}
                      className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-[#0F172A] font-mono-tabular">
                          {ord.orderNumber}{' '}
                          <span className="font-sans font-normal text-[#475569]">
                            · {ord.customerName}
                          </span>
                        </p>
                        <p className="text-[11px] text-[#64748B] truncate">
                          {ord.address}, {ord.division}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          applyOrderPrefill(ord.id);
                          setParcelMode('single');
                          setActiveSubTab('add-parcel');
                        }}
                        className="h-7 px-2.5 bg-white hover:bg-[#ECFDF5] border border-[#D1FAE5] text-[#047857] rounded text-[11px] font-semibold shrink-0 cursor-pointer"
                      >
                        Book Parcel
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: CONSIGNMENTS / PARCELS (Matches Attached SteadFast Screenshot) */}
      {/* ===================================================================== */}
      {activeSubTab === 'consignments' && (
        <div className="space-y-4">
          {/* Header Row: Parcels + List by date + Add parcel */}
          <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
            <div>
              <h1 className="text-[22px] font-bold tracking-tight text-[#0F172A]">Parcels</h1>
              <p className="text-xs text-[#64748B] mt-0.5">
                Every parcel you have sent, by status.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setDateFilterOpen((v) => !v)}
                className={`h-9 px-3.5 border rounded-md text-xs font-medium inline-flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer ${
                  dateFrom || dateTo || dateFilterOpen
                    ? 'bg-[#ECFDF5] border-[#059669] text-[#047857]'
                    : 'bg-white border-[#E2E8F0] text-[#334155] hover:bg-[#F8FAFC]'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                List by date
              </button>
              <button
                type="button"
                onClick={() => {
                  setParcelMode('bulk');
                  setActiveSubTab('add-parcel');
                }}
                className="h-9 px-3.5 bg-white hover:bg-[#F8FAFC] border border-[#E2E8F0] rounded-md text-xs font-medium text-[#334155] whitespace-nowrap transition-colors cursor-pointer"
              >
                Bulk Send
              </button>
              <button
                type="button"
                onClick={() => {
                  setParcelMode('single');
                  setActiveSubTab('add-parcel');
                }}
                className="h-9 px-4 bg-[#059669] hover:bg-[#047857] text-white rounded-md text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
              >
                + Add parcel
              </button>
            </div>
          </div>

          {/* Expandable Date Filter Strip */}
          {dateFilterOpen && (
            <div className="bg-white border border-[#E6EAF2] rounded-md px-4 py-3 flex flex-wrap items-center gap-3 text-xs">
              <span className="font-medium text-[#334155]">Filter by date:</span>
              <label className="inline-flex items-center gap-1.5 text-[#64748B]">
                From
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="h-8 px-2 border border-[#CBD5E1] rounded text-xs text-[#0F172A]"
                />
              </label>
              <label className="inline-flex items-center gap-1.5 text-[#64748B]">
                To
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="h-8 px-2 border border-[#CBD5E1] rounded text-xs text-[#0F172A]"
                />
              </label>
              {(dateFrom || dateTo) && (
                <button
                  type="button"
                  onClick={() => {
                    setDateFrom('');
                    setDateTo('');
                  }}
                  className="text-xs font-medium text-[#DC2626] hover:underline cursor-pointer"
                >
                  Clear dates
                </button>
              )}
            </div>
          )}

          {/* Status Filter Strip (Exact 9 SteadFast Status Categories from Screenshot) */}
          <div
            role="tablist"
            aria-label="Filter parcels by status"
            className="flex flex-nowrap overflow-x-auto pb-1 sm:pb-0 sm:flex-wrap items-center gap-1.5"
          >
            {PARCEL_STATUS_TABS.map((t) => {
              const active = statusTab === t.id;
              const count = tabCounts[t.id];
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStatusTab(t.id)}
                  className={`h-8 px-3 rounded-md border text-xs transition-colors cursor-pointer inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap ${
                    active
                      ? 'bg-[#ECFDF5] border-[#059669] text-[#047857] font-semibold'
                      : 'bg-white border-[#E2E8F0] text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A]'
                  }`}
                >
                  <span>{t.label}</span>
                  {count > 0 && t.id !== 'all' && (
                    <span className="font-mono-tabular text-[10px] opacity-75">{count}</span>
                  )}
                </button>
              );
            })}
          </div>

          {/* High-Density Parcels Table (Exact Columns from Reference Screenshot) */}
          <section className="bg-white border border-[#E6EAF2] rounded-md overflow-hidden">
            {filteredDispatches.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <p className="text-sm font-medium text-[#334155]">No parcels match this filter</p>
                <p className="text-xs text-[#64748B] mt-1">
                  Switch status tabs, clear your search query, or book a new parcel via SteadFast API.
                </p>
                <div className="mt-4 flex items-center justify-center gap-2">
                  {statusTab !== 'all' && (
                    <button
                      type="button"
                      onClick={() => setStatusTab('all')}
                      className="h-8 px-3 bg-white border border-[#E2E8F0] rounded text-xs font-medium text-[#334155] cursor-pointer"
                    >
                      Show All Parcels
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setParcelMode('single');
                      setActiveSubTab('add-parcel');
                    }}
                    className="h-8 px-3.5 bg-[#059669] hover:bg-[#047857] text-white rounded text-xs font-semibold cursor-pointer"
                  >
                    + Add parcel
                  </button>
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs min-w-[980px]">
                  <thead className="bg-[#F8FAFC] border-b border-[#E6EAF2] text-[#64748B]">
                    <tr>
                      <th className="py-3 pl-4 pr-2 font-semibold w-10">#</th>
                      <th className="py-3 px-3 font-semibold">Consignment</th>
                      <th className="py-3 px-3 font-semibold">Invoice</th>
                      <th className="py-3 px-3 font-semibold">Recipient</th>
                      <th className="py-3 px-3 font-semibold">Address</th>
                      <th className="py-3 px-3 font-semibold">Date</th>
                      <th className="py-3 px-3 font-semibold text-right">COD</th>
                      <th className="py-3 px-3 font-semibold text-right">Charge</th>
                      <th className="py-3 px-3 font-semibold text-center">Status</th>
                      <th className="py-3 pl-2 pr-4 font-semibold text-right w-24">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {filteredDispatches.map((d, index) => {
                      const dt = formatDateSplit(d.createdAt);
                      const statusMeta = getParcelStatusPresentation(d.status);
                      const tone = getToneClasses(statusMeta.tone);
                      const charge =
                        typeof d.deliveryChargeBdt === 'number'
                          ? d.deliveryChargeBdt
                          : estimateBdCourierDeliveryChargeBdt(
                              d.recipientAddress,
                              d.codAmountBdt,
                              d.deliveryType ?? 0
                            );
                      const cleared = d.settlementStatus === 'cleared';

                      return (
                        <tr
                          key={d.id}
                          className="hover:bg-[#FAFBFD] transition-colors align-middle"
                        >
                          <td className="py-3.5 pl-4 pr-2 font-mono-tabular text-[#64748B]">
                            {index + 1}
                          </td>

                          <td className="py-3.5 px-3">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono-tabular font-bold text-[#0F172A] text-[13px]">
                                {d.consignmentId}
                              </span>
                              <button
                                type="button"
                                onClick={() => copyText(d.consignmentId, `cid-${d.id}`)}
                                aria-label={`Copy consignment ${d.consignmentId}`}
                                className="p-0.5 text-[#94A3B8] hover:text-[#0F172A] cursor-pointer"
                              >
                                {copiedId === `cid-${d.id}` ? (
                                  <Check className="w-3.5 h-3.5 text-[#059669]" aria-hidden="true" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                                )}
                              </button>
                            </div>
                          </td>

                          <td className="py-3.5 px-3">
                            <div className="inline-flex items-center gap-1.5 max-w-[140px]">
                              <span className="truncate font-mono-tabular text-[#475569]">
                                {d.orderNumber}
                              </span>
                              <button
                                type="button"
                                onClick={() => copyText(d.orderNumber, `inv-${d.id}`)}
                                aria-label={`Copy invoice ${d.orderNumber}`}
                                className="p-0.5 text-[#94A3B8] hover:text-[#0F172A] shrink-0 cursor-pointer"
                              >
                                {copiedId === `inv-${d.id}` ? (
                                  <Check className="w-3 h-3 text-[#059669]" aria-hidden="true" />
                                ) : (
                                  <Copy className="w-3 h-3" aria-hidden="true" />
                                )}
                              </button>
                            </div>
                          </td>

                          <td className="py-3.5 px-3">
                            <p className="font-semibold text-[#0F172A] whitespace-nowrap">
                              {d.recipientName}
                            </p>
                            <p className="text-[11px] font-mono-tabular text-[#64748B]">
                              {d.recipientPhone}
                            </p>
                          </td>

                          <td className="py-3.5 px-3 max-w-[290px]">
                            <p className="text-[#334155] leading-snug line-clamp-2">
                              {d.recipientAddress}
                            </p>
                          </td>

                          <td className="py-3.5 px-3 whitespace-nowrap">
                            <p className="font-medium text-[#0F172A] font-mono-tabular">
                              {dt.date}
                            </p>
                            <p className="text-[11px] text-[#64748B] font-mono-tabular">
                              {dt.time}
                            </p>
                          </td>

                          <td className="py-3.5 px-3 text-right font-mono-tabular font-bold text-[#0F172A] whitespace-nowrap">
                            ৳{d.codAmountBdt.toLocaleString()}
                          </td>

                          <td className="py-3.5 px-3 text-right font-mono-tabular text-[#64748B] whitespace-nowrap">
                            ৳{charge.toLocaleString()}
                          </td>

                          <td className="py-3.5 px-3 text-center whitespace-nowrap">
                            <div className="inline-flex flex-col items-center gap-1">
                              <span
                                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded text-[11px] font-semibold ${tone.bg} ${tone.text}`}
                              >
                                <span
                                  aria-hidden="true"
                                  className={`w-1.5 h-1.5 rounded-full ${tone.dot}`}
                                />
                                {statusMeta.label}
                              </span>
                              <span className="inline-flex items-center px-2 py-0.5 rounded border border-[#E2E8F0] bg-white text-[10px] font-medium text-[#475569]">
                                {cleared ? 'Cleared' : 'Pending'}
                              </span>
                            </div>
                          </td>

                          <td className="py-3.5 pl-2 pr-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                setViewedDispatchId(d.id);
                                setDrawerReturnOpen(false);
                              }}
                              className="h-8 px-3 bg-white hover:bg-[#F8FAFC] border border-[#E2E8F0] rounded-md text-xs font-medium text-[#0F172A] inline-flex items-center gap-1 transition-colors cursor-pointer"
                            >
                              View
                              <ChevronRight className="w-3.5 h-3.5 text-[#64748B]" aria-hidden="true" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: ADD PARCEL (Single SteadFast create_order + Bulk Order Send)   */}
      {/* ===================================================================== */}
      {activeSubTab === 'add-parcel' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h1 className="text-xl font-semibold text-[#0F172A]">
                {parcelMode === 'single' ? 'Add New Parcel' : 'Bulk Parcel Dispatch'}
              </h1>
              <p className="text-xs text-[#64748B] mt-0.5">
                {parcelMode === 'single'
                  ? `Create a consignment via ${activeCourier?.name || 'SteadFast'} API (POST /create_order) from a store order or manual entry.`
                  : `Dispatch up to 500 physical orders in a single batch call (POST /create_order/bulk-order).`}
              </p>
            </div>
            <div className="inline-flex border border-[#E2E8F0] rounded-md bg-white p-0.5 self-start">
              <button
                type="button"
                onClick={() => setParcelMode('single')}
                className={`h-8 px-3 rounded text-xs font-medium cursor-pointer ${
                  parcelMode === 'single'
                    ? 'bg-[#0F172A] text-white'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                Single Parcel
              </button>
              <button
                type="button"
                onClick={() => setParcelMode('bulk')}
                className={`h-8 px-3 rounded text-xs font-medium cursor-pointer ${
                  parcelMode === 'bulk'
                    ? 'bg-[#0F172A] text-white'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                Bulk Send ({physicalOrders.length})
              </button>
            </div>
          </div>

          {parcelMode === 'single' ? (
            <form
              onSubmit={handleSubmitSingleParcel}
              className="bg-white border border-[#E6EAF2] rounded-md overflow-hidden"
            >
              {/* Quick Prefill from Existing BahariMart Order */}
              <div className="px-5 py-3.5 bg-[#FAFBFD] border-b border-[#E6EAF2] flex flex-col sm:flex-row sm:items-center gap-3">
                <label
                  htmlFor="prefill-store-order"
                  className="text-xs font-semibold text-[#334155] shrink-0"
                >
                  Auto-fill from Store Order:
                </label>
                <select
                  id="prefill-store-order"
                  value={prefillOrderId}
                  onChange={(e) => applyOrderPrefill(e.target.value)}
                  className="h-8 px-3 bg-white border border-[#CBD5E1] rounded text-xs text-[#0F172A] max-w-md flex-1"
                >
                  <option value="">-- Enter manually or select a BahariMart order --</option>
                  {physicalOrders.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.orderNumber} · {o.customerName} · ৳{o.totalPayableBdt.toLocaleString()}{' '}
                      {dispatchedOrderIds.has(o.id) ? '(Booked)' : '(Ready)'}
                    </option>
                  ))}
                </select>
                <span className="text-[11px] font-mono-tabular text-[#64748B] sm:ml-auto">
                  Est. Charge: <strong className="text-[#0F172A]">৳{estimatedParcelCharge}</strong>
                </span>
              </div>

              <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#334155] mb-1">
                    Invoice / Order ID <span className="text-[#DC2626]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={parcelForm.invoice}
                    onChange={(e) => setParcelForm((p) => ({ ...p, invoice: e.target.value }))}
                    placeholder="e.g. BM-2026-1099"
                    className="w-full h-9 px-3 border border-[#CBD5E1] rounded-md text-xs font-mono text-[#0F172A] focus:outline-none focus:border-[#059669]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#334155] mb-1">
                    Delivery Type
                  </label>
                  <select
                    value={parcelForm.deliveryType ?? 0}
                    onChange={(e) =>
                      setParcelForm((p) => ({
                        ...p,
                        deliveryType: Number(e.target.value) === 1 ? 1 : 0,
                      }))
                    }
                    className="w-full h-9 px-3 bg-white border border-[#CBD5E1] rounded-md text-xs text-[#0F172A] focus:outline-none focus:border-[#059669]"
                  >
                    <option value={0}>Home Delivery (0)</option>
                    <option value={1}>Point Delivery / Pick-n-Drop Hub (1)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#334155] mb-1">
                    Recipient Name <span className="text-[#DC2626]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={parcelForm.recipientName}
                    onChange={(e) =>
                      setParcelForm((p) => ({ ...p, recipientName: e.target.value }))
                    }
                    placeholder="Customer full name"
                    className="w-full h-9 px-3 border border-[#CBD5E1] rounded-md text-xs text-[#0F172A] focus:outline-none focus:border-[#059669]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#334155] mb-1">
                      Recipient Phone (11 digits) <span className="text-[#DC2626]">*</span>
                    </label>
                    <input
                      type="tel"
                      required
                      value={parcelForm.recipientPhone}
                      onChange={(e) =>
                        setParcelForm((p) => ({ ...p, recipientPhone: e.target.value }))
                      }
                      placeholder="017XXXXXXXX"
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-md text-xs font-mono-tabular text-[#0F172A] focus:outline-none focus:border-[#059669]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#334155] mb-1">
                      Alternative Phone
                    </label>
                    <input
                      type="tel"
                      value={parcelForm.alternativePhone || ''}
                      onChange={(e) =>
                        setParcelForm((p) => ({ ...p, alternativePhone: e.target.value }))
                      }
                      placeholder="Optional 01XXXXXXXXX"
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-md text-xs font-mono-tabular text-[#0F172A] focus:outline-none focus:border-[#059669]"
                    />
                  </div>
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-[#334155] mb-1">
                    Recipient Full Address <span className="text-[#DC2626]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={parcelForm.recipientAddress}
                    onChange={(e) =>
                      setParcelForm((p) => ({ ...p, recipientAddress: e.target.value }))
                    }
                    placeholder="House, Road, Village/Area, Upazila, District"
                    className="w-full h-9 px-3 border border-[#CBD5E1] rounded-md text-xs text-[#0F172A] focus:outline-none focus:border-[#059669]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#334155] mb-1">
                      COD Amount (BDT) <span className="text-[#DC2626]">*</span>
                    </label>
                    <input
                      type="number"
                      min={0}
                      required
                      value={parcelForm.codAmountBdt}
                      onChange={(e) =>
                        setParcelForm((p) => ({ ...p, codAmountBdt: Number(e.target.value) }))
                      }
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-md text-xs font-mono-tabular text-[#0F172A] focus:outline-none focus:border-[#059669]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#334155] mb-1">
                      Total Lot (Items)
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={parcelForm.totalLot ?? 1}
                      onChange={(e) =>
                        setParcelForm((p) => ({ ...p, totalLot: Number(e.target.value) || 1 }))
                      }
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-md text-xs font-mono-tabular text-[#0F172A] focus:outline-none focus:border-[#059669]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#334155] mb-1">
                    Item Description
                  </label>
                  <input
                    type="text"
                    value={parcelForm.itemDescription || ''}
                    onChange={(e) =>
                      setParcelForm((p) => ({ ...p, itemDescription: e.target.value }))
                    }
                    placeholder="e.g. Sundarbans Honey 1kg, Hardcover Book"
                    className="w-full h-9 px-3 border border-[#CBD5E1] rounded-md text-xs text-[#0F172A] focus:outline-none focus:border-[#059669]"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs font-medium text-[#334155] mb-1">
                    Delivery Note{' '}
                    {!activeCourier?.sendCustomerNotes && (
                      <span className="text-[#94A3B8] font-normal">
                        (Notes sending disabled in courier settings)
                      </span>
                    )}
                  </label>
                  <input
                    type="text"
                    value={parcelForm.note || ''}
                    onChange={(e) => setParcelForm((p) => ({ ...p, note: e.target.value }))}
                    placeholder="Special rider instruction (e.g. Deliver before 5 PM)"
                    className="w-full h-9 px-3 border border-[#CBD5E1] rounded-md text-xs text-[#0F172A] focus:outline-none focus:border-[#059669]"
                  />
                </div>
              </div>

              <div className="px-5 py-3.5 bg-[#FAFBFD] border-t border-[#E6EAF2] flex items-center justify-between gap-3">
                <span className="text-[11px] text-[#64748B]">
                  Target: <strong className="text-[#0F172A]">{activeCourier?.name}</strong> ·{' '}
                  {activeCourier?.enabled && activeCourier.hasApiKey
                    ? 'Live SteadFast API active'
                    : 'Sandbox mode until API keys are enabled in Settings'}
                </span>
                <button
                  type="submit"
                  disabled={submittingParcel}
                  className="h-9 px-4 bg-[#059669] hover:bg-[#047857] text-white rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                  {submittingParcel ? 'Booking parcel...' : 'Submit Parcel'}
                </button>
              </div>
            </form>
          ) : (
            <section className="bg-white border border-[#E6EAF2] rounded-md overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#E6EAF2] flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 text-xs">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedBulkOrderIds(
                        selectedBulkOrderIds.length === physicalOrders.length
                          ? []
                          : physicalOrders.map((o) => o.id)
                      )
                    }
                    className="text-xs font-medium text-[#2563EB] hover:underline cursor-pointer"
                  >
                    {selectedBulkOrderIds.length === physicalOrders.length
                      ? 'Deselect all'
                      : 'Select all orders'}
                  </button>
                  <span className="text-[#64748B] font-mono-tabular">
                    {selectedBulkOrderIds.length} selected
                  </span>
                </div>
                <button
                  type="button"
                  disabled={selectedBulkOrderIds.length === 0 || submittingBulk}
                  onClick={handleSubmitBulkOrders}
                  className="h-9 px-4 bg-[#059669] hover:bg-[#047857] text-white rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                  {submittingBulk
                    ? 'Sending batch...'
                    : `Dispatch ${selectedBulkOrderIds.length} Parcel(s)`}
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs min-w-[760px]">
                  <thead className="bg-[#F8FAFC] border-b border-[#E6EAF2] text-[#64748B]">
                    <tr>
                      <th className="py-2.5 pl-5 pr-2 w-10">Select</th>
                      <th className="py-2.5 px-3 font-semibold">Invoice</th>
                      <th className="py-2.5 px-3 font-semibold">Recipient</th>
                      <th className="py-2.5 px-3 font-semibold">Address</th>
                      <th className="py-2.5 px-3 font-semibold text-right">COD</th>
                      <th className="py-2.5 px-5 font-semibold text-right">Booking State</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {physicalOrders.map((o) => {
                      const checked = selectedBulkOrderIds.includes(o.id);
                      const alreadyBooked = dispatchedOrderIds.has(o.id);
                      return (
                        <tr key={o.id} className="hover:bg-[#FAFBFD]">
                          <td className="py-3 pl-5 pr-2">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                setSelectedBulkOrderIds((prev) =>
                                  e.target.checked
                                    ? [...prev, o.id]
                                    : prev.filter((id) => id !== o.id)
                                )
                              }
                              className="h-4 w-4 rounded border-[#CBD5E1] text-[#059669] cursor-pointer"
                            />
                          </td>
                          <td className="py-3 px-3 font-mono-tabular font-semibold text-[#0F172A]">
                            {o.orderNumber}
                          </td>
                          <td className="py-3 px-3">
                            <p className="font-medium text-[#0F172A]">{o.customerName}</p>
                            <p className="text-[11px] font-mono-tabular text-[#64748B]">{o.phone}</p>
                          </td>
                          <td className="py-3 px-3 text-[#475569] max-w-xs truncate">
                            {o.address}, {o.division}
                          </td>
                          <td className="py-3 px-3 text-right font-mono-tabular font-semibold text-[#0F172A]">
                            ৳{(o.paymentMethod === 'COD' ? o.totalPayableBdt : 0).toLocaleString()}
                          </td>
                          <td className="py-3 px-5 text-right">
                            <span
                              className={`text-[11px] font-medium ${
                                alreadyBooked ? 'text-[#64748B]' : 'text-[#059669]'
                              }`}
                            >
                              {alreadyBooked ? 'Already booked' : 'Ready to send'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 4: PICKUP REQUESTS & COVERAGE POLICE STATIONS                     */}
      {/* ===================================================================== */}
      {activeSubTab === 'pickup' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
          {/* Left: Schedule Pickup Request + Active Pickups */}
          <div className="space-y-4">
            <form
              onSubmit={handleCreatePickup}
              className="bg-white border border-[#E6EAF2] rounded-md overflow-hidden"
            >
              <div className="px-5 py-3.5 border-b border-[#E6EAF2]">
                <h2 className="text-sm font-semibold text-[#0F172A]">Request Rider Pickup</h2>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Schedule parcel collection from your warehouse or store hub.
                </p>
              </div>
              <div className="p-5 space-y-3.5 text-xs">
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Pickup Address</label>
                  <input
                    type="text"
                    required
                    value={pickupAddress}
                    onChange={(e) => setPickupAddress(e.target.value)}
                    className="w-full h-9 px-3 border border-[#CBD5E1] rounded-md text-[#0F172A]"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-[#334155] mb-1">Contact Name</label>
                    <input
                      type="text"
                      required
                      value={pickupContactName}
                      onChange={(e) => setPickupContactName(e.target.value)}
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-md text-[#0F172A]"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-[#334155] mb-1">Contact Phone</label>
                    <input
                      type="tel"
                      required
                      value={pickupContactPhone}
                      onChange={(e) => setPickupContactPhone(e.target.value)}
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-md font-mono-tabular text-[#0F172A]"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-[#334155] mb-1">
                      Estimated Parcels
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={2000}
                      value={pickupParcelsCount}
                      onChange={(e) => setPickupParcelsCount(Number(e.target.value) || 1)}
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-md font-mono-tabular text-[#0F172A]"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-[#334155] mb-1">Preferred Slot</label>
                    <select
                      value={pickupSlot}
                      onChange={(e) => setPickupSlot(e.target.value)}
                      className="w-full h-9 px-3 bg-white border border-[#CBD5E1] rounded-md text-[#0F172A]"
                    >
                      <option>Today · 12:00 PM – 3:00 PM</option>
                      <option>Today · 3:00 PM – 6:00 PM</option>
                      <option>Tomorrow · 10:00 AM – 1:00 PM</option>
                      <option>Tomorrow · 2:00 PM – 5:00 PM</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Note</label>
                  <input
                    type="text"
                    value={pickupNote}
                    onChange={(e) => setPickupNote(e.target.value)}
                    placeholder="Gate code, parcel weight note..."
                    className="w-full h-9 px-3 border border-[#CBD5E1] rounded-md text-[#0F172A]"
                  />
                </div>
                <div className="pt-1 flex justify-end">
                  <button
                    type="submit"
                    disabled={submittingPickup}
                    className="h-9 px-4 bg-[#059669] hover:bg-[#047857] text-white rounded-md font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {submittingPickup ? 'Scheduling...' : 'Schedule Pickup'}
                  </button>
                </div>
              </div>
            </form>

            <section className="bg-white border border-[#E6EAF2] rounded-md overflow-hidden">
              <div className="px-5 py-3 border-b border-[#E6EAF2] flex items-center justify-between">
                <h3 className="text-xs font-semibold text-[#0F172A] uppercase tracking-[0.04em]">
                  Scheduled Pickup Requests
                </h3>
                <span className="font-mono-tabular text-[11px] text-[#64748B]">
                  {pickupRequests.length}
                </span>
              </div>
              {pickupRequests.length === 0 ? (
                <p className="px-5 py-6 text-xs text-[#64748B] text-center">
                  No pickup requests scheduled yet.
                </p>
              ) : (
                <div className="divide-y divide-[#F1F5F9]">
                  {pickupRequests.map((p) => (
                    <div key={p.id} className="px-5 py-3 flex items-start justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="font-semibold text-[#0F172A]">
                          {p.courierName} · {p.estimatedParcels} parcel(s)
                        </p>
                        <p className="text-[#475569] mt-0.5">{p.pickupAddress}</p>
                        <p className="text-[11px] text-[#64748B] mt-0.5 font-mono-tabular">
                          {p.preferredSlot} · {p.contactPhone}
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-1.5 shrink-0">
                        <span
                          className={`text-[11px] font-semibold capitalize ${
                            p.status === 'picked_up'
                              ? 'text-[#059669]'
                              : p.status === 'cancelled'
                                ? 'text-[#DC2626]'
                                : 'text-[#2563EB]'
                          }`}
                        >
                          {p.status.replace(/_/g, ' ')}
                        </span>
                        {p.status === 'scheduled' && (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleUpdatePickupStatus(p.id, 'picked_up')}
                              className="text-[11px] font-medium text-[#059669] hover:underline cursor-pointer"
                            >
                              Mark picked
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUpdatePickupStatus(p.id, 'cancelled')}
                              className="text-[11px] font-medium text-[#DC2626] hover:underline cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Right: SteadFast Coverage & Police Stations (GET /get_policestations) */}
          <section className="bg-white border border-[#E6EAF2] rounded-md overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E6EAF2] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[#0F172A] flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-[#059669]" aria-hidden="true" />
                  Delivery Coverage & Police Stations
                </h2>
                <p className="text-[11px] text-[#64748B] mt-0.5">
                  Source: {stationsMode === 'live' ? 'Live SteadFast API (/get_policestations)' : 'Bangladesh Hub Directory'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleFetchPoliceStations}
                disabled={loadingStations}
                className="h-8 px-3 bg-white hover:bg-[#F8FAFC] border border-[#E2E8F0] rounded text-xs font-medium text-[#334155] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${loadingStations ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                Sync Stations
              </button>
            </div>

            <div className="px-5 py-3 border-b border-[#F1F5F9]">
              <input
                type="search"
                value={stationSearch}
                onChange={(e) => setStationSearch(e.target.value)}
                placeholder="Search district, thana, or hub code (e.g. Nangalkot, Mirpur, Cumilla)..."
                className="w-full h-8 px-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded text-xs text-[#0F172A] focus:outline-none focus:bg-white focus:border-[#059669]"
              />
            </div>

            <div className="max-h-[460px] overflow-y-auto divide-y divide-[#F1F5F9]">
              {filteredStations.map((st) => (
                <div
                  key={st.id}
                  className="px-5 py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <p className="font-semibold text-[#0F172A]">{st.thana}</p>
                    <p className="text-[11px] text-[#64748B]">
                      {st.district}, {st.division}
                    </p>
                  </div>
                  <div className="text-right font-mono-tabular">
                    <p className="text-[11px] font-semibold text-[#334155]">{st.hubCode}</p>
                    <p className="text-[10px] text-[#059669]">Home & COD</p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 4B: SHIPPING ZONES & DELIVERY RATES (Live Checkout Quote Rules)   */}
      {/* ===================================================================== */}
      {activeSubTab === 'zones' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h1 className="text-xl font-semibold text-[#0F172A]">
                Shipping Zones &amp; Delivery Charges
              </h1>
              <p className="text-xs text-[#64748B] mt-0.5">
                Rules configured here dynamically control storefront checkout shipping fees and free-delivery thresholds.
              </p>
            </div>
            <span className="text-xs font-mono-tabular text-[#64748B]">
              {shippingZones.filter((z) => z.active).length} active zones
            </span>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!zoneForm.name.trim()) return;
              setSavingZone(true);
              try {
                const regions = zoneForm.regionsText
                  .split(',')
                  .map((r) => r.trim())
                  .filter(Boolean);
                await api.createShippingZone({
                  name: zoneForm.name.trim(),
                  regions: regions.length > 0 ? regions : [zoneForm.name.trim()],
                  baseFeeBdt: Number(zoneForm.baseFeeBdt) || 0,
                  freeOverBdt: Number(zoneForm.freeOverBdt) || 0,
                  estimatedDays: zoneForm.estimatedDays.trim() || '2-4 days',
                  codAllowed: zoneForm.codAllowed,
                  active: true,
                });
                setZoneForm({
                  name: '',
                  regionsText: '',
                  baseFeeBdt: 110,
                  freeOverBdt: 1800,
                  estimatedDays: '2-4 days',
                  codAllowed: true,
                });
                await onRefresh();
                onNotice('Shipping zone saved and synced with live checkout calculator.');
              } catch (err) {
                onError(err instanceof Error ? err.message : 'Unable to create shipping zone');
              } finally {
                setSavingZone(false);
              }
            }}
            className="bg-white border border-[#E6EAF2] rounded-md p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end text-xs"
          >
            <div className="lg:col-span-1">
              <label htmlFor="sz-name" className="block font-medium text-[#334155] mb-1">
                Zone Name *
              </label>
              <input
                id="sz-name"
                type="text"
                required
                value={zoneForm.name}
                onChange={(e) => setZoneForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="e.g. Chattogram Metro"
                className="w-full h-9 px-3 border border-[#CBD5E1] rounded-md text-[#0F172A]"
              />
            </div>
            <div className="lg:col-span-2">
              <label htmlFor="sz-regions" className="block font-medium text-[#334155] mb-1">
                Regions (comma separated)
              </label>
              <input
                id="sz-regions"
                type="text"
                value={zoneForm.regionsText}
                onChange={(e) => setZoneForm((f) => ({ ...f, regionsText: e.target.value }))}
                placeholder="Chattogram, Cox's Bazar or *"
                className="w-full h-9 px-3 border border-[#CBD5E1] rounded-md text-[#0F172A]"
              />
            </div>
            <div>
              <label htmlFor="sz-fee" className="block font-medium text-[#334155] mb-1">
                Base Fee (৳)
              </label>
              <input
                id="sz-fee"
                type="number"
                min={0}
                value={zoneForm.baseFeeBdt}
                onChange={(e) => setZoneForm((f) => ({ ...f, baseFeeBdt: Number(e.target.value) }))}
                className="w-full h-9 px-3 border border-[#CBD5E1] rounded-md font-mono-tabular text-[#0F172A]"
              />
            </div>
            <div>
              <label htmlFor="sz-free" className="block font-medium text-[#334155] mb-1">
                Free Over (৳)
              </label>
              <input
                id="sz-free"
                type="number"
                min={0}
                value={zoneForm.freeOverBdt}
                onChange={(e) => setZoneForm((f) => ({ ...f, freeOverBdt: Number(e.target.value) }))}
                className="w-full h-9 px-3 border border-[#CBD5E1] rounded-md font-mono-tabular text-[#0F172A]"
              />
            </div>
            <button
              type="submit"
              disabled={savingZone}
              className="h-9 px-4 bg-[#2563EB] hover:bg-[#1D4ED8] text-white rounded-md font-semibold cursor-pointer disabled:opacity-50"
            >
              {savingZone ? 'Saving...' : 'Add Zone'}
            </button>
          </form>

          <section className="bg-white border border-[#E6EAF2] rounded-md overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[740px]">
              <thead className="bg-[#F8FAFC] border-b border-[#E6EAF2] text-[#64748B]">
                <tr>
                  <th className="py-2.5 px-5 font-semibold">Zone</th>
                  <th className="py-2.5 px-4 font-semibold">Covered Regions</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Base Fee</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Free Threshold</th>
                  <th className="py-2.5 px-4 font-semibold">ETA</th>
                  <th className="py-2.5 px-4 font-semibold">Status</th>
                  <th className="py-2.5 px-5 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {shippingZones.map((zone) => (
                  <tr key={zone.id} className="hover:bg-[#FAFBFD]">
                    <td className="py-3 px-5 font-semibold text-[#0F172A]">{zone.name}</td>
                    <td className="py-3 px-4 text-[#475569]">{zone.regions.join(', ')}</td>
                    <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-[#0F172A]">
                      ৳{zone.baseFeeBdt.toLocaleString('en-US')}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular text-[#475569]">
                      ৳{zone.freeOverBdt.toLocaleString('en-US')}
                    </td>
                    <td className="py-3 px-4 text-[#64748B]">{zone.estimatedDays}</td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={async () => {
                          await api.updateShippingZone(zone.id, { active: !zone.active });
                          await onRefresh();
                          onNotice(`Zone "${zone.name}" ${!zone.active ? 'activated' : 'paused'}.`);
                        }}
                        className={`px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                          zone.active
                            ? 'bg-[#ECFDF5] text-[#047857]'
                            : 'bg-[#F1F5F9] text-[#64748B]'
                        }`}
                      >
                        {zone.active ? 'Active' : 'Paused'}
                      </button>
                    </td>
                    <td className="py-3 px-5 text-right">
                      <button
                        type="button"
                        onClick={async () => {
                          await api.deleteShippingZone(zone.id);
                          await onRefresh();
                          onNotice(`Removed shipping zone "${zone.name}".`);
                        }}
                        className="text-[#DC2626] hover:underline font-medium cursor-pointer"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 5: RETURN REQUESTS (POST /create_return_request & sync)           */}
      {/* ===================================================================== */}
      {activeSubTab === 'returns' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h1 className="text-xl font-semibold text-[#0F172A]">Courier Return Requests</h1>
              <p className="text-xs text-[#64748B] mt-0.5">
                Initiate and track parcel returns via SteadFast Return Request API.
              </p>
            </div>
            <button
              type="button"
              onClick={handleSyncReturns}
              disabled={syncingReturns}
              className="h-9 px-3.5 bg-white hover:bg-[#F8FAFC] border border-[#E2E8F0] rounded-md text-xs font-medium text-[#334155] inline-flex items-center gap-1.5 self-start cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${syncingReturns ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {syncingReturns ? 'Syncing...' : 'Sync from SteadFast'}
            </button>
          </div>

          <form
            onSubmit={handleCreateReturnForm}
            className="bg-white border border-[#E6EAF2] rounded-md p-5 grid grid-cols-1 md:grid-cols-4 gap-3 items-end text-xs"
          >
            <div>
              <label className="block font-medium text-[#334155] mb-1">Identifier Type</label>
              <select
                value={returnLookupType}
                onChange={(e) =>
                  setReturnLookupType(
                    e.target.value as 'consignmentId' | 'invoice' | 'trackingCode'
                  )
                }
                className="w-full h-9 px-3 bg-white border border-[#CBD5E1] rounded-md text-[#0F172A]"
              >
                <option value="consignmentId">Consignment ID</option>
                <option value="invoice">Invoice Number</option>
                <option value="trackingCode">Tracking Code</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-[#334155] mb-1">Identifier Value *</label>
              <input
                type="text"
                required
                value={returnLookupValue}
                onChange={(e) => setReturnLookupValue(e.target.value)}
                placeholder="e.g. 323453082 or BM-2026-1001"
                className="w-full h-9 px-3 border border-[#CBD5E1] rounded-md font-mono-tabular text-[#0F172A]"
              />
            </div>
            <div>
              <label className="block font-medium text-[#334155] mb-1">Reason</label>
              <input
                type="text"
                value={returnReason}
                onChange={(e) => setReturnReason(e.target.value)}
                placeholder="Customer unreachable / wrong address"
                className="w-full h-9 px-3 border border-[#CBD5E1] rounded-md text-[#0F172A]"
              />
            </div>
            <button
              type="submit"
              disabled={submittingReturn}
              className="h-9 px-4 bg-[#0F172A] hover:bg-[#1E293B] text-white rounded-md font-semibold cursor-pointer disabled:opacity-50"
            >
              {submittingReturn ? 'Submitting...' : 'Create Return Request'}
            </button>
          </form>

          <section className="bg-white border border-[#E6EAF2] rounded-md overflow-hidden">
            {returnRequests.length === 0 ? (
              <p className="px-5 py-10 text-xs text-[#64748B] text-center">
                No courier return requests logged yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs min-w-[680px]">
                  <thead className="bg-[#F8FAFC] border-b border-[#E6EAF2] text-[#64748B]">
                    <tr>
                      <th className="py-2.5 px-5 font-semibold">Consignment / Invoice</th>
                      <th className="py-2.5 px-4 font-semibold">Courier</th>
                      <th className="py-2.5 px-4 font-semibold">Reason</th>
                      <th className="py-2.5 px-4 font-semibold">Status</th>
                      <th className="py-2.5 px-5 font-semibold text-right">Created</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {returnRequests.map((r) => {
                      const dt = formatDateSplit(r.createdAt);
                      return (
                        <tr key={r.id}>
                          <td className="py-3 px-5 font-mono-tabular">
                            <p className="font-semibold text-[#0F172A]">
                              {r.consignmentId || r.trackingCode || '—'}
                            </p>
                            {r.invoice && (
                              <p className="text-[11px] text-[#64748B]">{r.invoice}</p>
                            )}
                          </td>
                          <td className="py-3 px-4 text-[#334155]">
                            {r.courierName}{' '}
                            <span className="text-[10px] text-[#94A3B8]">({r.mode})</span>
                          </td>
                          <td className="py-3 px-4 text-[#475569]">{r.reason}</td>
                          <td className="py-3 px-4 capitalize font-semibold text-[#B45309]">
                            {r.status}
                          </td>
                          <td className="py-3 px-5 text-right font-mono-tabular text-[#64748B]">
                            {dt.date}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 6: PAYMENTS & COD RECONCILIATION (GET /payments)                  */}
      {/* ===================================================================== */}
      {activeSubTab === 'payments' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h1 className="text-xl font-semibold text-[#0F172A]">COD Payments & Settlements</h1>
              <p className="text-xs text-[#64748B] mt-0.5">
                Reconcile delivered COD collections, delivery fees, and live SteadFast payout statements.
              </p>
            </div>
            <button
              type="button"
              onClick={handleSyncPayments}
              disabled={syncingPayments}
              className="h-9 px-3.5 bg-white hover:bg-[#F8FAFC] border border-[#E2E8F0] rounded-md text-xs font-medium text-[#334155] inline-flex items-center gap-1.5 self-start cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${syncingPayments ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {syncingPayments ? 'Syncing...' : 'Sync SteadFast Payments'}
            </button>
          </div>

          <section className="bg-white border border-[#E6EAF2] rounded-md overflow-hidden">
            {displayedPayments.length === 0 ? (
              <p className="px-5 py-10 text-xs text-[#64748B] text-center">
                No settled COD payouts yet. Deliver parcels or sync live SteadFast payment statements.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs min-w-[740px]">
                  <thead className="bg-[#F8FAFC] border-b border-[#E6EAF2] text-[#64748B]">
                    <tr>
                      <th className="py-2.5 px-5 font-semibold">Statement Ref</th>
                      <th className="py-2.5 px-4 font-semibold">Courier</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Parcels</th>
                      <th className="py-2.5 px-4 font-semibold text-right">COD Collected</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Charges</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Net Payout</th>
                      <th className="py-2.5 px-5 font-semibold text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {displayedPayments.map((pay) => (
                      <tr key={pay.id}>
                        <td className="py-3 px-5 font-mono-tabular font-semibold text-[#0F172A]">
                          {pay.paymentRef}
                          <span className="block text-[11px] font-sans font-normal text-[#64748B]">
                            {pay.method}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-[#334155]">{pay.courierName}</td>
                        <td className="py-3 px-4 text-right font-mono-tabular text-[#475569]">
                          {pay.parcelCount}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular text-[#0F172A]">
                          ৳{pay.codCollectedTotalBdt.toLocaleString()}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular text-[#64748B]">
                          -৳{pay.deliveryChargeTotalBdt.toLocaleString()}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular font-bold text-[#047857]">
                          ৳{pay.amountBdt.toLocaleString()}
                        </td>
                        <td className="py-3 px-5 text-right">
                          <span
                            className={`text-[11px] font-semibold capitalize ${
                              pay.status === 'paid' ? 'text-[#059669]' : 'text-[#B45309]'
                            }`}
                          >
                            {pay.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 7: SETTINGS & API (Full SteadFast + 6 BD Couriers + Invoice Hub)  */}
      {/* ===================================================================== */}
      {activeSubTab === 'settings' && (
        <AdminCourierView
          overview={overview}
          onRefresh={onRefresh}
          onNotice={onNotice}
          onError={onError}
          embedded
        />
      )}

      {/* ===================================================================== */}
      {/* SLIDE-OVER CONSIGNMENT DETAIL DRAWER (`View >`)                       */}
      {/* ===================================================================== */}
      {viewedDispatch && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="parcel-drawer-title"
          className="fixed inset-0 z-50 flex justify-end bg-[#0F172A]/40"
        >
          <div
            className="flex-1"
            onClick={() => setViewedDispatchId(null)}
            aria-hidden="true"
          />
          <aside className="w-full max-w-lg bg-white h-full border-l border-[#E6EAF2] shadow-2xl flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E6EAF2] flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] text-[#64748B] font-medium">
                  {viewedDispatch.courierName} · {viewedDispatch.mode === 'live' ? 'Live API' : 'Sandbox'}
                </p>
                <h2
                  id="parcel-drawer-title"
                  className="text-base font-bold font-mono-tabular text-[#0F172A] truncate"
                >
                  Consignment #{viewedDispatch.consignmentId}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setViewedDispatchId(null)}
                aria-label="Close consignment details"
                className="p-1.5 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleSyncDrawerParcel(viewedDispatch)}
                  disabled={drawerSyncing}
                  className="h-8 px-3 bg-[#ECFDF5] hover:bg-[#D1FAE5] border border-[#A7F3D0] text-[#047857] rounded font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${drawerSyncing ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  {drawerSyncing ? 'Syncing...' : 'Sync Live Status'}
                </button>
                <button
                  type="button"
                  onClick={() => setInvoiceModalDispatch(viewedDispatch)}
                  className="h-8 px-3 bg-white hover:bg-[#F8FAFC] border border-[#E2E8F0] text-[#334155] rounded font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                  Print Label
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerReturnOpen((v) => !v)}
                  className="h-8 px-3 bg-white hover:bg-[#FEF2F2] border border-[#E2E8F0] hover:border-[#FECACA] text-[#B91C1C] rounded font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  Return Request
                </button>
              </div>

              {/* Inline Return Request Box */}
              {drawerReturnOpen && (
                <div className="p-3.5 bg-[#FEF2F2] border border-[#FECACA] rounded-md space-y-2.5">
                  <p className="font-semibold text-[#991B1B]">
                    Submit SteadFast Return Request
                  </p>
                  <input
                    type="text"
                    value={drawerReturnReason}
                    onChange={(e) => setDrawerReturnReason(e.target.value)}
                    placeholder="Reason for return (e.g. Customer declined parcel)"
                    className="w-full h-8 px-2.5 bg-white border border-[#FCA5A5] rounded text-xs text-[#0F172A]"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setDrawerReturnOpen(false)}
                      className="h-7 px-2.5 text-xs text-[#475569] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={submittingReturn}
                      onClick={() => handleCreateReturnFromDrawer(viewedDispatch)}
                      className="h-7 px-3 bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {submittingReturn ? 'Sending...' : 'Confirm Return'}
                    </button>
                  </div>
                </div>
              )}

              {/* Status & Settlement Controls */}
              <div className="grid grid-cols-2 gap-3 p-3.5 bg-[#F8FAFC] border border-[#E6EAF2] rounded-md">
                <div>
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                    Delivery Status
                  </label>
                  <select
                    disabled={drawerUpdating}
                    value={viewedDispatch.status}
                    onChange={(e) =>
                      handleUpdateDrawerDispatch(viewedDispatch.id, { status: e.target.value })
                    }
                    className="w-full h-8 px-2 bg-white border border-[#CBD5E1] rounded text-xs text-[#0F172A]"
                  >
                    <option value="pending">Pending</option>
                    <option value="in_review">In review</option>
                    <option value="delivered_approval_pending">Approval pending</option>
                    <option value="delivered">Delivered</option>
                    <option value="partial_delivered">Partial delivery</option>
                    <option value="cancelled">Cancelled</option>
                    <option value="hold">On hold</option>
                    <option value="return_requested">Return requested</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                    Settlement Status
                  </label>
                  <select
                    disabled={drawerUpdating}
                    value={viewedDispatch.settlementStatus || 'pending'}
                    onChange={(e) =>
                      handleUpdateDrawerDispatch(viewedDispatch.id, {
                        settlementStatus: e.target.value as 'pending' | 'cleared',
                      })
                    }
                    className="w-full h-8 px-2 bg-white border border-[#CBD5E1] rounded text-xs text-[#0F172A]"
                  >
                    <option value="pending">Pending</option>
                    <option value="cleared">Cleared</option>
                  </select>
                </div>
              </div>

              {/* Recipient & Parcel Info */}
              <div className="border border-[#E6EAF2] rounded-md divide-y divide-[#F1F5F9]">
                <div className="px-4 py-2.5 flex justify-between gap-4">
                  <span className="text-[#64748B]">Invoice</span>
                  <span className="font-mono-tabular font-semibold text-[#0F172A]">
                    {viewedDispatch.orderNumber}
                  </span>
                </div>
                <div className="px-4 py-2.5 flex justify-between gap-4">
                  <span className="text-[#64748B]">Tracking Code</span>
                  <span className="font-mono-tabular font-semibold text-[#0F172A]">
                    {viewedDispatch.trackingCode}
                  </span>
                </div>
                <div className="px-4 py-2.5 flex justify-between gap-4">
                  <span className="text-[#64748B]">Recipient</span>
                  <span className="font-semibold text-[#0F172A] text-right">
                    {viewedDispatch.recipientName} ({viewedDispatch.recipientPhone})
                  </span>
                </div>
                <div className="px-4 py-2.5 flex justify-between gap-4">
                  <span className="text-[#64748B] shrink-0">Address</span>
                  <span className="text-[#334155] text-right">
                    {viewedDispatch.recipientAddress}
                  </span>
                </div>
                <div className="px-4 py-2.5 flex justify-between gap-4">
                  <span className="text-[#64748B]">Delivery Type</span>
                  <span className="text-[#0F172A] font-medium">
                    {viewedDispatch.deliveryType === 1 ? 'Pick-n-Drop (Hub)' : 'Home Delivery'}
                  </span>
                </div>
                <div className="px-4 py-2.5 flex justify-between gap-4">
                  <span className="text-[#64748B]">COD / Est. Charge</span>
                  <span className="font-mono-tabular font-semibold text-[#0F172A]">
                    ৳{viewedDispatch.codAmountBdt.toLocaleString()} / ৳
                    {(
                      viewedDispatch.deliveryChargeBdt ??
                      estimateBdCourierDeliveryChargeBdt(
                        viewedDispatch.recipientAddress,
                        viewedDispatch.codAmountBdt,
                        viewedDispatch.deliveryType ?? 0
                      )
                    ).toLocaleString()}
                  </span>
                </div>
                {viewedDispatch.itemDescription && (
                  <div className="px-4 py-2.5 flex justify-between gap-4">
                    <span className="text-[#64748B] shrink-0">Items</span>
                    <span className="text-[#334155] text-right">
                      {viewedDispatch.itemDescription}
                    </span>
                  </div>
                )}
                {viewedDispatch.note && (
                  <div className="px-4 py-2.5 flex justify-between gap-4">
                    <span className="text-[#64748B] shrink-0">Note</span>
                    <span className="text-[#334155] text-right">{viewedDispatch.note}</span>
                  </div>
                )}
              </div>

              {/* Tracking History */}
              <div>
                <h3 className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[#64748B] mb-2.5">
                  Tracking Timeline
                </h3>
                <div className="space-y-2.5 border-l border-[#E2E8F0] pl-3.5 ml-1.5">
                  {(viewedDispatch.statusHistory && viewedDispatch.statusHistory.length > 0
                    ? viewedDispatch.statusHistory
                    : [
                        {
                          status: viewedDispatch.status,
                          note: `Consignment created on ${viewedDispatch.courierName}`,
                          at: viewedDispatch.createdAt,
                        },
                      ]
                  ).map((ev, i) => {
                    const dt = formatDateSplit(ev.at);
                    return (
                      <div key={i} className="relative">
                        <span
                          aria-hidden="true"
                          className="w-2 h-2 rounded-full bg-[#059669] absolute -left-[18.5px] top-1"
                        />
                        <p className="font-semibold text-[#0F172A] capitalize">
                          {ev.status.replace(/_/g, ' ')}
                        </p>
                        <p className="text-[#475569] mt-0.5">{ev.note}</p>
                        <p className="text-[10px] font-mono-tabular text-[#94A3B8] mt-0.5">
                          {dt.date} · {dt.time}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* ===================================================================== */}
      {/* PRINTABLE COURIER SHIPPING LABEL / INVOICE MODAL                      */}
      {/* ===================================================================== */}
      {invoiceModalDispatch && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="courier-label-modal-title"
          className="fixed inset-0 z-50 bg-[#0F172A]/50 flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="bg-white border border-[#E6EAF2] rounded-md shadow-xl w-full max-w-2xl overflow-hidden my-auto">
            <div className="px-5 py-3.5 border-b border-[#E6EAF2] flex items-center justify-between print:hidden">
              <h2 id="courier-label-modal-title" className="text-sm font-semibold text-[#0F172A]">
                Courier Shipping Invoice — #{invoiceModalDispatch.consignmentId}
              </h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="h-8 px-3 bg-[#059669] hover:bg-[#047857] text-white rounded text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                  Print Label
                </button>
                <button
                  type="button"
                  onClick={() => setInvoiceModalDispatch(null)}
                  aria-label="Close label modal"
                  className="p-1 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="p-6 space-y-5 text-[#0F172A]">
              <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#E2E8F0]">
                <div className="flex items-start gap-3">
                  {invoiceSettings.businessLogoUrl && (
                    <img
                      src={invoiceSettings.businessLogoUrl}
                      alt={invoiceSettings.businessName}
                      className="w-16 h-16 object-contain border border-[#E2E8F0] rounded p-1 shrink-0"
                    />
                  )}
                  <div>
                    <h3 className="text-lg font-bold">{invoiceSettings.businessName}</h3>
                    <p className="text-xs text-[#475569] mt-0.5">{invoiceSettings.businessAddress}</p>
                    <p className="text-xs text-[#475569] font-mono-tabular">
                      {invoiceSettings.businessNumber} · {invoiceSettings.businessEmail}
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-[11px] uppercase tracking-wider text-[#64748B] font-semibold">
                    {invoiceModalDispatch.courierName}
                  </p>
                  <p className="text-base font-bold font-mono-tabular mt-0.5">
                    CID: {invoiceModalDispatch.consignmentId}
                  </p>
                  <p className="text-[11px] text-[#64748B] font-mono-tabular">
                    Invoice: {invoiceModalDispatch.orderNumber}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div className="border border-[#E2E8F0] rounded p-3.5 space-y-1">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                    Deliver To
                  </p>
                  <p className="font-semibold text-sm">{invoiceModalDispatch.recipientName}</p>
                  <p className="font-mono-tabular text-[#334155]">
                    {invoiceModalDispatch.recipientPhone}
                  </p>
                  <p className="text-[#475569]">{invoiceModalDispatch.recipientAddress}</p>
                </div>
                <div className="border border-[#E2E8F0] rounded p-3.5 flex flex-col justify-between">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                      Cash on Delivery (COD)
                    </p>
                    <p className="text-2xl font-bold font-mono-tabular mt-1">
                      ৳{invoiceModalDispatch.codAmountBdt.toLocaleString()}
                    </p>
                  </div>
                  {invoiceModalDispatch.note && (
                    <p className="text-[11px] text-[#475569] mt-2 pt-2 border-t border-[#F1F5F9]">
                      Note: {invoiceModalDispatch.note}
                    </p>
                  )}
                </div>
              </div>

              {invoiceSettings.termsAndConditions && (
                <div className="pt-3 border-t border-[#E2E8F0]">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#64748B]">
                    Terms & Conditions
                  </p>
                  <p className="text-[11px] text-[#475569] mt-1 leading-relaxed">
                    {invoiceSettings.termsAndConditions}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
