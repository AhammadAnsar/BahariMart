import { useEffect, useState } from 'react';
import { LogOut, Package, Store, Wallet } from 'lucide-react';
import { getProductType, isVariantUnlimitedStock, type OrderStatus } from '../shared/commerce';
import type { SellerOverviewPayload } from '../types/commerce';
import { api, getSellerToken, setSellerToken, type CreateTypedProductPayload } from '../lib/api';
import { TypedProductForm } from './TypedProductForm';

interface SellerWorkspaceProps {
  onCatalogMutated: () => void;
}

type SellerTab = 'orders' | 'catalog' | 'settlements';

export function SellerWorkspace({ onCatalogMutated }: SellerWorkspaceProps) {
  const [authenticated, setAuthenticated] = useState(Boolean(getSellerToken()));
  const [overview, setOverview] = useState<SellerOverviewPayload | null>(null);
  const [tab, setTab] = useState<SellerTab>('orders');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Auth form states
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [regStoreName, setRegStoreName] = useState('');
  const [regOwnerName, setRegOwnerName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regCity, setRegCity] = useState('Dhaka');

  // Settlement request
  const [payoutRef, setPayoutRef] = useState('');

  const loadOverview = async () => {
    if (!getSellerToken()) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.getSellerOverview();
      setOverview(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load seller workspace');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (authenticated) {
      loadOverview();
    }
  }, [authenticated]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (authMode === 'login') {
        const res = await api.sellerLogin(email, password);
        setSellerToken(res.token);
        setAuthenticated(true);
      } else {
        const res = await api.sellerRegister({
          storeName: regStoreName,
          ownerName: regOwnerName,
          email,
          phone: regPhone,
          city: regCity,
          password,
        });
        if (res.pendingApproval || !res.token) {
          setNotice(
            res.message ||
              'Your vendor application has been submitted for KYC verification. You can sign in once an administrator approves your store.'
          );
          setAuthMode('login');
        } else {
          setSellerToken(res.token);
          setAuthenticated(true);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  const handleStatusUpdate = async (subOrderId: string, status: OrderStatus) => {
    setError(null);
    setNotice(null);
    try {
      await api.updateSubOrderStatus(subOrderId, status);
      setNotice(`Shipment updated to ${status}`);
      await loadOverview();
      onCatalogMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status');
    }
  };

  const handleCreateProduct = async (payload: CreateTypedProductPayload) => {
    setError(null);
    setNotice(null);
    try {
      await api.createSellerProduct(payload);
      const label =
        payload.productType === 'book'
          ? 'Book'
          : payload.productType === 'digital'
            ? 'Digital Product'
            : 'Physical Product';
      setNotice(`New ${label} published to BahariMart catalog.`);
      await loadOverview();
      onCatalogMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create product');
      throw err;
    }
  };

  const handleAdjustStock = async (productId: string, variantId: string, nextStock: number) => {
    setError(null);
    setNotice(null);
    try {
      await api.updateSellerStock(productId, variantId, Math.max(0, nextStock));
      setNotice('Inventory updated.');
      await loadOverview();
      onCatalogMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Stock update failed');
    }
  };

  const handleSettlementRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await api.requestSellerSettlement(payoutRef);
      setNotice('Payout settlement requested.');
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payout request failed');
    }
  };

  if (!authenticated || !overview) {
    return (
      <main className="max-w-[540px] mx-auto px-4 sm:px-6 py-12">
        <div className="bg-white border border-zinc-200/80 rounded-2xl p-6 sm:p-8 space-y-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-zinc-500">
              <Store className="w-4 h-4 text-zinc-900" aria-hidden="true" />
              <span>BahariMart Vendor Portal</span>
            </div>
            <h1 className="font-editorial text-2xl font-bold text-zinc-900">
              Seller Center
            </h1>
            <p className="text-sm text-zinc-500 leading-relaxed">
              Sign in with your merchant email and password to manage catalog inventory, vendor sub-orders, and payouts — or register a new store account.
            </p>
          </div>

          <div className="flex items-center gap-2 border-b border-zinc-200/80 pb-3">
            <button
              type="button"
              onClick={() => {
                setAuthMode('login');
                setError(null);
              }}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-lg cursor-pointer transition-colors ${
                authMode === 'login' ? 'bg-zinc-900 text-white' : 'text-zinc-500 hover:text-zinc-900'
              }`}
            >
              Seller Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('register');
                setError(null);
              }}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-lg cursor-pointer transition-colors ${
                authMode === 'register' ? 'bg-zinc-900 text-white' : 'text-zinc-500 hover:text-zinc-900'
              }`}
            >
              Register New Store
            </button>
          </div>

            {error && (
              <div className="p-3 bg-red-50 border border-red-200 rounded text-xs text-red-800">
                {error}
              </div>
            )}

            <form onSubmit={handleAuthSubmit} className="space-y-3.5">
              {authMode === 'register' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="sel-store" className="block text-xs font-medium text-[#52525B] mb-1">
                      Store Name
                    </label>
                    <input
                      id="sel-store"
                      type="text"
                      required
                      value={regStoreName}
                      onChange={(e) => setRegStoreName(e.target.value)}
                      placeholder="e.g. Khulna Sundarban Crafts"
                      className="w-full h-10 px-3 border border-[#E5E7EB] rounded text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="sel-owner" className="block text-xs font-medium text-[#52525B] mb-1">
                      Owner Name
                    </label>
                    <input
                      id="sel-owner"
                      type="text"
                      required
                      value={regOwnerName}
                      onChange={(e) => setRegOwnerName(e.target.value)}
                      placeholder="Full name"
                      className="w-full h-10 px-3 border border-[#E5E7EB] rounded text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="sel-phone" className="block text-xs font-medium text-[#52525B] mb-1">
                      BD Mobile
                    </label>
                    <input
                      id="sel-phone"
                      type="tel"
                      required
                      value={regPhone}
                      onChange={(e) => setRegPhone(e.target.value)}
                      placeholder="017XXXXXXXX"
                      className="w-full h-10 px-3 border border-[#E5E7EB] rounded text-sm font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label htmlFor="sel-city" className="block text-xs font-medium text-[#52525B] mb-1">
                      City
                    </label>
                    <input
                      id="sel-city"
                      type="text"
                      required
                      value={regCity}
                      onChange={(e) => setRegCity(e.target.value)}
                      className="w-full h-10 px-3 border border-[#E5E7EB] rounded text-sm"
                    />
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="sel-email" className="block text-xs font-medium text-[#52525B] mb-1">
                  Email Address
                </label>
                <input
                  id="sel-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="merchant@store.com"
                  className="w-full h-10 px-3 border border-[#E5E7EB] rounded text-sm"
                />
              </div>

              <div>
                <label htmlFor="sel-pass" className="block text-xs font-medium text-[#52525B] mb-1">
                  Password
                </label>
                <input
                  id="sel-pass"
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="w-full h-10 px-3 border border-[#E5E7EB] rounded text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 bg-zinc-900 hover:bg-zinc-800 text-white text-sm font-medium rounded-xl transition-colors cursor-pointer disabled:opacity-50"
              >
                {authMode === 'login' ? 'Sign In to Seller Center' : 'Create Seller Account'}
              </button>
            </form>
            <p className="text-[11px] text-zinc-400 leading-relaxed">
              Existing store admins can provision or reset vendor credentials from Admin Console → Marketplace → Vendors.
            </p>
        </div>
      </main>
    );
  }

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Sidebar Navigation (240px desktop feel) */}
        <aside className="lg:col-span-3 bg-white border border-[#E5E7EB] rounded-md p-4 space-y-4">
          <div className="pb-3 border-b border-[#E5E7EB]">
            <p className="text-xs text-[#52525B]">Verified Merchant</p>
            <p className="font-editorial text-lg font-bold text-[#18181B] mt-0.5">
              {overview.seller.storeName}
            </p>
            <p className="text-xs text-[#52525B] mt-0.5">
              {overview.seller.city} · {overview.seller.commissionRatePct}% commission
            </p>
          </div>

          <nav aria-label="Seller workspace sections" className="space-y-1">
            {[
              { id: 'orders' as SellerTab, label: 'Fulfillment Queue', icon: Store },
              { id: 'catalog' as SellerTab, label: 'Catalog & Stock', icon: Package },
              { id: 'settlements' as SellerTab, label: 'Settlements', icon: Wallet },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
                    tab === item.id
                      ? 'bg-zinc-900 text-white'
                      : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900'
                  }`}
                >
                  <Icon className="w-4 h-4" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="pt-3 border-t border-[#E5E7EB]">
            <button
              type="button"
              onClick={() => {
                void api.logoutSession('SELLER');
                setSellerToken(null);
                setAuthenticated(false);
                setOverview(null);
              }}
              className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-[#52525B] hover:text-red-700 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Switch Store / Sign Out</span>
            </button>
          </div>
        </aside>

        {/* Main Workspace Viewport */}
        <main className="lg:col-span-9 space-y-6">
          {/* Top Breadcrumb Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#E5E7EB]">
            <div>
              <p className="text-xs text-[#52525B]">
                Seller Center / {overview.seller.storeName}
              </p>
              <h1 className="font-editorial text-2xl font-bold text-[#18181B] mt-0.5">
                {tab === 'orders'
                  ? 'Order Fulfillment Queue'
                  : tab === 'catalog'
                    ? 'Catalog & Inventory Control'
                    : 'Commission & Payout Ledger'}
              </h1>
            </div>
          </div>

          {error && (
            <div className="p-3.5 bg-red-50 border border-red-200 rounded-md text-xs text-red-800">
              {error}
            </div>
          )}
          {notice && (
            <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800">
              {notice}
            </div>
          )}

          {/* 4-Col Tabular KPI Strip */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-white border border-zinc-200/80 rounded-xl p-4">
              <p className="text-xs text-zinc-500">Gross Sales</p>
              <p className="text-xl font-bold text-zinc-900 font-mono-tabular mt-1">
                ৳ {overview.metrics.grossSalesBdt.toLocaleString()}
              </p>
            </div>
            <div className="bg-white border border-zinc-200/80 rounded-xl p-4">
              <p className="text-xs text-zinc-500">Available Payout</p>
              <p className="text-xl font-bold text-emerald-700 font-mono-tabular mt-1">
                ৳ {overview.metrics.availableBalanceBdt.toLocaleString()}
              </p>
            </div>
            <div className="bg-white border border-[#E5E7EB] rounded-md p-4">
              <p className="text-xs text-[#52525B]">Pending Fulfillment</p>
              <p className="text-xl font-bold text-[#18181B] font-mono-tabular mt-1">
                {overview.metrics.pendingOrders}
              </p>
            </div>
            <div className="bg-white border border-[#E5E7EB] rounded-md p-4">
              <p className="text-xs text-[#52525B]">Active SKUs</p>
              <p className="text-xl font-bold text-[#18181B] font-mono-tabular mt-1">
                {overview.metrics.activeSkus}
              </p>
            </div>
          </div>

          {/* Tab 1: Orders */}
          {tab === 'orders' && (
            <div className="bg-white border border-[#E5E7EB] rounded-md overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F1F5F9] border-b border-[#E5E7EB] text-[#52525B]">
                  <tr>
                    <th className="py-3 px-4 font-medium">Sub-Order</th>
                    <th className="py-3 px-4 font-medium">Items</th>
                    <th className="py-3 px-4 font-medium">Courier</th>
                    <th className="py-3 px-4 font-medium text-right">Net Payout</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {overview.subOrders.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-[#52525B]">
                        No incoming sub-orders yet.
                      </td>
                    </tr>
                  ) : (
                    overview.subOrders.map((sub) => {
                      const isDigitalSub = sub.fulfillmentType === 'DIGITAL';
                      return (
                        <tr key={sub.id} className="hover:bg-[#F8FAFC]">
                          <td className="py-3 px-4 font-mono-tabular font-medium text-[#18181B]">
                            {sub.subOrderNumber}
                          </td>
                          <td className="py-3 px-4 text-[#52525B]">
                            {sub.items.map((i) => `${i.titleEn} x${i.quantity}`).join(', ')}
                          </td>
                          <td className="py-3 px-4 font-mono-tabular text-[#52525B]">
                            {isDigitalSub ? 'Instant Digital Delivery' : sub.trackingCode}
                          </td>
                          <td className="py-3 px-4 text-right font-mono-tabular font-medium">
                            ৳ {sub.netSellerPayoutBdt.toLocaleString()}
                          </td>
                          <td className="py-3 px-4 font-semibold text-zinc-900">{sub.status}</td>
                          <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                            {isDigitalSub ? (
                              <span className="text-[11px] text-emerald-700 font-medium">
                                Auto-Delivered
                              </span>
                            ) : (
                              <>
                                {sub.status === 'PENDING' && (
                                  <button
                                    type="button"
                                    onClick={() => handleStatusUpdate(sub.id, 'CONFIRMED')}
                                    className="px-2.5 py-1 bg-zinc-900 hover:bg-zinc-800 text-white rounded-md cursor-pointer"
                                  >
                                    Confirm
                                  </button>
                                )}
                                {(sub.status === 'PENDING' || sub.status === 'CONFIRMED') && (
                                  <button
                                    type="button"
                                    onClick={() => handleStatusUpdate(sub.id, 'PACKED')}
                                    className="px-2.5 py-1 bg-zinc-100 hover:bg-zinc-200 text-zinc-900 rounded-md cursor-pointer"
                                  >
                                    Pack
                                  </button>
                                )}
                                {sub.status === 'PACKED' && (
                                  <button
                                    type="button"
                                    onClick={() => handleStatusUpdate(sub.id, 'SHIPPED')}
                                    className="px-2.5 py-1 bg-zinc-900 hover:bg-zinc-800 text-white rounded-md cursor-pointer"
                                  >
                                    Dispatch
                                  </button>
                                )}
                                {sub.status === 'SHIPPED' && (
                                  <button
                                    type="button"
                                    onClick={() => handleStatusUpdate(sub.id, 'DELIVERED')}
                                    className="px-2.5 py-1 bg-[#F1F5F9] hover:bg-[#E2E8F0] text-[#18181B] rounded cursor-pointer"
                                  >
                                    Mark Delivered
                                  </button>
                                )}
                              </>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* Tab 2: Catalog & Stock */}
          {tab === 'catalog' && (
            <div className="space-y-6">
              <TypedProductForm
                accent="retail"
                heading="Publish New Product (Book · Digital · Physical)"
                submitLabel="Publish to Catalog"
                onSubmit={handleCreateProduct}
              />

              <div className="bg-white border border-[#E5E7EB] rounded-md overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F1F5F9] border-b border-[#E5E7EB] text-[#52525B]">
                    <tr>
                      <th className="py-3 px-4 font-medium">Product</th>
                      <th className="py-3 px-4 font-medium">Type</th>
                      <th className="py-3 px-4 font-medium">SKU / Variant</th>
                      <th className="py-3 px-4 font-medium text-right">Price</th>
                      <th className="py-3 px-4 font-medium text-right">Available</th>
                      <th className="py-3 px-4 font-medium text-right">Adjust Stock</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB]">
                    {overview.products.flatMap((prod) => {
                      const pType = getProductType(prod);
                      const typeLabel =
                        pType === 'book' ? 'Book' : pType === 'digital' ? 'Digital' : 'Physical';
                      return prod.variants.map((v) => {
                        const unlimited = isVariantUnlimitedStock(prod, v);
                        return (
                          <tr key={v.id} className="hover:bg-[#F8FAFC]">
                            <td className="py-3 px-4 font-medium text-[#18181B]">
                              {prod.titleEn}
                            </td>
                            <td className="py-3 px-4 text-[#52525B] font-medium">
                              {typeLabel}
                            </td>
                            <td className="py-3 px-4 font-mono-tabular text-[#52525B]">
                              {v.sku} · {v.labelEn}
                            </td>
                            <td className="py-3 px-4 text-right font-mono-tabular">
                              ৳ {v.priceBdt.toLocaleString()}
                            </td>
                            <td className="py-3 px-4 text-right font-mono-tabular">
                              {unlimited ? (
                                <span className="text-[#047857] font-medium">Unlimited (Digital)</span>
                              ) : (
                                `${v.stock - v.reservedStock} (${v.reservedStock} res.)`
                              )}
                            </td>
                            <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                              {unlimited ? (
                                <span className="text-[11px] text-[#52525B]">Auto-Fulfilled</span>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleAdjustStock(prod.id, v.id, v.stock + 10)}
                                    className="px-2 py-1 bg-[#F1F5F9] hover:bg-[#E2E8F0] rounded cursor-pointer"
                                  >
                                    +10
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleAdjustStock(prod.id, v.id, v.stock - 1)}
                                    className="px-2 py-1 bg-[#F1F5F9] hover:bg-[#E2E8F0] rounded cursor-pointer"
                                  >
                                    -1
                                  </button>
                                </>
                              )}
                            </td>
                          </tr>
                        );
                      });
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Tab 3: Settlements */}
          {tab === 'settlements' && (
            <div className="space-y-6">
              <form
                onSubmit={handleSettlementRequest}
                className="bg-white border border-[#E5E7EB] rounded-md p-5 flex flex-col sm:flex-row items-end gap-3"
              >
                <div className="flex-1 w-full">
                  <label htmlFor="stl-ref" className="block text-xs font-medium text-[#52525B] mb-1">
                    Bank Account or bKash Merchant Reference
                  </label>
                  <input
                    id="stl-ref"
                    type="text"
                    required
                    value={payoutRef}
                    onChange={(e) => setPayoutRef(e.target.value)}
                    className="w-full h-10 px-3 border border-[#E5E7EB] rounded text-sm font-mono-tabular"
                  />
                </div>
                <button
                  type="submit"
                  disabled={overview.metrics.availableBalanceBdt <= 0}
                  className="h-10 px-4 bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-medium rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-40"
                >
                  Request Payout (৳ {overview.metrics.availableBalanceBdt.toLocaleString()})
                </button>
              </form>

              <div className="bg-white border border-zinc-200/80 rounded-xl overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-zinc-50 border-b border-zinc-200/80 text-zinc-500">
                    <tr>
                      <th className="py-3 px-4 font-medium">Settlement ID</th>
                      <th className="py-3 px-4 font-medium">Destination</th>
                      <th className="py-3 px-4 font-medium text-right">Amount</th>
                      <th className="py-3 px-4 font-medium">Status</th>
                      <th className="py-3 px-4 font-medium text-right">Requested</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200/80">
                    {overview.settlements.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-zinc-500">
                          No payout settlements requested yet.
                        </td>
                      </tr>
                    ) : (
                      overview.settlements.map((st) => (
                        <tr key={st.id}>
                          <td className="py-3 px-4 font-mono-tabular">{st.id}</td>
                          <td className="py-3 px-4 font-mono-tabular text-zinc-500">
                            {st.bankOrWalletRef}
                          </td>
                          <td className="py-3 px-4 text-right font-mono-tabular font-medium">
                            ৳ {st.amountBdt.toLocaleString()}
                          </td>
                          <td className="py-3 px-4 font-semibold text-zinc-900">{st.status}</td>
                          <td className="py-3 px-4 text-right font-mono-tabular text-[#52525B]">
                            {new Date(st.requestedAt).toLocaleDateString()}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
