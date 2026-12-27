import { useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  Download,
  FileDown,
  Search,
  Tag,
  TrendingUp,
} from 'lucide-react';
import type { AdminOverviewPayload } from '../../types/commerce';
import {
  buildDashboardReportCsv,
  computeAdminAnalytics,
  type DashboardTimeframe,
} from '../../shared/adminAnalytics';
import { isVariantUnlimitedStock } from '../../shared/commerce';

interface AdminAnalyticsViewProps {
  overview: AdminOverviewPayload;
}

type AnalyticsTab = 'sales' | 'catalog' | 'traffic';

export function AdminAnalyticsView({ overview }: AdminAnalyticsViewProps) {
  const [timeframe, setTimeframe] = useState<DashboardTimeframe>('all');
  const [subTab, setSubTab] = useState<AnalyticsTab>('sales');

  const analytics = useMemo(
    () => computeAdminAnalytics(overview, Date.now(), timeframe),
    [overview, timeframe]
  );

  const telemetry = overview.telemetryStats ?? {
    pageViews: 0,
    productViews: 0,
    addToCartCount: 0,
    checkoutStarts: 0,
    completedOrders: 0,
    topSearchQueries: [],
    dailyTraffic: [],
    updatedAt: '',
  };

  const catalogReports = useMemo(() => {
    const categoryStats = new Map<string, { skuCount: number; variantsCount: number; unitsSold: number; revenueBdt: number }>();
    const prodCategory = new Map<string, string>();
    for (const p of overview.products) {
      prodCategory.set(p.id, p.categoryEn);
      const cur = categoryStats.get(p.categoryEn) ?? { skuCount: 0, variantsCount: 0, unitsSold: 0, revenueBdt: 0 };
      cur.skuCount += 1;
      cur.variantsCount += p.variants.length;
      categoryStats.set(p.categoryEn, cur);
    }
    for (const sub of overview.subOrders) {
      if (sub.status === 'CANCELLED' || sub.status === 'REFUNDED') continue;
      for (const item of sub.items) {
        const cat = prodCategory.get(item.productId) || 'Uncategorized';
        const cur = categoryStats.get(cat) ?? { skuCount: 0, variantsCount: 0, unitsSold: 0, revenueBdt: 0 };
        cur.unitsSold += item.quantity;
        cur.revenueBdt += item.lineTotalBdt;
        categoryStats.set(cat, cur);
      }
    }

    const lowStockItems: Array<{ productTitle: string; sku: string; variantLabel: string; available: number }> = [];
    for (const p of overview.products) {
      for (const v of p.variants) {
        if (isVariantUnlimitedStock(p, v)) continue;
        const avail = Math.max(0, v.stock - v.reservedStock);
        if (avail <= 10) {
          lowStockItems.push({
            productTitle: p.titleEn,
            sku: v.sku,
            variantLabel: v.labelEn,
            available: avail,
          });
        }
      }
    }

    const digitalDownloads = overview.orders.reduce(
      (sum, o) => sum + (o.digitalDeliverables?.filter((d) => d.unlocked).length ?? 0),
      0
    );

    const taxTotal = (overview.transactions ?? [])
      .filter((t) => t.status === 'CLEARED')
      .reduce((sum, t) => sum + t.feeBdt, 0);

    return {
      categories: Array.from(categoryStats.entries())
        .map(([name, stats]) => ({ name, ...stats }))
        .sort((a, b) => b.revenueBdt - a.revenueBdt),
      lowStockItems: lowStockItems.sort((a, b) => a.available - b.available).slice(0, 15),
      totalVariants: overview.products.reduce((s, p) => s + p.variants.length, 0),
      digitalDownloads,
      taxTotal,
    };
  }, [overview]);

  const handleDownloadCsv = () => {
    const csv = buildDashboardReportCsv(analytics);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `baharimart-analytics-${timeframe}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const conversionRate =
    telemetry.pageViews > 0
      ? Number(((analytics.totals.activeOrdersCount / telemetry.pageViews) * 100).toFixed(2))
      : 0;

  return (
    <div className="max-w-[1480px] mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[#0F172A]">Analytics &amp; Reports</h1>
          <p className="text-xs text-[#64748B] mt-0.5">
            Unified commerce intelligence combining revenue, orders, categories, variations, coupons, stock, downloads, and storefront telemetry.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 p-1 bg-white border border-[#E6EAF2] rounded-md">
            {(
              [
                { id: '7d', label: '7D' },
                { id: '30d', label: '30D' },
                { id: '90d', label: '90D' },
                { id: 'all', label: 'All Time' },
              ] as Array<{ id: DashboardTimeframe; label: string }>
            ).map((tf) => (
              <button
                key={tf.id}
                type="button"
                onClick={() => setTimeframe(tf.id)}
                className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer ${
                  timeframe === tf.id ? 'bg-[#2563EB] text-white' : 'text-[#64748B]'
                }`}
              >
                {tf.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleDownloadCsv}
            className="h-9 px-3.5 bg-white hover:bg-[#F8FAFC] border border-[#E6EAF2] rounded-md text-xs font-medium text-[#334155] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Export Ledger CSV</span>
          </button>
        </div>
      </div>

      {/* Top KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {analytics.kpis.map((kpi) => (
          <div key={kpi.id} className="bg-white border border-[#E6EAF2] rounded-md p-4">
            <span className="text-xs text-[#64748B]">{kpi.label}</span>
            <p className="text-xl font-semibold text-[#0F172A] font-mono-tabular mt-1">
              {kpi.formattedValue}
            </p>
            <p className="text-[11px] text-[#64748B] mt-1">{kpi.subtext}</p>
          </div>
        ))}
      </div>

      {/* Sub-navigation */}
      <div
        role="tablist"
        aria-label="Analytics report views"
        className="flex flex-wrap items-center gap-1 p-1 bg-white border border-[#E6EAF2] rounded-md"
      >
        {(
          [
            { id: 'sales', label: 'Revenue, Payments & Coupons' },
            { id: 'catalog', label: 'Categories, Variations, Stock & Downloads' },
            { id: 'traffic', label: 'Traffic, Conversion & Search Queries' },
          ] as Array<{ id: AnalyticsTab; label: string }>
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={subTab === item.id}
            onClick={() => setSubTab(item.id)}
            className={`px-3 py-1.5 rounded text-xs font-medium cursor-pointer ${
              subTab === item.id ? 'bg-[#2563EB] text-white' : 'text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* TAB 1: Revenue, Payments & Coupons */}
      {subTab === 'sales' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <section className="bg-white border border-[#E6EAF2] rounded-md p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#0F172A] flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
              <span>3-System Commerce &amp; Payment Breakdown</span>
            </h2>
            <div className="space-y-2.5 text-xs">
              {analytics.systemBreakdown.map((sys) => (
                <div key={sys.productType} className="space-y-1">
                  <div className="flex justify-between">
                    <span className="font-medium text-[#0F172A]">{sys.label}</span>
                    <span className="font-mono-tabular text-[#334155]">
                      ৳{sys.revenueBdt.toLocaleString('en-US')} ({sys.sharePct}%)
                    </span>
                  </div>
                  <div className="h-2 bg-[#F1F5F9] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#2563EB]"
                      style={{ width: `${Math.min(100, sys.sharePct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-4 border-t border-[#E6EAF2] space-y-2 text-xs">
              <p className="font-semibold text-[#0F172A]">Payment Channels</p>
              {analytics.paymentBreakdown.map((pm) => (
                <div key={pm.method} className="flex justify-between text-[#475569]">
                  <span>{pm.label}</span>
                  <span className="font-mono-tabular">
                    {pm.orderCount} orders · ৳{pm.revenueBdt.toLocaleString('en-US')} ({pm.sharePct}%)
                  </span>
                </div>
              ))}
            </div>
          </section>

          <section className="bg-white border border-[#E6EAF2] rounded-md p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#0F172A] flex items-center gap-2">
              <Tag className="w-4 h-4 text-[#0D9488]" aria-hidden="true" />
              <span>Coupons &amp; Promotional Discount Impact</span>
            </h2>
            <p className="text-xs text-[#64748B]">
              Total Promo Discounts Granted:{' '}
              <span className="font-mono-tabular font-semibold text-[#0F172A]">
                ৳{analytics.totals.promoDiscountBdt.toLocaleString('en-US')}
              </span>
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] border-b border-[#E6EAF2] text-[#475569]">
                  <tr>
                    <th className="py-2 px-3 font-semibold">Promo Code</th>
                    <th className="py-2 px-3 font-semibold">Discount</th>
                    <th className="py-2 px-3 font-semibold text-right">Redemptions</th>
                    <th className="py-2 px-3 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {overview.offers.map((o) => (
                    <tr key={o.id}>
                      <td className="py-2 px-3 font-mono-tabular font-semibold text-[#0F172A]">
                        {o.code}
                      </td>
                      <td className="py-2 px-3 text-[#475569]">
                        {o.discountType === 'PERCENT' ? `${o.discountValue}%` : `৳${o.discountValue}`}
                      </td>
                      <td className="py-2 px-3 text-right font-mono-tabular">{o.usageCount}</td>
                      <td className="py-2 px-3">{o.active ? 'Active' : 'Paused'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: Categories, Variations, Stock & Downloads */}
      {subTab === 'catalog' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white border border-[#E6EAF2] rounded-md p-4">
              <span className="text-xs text-[#64748B]">Total Product Variations</span>
              <p className="text-xl font-semibold text-[#0F172A] font-mono-tabular mt-1">
                {catalogReports.totalVariants} SKUs
              </p>
            </div>
            <div className="bg-white border border-[#E6EAF2] rounded-md p-4">
              <span className="text-xs text-[#64748B]">Digital File Downloads Delivered</span>
              <p className="text-xl font-semibold text-[#0D9488] font-mono-tabular mt-1 flex items-center gap-1.5">
                <FileDown className="w-4 h-4" aria-hidden="true" />
                <span>{catalogReports.digitalDownloads}</span>
              </p>
            </div>
            <div className="bg-white border border-[#E6EAF2] rounded-md p-4">
              <span className="text-xs text-[#64748B]">Low / Zero Stock Variants</span>
              <p className="text-xl font-semibold text-[#D97706] font-mono-tabular mt-1">
                {catalogReports.lowStockItems.length}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <section className="bg-white border border-[#E6EAF2] rounded-md overflow-x-auto">
              <div className="px-4 py-3 border-b border-[#E6EAF2] text-sm font-semibold text-[#0F172A]">
                Category Performance
              </div>
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] border-b border-[#E6EAF2] text-[#475569]">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Category</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Products / Vars</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Units Sold</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {catalogReports.categories.map((cat) => (
                    <tr key={cat.name} className="hover:bg-[#F8FAFC]">
                      <td className="py-2.5 px-4 font-medium text-[#0F172A]">{cat.name}</td>
                      <td className="py-2.5 px-4 text-right font-mono-tabular text-[#64748B]">
                        {cat.skuCount} / {cat.variantsCount}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-tabular">{cat.unitsSold}</td>
                      <td className="py-2.5 px-4 text-right font-mono-tabular font-semibold text-[#0F172A]">
                        ৳{cat.revenueBdt.toLocaleString('en-US')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            <section className="bg-white border border-[#E6EAF2] rounded-md overflow-x-auto">
              <div className="px-4 py-3 border-b border-[#E6EAF2] flex items-center gap-2 text-sm font-semibold text-[#0F172A]">
                <AlertCircle className="w-4 h-4 text-[#D97706]" aria-hidden="true" />
                <span>Stock Replenishment Alerts (&le; 10 units)</span>
              </div>
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] border-b border-[#E6EAF2] text-[#475569]">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Product / Variant</th>
                    <th className="py-2.5 px-4 font-semibold">SKU</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Available</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {catalogReports.lowStockItems.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="py-8 px-4 text-center text-[#64748B]">
                        All physical variants are healthy (&gt; 10 units in stock).
                      </td>
                    </tr>
                  ) : (
                    catalogReports.lowStockItems.map((item) => (
                      <tr key={item.sku}>
                        <td className="py-2.5 px-4">
                          <p className="font-medium text-[#0F172A]">{item.productTitle}</p>
                          <p className="text-[11px] text-[#64748B]">{item.variantLabel}</p>
                        </td>
                        <td className="py-2.5 px-4 font-mono-tabular text-[#475569]">{item.sku}</td>
                        <td className="py-2.5 px-4 text-right font-mono-tabular font-semibold text-[#DC2626]">
                          {item.available}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </section>
          </div>
        </div>
      )}

      {/* TAB 3: Traffic, Conversion & Search Queries */}
      {subTab === 'traffic' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
            <div className="bg-white border border-[#E6EAF2] rounded-md p-4">
              <span className="text-xs text-[#64748B]">Page Views</span>
              <p className="text-xl font-semibold text-[#0F172A] font-mono-tabular mt-1">
                {telemetry.pageViews.toLocaleString('en-US')}
              </p>
            </div>
            <div className="bg-white border border-[#E6EAF2] rounded-md p-4">
              <span className="text-xs text-[#64748B]">Product Views</span>
              <p className="text-xl font-semibold text-[#0F172A] font-mono-tabular mt-1">
                {telemetry.productViews.toLocaleString('en-US')}
              </p>
            </div>
            <div className="bg-white border border-[#E6EAF2] rounded-md p-4">
              <span className="text-xs text-[#64748B]">Add to Cart</span>
              <p className="text-xl font-semibold text-[#0F172A] font-mono-tabular mt-1">
                {telemetry.addToCartCount.toLocaleString('en-US')}
              </p>
            </div>
            <div className="bg-white border border-[#E6EAF2] rounded-md p-4">
              <span className="text-xs text-[#64748B]">Checkout Starts</span>
              <p className="text-xl font-semibold text-[#0F172A] font-mono-tabular mt-1">
                {telemetry.checkoutStarts.toLocaleString('en-US')}
              </p>
            </div>
            <div className="bg-white border border-[#E6EAF2] rounded-md p-4">
              <span className="text-xs text-[#64748B]">View → Order Rate</span>
              <p className="text-xl font-semibold text-[#2563EB] font-mono-tabular mt-1 flex items-center gap-1">
                <TrendingUp className="w-4 h-4" aria-hidden="true" />
                <span>{conversionRate}%</span>
              </p>
            </div>
          </div>

          <section className="bg-white border border-[#E6EAF2] rounded-md overflow-x-auto">
            <div className="px-4 py-3 border-b border-[#E6EAF2] flex items-center gap-2 text-sm font-semibold text-[#0F172A]">
              <Search className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
              <span>Top Storefront Search Queries</span>
            </div>
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] border-b border-[#E6EAF2] text-[#475569]">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">Search Term</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Searches</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Last Searched</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {telemetry.topSearchQueries.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="py-8 px-4 text-center text-[#64748B]">
                      No live customer search telemetry recorded yet.
                    </td>
                  </tr>
                ) : (
                  telemetry.topSearchQueries.map((q) => (
                    <tr key={q.query} className="hover:bg-[#F8FAFC]">
                      <td className="py-2.5 px-4 font-medium text-[#0F172A]">{q.query}</td>
                      <td className="py-2.5 px-4 text-right font-mono-tabular">{q.count}</td>
                      <td className="py-2.5 px-4 text-right font-mono-tabular text-[#64748B]">
                        {new Date(q.lastSearchedAt).toLocaleString('en-GB')}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </section>
        </div>
      )}
    </div>
  );
}
