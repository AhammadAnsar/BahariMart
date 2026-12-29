import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Download,
  FileDown,
  Package,
  PhoneCall,
  Plus,
  ShieldAlert,
  Wallet,
} from 'lucide-react';
import type { AdminOverviewPayload } from '../../types/commerce';
import type { AdminTabRoute } from '../../shared/router';
import {
  buildDashboardReportCsv,
  computeAdminAnalytics,
  type BangladeshMapDivision,
  type ChartGranularity,
  type DashboardTimeframe,
} from '../../shared/adminAnalytics';
import {
  BangladeshRevenueMap,
  KpiTrendSparkline,
  RevenueOrdersChart,
} from './AdminCharts';
import { NewOrderModal } from './NewOrderModal';

interface AdminOverviewViewProps {
  overview: AdminOverviewPayload;
  onInspectProduct: (title: string) => void;
  onOpenTab: (tab: AdminTabRoute) => void;
  onOpenIncompleteCheckouts?: () => void;
  onOpenReturns?: () => void;
  onOrderCreated: (orderNumber: string) => Promise<void>;
}

const TIMEFRAME_OPTIONS: Array<{ id: DashboardTimeframe; label: string }> = [
  { id: '7d', label: '7D' },
  { id: '30d', label: '30D' },
  { id: '90d', label: '90D' },
  { id: 'all', label: 'All Time' },
];

const GRANULARITY_OPTIONS: Array<{ id: ChartGranularity; label: string }> = [
  { id: 'daily', label: 'Daily' },
  { id: 'weekly', label: 'Weekly' },
  { id: 'monthly', label: 'Monthly' },
];

const SYSTEM_BAR_COLOR: Record<'physical' | 'book' | 'digital', string> = {
  physical: 'bg-[#2563EB]',
  book: 'bg-[#D97706]',
  digital: 'bg-[#0D9488]',
};

const KPI_SPARK_COLOR: Record<'revenue' | 'orders' | 'aov' | 'fulfillment', string> = {
  revenue: '#2563EB',
  orders: '#0D9488',
  aov: '#475569',
  fulfillment: '#16A34A',
};

export function AdminOverviewView({
  overview,
  onInspectProduct,
  onOpenTab,
  onOpenIncompleteCheckouts,
  onOpenReturns,
  onOrderCreated,
}: AdminOverviewViewProps) {
  const [timeframe, setTimeframe] = useState<DashboardTimeframe>('all');
  const [granularity, setGranularity] = useState<ChartGranularity>('daily');
  const [metricMode, setMetricMode] = useState<'revenue' | 'orders'>('revenue');
  const [selectedDivision, setSelectedDivision] = useState<BangladeshMapDivision | null>(null);
  const [newOrderOpen, setNewOrderOpen] = useState(false);

  const analytics = useMemo(
    () => computeAdminAnalytics(overview, Date.now(), timeframe),
    [overview, timeframe]
  );

  const glanceStats = useMemo(() => {
    const subs = overview.subOrders || [];
    const delivered = subs.filter((s) => s.status === 'DELIVERED').length;
    const inTransit = subs.filter((s) => s.status === 'SHIPPED' || s.status === 'PACKED').length;
    const pending = subs.filter((s) => s.status === 'PENDING' || s.status === 'CONFIRMED').length;
    const cancelled = subs.filter((s) => s.status === 'CANCELLED' || s.status === 'REFUNDED').length;
    const total = Math.max(1, delivered + inTransit + pending + cancelled);

    const paidOrdersTotal = overview.orders
      .filter((o) => o.paymentStatus === 'PAID')
      .reduce((sum, o) => sum + o.totalPayableBdt, 0);
    const codDueTotal = Math.max(0, analytics.totals.grossRevenueBdt - paidOrdersTotal);

    const lowStockProducts = overview.products.filter((p) =>
      p.variants.some((v) => v.stock <= 5)
    ).length;

    const activeIncomplete = (overview.incompleteCheckouts || []).filter(
      (c) => c.status === 'STARTED' || c.status === 'CONTACTED'
    ).length;

    const pendingConfirmCalls = overview.orders.filter((o) => {
      const orderSubs = subs.filter((s) => s.orderId === o.id);
      return orderSubs.some((s) => s.status === 'PENDING');
    }).length;

    const pendingShipments = subs.filter(
      (s) => s.status === 'CONFIRMED' || s.status === 'PACKED'
    ).length;

    const pendingSellers = (overview.sellers || []).filter(
      (s) => !s.verified || s.status === 'PENDING'
    ).length;

    const unresolvedReturns = (overview.returns || []).filter(
      (r) => r.status === 'PENDING'
    ).length;

    const pendingSettlements = (overview.settlements || []).filter(
      (s) => s.status === 'REQUESTED'
    ).length;

    const pendingReviewsAndSupport =
      (overview.reviews || []).filter((r) => r.status === 'PENDING').length +
      (overview.formSubmissions || []).filter((f) => f.status === 'NEW').length;

    return {
      delivered,
      inTransit,
      pending,
      cancelled,
      total,
      paidOrdersTotal,
      codDueTotal,
      lowStockProducts,
      activeIncomplete,
      pendingConfirmCalls,
      pendingShipments,
      pendingSellers,
      unresolvedReturns,
      pendingSettlements,
      pendingReviewsAndSupport,
    };
  }, [overview, analytics.totals.grossRevenueBdt]);

  const chartSeries =
    granularity === 'daily'
      ? analytics.dailySeries
      : granularity === 'weekly'
        ? analytics.weeklySeries
        : analytics.monthlySeries;

  const handleExportReport = () => {
    const csv = buildDashboardReportCsv(analytics);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `baharimart-dashboard-${timeframe}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5 max-w-[1480px] mx-auto">
      {/* Executive Header Row */}
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold tracking-tight text-[#0F172A]">
            Dashboard Overview
          </h1>
          <p className="text-[12.5px] text-[#64748B] mt-0.5 tabular-nums">
            Live calculations across {overview.orders.length.toLocaleString('en-US')} order
            {overview.orders.length === 1 ? '' : 's'} ·{' '}
            {analytics.catalogPulse.activeProducts.toLocaleString('en-US')} active product
            {analytics.catalogPulse.activeProducts === 1 ? '' : 's'} ·{' '}
            {analytics.catalogPulse.customersCount.toLocaleString('en-US')} customer
            {analytics.catalogPulse.customersCount === 1 ? '' : 's'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Interactive Timeframe Segmented Control */}
          <div
            role="tablist"
            aria-label="Dashboard timeframe"
            className="inline-flex items-center p-0.5 bg-[#E9EEF5] rounded-lg"
          >
            {TIMEFRAME_OPTIONS.map((opt) => {
              const active = timeframe === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTimeframe(opt.id)}
                  className={`h-8 px-3 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white text-[#0F172A] shadow-xs'
                      : 'text-[#64748B] hover:text-[#0F172A]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleExportReport}
            className="h-9 px-3.5 rounded-lg border border-[#E6EAF2] bg-white hover:bg-[#F8FAFC] text-xs font-medium text-[#334155] inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 text-[#64748B]" aria-hidden="true" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={() => setNewOrderOpen(true)}
            className="h-9 px-4 rounded-lg bg-[#2D49CE] hover:bg-[#1B2B85] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>New Order</span>
          </button>
        </div>
      </header>

      {/* HelloSquare Glance Strip: Deep Navy Hero Sales Card + Order Statistics Donut + Needs Attention */}
      <section
        aria-label="Executive operations glance"
        className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch"
      >
        {/* 1. Deep Navy Hero Sales Card */}
        <article className="lg:col-span-4 rounded-2xl bg-[#1B2B85] text-white p-5 sm:p-6 flex flex-col justify-between gap-5 shadow-[0_6px_20px_rgba(27,43,133,0.18)]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[12px] font-medium text-white/75">Total Gross Sales</p>
              <p className="mt-1.5 text-[30px] leading-none font-bold tracking-tight font-mono-tabular">
                ৳{analytics.totals.grossRevenueBdt.toLocaleString('en-US')}
              </p>
              <p className="mt-2 text-[11.5px] text-white/75 tabular-nums">
                {overview.orders.length.toLocaleString('en-US')} total orders · Net Payout ৳
                {analytics.totals.netPayoutBdt.toLocaleString('en-US')}
              </p>
            </div>
            <span className="h-11 w-11 rounded-xl bg-[#34BF87] text-white flex items-center justify-center shrink-0 shadow-sm">
              <Wallet className="w-5 h-5" aria-hidden="true" />
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-3 border-t border-white/15">
            <div className="rounded-xl bg-white/10 px-3 py-2.5">
              <p className="text-[10.5px] text-white/70">Prepaid / Settled</p>
              <p className="text-[14px] font-bold font-mono-tabular mt-0.5">
                ৳{glanceStats.paidOrdersTotal.toLocaleString('en-US')}
              </p>
            </div>
            <div className="rounded-xl bg-white/10 px-3 py-2.5">
              <p className="text-[10.5px] text-white/70">COD / Receivables</p>
              <p className="text-[14px] font-bold font-mono-tabular mt-0.5">
                ৳{glanceStats.codDueTotal.toLocaleString('en-US')}
              </p>
            </div>
          </div>
        </article>

        {/* 2. Order Statistics Donut Card */}
        <article className="lg:col-span-4 rounded-2xl bg-white border border-[#E3E6EE] p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-[14px] font-semibold text-[#02061D]">Order Statistics</h2>
              <p className="text-[11.5px] text-[#636B7D]">Live fulfillment split</p>
            </div>
            <button
              type="button"
              onClick={() => onOpenTab('operations')}
              className="text-[11.5px] font-semibold text-[#2D49CE] hover:underline cursor-pointer"
            >
              View Orders
            </button>
          </div>

          <div className="flex items-center gap-5">
            {(() => {
              const r = 34;
              const c = 2 * Math.PI * r;
              const delivLen = (glanceStats.delivered / glanceStats.total) * c;
              const transitLen = (glanceStats.inTransit / glanceStats.total) * c;
              const pendLen = (glanceStats.pending / glanceStats.total) * c;
              const cancLen = (glanceStats.cancelled / glanceStats.total) * c;
              return (
                <div className="relative w-24 h-24 shrink-0 flex items-center justify-center">
                  <svg viewBox="0 0 88 88" className="w-24 h-24 -rotate-90" aria-hidden="true">
                    <circle cx="44" cy="44" r={r} fill="none" stroke="#F1F3F8" strokeWidth="10" />
                    <circle
                      cx="44"
                      cy="44"
                      r={r}
                      fill="none"
                      stroke="#34BF87"
                      strokeWidth="10"
                      strokeDasharray={`${delivLen} ${c}`}
                      strokeDashoffset={0}
                    />
                    <circle
                      cx="44"
                      cy="44"
                      r={r}
                      fill="none"
                      stroke="#2D49CE"
                      strokeWidth="10"
                      strokeDasharray={`${transitLen} ${c}`}
                      strokeDashoffset={-delivLen}
                    />
                    <circle
                      cx="44"
                      cy="44"
                      r={r}
                      fill="none"
                      stroke="#F2852A"
                      strokeWidth="10"
                      strokeDasharray={`${pendLen} ${c}`}
                      strokeDashoffset={-(delivLen + transitLen)}
                    />
                    <circle
                      cx="44"
                      cy="44"
                      r={r}
                      fill="none"
                      stroke="#E5484D"
                      strokeWidth="10"
                      strokeDasharray={`${cancLen} ${c}`}
                      strokeDashoffset={-(delivLen + transitLen + pendLen)}
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-base font-bold font-mono-tabular text-[#02061D] leading-none">
                      {overview.subOrders.length}
                    </span>
                    <span className="text-[9.5px] text-[#636B7D] mt-0.5">Parcels</span>
                  </div>
                </div>
              );
            })()}

            <div className="flex-1 grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
              <div className="flex items-center justify-between gap-1.5">
                <span className="inline-flex items-center gap-1.5 text-[#444B5E]">
                  <span className="h-2 w-2 rounded-full bg-[#34BF87]" />
                  Delivered
                </span>
                <span className="font-mono-tabular font-semibold text-[#02061D]">
                  {glanceStats.delivered}
                </span>
              </div>
              <div className="flex items-center justify-between gap-1.5">
                <span className="inline-flex items-center gap-1.5 text-[#444B5E]">
                  <span className="h-2 w-2 rounded-full bg-[#2D49CE]" />
                  In Transit
                </span>
                <span className="font-mono-tabular font-semibold text-[#02061D]">
                  {glanceStats.inTransit}
                </span>
              </div>
              <div className="flex items-center justify-between gap-1.5">
                <span className="inline-flex items-center gap-1.5 text-[#444B5E]">
                  <span className="h-2 w-2 rounded-full bg-[#F2852A]" />
                  Pending
                </span>
                <span className="font-mono-tabular font-semibold text-[#02061D]">
                  {glanceStats.pending}
                </span>
              </div>
              <div className="flex items-center justify-between gap-1.5">
                <span className="inline-flex items-center gap-1.5 text-[#444B5E]">
                  <span className="h-2 w-2 rounded-full bg-[#E5484D]" />
                  Cancelled
                </span>
                <span className="font-mono-tabular font-semibold text-[#02061D]">
                  {glanceStats.cancelled}
                </span>
              </div>
            </div>
          </div>
        </article>

        {/* 3. Needs Your Attention Card (HelloSquare Action Stack) */}
        <article className="lg:col-span-4 rounded-2xl bg-white border border-[#E3E6EE] p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[14px] font-semibold text-[#02061D]">Needs Your Attention</h2>
            <button
              type="button"
              onClick={() => onOpenTab('fraud-check')}
              className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#2D49CE] hover:underline cursor-pointer"
            >
              <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Fraud Check</span>
            </button>
          </div>

          <div className="space-y-2">
            <button
              type="button"
              onClick={() =>
                onOpenIncompleteCheckouts
                  ? onOpenIncompleteCheckouts()
                  : onOpenTab('operations')
              }
              className="w-full px-3 py-2.5 rounded-xl bg-[#FFF4EB] hover:bg-[#FFE8D5] border border-[#FDD6B5] flex items-center justify-between gap-2 text-left transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 text-xs font-medium text-[#9A4A00]">
                <PhoneCall className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Incomplete checkouts to recover</span>
              </span>
              <span className="px-2 py-0.5 rounded-full bg-[#F2852A] text-white text-[11px] font-mono-tabular font-bold">
                {glanceStats.activeIncomplete}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onOpenTab('operations')}
              className="w-full px-3 py-2.5 rounded-xl bg-[#E7ECFE]/70 hover:bg-[#E7ECFE] border border-[#C9D3FC] flex items-center justify-between gap-2 text-left transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 text-xs font-medium text-[#1B2B85]">
                <Package className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Orders pending confirmation call</span>
              </span>
              <span className="px-2 py-0.5 rounded-full bg-[#2D49CE] text-white text-[11px] font-mono-tabular font-bold">
                {glanceStats.pendingConfirmCalls}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onOpenTab('products')}
              className="w-full px-3 py-2.5 rounded-xl bg-[#FDECEC]/70 hover:bg-[#FDECEC] border border-[#F9C6C8] flex items-center justify-between gap-2 text-left transition-colors cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 text-xs font-medium text-[#C42B31]">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Low-stock catalog items</span>
              </span>
              <span className="px-2 py-0.5 rounded-full bg-[#E5484D] text-white text-[11px] font-mono-tabular font-bold">
                {glanceStats.lowStockProducts}
              </span>
            </button>
          </div>
        </article>
      </section>

      {/* Unified Action Inbox — Live Operational Queues */}
      <section
        aria-label="Action Inbox"
        data-testid="admin-action-inbox"
        className="bg-white border border-[#E5E4DF] rounded-xl p-4 sm:p-5 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[14px] font-semibold text-[#0F172A]">Action Inbox</h2>
            <p className="text-[11.5px] text-[#64748B]">
              Real-time operational queues across orders, inventory, sellers, returns, finance, and customer support
            </p>
          </div>
          <span className="text-[11px] font-mono-tabular font-semibold text-[#14532D] bg-[#ECFDF5] border border-[#BBF7D0] px-2.5 py-1 rounded-md">
            {(
              glanceStats.pendingConfirmCalls +
              glanceStats.pendingShipments +
              glanceStats.lowStockProducts +
              glanceStats.pendingSellers +
              glanceStats.unresolvedReturns +
              glanceStats.pendingSettlements +
              glanceStats.activeIncomplete +
              glanceStats.pendingReviewsAndSupport
            ).toLocaleString('en-US')}{' '}
            open items
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {(
            [
              {
                id: 'confirmations',
                label: 'Pending Confirmations',
                hint: 'Orders awaiting call',
                count: glanceStats.pendingConfirmCalls,
                urgent: glanceStats.pendingConfirmCalls > 0,
                onClick: () => onOpenTab('operations'),
              },
              {
                id: 'shipments',
                label: 'Ready to Ship',
                hint: 'Courier dispatch queue',
                count: glanceStats.pendingShipments,
                urgent: glanceStats.pendingShipments > 0,
                onClick: () => onOpenTab('couriers'),
              },
              {
                id: 'low-stock',
                label: 'Low-Stock Items',
                hint: 'Stock <= 5 units',
                count: glanceStats.lowStockProducts,
                urgent: glanceStats.lowStockProducts > 0,
                onClick: () => onOpenTab('products'),
              },
              {
                id: 'sellers',
                label: 'Seller Approvals',
                hint: 'Onboarding & KYC',
                count: glanceStats.pendingSellers,
                urgent: glanceStats.pendingSellers > 0,
                onClick: () => onOpenTab('vendors'),
              },
              {
                id: 'returns',
                label: 'Unresolved Returns',
                hint: 'Refund & RMA queue',
                count: glanceStats.unresolvedReturns,
                urgent: glanceStats.unresolvedReturns > 0,
                onClick: () => (onOpenReturns ? onOpenReturns() : onOpenTab('operations')),
              },
              {
                id: 'settlements',
                label: 'Settlement & Payouts',
                hint: 'Finance review queue',
                count: glanceStats.pendingSettlements,
                urgent: glanceStats.pendingSettlements > 0,
                onClick: () => onOpenTab('finance'),
              },
              {
                id: 'incomplete',
                label: 'Incomplete Checkouts',
                hint: 'Abandoned cart leads',
                count: glanceStats.activeIncomplete,
                urgent: glanceStats.activeIncomplete > 0,
                onClick: () =>
                  onOpenIncompleteCheckouts ? onOpenIncompleteCheckouts() : onOpenTab('operations'),
              },
              {
                id: 'support',
                label: 'Reviews & Support',
                hint: 'Moderation & enquiries',
                count: glanceStats.pendingReviewsAndSupport,
                urgent: glanceStats.pendingReviewsAndSupport > 0,
                onClick: () => onOpenTab('reviews'),
              },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              data-testid={`action-inbox-${item.id}`}
              onClick={item.onClick}
              className={`text-left px-3.5 py-3 rounded-lg border transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                item.urgent
                  ? 'bg-[#FAFAF8] border-[#E5E4DF] hover:border-[#14532D]'
                  : 'bg-white border-[#ECEEE9] hover:border-[#CBD5E1]'
              }`}
            >
              <div className="min-w-0">
                <p className="text-[12.5px] font-semibold text-[#0F172A] truncate">{item.label}</p>
                <p className="text-[11px] text-[#64748B] truncate mt-0.5">{item.hint}</p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span
                  className={`font-mono-tabular text-[15px] font-bold ${
                    item.urgent ? 'text-[#B45309]' : 'text-[#64748B]'
                  }`}
                >
                  {item.count}
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-[#94A3B8]" aria-hidden="true" />
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Quick Workspace Actions Bar */}
      <section aria-label="Quick workspace actions" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {(
          [
            { tab: 'product-new' as AdminTabRoute, label: 'Add Product', hint: 'Catalog' },
            { tab: 'couriers' as AdminTabRoute, label: 'Send Parcels', hint: 'Logistics' },
            { tab: 'fraud-check' as AdminTabRoute, label: 'Fraud Shield', hint: 'COD Risk' },
            { tab: 'finance' as AdminTabRoute, label: 'Finance & Tax', hint: 'Payments' },
            { tab: 'studio' as AdminTabRoute, label: 'Studio Builder', hint: 'Website' },
            { tab: 'branding' as AdminTabRoute, label: 'Branding', hint: 'Settings' },
          ] as const
        ).map((qa) => (
          <button
            key={qa.tab}
            type="button"
            onClick={() => onOpenTab(qa.tab)}
            className="text-left px-3.5 py-2.5 bg-white border border-[#E5E4DF] hover:border-[#14532D] rounded-lg transition-colors cursor-pointer flex items-center justify-between gap-2"
          >
            <div className="min-w-0">
              <p className="text-[10.5px] font-medium text-[#64748B] truncate">{qa.hint}</p>
              <p className="text-[12.5px] font-semibold text-[#0F172A] truncate">{qa.label}</p>
            </div>
            <ArrowRight className="w-3.5 h-3.5 text-[#94A3B8] shrink-0" aria-hidden="true" />
          </button>
        ))}
      </section>

      {/* Row 1: 4 Live Executive KPI Cards */}
      <section
        aria-label="Key live commerce metrics"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
      >
        {analytics.kpis.map((kpi) => (
          <article
            key={kpi.id}
            data-testid={`kpi-card-${kpi.id}`}
            className="bg-white border border-[#E6EAF2] rounded-lg p-5 flex flex-col justify-between gap-3"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-[12.5px] font-medium text-[#475569]">{kpi.label}</p>
                {kpi.deltaPct !== null && (
                  <span
                    className={`text-[11.5px] font-semibold font-mono-tabular whitespace-nowrap ${
                      kpi.isPositive ? 'text-[#16A34A]' : 'text-[#DC2626]'
                    }`}
                  >
                    {kpi.deltaPct > 0 ? '+' : ''}
                    {kpi.deltaPct}%
                  </span>
                )}
              </div>

              <p className="mt-2 text-[26px] leading-none font-semibold tracking-tight text-[#0F172A] tabular-nums">
                {kpi.formattedValue}
              </p>

              <p className="mt-2 text-[11.5px] text-[#64748B] truncate tabular-nums">
                {kpi.subtext}
              </p>
            </div>

            <div className="pt-1">
              <KpiTrendSparkline
                series={kpi.series}
                accentColor={KPI_SPARK_COLOR[kpi.id]}
                label={`${kpi.label} daily trend`}
              />
            </div>
          </article>
        ))}
      </section>

      {/* Row 2: Primary Revenue & Orders Chart (8 cols) + Live Recent Order Activity (4 cols) */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        <div className="xl:col-span-8 bg-white border border-[#E6EAF2] rounded-lg p-5 flex flex-col justify-between gap-4 min-w-0">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-[15px] font-semibold text-[#0F172A]">
                Revenue &amp; Order Performance
              </h2>
              <p className="text-[12px] text-[#64748B] mt-0.5 tabular-nums">
                Gross ৳{analytics.totals.grossRevenueBdt.toLocaleString('en-US')} · Commission ৳
                {analytics.totals.commissionBdt.toLocaleString('en-US')} · Net Seller Payout ৳
                {analytics.totals.netPayoutBdt.toLocaleString('en-US')}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Metric Mode Toggle */}
              <div
                role="tablist"
                aria-label="Chart metric"
                className="inline-flex items-center p-0.5 bg-[#F1F5F9] rounded-md"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={metricMode === 'revenue'}
                  onClick={() => setMetricMode('revenue')}
                  className={`h-7 px-2.5 rounded text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    metricMode === 'revenue'
                      ? 'bg-white text-[#0F172A] shadow-xs'
                      : 'text-[#64748B] hover:text-[#0F172A]'
                  }`}
                >
                  Revenue (৳)
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={metricMode === 'orders'}
                  onClick={() => setMetricMode('orders')}
                  className={`h-7 px-2.5 rounded text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    metricMode === 'orders'
                      ? 'bg-white text-[#0F172A] shadow-xs'
                      : 'text-[#64748B] hover:text-[#0F172A]'
                  }`}
                >
                  Orders
                </button>
              </div>

              {/* Granularity Toggle */}
              <div
                role="tablist"
                aria-label="Chart granularity"
                className="inline-flex items-center p-0.5 bg-[#F1F5F9] rounded-md"
              >
                {GRANULARITY_OPTIONS.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    role="tab"
                    aria-selected={granularity === g.id}
                    onClick={() => setGranularity(g.id)}
                    className={`h-7 px-2.5 rounded text-[11.5px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      granularity === g.id
                        ? 'bg-white text-[#0F172A] shadow-xs'
                        : 'text-[#64748B] hover:text-[#0F172A]'
                    }`}
                  >
                    {g.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <RevenueOrdersChart
            data={chartSeries}
            metricMode={metricMode}
            granularity={granularity}
          />
        </div>

        {/* Live Recent Order Activity */}
        <div className="xl:col-span-4 bg-white border border-[#E6EAF2] rounded-lg p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#EEF2F7]">
            <div>
              <h2 className="text-[15px] font-semibold text-[#0F172A]">Recent Orders</h2>
              <p className="text-[11.5px] text-[#64748B]">Latest live transactions</p>
            </div>
            <button
              type="button"
              onClick={() => onOpenTab('operations')}
              className="text-xs font-medium text-[#2563EB] hover:text-[#1D4ED8] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <span>All Orders</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {analytics.salesActivity.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8 px-3">
              <p className="text-xs font-medium text-[#334155]">No orders in this period</p>
              <p className="text-[11.5px] text-[#64748B] mt-1 max-w-[230px]">
                Create an order from the dashboard or storefront checkout to populate live activity.
              </p>
              <button
                type="button"
                onClick={() => setNewOrderOpen(true)}
                className="mt-3 h-8 px-3.5 rounded-md bg-[#111827] hover:bg-[#1F2937] text-white text-xs font-medium cursor-pointer"
              >
                Create First Order
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-[#F1F5F9] flex-1">
              {analytics.salesActivity.map((item) => (
                <li key={item.id} className="py-2.5 first:pt-0 last:pb-0">
                  <button
                    type="button"
                    onClick={() => onOpenTab('operations')}
                    className="w-full text-left flex items-start justify-between gap-3 group cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-[13px] font-medium text-[#0F172A] group-hover:text-[#2563EB] truncate transition-colors">
                        {item.title}
                      </p>
                      <p className="text-[11.5px] text-[#64748B] mt-0.5 truncate">
                        {item.customerName} · {item.statusLabel} · {item.relativeTime}
                      </p>
                    </div>
                    <span
                      className={`text-[12.5px] font-semibold font-mono-tabular whitespace-nowrap shrink-0 ${
                        item.isRefund || item.isCancelled ? 'text-[#DC2626]' : 'text-[#0F172A]'
                      }`}
                    >
                      {item.isRefund ? '-' : ''}৳{item.amountBdt.toLocaleString('en-US')}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="pt-3 border-t border-[#EEF2F7] flex items-center justify-between text-xs">
            <span className="text-[#64748B]">Active Order Volume</span>
            <span className="font-semibold font-mono-tabular text-[#0F172A]">
              ৳{analytics.totals.grossRevenueBdt.toLocaleString('en-US')}
            </span>
          </div>
        </div>
      </section>

      {/* Row 3: 3-System & Payment Breakdown (5 cols) + Top Earning Products (7 cols) */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* Commerce Mix: Books vs Digital vs Physical + Payment Methods */}
        <div className="xl:col-span-5 bg-white border border-[#E6EAF2] rounded-lg p-5 flex flex-col justify-between gap-5">
          <div>
            <div className="flex items-center justify-between gap-2 mb-3.5">
              <h2 className="text-[15px] font-semibold text-[#0F172A]">
                Revenue by Product System
              </h2>
              <span className="text-[11.5px] text-[#64748B] font-mono-tabular">
                {analytics.totals.itemsSold} unit{analytics.totals.itemsSold === 1 ? '' : 's'}
              </span>
            </div>

            <div className="space-y-3.5">
              {analytics.systemBreakdown.map((sys) => (
                <div key={sys.productType} className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="font-medium text-[#1E293B]">{sys.label}</span>
                    <span className="font-mono-tabular text-[#475569]">
                      ৳{sys.revenueBdt.toLocaleString('en-US')}{' '}
                      <span className="text-[#94A3B8]">
                        · {sys.unitsSold} sold ({sys.sharePct}%)
                      </span>
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[#EEF2F7] overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${SYSTEM_BAR_COLOR[sys.productType]}`}
                      style={{ width: `${sys.sharePct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-[#EEF2F7]">
            <h3 className="text-[13.5px] font-semibold text-[#0F172A] mb-3">
              Payment Method Breakdown
            </h3>
            <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
              {analytics.paymentBreakdown.map((pm) => (
                <div
                  key={pm.method}
                  className="flex items-baseline justify-between gap-2 pb-1.5 border-b border-[#F1F5F9]"
                >
                  <span className="text-[#475569] truncate">{pm.label}</span>
                  <span className="font-mono-tabular font-medium text-[#0F172A] whitespace-nowrap">
                    {pm.orderCount} · ৳{pm.revenueBdt.toLocaleString('en-US')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Top Earning Products (strictly real sales) */}
        <div className="xl:col-span-7 bg-white border border-[#E6EAF2] rounded-lg p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#EEF2F7]">
            <div>
              <h2 className="text-[15px] font-semibold text-[#0F172A]">Top Earning Products</h2>
              <p className="text-[11.5px] text-[#64748B]">
                Ranked strictly by completed order revenue
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenTab('products')}
              className="text-xs font-medium text-[#2563EB] hover:text-[#1D4ED8] cursor-pointer whitespace-nowrap"
            >
              Manage Catalog
            </button>
          </div>

          {analytics.topProducts.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8">
              <p className="text-xs font-medium text-[#334155]">No product sales recorded yet</p>
              <p className="text-[11.5px] text-[#64748B] mt-1 max-w-sm">
                Once orders are placed in this timeframe, top performing books, digital items, and
                physical products appear here with exact revenue shares.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto flex-1">
              <table className="w-full text-left text-[12.5px] min-w-[460px]">
                <thead>
                  <tr className="border-b border-[#EEF2F7] text-[#64748B]">
                    <th className="py-2 pr-3 font-medium">Product</th>
                    <th className="py-2 px-3 font-medium text-right">Unit Price</th>
                    <th className="py-2 px-3 font-medium text-right">Sold</th>
                    <th className="py-2 px-3 font-medium text-right">Share</th>
                    <th className="py-2 pl-3 font-medium text-right">Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {analytics.topProducts.map((prod) => (
                    <tr
                      key={prod.productId}
                      onClick={() => onInspectProduct(prod.title)}
                      className="hover:bg-[#F8FAFC] transition-colors cursor-pointer"
                    >
                      <td className="py-2.5 pr-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {prod.image ? (
                            <img
                              src={prod.image}
                              alt={prod.title}
                              referrerPolicy="no-referrer"
                              className="h-9 w-9 rounded object-cover border border-[#E6EAF2] shrink-0"
                            />
                          ) : (
                            <span className="h-9 w-9 rounded bg-[#F8FAFC] border border-[#E6EAF2] flex items-center justify-center shrink-0 text-[#64748B]">
                              {prod.productType === 'book' ? (
                                <BookOpen className="w-4 h-4" aria-hidden="true" />
                              ) : prod.productType === 'digital' ? (
                                <FileDown className="w-4 h-4" aria-hidden="true" />
                              ) : (
                                <Package className="w-4 h-4" aria-hidden="true" />
                              )}
                            </span>
                          )}
                          <div className="min-w-0">
                            <p className="font-medium text-[#0F172A] truncate max-w-[240px]">
                              {prod.title}
                            </p>
                            <p className="text-[11px] text-[#64748B] capitalize">
                              {prod.productType}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular text-[#475569]">
                        ৳{prod.unitPriceBdt.toLocaleString('en-US')}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular text-[#334155]">
                        {prod.unitsSold}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular text-[#64748B]">
                        {prod.sharePct}%
                      </td>
                      <td className="py-2.5 pl-3 text-right font-mono-tabular font-semibold text-[#0F172A]">
                        ৳{prod.totalEarnedBdt.toLocaleString('en-US')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* Row 4: Bangladesh 8-Division Sales Map (5 cols) + Daily Financial Ledger (7 cols) */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* Left: Live Bangladesh Division Map & Table */}
        <div className="xl:col-span-5 bg-white border border-[#E6EAF2] rounded-lg p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-[15px] font-semibold text-[#0F172A]">Sales by Division</h2>
              <p className="text-[11.5px] text-[#64748B]">Live regional order distribution</p>
            </div>
            {selectedDivision && (
              <button
                type="button"
                onClick={() => setSelectedDivision(null)}
                className="text-xs font-medium text-[#2563EB] hover:underline cursor-pointer"
              >
                Clear: {selectedDivision}
              </button>
            )}
          </div>

          <BangladeshRevenueMap
            rows={analytics.divisionRevenue}
            selectedDivision={selectedDivision}
            onSelectDivision={setSelectedDivision}
          />

          <div className="overflow-x-auto">
            <table className="w-full text-left text-[12.5px]">
              <thead>
                <tr className="border-b border-[#EEF2F7] text-[#64748B]">
                  <th className="py-2 pr-3 font-medium">Division</th>
                  <th className="py-2 px-3 font-medium text-right">Orders</th>
                  <th className="py-2 px-3 font-medium text-right">Share</th>
                  <th className="py-2 pl-3 font-medium text-right">Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {analytics.divisionRevenue.map((row) => {
                  const isSelected = selectedDivision === row.division;
                  return (
                    <tr
                      key={row.division}
                      onClick={() => setSelectedDivision(isSelected ? null : row.division)}
                      className={`transition-colors cursor-pointer ${
                        isSelected ? 'bg-[#EEF5FF]' : 'hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <td className="py-2 pr-3 font-medium text-[#1E293B]">{row.division}</td>
                      <td className="py-2 px-3 text-right font-mono-tabular text-[#475569]">
                        {row.orders.toLocaleString('en-US')}
                      </td>
                      <td className="py-2 px-3 text-right font-mono-tabular text-[#64748B]">
                        {row.sharePct}%
                      </td>
                      <td className="py-2 pl-3 text-right font-mono-tabular font-medium text-[#0F172A]">
                        ৳{row.earningsBdt.toLocaleString('en-US')}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right: Daily Financial Ledger + Store & CMS Quick Pulse */}
        <div className="xl:col-span-7 flex flex-col justify-between gap-5 min-w-0">
          <div className="bg-white border border-[#E6EAF2] rounded-lg p-5 space-y-4 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[15px] font-semibold text-[#0F172A]">
                  Financial Ledger &amp; Settlements
                </h2>
                <p className="text-[11.5px] text-[#64748B]">
                  Exact accounting of gross sales, promo discounts, platform fees, and vendor payouts
                </p>
              </div>
            </div>

            {/* Clean Unboxed Financial Summary Row */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-3 border-y border-[#EEF2F7]">
              <div>
                <p className="text-[11.5px] text-[#64748B]">Gross Revenue</p>
                <p className="mt-0.5 text-[17px] font-semibold font-mono-tabular text-[#0F172A]">
                  ৳{analytics.totals.grossRevenueBdt.toLocaleString('en-US')}
                </p>
              </div>
              <div>
                <p className="text-[11.5px] text-[#64748B]">Promo Discounts</p>
                <p
                  className={`mt-0.5 text-[17px] font-semibold font-mono-tabular ${
                    analytics.totals.promoDiscountBdt > 0 ? 'text-[#D97706]' : 'text-[#475569]'
                  }`}
                >
                  {analytics.totals.promoDiscountBdt > 0
                    ? `-৳${analytics.totals.promoDiscountBdt.toLocaleString('en-US')}`
                    : '৳0'}
                </p>
              </div>
              <div>
                <p className="text-[11.5px] text-[#64748B]">Platform Commission</p>
                <p className="mt-0.5 text-[17px] font-semibold font-mono-tabular text-[#2563EB]">
                  ৳{analytics.totals.commissionBdt.toLocaleString('en-US')}
                </p>
              </div>
              <div>
                <p className="text-[11.5px] text-[#64748B]">Net Seller Payout</p>
                <p className="mt-0.5 text-[17px] font-semibold font-mono-tabular text-[#16A34A]">
                  ৳{analytics.totals.netPayoutBdt.toLocaleString('en-US')}
                </p>
              </div>
            </div>

            {analytics.ledgerRows.length === 0 ? (
              <div className="py-10 text-center">
                <p className="text-xs font-medium text-[#334155]">
                  No financial entries in this timeframe
                </p>
                <p className="text-[11.5px] text-[#64748B] mt-1">
                  Every new order automatically creates a dated accounting entry here.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[12.5px] min-w-[540px]">
                  <thead>
                    <tr className="border-b border-[#EEF2F7] text-[#64748B]">
                      <th className="py-2 pr-3 font-medium">Date</th>
                      <th className="py-2 px-2.5 font-medium text-right">Orders</th>
                      <th className="py-2 px-2.5 font-medium text-right">Items</th>
                      <th className="py-2 px-2.5 font-medium text-right">Gross</th>
                      <th className="py-2 px-2.5 font-medium text-right">Promo</th>
                      <th className="py-2 px-2.5 font-medium text-right">Commission</th>
                      <th className="py-2 pl-2.5 font-medium text-right">Net Payout</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {analytics.ledgerRows.slice(0, 8).map((row) => (
                      <tr key={row.dateKey} className="hover:bg-[#F8FAFC] transition-colors">
                        <td className="py-2.5 pr-3 font-mono-tabular text-[#334155] whitespace-nowrap">
                          {row.dateLabel}
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-mono-tabular text-[#475569]">
                          {row.ordersCount}
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-mono-tabular text-[#475569]">
                          {row.itemsCount}
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-mono-tabular font-medium text-[#0F172A]">
                          ৳{row.grossBdt.toLocaleString('en-US')}
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-mono-tabular text-[#D97706]">
                          {row.promoDiscountBdt > 0
                            ? `-৳${row.promoDiscountBdt.toLocaleString('en-US')}`
                            : '৳0'}
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-mono-tabular text-[#2563EB]">
                          ৳{row.commissionBdt.toLocaleString('en-US')}
                        </td>
                        <td className="py-2.5 pl-2.5 text-right font-mono-tabular font-semibold text-[#16A34A]">
                          ৳{row.netPayoutBdt.toLocaleString('en-US')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Storefront & CMS Relational Entity Strip */}
          <div className="bg-white border border-[#E6EAF2] rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[14px] font-semibold text-[#0F172A]">
                Storefront &amp; CMS Inventory
              </h2>
              <span className="text-[11.5px] text-[#64748B]">Click any metric to manage</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {(
                [
                  {
                    tab: 'customers' as AdminTabRoute,
                    label: 'Customers',
                    value: analytics.catalogPulse.customersCount,
                  },
                  {
                    tab: 'products' as AdminTabRoute,
                    label: 'Products',
                    value: analytics.catalogPulse.activeProducts,
                  },
                  {
                    tab: 'vendors' as AdminTabRoute,
                    label: 'Vendors',
                    value: analytics.catalogPulse.activeVendors,
                  },
                  {
                    tab: 'offers' as AdminTabRoute,
                    label: 'Offers',
                    value: analytics.catalogPulse.activeOffers,
                  },
                  {
                    tab: 'events' as AdminTabRoute,
                    label: 'Events',
                    value: analytics.catalogPulse.activeEvents,
                  },
                  {
                    tab: 'posts' as AdminTabRoute,
                    label: 'Posts',
                    value: analytics.catalogPulse.publishedPosts,
                  },
                ] as const
              ).map((cell) => (
                <button
                  key={cell.tab}
                  type="button"
                  onClick={() => onOpenTab(cell.tab)}
                  className="text-left py-2.5 px-3 rounded-md border border-[#EEF2F7] hover:border-[#CBD5E1] hover:bg-[#F8FAFC] transition-colors cursor-pointer"
                >
                  <p className="text-[11px] text-[#64748B] truncate">{cell.label}</p>
                  <p className="mt-1 text-[18px] font-semibold font-mono-tabular text-[#0F172A]">
                    {cell.value.toLocaleString('en-US')}
                  </p>
                </button>
              ))}
            </div>

            {(overview.activityLogs?.length ?? 0) > 0 && (
              <div className="pt-3 border-t border-[#EEF2F7]">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-[12px] font-semibold text-[#0F172A]">Recent Admin Activity</p>
                  <button
                    type="button"
                    onClick={() => onOpenTab('access')}
                    className="text-[11.5px] font-medium text-[#2563EB] hover:underline cursor-pointer"
                  >
                    Audit Log
                  </button>
                </div>
                <ul className="divide-y divide-[#F1F5F9] text-xs">
                  {(overview.activityLogs ?? []).slice(0, 4).map((log) => (
                    <li key={log.id} className="py-1.5 flex items-center justify-between gap-2">
                      <span className="truncate text-[#334155]">
                        <strong className="font-medium text-[#0F172A]">{log.actorName}</strong> ·{' '}
                        {log.summary}
                      </span>
                      <span className="font-mono-tabular text-[11px] text-[#94A3B8] shrink-0">
                        {new Date(log.at).toLocaleTimeString('en-US', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Inline Quick New Order Modal so dashboard reflects brand-new orders immediately */}
      <NewOrderModal
        open={newOrderOpen}
        products={overview.products}
        customers={overview.customers}
        offers={overview.offers}
        onClose={() => setNewOrderOpen(false)}
        onOrderCreated={async (order) => {
          setNewOrderOpen(false);
          await onOrderCreated(order.orderNumber);
        }}
      />
    </div>
  );
}
