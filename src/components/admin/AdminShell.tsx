import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Bell,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  ExternalLink,
  Globe,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  Package,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShoppingBag,
  Store,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type { AdminTabRoute, AppRoute } from '../../shared/router';
import {
  ADMIN_DESTINATIONS,
  getVisibleAdminDestinations,
  hasAnyAdminPermission,
  resolveCanonicalAdminRoute,
  type AdminDestinationId,
} from '../../shared/adminNavigation';
import type { AdminOverviewPayload } from '../../types/commerce';
import { api } from '../../lib/api';
import { BrandLogo, UserAvatar } from '../BrandIdentity';

interface AdminShellProps {
  activeTab: AdminTabRoute;
  overview: AdminOverviewPayload;
  loading: boolean;
  onNavigate: (route: AppRoute) => void;
  onJumpToProductSearch: (query: string) => void;
  onRefresh: () => void;
  onSignOut: () => void;
  children: ReactNode;
}

const DEST_ICONS: Record<AdminDestinationId, typeof LayoutDashboard> = {
  dashboard: LayoutDashboard,
  orders: ShoppingBag,
  catalog: Package,
  customers: Users,
  sellers: Store,
  finance: CreditCard,
  marketing: Megaphone,
  website: Globe,
  settings: Settings,
};

type GlobalSearchPayload = Awaited<ReturnType<typeof api.searchAdmin>>;

export function AdminShell({
  activeTab,
  overview,
  loading,
  onNavigate,
  onJumpToProductSearch,
  onRefresh,
  onSignOut,
  children,
}: AdminShellProps) {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [adminLang, setAdminLang] = useState<'en' | 'bn'>(
    overview.currentPrincipal?.locale === 'bn' ? 'bn' : 'en'
  );
  const [globalQuery, setGlobalQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchResults, setSearchResults] = useState<GlobalSearchPayload | null>(null);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);

  const searchRef = useRef<HTMLDivElement>(null);
  const alertsRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);

  const principal = overview.currentPrincipal;
  const principalName = principal?.displayName || 'Workspace User';
  const principalRole = principal?.roleName || 'Administrator';
  const principalPerms = principal?.permissions || ['*'];

  const visibleDestinations = useMemo(
    () => getVisibleAdminDestinations(principalPerms),
    [principalPerms]
  );

  const resolved = useMemo(() => resolveCanonicalAdminRoute(activeTab), [activeTab]);
  const activeDestConfig = useMemo(
    () =>
      resolved.destination === 'profile'
        ? null
        : ADMIN_DESTINATIONS.find((d) => d.id === resolved.destination) || visibleDestinations[0] || null,
    [resolved.destination, visibleDestinations]
  );

  const visibleSubTabs = useMemo(() => {
    if (!activeDestConfig) return [];
    return activeDestConfig.subTabs.filter((st) =>
      hasAnyAdminPermission(principalPerms, st.requiredAnyPermissions)
    );
  }, [activeDestConfig, principalPerms]);

  // Close popovers on outside click / Escape
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      const t = e.target as Node;
      if (searchRef.current && !searchRef.current.contains(t)) setSearchFocused(false);
      if (alertsRef.current && !alertsRef.current.contains(t)) setAlertsOpen(false);
      if (profileRef.current && !profileRef.current.contains(t)) setProfileMenuOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSearchFocused(false);
        setAlertsOpen(false);
        setProfileMenuOpen(false);
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  // Debounced server-backed full-DB search (beyond page 1)
  useEffect(() => {
    const q = globalQuery.trim();
    if (q.length < 2) {
      setSearchResults(null);
      setSearchLoading(false);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setSearchLoading(true);
      api
        .searchAdmin(q, 6)
        .then((res) => {
          if (!cancelled) setSearchResults(res);
        })
        .catch(() => {
          if (!cancelled) setSearchResults(null);
        })
        .finally(() => {
          if (!cancelled) setSearchLoading(false);
        });
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [globalQuery]);

  // Live action badge counts from database overview
  const pendingOrdersCount = useMemo(
    () =>
      overview.subOrders.filter((s) => s.status === 'PENDING' || s.status === 'CONFIRMED').length,
    [overview.subOrders]
  );
  const lowStockCount = useMemo(
    () =>
      overview.products.filter((p) =>
        p.variants.some((v) => !v.unlimitedStock && v.stock - v.reservedStock <= 5)
      ).length,
    [overview.products]
  );
  const pendingVendorsCount = useMemo(
    () => overview.sellers.filter((s) => s.status === 'PENDING').length,
    [overview.sellers]
  );
  const pendingReturnsCount = useMemo(
    () => overview.returns.filter((r) => r.status === 'PENDING').length,
    [overview.returns]
  );
  const pendingReviewsCount = useMemo(
    () => overview.reviews.filter((r) => r.status === 'PENDING').length,
    [overview.reviews]
  );
  const pendingSettlementsCount = useMemo(
    () => overview.settlements.filter((s) => s.status === 'REQUESTED').length,
    [overview.settlements]
  );
  const activeIncompleteCount = useMemo(
    () =>
      (overview.incompleteCheckouts || []).filter(
        (c) => c.status === 'STARTED' || c.status === 'CONTACTED'
      ).length,
    [overview.incompleteCheckouts]
  );

  const badgeByDestination: Partial<Record<AdminDestinationId, number>> = {
    orders: pendingOrdersCount + pendingReturnsCount,
    catalog: lowStockCount,
    customers: pendingReviewsCount,
    sellers: pendingVendorsCount,
    finance: pendingSettlementsCount,
  };

  const totalAlerts =
    pendingOrdersCount +
    pendingReturnsCount +
    pendingVendorsCount +
    lowStockCount +
    pendingSettlementsCount +
    activeIncompleteCount;

  const goTab = (tab: AdminTabRoute) => {
    setMobileMenuOpen(false);
    setProfileMenuOpen(false);
    setAlertsOpen(false);
    setSearchFocused(false);
    onNavigate({ kind: 'admin', tab });
  };

  const handleToggleLang = (next: 'en' | 'bn') => {
    setAdminLang(next);
    api.updateAdminMeProfile({ locale: next }).catch(() => {});
  };

  const renderNavItems = (collapsed: boolean) => (
    <nav aria-label="Admin primary navigation" className="flex-1 overflow-y-auto px-2.5 py-3 space-y-1">
      {visibleDestinations.map((dest) => {
        const Icon = DEST_ICONS[dest.id];
        const isActive = resolved.destination === dest.id;
        const badge = badgeByDestination[dest.id] || 0;
        const label = adminLang === 'bn' ? dest.labelBn : dest.labelEn;
        return (
          <button
            key={dest.id}
            type="button"
            onClick={() => goTab(dest.defaultTab)}
            title={collapsed ? label : undefined}
            aria-current={isActive ? 'page' : undefined}
            className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-[13.5px] font-semibold transition-colors cursor-pointer ${
              isActive
                ? 'bg-[#14532D] text-white'
                : 'text-[#3F3F46] hover:bg-[#F3F4F1] hover:text-[#18181B]'
            } ${collapsed ? 'justify-center px-2' : 'justify-between'}`}
          >
            <span className="inline-flex items-center gap-2.5 min-w-0">
              <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
              {!collapsed && <span className="truncate">{label}</span>}
            </span>
            {!collapsed && badge > 0 && (
              <span
                className={`text-[11px] font-mono-tabular font-bold px-1.5 py-0.5 rounded shrink-0 ${
                  isActive ? 'bg-white/20 text-white' : 'bg-[#FEF3C7] text-[#92400E]'
                }`}
              >
                {badge > 99 ? '99+' : badge}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );

  const pageHeading =
    resolved.destination === 'profile'
      ? adminLang === 'bn'
        ? 'আমার প্রোফাইল ও সিকিউরিটি'
        : 'My Profile & Security'
      : activeDestConfig
        ? adminLang === 'bn'
          ? activeDestConfig.labelBn
          : activeDestConfig.labelEn
        : 'Dashboard';

  const hasSearchHits =
    searchResults &&
    (searchResults.products.length > 0 ||
      searchResults.orders.length > 0 ||
      searchResults.customers.length > 0 ||
      searchResults.sellers.length > 0);

  return (
    <div className="min-h-screen bg-[#FAFAF8] text-[#18181B] flex">
      {/* Desktop Left Sidebar — Strictly 9 Primary Destinations */}
      <aside
        className={`hidden lg:flex flex-col bg-white border-r border-[#E5E4DF] shrink-0 transition-all duration-200 sticky top-0 h-screen ${
          sidebarCollapsed ? 'w-[72px]' : 'w-[244px]'
        }`}
      >
        <div className="h-16 px-3.5 border-b border-[#E5E4DF] flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={() => goTab('dashboard')}
            className="min-w-0 flex items-center gap-2 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-[#14532D] rounded-lg"
          >
            <BrandLogo
              branding={overview.branding}
              lang={adminLang}
              variant={sidebarCollapsed ? 'compact' : 'admin'}
              size="sm"
            />
          </button>
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="w-7 h-7 rounded-md border border-[#E5E4DF] text-[#52525B] hover:bg-[#FAFAF8] hover:text-[#18181B] inline-flex items-center justify-center shrink-0 cursor-pointer"
          >
            {sidebarCollapsed ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <ChevronLeft className="w-4 h-4" />
            )}
          </button>
        </div>

        {renderNavItems(sidebarCollapsed)}

        <div className="p-2.5 border-t border-[#E5E4DF] space-y-1 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate({ kind: 'home' })}
            title={sidebarCollapsed ? 'View Storefront' : undefined}
            className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold text-[#52525B] hover:bg-[#F3F4F1] hover:text-[#14532D] transition-colors cursor-pointer ${
              sidebarCollapsed ? 'justify-center px-2' : ''
            }`}
          >
            <ExternalLink className="w-4 h-4 shrink-0" aria-hidden="true" />
            {!sidebarCollapsed && (
              <span className="truncate">
                {adminLang === 'bn' ? 'স্টোরফ্রন্ট দেখুন' : 'View Storefront'}
              </span>
            )}
          </button>
        </div>
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[272px] max-w-[84vw] bg-white h-full flex flex-col border-r border-[#E5E4DF] shadow-xl">
            <div className="h-16 px-4 border-b border-[#E5E4DF] flex items-center justify-between gap-2">
              <BrandLogo branding={overview.branding} lang={adminLang} variant="admin" size="sm" />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="w-8 h-8 rounded-lg border border-[#E5E4DF] inline-flex items-center justify-center text-[#52525B] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {renderNavItems(false)}
            <div className="p-3 border-t border-[#E5E4DF] flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onNavigate({ kind: 'home' });
                }}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-[#E5E4DF] text-xs font-semibold text-[#18181B]"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                {adminLang === 'bn' ? 'স্টোরফ্রন্ট' : 'Storefront'}
              </button>
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-rose-200 bg-rose-50 text-xs font-semibold text-rose-700"
              >
                <LogOut className="w-3.5 h-3.5" />
                {adminLang === 'bn' ? 'লগআউট' : 'Sign Out'}
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Right Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Utility Header */}
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-[#E5E4DF] px-3 sm:px-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open admin menu"
              className="lg:hidden w-9 h-9 rounded-lg border border-[#E5E4DF] bg-[#FAFAF8] inline-flex items-center justify-center text-[#18181B] shrink-0 cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>

            <h1 className="text-[15px] sm:text-base font-bold text-[#18181B] truncate">
              {pageHeading}
            </h1>
          </div>

          {/* Server-Backed Global Search */}
          <div ref={searchRef} className="relative flex-1 max-w-md hidden md:block">
            <div className="relative">
              <Search
                className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={globalQuery}
                onFocus={() => setSearchFocused(true)}
                onChange={(e) => {
                  setGlobalQuery(e.target.value);
                  setSearchFocused(true);
                }}
                placeholder={
                  adminLang === 'bn'
                    ? 'পণ্য, অর্ডার #, ফোন বা ভেন্ডর খুঁজুন…'
                    : 'Search products, orders #, customers, sellers…'
                }
                aria-label="Global admin search"
                className="w-full h-9 pl-9 pr-3 rounded-lg border border-[#E5E4DF] bg-[#FAFAF8] text-sm text-[#18181B] placeholder:text-[#71717A] focus:outline-none focus:border-[#14532D] focus:bg-white transition-colors"
              />
            </div>

            {searchFocused && globalQuery.trim().length >= 2 && (
              <div className="absolute left-0 right-0 mt-1.5 bg-white border border-[#E5E4DF] rounded-xl shadow-lg overflow-hidden z-40">
                {searchLoading ? (
                  <p className="px-4 py-3 text-xs text-[#71717A]">Searching full database…</p>
                ) : !hasSearchHits ? (
                  <p className="px-4 py-3 text-xs text-[#71717A]">
                    No matches found for “{globalQuery.trim()}”.
                  </p>
                ) : (
                  <div className="max-h-[380px] overflow-y-auto divide-y divide-[#E5E4DF]">
                    {searchResults.products.length > 0 && (
                      <div className="p-2">
                        <p className="px-2 py-1 text-[10.5px] font-bold uppercase tracking-wider text-[#71717A]">
                          Products
                        </p>
                        {searchResults.products.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              setSearchFocused(false);
                              onJumpToProductSearch(p.titleEn);
                            }}
                            className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-[#FAFAF8] flex items-center justify-between gap-2 text-xs cursor-pointer"
                          >
                            <span className="truncate font-medium text-[#18181B]">{p.titleEn}</span>
                            <span className="font-mono-tabular text-[#14532D] font-semibold shrink-0">
                              ৳{p.priceBdt.toLocaleString('en-US')}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                    {searchResults.orders.length > 0 && (
                      <div className="p-2">
                        <p className="px-2 py-1 text-[10.5px] font-bold uppercase tracking-wider text-[#71717A]">
                          Orders
                        </p>
                        {searchResults.orders.map((o) => (
                          <button
                            key={o.id}
                            type="button"
                            onClick={() => goTab('operations')}
                            className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-[#FAFAF8] flex items-center justify-between gap-2 text-xs cursor-pointer"
                          >
                            <span className="truncate">
                              <span className="font-mono-tabular font-semibold text-[#18181B]">
                                {o.orderNumber}
                              </span>{' '}
                              · {o.customerName}
                            </span>
                            <span className="font-mono-tabular text-[#52525B] shrink-0">
                              ৳{o.totalPayableBdt.toLocaleString('en-US')}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                    {searchResults.customers.length > 0 && (
                      <div className="p-2">
                        <p className="px-2 py-1 text-[10.5px] font-bold uppercase tracking-wider text-[#71717A]">
                          Customers
                        </p>
                        {searchResults.customers.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => goTab('customers')}
                            className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-[#FAFAF8] flex items-center justify-between gap-2 text-xs cursor-pointer"
                          >
                            <span className="truncate font-medium text-[#18181B]">{c.name}</span>
                            <span className="font-mono-tabular text-[#52525B] shrink-0">
                              {c.phone}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                    {searchResults.sellers.length > 0 && (
                      <div className="p-2">
                        <p className="px-2 py-1 text-[10.5px] font-bold uppercase tracking-wider text-[#71717A]">
                          Sellers
                        </p>
                        {searchResults.sellers.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => goTab('vendors')}
                            className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-[#FAFAF8] flex items-center justify-between gap-2 text-xs cursor-pointer"
                          >
                            <span className="truncate font-medium text-[#18181B]">{s.storeName}</span>
                            <span className="text-[11px] font-semibold text-[#52525B] shrink-0">
                              {s.status}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Quick Actions & Personal Profile Menu */}
          <div className="flex items-center gap-2 shrink-0">
            {hasAnyAdminPermission(principalPerms, ['commerce.write']) && (
              <button
                type="button"
                onClick={() => goTab('product-new')}
                className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-[#14532D] hover:bg-[#0F3F22] text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{adminLang === 'bn' ? 'নতুন পণ্য' : 'Add Product'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              aria-label="Refresh workspace data"
              className="w-9 h-9 rounded-lg border border-[#E5E4DF] bg-white hover:bg-[#FAFAF8] text-[#52525B] inline-flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>

            {/* Alerts Bell */}
            <div ref={alertsRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setAlertsOpen((v) => !v);
                  setProfileMenuOpen(false);
                }}
                aria-label="Action notifications"
                className="relative w-9 h-9 rounded-lg border border-[#E5E4DF] bg-white hover:bg-[#FAFAF8] text-[#52525B] inline-flex items-center justify-center shrink-0 cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {totalAlerts > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#B45309] text-white text-[10px] font-bold font-mono-tabular inline-flex items-center justify-center">
                    {totalAlerts > 99 ? '99+' : totalAlerts}
                  </span>
                )}
              </button>

              {alertsOpen && (
                <div className="absolute right-0 mt-1.5 w-72 bg-white border border-[#E5E4DF] rounded-xl shadow-lg p-3 z-40 space-y-2">
                  <p className="text-xs font-bold text-[#18181B]">
                    {adminLang === 'bn' ? 'অ্যাকশন রিমাইন্ডার' : 'Pending Actions'}
                  </p>
                  <div className="space-y-1 text-xs">
                    <button
                      type="button"
                      onClick={() => goTab('operations')}
                      className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg hover:bg-[#FAFAF8] cursor-pointer"
                    >
                      <span>Orders awaiting action</span>
                      <span className="font-mono-tabular font-bold text-[#14532D]">{pendingOrdersCount}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => goTab('operations')}
                      className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg hover:bg-[#FAFAF8] cursor-pointer"
                    >
                      <span>Pending return requests</span>
                      <span className="font-mono-tabular font-bold text-[#B45309]">{pendingReturnsCount}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => goTab('products')}
                      className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg hover:bg-[#FAFAF8] cursor-pointer"
                    >
                      <span>Low-stock products</span>
                      <span className="font-mono-tabular font-bold text-[#B45309]">{lowStockCount}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => goTab('vendors')}
                      className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg hover:bg-[#FAFAF8] cursor-pointer"
                    >
                      <span>Pending seller approvals</span>
                      <span className="font-mono-tabular font-bold text-[#14532D]">{pendingVendorsCount}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => goTab('finance')}
                      className="w-full flex items-center justify-between px-2.5 py-2 rounded-lg hover:bg-[#FAFAF8] cursor-pointer"
                    >
                      <span>Settlement requests</span>
                      <span className="font-mono-tabular font-bold text-[#14532D]">{pendingSettlementsCount}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Personal Profile Menu (Real Authenticated Principal — Zero Hardcoded Stock Avatar) */}
            <div ref={profileRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileMenuOpen((v) => !v);
                  setAlertsOpen(false);
                }}
                aria-expanded={profileMenuOpen}
                aria-label="Personal account menu"
                className="h-9 pl-1.5 pr-2.5 rounded-lg border border-[#E5E4DF] bg-white hover:bg-[#FAFAF8] inline-flex items-center gap-2 shrink-0 cursor-pointer"
              >
                <UserAvatar
                  name={principalName}
                  avatarUrl={principal?.avatarUrl}
                  size="xs"
                />
                <span className="hidden sm:block text-left leading-tight max-w-[132px]">
                  <span className="block text-xs font-semibold text-[#18181B] truncate">
                    {principalName}
                  </span>
                  <span className="block text-[10px] text-[#71717A] truncate">
                    {principalRole}
                  </span>
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-[#71717A] hidden sm:block" />
              </button>

              {profileMenuOpen && (
                <div className="absolute right-0 mt-1.5 w-60 bg-white border border-[#E5E4DF] rounded-xl shadow-lg p-1.5 z-40">
                  <div className="px-3 py-2 border-b border-[#E5E4DF] mb-1">
                    <p className="text-xs font-bold text-[#18181B] truncate">{principalName}</p>
                    <p className="text-[11px] text-[#71717A] truncate">
                      {principal?.email || principalRole}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => goTab('profile')}
                    className="w-full text-left px-3 py-2 rounded-lg text-xs font-semibold text-[#18181B] hover:bg-[#FAFAF8] flex items-center gap-2 cursor-pointer"
                  >
                    <UserCheck className="w-3.5 h-3.5 text-[#14532D]" />
                    <span>{adminLang === 'bn' ? 'আমার প্রোফাইল ও সিকিউরিটি' : 'My Profile & Security'}</span>
                  </button>
                  <div className="px-3 py-2 flex items-center justify-between text-xs">
                    <span className="text-[#52525B] font-medium">
                      {adminLang === 'bn' ? 'ভাষা' : 'Language'}
                    </span>
                    <div className="inline-flex rounded-md border border-[#E5E4DF] p-0.5 bg-[#FAFAF8]">
                      <button
                        type="button"
                        onClick={() => handleToggleLang('en')}
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer ${
                          adminLang === 'en' ? 'bg-[#14532D] text-white' : 'text-[#52525B]'
                        }`}
                      >
                        EN
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleLang('bn')}
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer ${
                          adminLang === 'bn' ? 'bg-[#14532D] text-white' : 'text-[#52525B]'
                        }`}
                      >
                        বাংলা
                      </button>
                    </div>
                  </div>
                  <div className="border-t border-[#E5E4DF] mt-1 pt-1">
                    <button
                      type="button"
                      onClick={onSignOut}
                      className="w-full text-left px-3 py-2 rounded-lg text-xs font-semibold text-rose-700 hover:bg-rose-50 flex items-center gap-2 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>{adminLang === 'bn' ? 'সাইন আউট' : 'Sign Out'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Contextual Sub-Tab Bar inside Active Destination */}
        {visibleSubTabs.length > 1 && (
          <div className="bg-white border-b border-[#E5E4DF] px-3 sm:px-6 overflow-x-auto">
            <div className="flex items-center gap-1 min-w-max py-1.5" role="tablist">
              {visibleSubTabs.map((sub) => {
                const isSubActive = resolved.activeSubTab === sub.tab;
                return (
                  <button
                    key={sub.tab}
                    type="button"
                    role="tab"
                    aria-selected={isSubActive}
                    onClick={() => goTab(sub.tab)}
                    className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      isSubActive
                        ? 'bg-[#EDF5F0] text-[#14532D]'
                        : 'text-[#52525B] hover:bg-[#FAFAF8] hover:text-[#18181B]'
                    }`}
                  >
                    {adminLang === 'bn' ? sub.labelBn : sub.labelEn}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Main Workspace Canvas */}
        <main className="flex-1 p-3 sm:p-6 max-w-[1480px] w-full mx-auto min-w-0">
          {children}
        </main>
      </div>
    </div>
  );
}
