import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Activity,
  AlignLeft,
  BarChart3,
  Bell,
  ChevronDown,
  ChevronRight,
  CreditCard,
  FileCode2,
  FileText,
  FolderKanban,
  Globe,
  Layers,
  LayoutGrid,
  LogOut,
  Megaphone,
  Paintbrush,
  Plug,
  RefreshCw,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Store,
  Tag,
  Truck,
  Users,
  X,
} from 'lucide-react';
import type { AdminOverviewPayload } from '../../types/commerce';
import type { AdminTabRoute, AppRoute } from '../../shared/router';
import { AppLink } from '../AppLink';
import adminAvatarImg from '../../assets/images/avatar_admin_director_1796575803693.jpg';

const COMMERCE_SUBMENU_TABS: ReadonlySet<AdminTabRoute> = new Set<AdminTabRoute>([
  'operations',
  'invoices',
  'products',
  'product-new',
  'pim-hub',
  'categories',
  'tags',
  'brands',
  'attributes',
  'size-guides',
  'reviews',
  'wishlists',
  'customers',
]);

const CONTENT_SUBMENU_TABS: ReadonlySet<AdminTabRoute> = new Set<AdminTabRoute>([
  'pages',
  'posts',
  'topics',
  'media',
  'comments',
  'projects',
  'forms',
]);

const MARKETING_SUBMENU_TABS: ReadonlySet<AdminTabRoute> = new Set<AdminTabRoute>([
  'offers',
  'marketing',
  'events',
]);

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
  const [commerceExpanded, setCommerceExpanded] = useState(true);
  const [contentExpanded, setContentExpanded] = useState(false);
  const [marketingExpanded, setMarketingExpanded] = useState(false);
  const [globalQuery, setGlobalQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);

  const searchRef = useRef<HTMLDivElement>(null);
  const alertsRef = useRef<HTMLDivElement>(null);

  const isInCommerceGroup = COMMERCE_SUBMENU_TABS.has(activeTab);
  const isInContentGroup = CONTENT_SUBMENU_TABS.has(activeTab);
  const isInMarketingGroup = MARKETING_SUBMENU_TABS.has(activeTab);

  useEffect(() => {
    if (isInCommerceGroup) setCommerceExpanded(true);
  }, [isInCommerceGroup]);

  useEffect(() => {
    if (isInContentGroup) setContentExpanded(true);
  }, [isInContentGroup]);

  useEffect(() => {
    if (isInMarketingGroup) setMarketingExpanded(true);
  }, [isInMarketingGroup]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(event.target as Node)) {
        setSearchFocused(false);
      }
      if (alertsRef.current && !alertsRef.current.contains(event.target as Node)) {
        setAlertsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const searchResults = useMemo(() => {
    const q = globalQuery.trim().toLowerCase();
    if (!q) return { products: [], orders: [], vendors: [] };
    return {
      products: overview.products
        .filter(
          (p) =>
            p.titleEn.toLowerCase().includes(q) ||
            p.titleBn.toLowerCase().includes(q) ||
            p.variants.some((v) => v.sku.toLowerCase().includes(q))
        )
        .slice(0, 4),
      orders: overview.orders
        .filter(
          (o) =>
            o.orderNumber.toLowerCase().includes(q) ||
            o.customerName.toLowerCase().includes(q) ||
            o.phone.includes(q)
        )
        .slice(0, 3),
      vendors: overview.sellers
        .filter((s) => s.storeName.toLowerCase().includes(q) || s.city.toLowerCase().includes(q))
        .slice(0, 2),
    };
  }, [globalQuery, overview]);

  const hasSearchHits =
    searchResults.products.length > 0 ||
    searchResults.orders.length > 0 ||
    searchResults.vendors.length > 0;

  const pendingReviewsCount = useMemo(
    () => (overview.reviews || []).filter((r) => r.status === 'PENDING').length,
    [overview.reviews]
  );

  const pendingCommentsCount = useMemo(
    () => (overview.comments || []).filter((c) => c.status === 'PENDING').length,
    [overview.comments]
  );

  const newFormSubmissionsCount = useMemo(
    () => (overview.formSubmissions || []).filter((s) => s.status === 'NEW').length,
    [overview.formSubmissions]
  );

  const activeIncompleteCount = useMemo(
    () =>
      (overview.incompleteCheckouts || []).filter(
        (c) => c.status === 'STARTED' || c.status === 'CONTACTED'
      ).length,
    [overview.incompleteCheckouts]
  );

  const pendingAlertsCount =
    overview.metrics.pendingReturns +
    overview.metrics.pendingJobs +
    pendingReviewsCount +
    pendingCommentsCount +
    activeIncompleteCount;

  const topbarDateLabel = useMemo(() => {
    const now = new Date();
    const bnWeekdays = [
      'রবিবার',
      'সোমবার',
      'মঙ্গলবার',
      'বুধবার',
      'বৃহস্পতিবার',
      'শুক্রবার',
      'শনিবার',
    ];
    const datePart = now.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
    return `${datePart} - ${bnWeekdays[now.getDay()]}`;
  }, []);

  const commerceSubNav: Array<{
    id: AdminTabRoute;
    label: string;
    highlightBadge?: number;
    quietCount?: number;
  }> = [
    {
      id: 'operations',
      label: 'Orders & Returns',
      highlightBadge: activeIncompleteCount > 0 ? activeIncompleteCount : undefined,
      quietCount: activeIncompleteCount === 0 ? overview.metrics.totalOrders : undefined,
    },
    { id: 'invoices', label: 'Invoices & Billing', quietCount: overview.metrics.totalOrders },
    { id: 'products', label: 'All Products', quietCount: overview.products.length },
    { id: 'product-new', label: 'Add New Product' },
    { id: 'pim-hub', label: 'PIM & Merchandising' },
    { id: 'categories', label: 'Categories', quietCount: overview.categories?.length ?? 0 },
    { id: 'tags', label: 'Tags', quietCount: overview.tags?.length ?? 0 },
    { id: 'brands', label: 'Brands', quietCount: overview.brands?.length ?? 0 },
    { id: 'attributes', label: 'Attributes', quietCount: overview.attributes?.length ?? 0 },
    { id: 'size-guides', label: 'Size Guides', quietCount: overview.sizeGuides?.length ?? 0 },
    {
      id: 'reviews',
      label: 'Reviews',
      highlightBadge: pendingReviewsCount > 0 ? pendingReviewsCount : undefined,
      quietCount: pendingReviewsCount === 0 ? overview.reviews?.length ?? 0 : undefined,
    },
    { id: 'wishlists', label: 'Wishlists', quietCount: overview.wishlists?.length ?? 0 },
    { id: 'customers', label: 'Customers', quietCount: overview.customers.length },
  ];

  const contentSubNav: Array<{
    id: AdminTabRoute;
    label: string;
    quietCount?: number;
    highlightBadge?: number;
  }> = [
    { id: 'pages', label: 'Pages', quietCount: overview.pages.length },
    { id: 'posts', label: 'Posts', quietCount: overview.posts.length },
    { id: 'topics', label: 'Topics', quietCount: overview.topics.length },
    { id: 'media', label: 'Media Library', quietCount: overview.mediaLibrary?.length ?? 0 },
    {
      id: 'comments',
      label: 'Comments',
      highlightBadge: pendingCommentsCount > 0 ? pendingCommentsCount : undefined,
      quietCount: pendingCommentsCount === 0 ? overview.comments?.length ?? 0 : undefined,
    },
    { id: 'projects', label: 'Projects', quietCount: overview.projects?.length ?? 0 },
    {
      id: 'forms',
      label: 'Forms & Submissions',
      highlightBadge: newFormSubmissionsCount > 0 ? newFormSubmissionsCount : undefined,
      quietCount: newFormSubmissionsCount === 0 ? overview.cmsForms?.length ?? 0 : undefined,
    },
  ];

  const marketingSubNav: Array<{
    id: AdminTabRoute;
    label: string;
    quietCount?: number;
  }> = [
    { id: 'offers', label: 'Promotion Manager', quietCount: overview.offers.length },
    {
      id: 'marketing',
      label: 'Campaigns & Social',
      quietCount: (overview.campaigns?.length ?? 0) + (overview.newsletterSubscribers?.length ?? 0),
    },
    { id: 'events', label: 'Seasonal Events', quietCount: overview.events.length },
  ];

  const renderDirectLink = (
    id: AdminTabRoute,
    label: string,
    Icon: typeof LayoutGrid,
    compact: boolean,
    badge?: number | string
  ) => {
    const isActive = activeTab === id;
    return (
      <li key={id}>
        <AppLink
          to={{ kind: 'admin', tab: id }}
          onNavigate={(r) => {
            onNavigate(r);
            setMobileMenuOpen(false);
          }}
          aria-current={isActive ? 'page' : undefined}
          title={compact ? label : undefined}
          className={`relative flex items-center justify-between gap-2.5 px-4 py-2.5 text-[13px] font-medium transition-colors ${
            isActive
              ? 'bg-[#E7ECFE] text-[#2D49CE] font-semibold'
              : 'text-[#444B5E] hover:bg-[#F5F6FA] hover:text-[#02061D]'
          } ${compact ? 'justify-center px-2' : ''}`}
        >
          {isActive && (
            <span
              aria-hidden="true"
              className="absolute left-0 top-0 bottom-0 w-[3px] bg-[#2D49CE] rounded-r"
            />
          )}
          <span className="flex items-center gap-3 min-w-0">
            <Icon
              className={`w-[16px] h-[16px] shrink-0 ${
                isActive ? 'text-[#2D49CE]' : 'text-[#636B7D]'
              }`}
              aria-hidden="true"
            />
            {!compact && <span className="truncate">{label}</span>}
          </span>
          {!compact && badge !== undefined && (
            <span className="font-mono-tabular text-[11px] text-[#636B7D] shrink-0">{badge}</span>
          )}
        </AppLink>
      </li>
    );
  };

  const renderSidebarInner = (compact: boolean) => (
    <div className="flex h-full flex-col bg-white border-r border-[#E3E6EE]">
      {/* Top Brand Lockup */}
      <div className="h-16 px-4 flex items-center justify-between border-b border-[#F1F5F9] shrink-0">
        <AppLink
          to={{ kind: 'admin', tab: 'dashboard' }}
          onNavigate={(r) => {
            onNavigate(r);
            setMobileMenuOpen(false);
          }}
          className="flex items-center gap-2.5 min-w-0"
        >
          <span className="h-8 w-8 rounded-lg bg-[#2D49CE] flex items-center justify-center shrink-0 shadow-xs">
            <svg viewBox="0 0 28 28" className="w-5 h-5" aria-hidden="true">
              <path
                d="M4 21V7l6.5 8.5L17 7v14"
                fill="none"
                stroke="#FFFFFF"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M17 13.5L23.5 7v14"
                fill="none"
                stroke="#34BF87"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
          {!compact && (
            <span className="text-[17px] font-bold tracking-tight text-[#02061D] whitespace-nowrap truncate">
              BahariMart <span className="font-semibold text-[#2D49CE]">Admin</span>
            </span>
          )}
        </AppLink>

        {mobileMenuOpen && (
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation menu"
            className="lg:hidden p-1.5 rounded-md text-[#64748B] hover:bg-[#F1F5F9] cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Admin Profile Strip */}
      <div
        className={`px-4 py-3.5 border-b border-[#F1F5F9] flex items-center gap-3 shrink-0 ${
          compact ? 'justify-center' : ''
        }`}
      >
        <img
          src={adminAvatarImg}
          alt="BahariMart Store Administrator"
          referrerPolicy="no-referrer"
          className="h-9 w-9 rounded-full object-cover border border-[#E2E8F0] shrink-0"
        />
        {!compact && (
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-[#94A3B8] leading-tight">Unified Suite</p>
            <p className="text-[13px] font-semibold text-[#0F172A] truncate">Store Admin</p>
          </div>
        )}
      </div>

      {/* Scrollable 13-Workspace Navigation */}
      <nav
        aria-label="Admin dashboard navigation"
        className="flex-1 overflow-y-auto py-3 space-y-1"
      >
        {/* 1. Dashboard & Fraud Check (HelloSquare Primary Navigation) */}
        <ul>
          {renderDirectLink('dashboard', 'Dashboard', LayoutGrid, compact)}
          {renderDirectLink(
            'fraud-check',
            'Fraud Check',
            ShieldAlert,
            compact,
            (overview.fraudBlocklist?.length ?? 0) > 0
              ? overview.fraudBlocklist?.length
              : undefined
          )}
        </ul>

        {/* 2. Commerce (Collapsible Group: Orders, Invoices, Catalog, Customers) */}
        <div>
          <button
            type="button"
            onClick={() => {
              if (compact) {
                onNavigate({ kind: 'admin', tab: 'operations' });
                return;
              }
              if (!isInCommerceGroup) {
                setCommerceExpanded(true);
                onNavigate({ kind: 'admin', tab: 'operations' });
              } else {
                setCommerceExpanded((v) => !v);
              }
            }}
            aria-expanded={compact ? undefined : commerceExpanded}
            title={compact ? 'Commerce' : undefined}
            className={`relative w-full flex items-center justify-between gap-2.5 px-4 py-2.5 text-[13px] font-semibold transition-colors cursor-pointer ${
              isInCommerceGroup
                ? 'bg-[#2D49CE] text-white'
                : 'text-[#444B5E] hover:bg-[#F5F6FA] hover:text-[#02061D]'
            } ${compact ? 'justify-center px-2' : ''}`}
          >
            <span className="flex items-center gap-3 min-w-0">
              <ShoppingBag
                className={`w-[16px] h-[16px] shrink-0 ${
                  isInCommerceGroup ? 'text-white' : 'text-[#64748B]'
                }`}
                aria-hidden="true"
              />
              {!compact && <span className="truncate">Commerce</span>}
            </span>
            {!compact && (
              <span className="flex items-center gap-1.5 shrink-0">
                {pendingReviewsCount > 0 && !commerceExpanded && (
                  <span className="min-w-[18px] h-[18px] px-1.5 rounded-full bg-[#3B82F6] text-white font-mono-tabular text-[10px] font-semibold inline-flex items-center justify-center">
                    {pendingReviewsCount}
                  </span>
                )}
                {commerceExpanded ? (
                  <ChevronDown
                    className={`w-3.5 h-3.5 ${isInCommerceGroup ? 'text-white/90' : 'text-[#94A3B8]'}`}
                    aria-hidden="true"
                  />
                ) : (
                  <ChevronRight
                    className={`w-3.5 h-3.5 ${isInCommerceGroup ? 'text-white/90' : 'text-[#94A3B8]'}`}
                    aria-hidden="true"
                  />
                )}
              </span>
            )}
          </button>

          {!compact && commerceExpanded && (
            <ul
              aria-label="Commerce submenu"
              className="bg-[#FAFBFD] border-b border-[#E6EAF2] py-1"
            >
              {commerceSubNav.map((sub) => {
                const isSubActive = activeTab === sub.id;
                return (
                  <li key={sub.id}>
                    <AppLink
                      to={{ kind: 'admin', tab: sub.id }}
                      onNavigate={(r) => {
                        onNavigate(r);
                        setMobileMenuOpen(false);
                      }}
                      aria-current={isSubActive ? 'page' : undefined}
                      className={`relative flex items-center justify-between gap-2 pl-10 pr-4 py-1.5 text-[12.5px] transition-colors ${
                        isSubActive
                          ? 'font-semibold text-[#2D49CE] bg-[#E7ECFE]/80'
                          : 'font-normal text-[#444B5E] hover:text-[#02061D] hover:bg-[#F5F6FA]'
                      }`}
                    >
                      {isSubActive && (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-1 bottom-1 w-[3px] bg-[#2D49CE] rounded-r"
                        />
                      )}
                      <span className="truncate">{sub.label}</span>
                      {typeof sub.highlightBadge === 'number' && sub.highlightBadge > 0 ? (
                        <span className="min-w-[19px] h-[18px] px-1.5 rounded-full bg-[#E5484D] text-white font-mono-tabular text-[10px] font-semibold inline-flex items-center justify-center shrink-0">
                          {sub.highlightBadge}
                        </span>
                      ) : typeof sub.quietCount === 'number' ? (
                        <span className="font-mono-tabular text-[11px] text-[#636B7D] shrink-0">
                          {sub.quietCount}
                        </span>
                      ) : null}
                    </AppLink>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* 3. Marketplace, 4. Finance, 5. Logistics, 6. Storefront Studio */}
        <ul>
          {renderDirectLink(
            'vendors',
            'Marketplace',
            Store,
            compact,
            overview.metrics.activeVendors
          )}
          {renderDirectLink('finance', 'Finance & Payments', CreditCard, compact)}
          {renderDirectLink(
            'couriers',
            'Shipping & Logistics',
            Truck,
            compact,
            overview.courierDispatches?.length ?? 0
          )}
          {renderDirectLink('studio', 'Storefront Studio', Paintbrush, compact)}
        </ul>

        {/* 7. Content Management (Collapsible Group) */}
        <div>
          <button
            type="button"
            onClick={() => {
              if (compact) {
                onNavigate({ kind: 'admin', tab: 'pages' });
                return;
              }
              if (!isInContentGroup) {
                setContentExpanded(true);
                onNavigate({ kind: 'admin', tab: 'pages' });
              } else {
                setContentExpanded((v) => !v);
              }
            }}
            aria-expanded={compact ? undefined : contentExpanded}
            title={compact ? 'Content Management' : undefined}
            className={`relative w-full flex items-center justify-between gap-2.5 px-4 py-2.5 text-[13px] font-semibold transition-colors cursor-pointer ${
              isInContentGroup
                ? 'bg-[#2563EB] text-white'
                : 'text-[#334155] hover:bg-[#F8FAFC] hover:text-[#0F172A]'
            } ${compact ? 'justify-center px-2' : ''}`}
          >
            <span className="flex items-center gap-3 min-w-0">
              <FolderKanban
                className={`w-[16px] h-[16px] shrink-0 ${
                  isInContentGroup ? 'text-white' : 'text-[#64748B]'
                }`}
                aria-hidden="true"
              />
              {!compact && <span className="truncate">Content Management</span>}
            </span>
            {!compact && (
              <span>
                {contentExpanded ? (
                  <ChevronDown
                    className={`w-3.5 h-3.5 ${isInContentGroup ? 'text-white/90' : 'text-[#94A3B8]'}`}
                    aria-hidden="true"
                  />
                ) : (
                  <ChevronRight
                    className={`w-3.5 h-3.5 ${isInContentGroup ? 'text-white/90' : 'text-[#94A3B8]'}`}
                    aria-hidden="true"
                  />
                )}
              </span>
            )}
          </button>

          {!compact && contentExpanded && (
            <ul
              aria-label="Content Management submenu"
              className="bg-[#FAFBFD] border-b border-[#E6EAF2] py-1"
            >
              {contentSubNav.map((sub) => {
                const isSubActive = activeTab === sub.id;
                return (
                  <li key={sub.id}>
                    <AppLink
                      to={{ kind: 'admin', tab: sub.id }}
                      onNavigate={(r) => {
                        onNavigate(r);
                        setMobileMenuOpen(false);
                      }}
                      aria-current={isSubActive ? 'page' : undefined}
                      className={`relative flex items-center justify-between gap-2 pl-10 pr-4 py-1.5 text-[12.5px] transition-colors ${
                        isSubActive
                          ? 'font-semibold text-[#0F172A] bg-[#EEF5FF]/80'
                          : 'font-normal text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9]/70'
                      }`}
                    >
                      {isSubActive && (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-1 bottom-1 w-[3px] bg-[#2563EB] rounded-r"
                        />
                      )}
                      <span className="truncate">{sub.label}</span>
                      {typeof sub.highlightBadge === 'number' && sub.highlightBadge > 0 ? (
                        <span className="min-w-[19px] h-[18px] px-1.5 rounded-full bg-[#2563EB] text-white font-mono-tabular text-[10px] font-semibold inline-flex items-center justify-center shrink-0">
                          {sub.highlightBadge}
                        </span>
                      ) : typeof sub.quietCount === 'number' ? (
                        <span className="font-mono-tabular text-[11px] text-[#94A3B8] shrink-0">
                          {sub.quietCount}
                        </span>
                      ) : null}
                    </AppLink>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* 8. Marketing (Collapsible Group) */}
        <div>
          <button
            type="button"
            onClick={() => {
              if (compact) {
                onNavigate({ kind: 'admin', tab: 'marketing' });
                return;
              }
              if (!isInMarketingGroup) {
                setMarketingExpanded(true);
                onNavigate({ kind: 'admin', tab: 'marketing' });
              } else {
                setMarketingExpanded((v) => !v);
              }
            }}
            aria-expanded={compact ? undefined : marketingExpanded}
            title={compact ? 'Marketing' : undefined}
            className={`relative w-full flex items-center justify-between gap-2.5 px-4 py-2.5 text-[13px] font-semibold transition-colors cursor-pointer ${
              isInMarketingGroup
                ? 'bg-[#2563EB] text-white'
                : 'text-[#334155] hover:bg-[#F8FAFC] hover:text-[#0F172A]'
            } ${compact ? 'justify-center px-2' : ''}`}
          >
            <span className="flex items-center gap-3 min-w-0">
              <Megaphone
                className={`w-[16px] h-[16px] shrink-0 ${
                  isInMarketingGroup ? 'text-white' : 'text-[#64748B]'
                }`}
                aria-hidden="true"
              />
              {!compact && <span className="truncate">Marketing</span>}
            </span>
            {!compact && (
              <span>
                {marketingExpanded ? (
                  <ChevronDown
                    className={`w-3.5 h-3.5 ${isInMarketingGroup ? 'text-white/90' : 'text-[#94A3B8]'}`}
                    aria-hidden="true"
                  />
                ) : (
                  <ChevronRight
                    className={`w-3.5 h-3.5 ${isInMarketingGroup ? 'text-white/90' : 'text-[#94A3B8]'}`}
                    aria-hidden="true"
                  />
                )}
              </span>
            )}
          </button>

          {!compact && marketingExpanded && (
            <ul
              aria-label="Marketing submenu"
              className="bg-[#FAFBFD] border-b border-[#E6EAF2] py-1"
            >
              {marketingSubNav.map((sub) => {
                const isSubActive = activeTab === sub.id;
                return (
                  <li key={sub.id}>
                    <AppLink
                      to={{ kind: 'admin', tab: sub.id }}
                      onNavigate={(r) => {
                        onNavigate(r);
                        setMobileMenuOpen(false);
                      }}
                      aria-current={isSubActive ? 'page' : undefined}
                      className={`relative flex items-center justify-between gap-2 pl-10 pr-4 py-1.5 text-[12.5px] transition-colors ${
                        isSubActive
                          ? 'font-semibold text-[#0F172A] bg-[#EEF5FF]/80'
                          : 'font-normal text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9]/70'
                      }`}
                    >
                      {isSubActive && (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-1 bottom-1 w-[3px] bg-[#2563EB] rounded-r"
                        />
                      )}
                      <span className="truncate">{sub.label}</span>
                      {typeof sub.quietCount === 'number' && (
                        <span className="font-mono-tabular text-[11px] text-[#94A3B8] shrink-0">
                          {sub.quietCount}
                        </span>
                      )}
                    </AppLink>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* 9. SEO & AI, 10. Analytics, 11. Users & Access, 12. Integrations, 13. System & Settings */}
        <ul className="pt-1 border-t border-[#F1F5F9]">
          {renderDirectLink('seo', 'SEO & AI Visibility', Globe, compact)}
          {renderDirectLink('analytics', 'Analytics & Reports', BarChart3, compact)}
          {renderDirectLink(
            'access',
            'Users & Access',
            ShieldCheck,
            compact,
            overview.staffUsers?.length
          )}
          {renderDirectLink(
            'integrations',
            'Integrations',
            Plug,
            compact,
            overview.extensions?.filter((e) => e.enabled).length
          )}
          {renderDirectLink('settings', 'System & Settings', Settings, compact)}
        </ul>

        {/* Quick Portals & Legacy Tools */}
        <div className="pt-3 mt-2 border-t border-[#F1F5F9]">
          {!compact && (
            <p className="px-4 pb-1.5 text-[10px] font-semibold tracking-[0.08em] text-[#94A3B8] uppercase">
              Utilities & Portals
            </p>
          )}
          <ul>
            {renderDirectLink('migration', 'WP / Woo Import', FileCode2, compact)}
            {renderDirectLink('cron', 'Background Queue', Activity, compact, overview.metrics.pendingJobs)}
            <li>
              <AppLink
                to={{ kind: 'home' }}
                onNavigate={onNavigate}
                title={compact ? 'View Storefront' : undefined}
                className={`flex items-center gap-3 px-4 py-2 text-[13px] font-medium text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#0F172A] transition-colors ${
                  compact ? 'justify-center px-2' : ''
                }`}
              >
                <Store className="w-[16px] h-[16px] text-[#94A3B8] shrink-0" aria-hidden="true" />
                {!compact && <span className="truncate">View Storefront</span>}
              </AppLink>
            </li>
            <li>
              <AppLink
                to={{ kind: 'seller' }}
                onNavigate={onNavigate}
                title={compact ? 'Seller Center' : undefined}
                className={`flex items-center gap-3 px-4 py-2 text-[13px] font-medium text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#0F172A] transition-colors ${
                  compact ? 'justify-center px-2' : ''
                }`}
              >
                <Users className="w-[16px] h-[16px] text-[#94A3B8] shrink-0" aria-hidden="true" />
                {!compact && <span className="truncate">Seller Center</span>}
              </AppLink>
            </li>
            <li>
              <button
                type="button"
                onClick={onSignOut}
                title={compact ? 'Sign Out' : undefined}
                className={`w-full flex items-center gap-3 px-4 py-2 text-[13px] font-medium text-[#64748B] hover:bg-[#FEF2F2] hover:text-[#DC2626] transition-colors cursor-pointer ${
                  compact ? 'justify-center px-2' : ''
                }`}
              >
                <LogOut className="w-[16px] h-[16px] text-[#94A3B8] shrink-0" aria-hidden="true" />
                {!compact && <span className="truncate">Sign Out</span>}
              </button>
            </li>
          </ul>
        </div>
      </nav>

      {/* Quiet Footer Copyright */}
      {!compact && (
        <div className="px-4 py-3.5 border-t border-[#F1F5F9] text-[11px] leading-relaxed text-[#64748B] shrink-0">
          <p className="font-semibold text-[#334155]">BahariMart Unified Platform</p>
          <p className="text-[#94A3B8]">© 2026 All Rights Reserved</p>
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F1F3F8] text-[#02061D] overflow-x-clip">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 bg-white border-r border-[#E3E6EE] transition-[width] duration-200 ${
          sidebarCollapsed ? 'w-[72px]' : 'w-[252px]'
        }`}
      >
        <div className="sticky top-0 h-screen">{renderSidebarInner(sidebarCollapsed)}</div>
      </aside>

      {/* Mobile Slide-Over Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#02061D]/40 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-[268px] max-w-[84vw] h-full shadow-xl">
            {renderSidebarInner(false)}
          </div>
        </div>
      )}

      {/* Right Column: Top Utility Bar + Content Viewport */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-[#E3E6EE] px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0 flex-1 max-w-xl">
            <button
              type="button"
              onClick={() => {
                if (window.innerWidth < 1024) {
                  setMobileMenuOpen((v) => !v);
                } else {
                  setSidebarCollapsed((v) => !v);
                }
              }}
              aria-label="Toggle admin sidebar"
              className="h-9 w-9 rounded-md text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            >
              <AlignLeft className="w-[18px] h-[18px]" aria-hidden="true" />
            </button>

            {/* Live Global Admin Search */}
            <div ref={searchRef} className="relative flex-1 max-w-xs sm:max-w-sm">
              <input
                type="search"
                value={globalQuery}
                onFocus={() => setSearchFocused(true)}
                onChange={(e) => {
                  setGlobalQuery(e.target.value);
                  setSearchFocused(true);
                }}
                placeholder="Search products, orders, SKUs..."
                aria-label="Global admin search"
                className="w-full h-9 pl-3.5 pr-9 bg-[#F4F6FA] hover:bg-[#EDF1F7] focus:bg-white border border-transparent focus:border-[#93C5FD] rounded-md text-[13px] text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none transition-colors"
              />
              <Search
                className="w-4 h-4 text-[#64748B] absolute right-3 top-2.5 pointer-events-none"
                aria-hidden="true"
              />

              {searchFocused && globalQuery.trim().length > 0 && (
                <div className="absolute left-0 right-0 mt-1.5 bg-white border border-[#E6EAF2] rounded-md shadow-lg py-2 z-40 max-h-80 overflow-y-auto">
                  {!hasSearchHits ? (
                    <p className="px-3.5 py-2.5 text-xs text-[#64748B]">
                      No products, orders, or vendors match “{globalQuery}”.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {searchResults.products.length > 0 && (
                        <div>
                          <p className="px-3.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                            Products
                          </p>
                          {searchResults.products.map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => {
                                onJumpToProductSearch(p.titleEn);
                                setSearchFocused(false);
                                setGlobalQuery('');
                              }}
                              className="w-full text-left px-3.5 py-1.5 hover:bg-[#F8FAFC] flex items-center justify-between gap-2 text-xs cursor-pointer"
                            >
                              <span className="truncate font-medium text-[#0F172A]">{p.titleEn}</span>
                              <span className="font-mono-tabular text-[#64748B] shrink-0">
                                ৳{(p.variants[0]?.priceBdt ?? 0).toLocaleString('en-US')}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}

                      {searchResults.orders.length > 0 && (
                        <div>
                          <p className="px-3.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                            Orders
                          </p>
                          {searchResults.orders.map((ord) => (
                            <button
                              key={ord.id}
                              type="button"
                              onClick={() => {
                                onNavigate({ kind: 'admin', tab: 'operations' });
                                setSearchFocused(false);
                                setGlobalQuery('');
                              }}
                              className="w-full text-left px-3.5 py-1.5 hover:bg-[#F8FAFC] flex items-center justify-between gap-2 text-xs cursor-pointer"
                            >
                              <span className="truncate font-mono-tabular font-medium text-[#2563EB]">
                                {ord.orderNumber} · {ord.customerName}
                              </span>
                              <span className="font-mono-tabular text-[#0F172A] shrink-0">
                                ৳{ord.totalPayableBdt.toLocaleString('en-US')}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}

                      {searchResults.vendors.length > 0 && (
                        <div>
                          <p className="px-3.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                            Vendors
                          </p>
                          {searchResults.vendors.map((v) => (
                            <button
                              key={v.id}
                              type="button"
                              onClick={() => {
                                onNavigate({ kind: 'admin', tab: 'vendors' });
                                setSearchFocused(false);
                                setGlobalQuery('');
                              }}
                              className="w-full text-left px-3.5 py-1.5 hover:bg-[#F8FAFC] flex items-center justify-between gap-2 text-xs cursor-pointer"
                            >
                              <span className="truncate font-medium text-[#0F172A]">
                                {v.storeName}
                              </span>
                              <span className="text-[#64748B] shrink-0">{v.city}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right Functional Quick Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <span className="hidden xl:inline-flex items-center px-2.5 h-8 rounded-md bg-[#F5F6FA] border border-[#E3E6EE] text-[11.5px] font-medium text-[#444B5E] whitespace-nowrap">
              {topbarDateLabel}
            </span>
            <AppLink
              to={{ kind: 'admin', tab: 'fraud-check' }}
              onNavigate={onNavigate}
              title="Open Fraud Check"
              aria-label="Open Fraud Check"
              className="hidden sm:inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md border border-[#E3E6EE] bg-white hover:bg-[#E7ECFE] text-xs font-medium text-[#2D49CE] transition-colors"
            >
              <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Fraud Check</span>
            </AppLink>
            <AppLink
              to={{ kind: 'admin', tab: 'studio' }}
              onNavigate={onNavigate}
              title="Open Storefront Studio"
              aria-label="Open Storefront Studio"
              className="hidden sm:inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md border border-[#E3E6EE] bg-white hover:bg-[#F5F6FA] text-xs font-medium text-[#444B5E] transition-colors"
            >
              <Paintbrush className="w-3.5 h-3.5 text-[#2D49CE]" aria-hidden="true" />
              <span>Studio</span>
            </AppLink>

            <AppLink
              to={{ kind: 'home' }}
              onNavigate={onNavigate}
              title="Open Storefront"
              aria-label="Open BahariMart Storefront"
              className="h-9 w-9 rounded-md text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#2563EB] flex items-center justify-center transition-colors"
            >
              <Store className="w-[17px] h-[17px]" aria-hidden="true" />
            </AppLink>

            <a
              href="/api/v1/docs"
              target="_blank"
              rel="noreferrer"
              title="OpenAPI Specification"
              aria-label="OpenAPI Specification"
              className="h-9 w-9 rounded-md text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#2563EB] flex items-center justify-center transition-colors"
            >
              <FileText className="w-[17px] h-[17px]" aria-hidden="true" />
            </a>

            {/* Pending Alerts Bell Popover */}
            <div ref={alertsRef} className="relative">
              <button
                type="button"
                onClick={() => setAlertsOpen((v) => !v)}
                aria-label="Pending admin actions"
                aria-expanded={alertsOpen}
                className="relative h-9 w-9 rounded-md text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A] flex items-center justify-center transition-colors cursor-pointer"
              >
                <Bell className="w-[17px] h-[17px]" aria-hidden="true" />
                {pendingAlertsCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 min-w-[15px] h-[15px] px-1 rounded-full bg-[#EF4444] text-white text-[9px] font-mono-tabular font-semibold flex items-center justify-center">
                    {pendingAlertsCount}
                  </span>
                )}
              </button>

              {alertsOpen && (
                <div className="absolute right-0 mt-1.5 w-72 bg-white border border-[#E6EAF2] rounded-md shadow-lg p-3.5 z-40 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-[#0F172A]">Action Queue</p>
                    <span className="text-[11px] font-mono-tabular text-[#64748B]">
                      {pendingAlertsCount} pending
                    </span>
                  </div>
                  <div className="space-y-1.5 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        onNavigate({ kind: 'admin', tab: 'operations' });
                        setAlertsOpen(false);
                      }}
                      className="w-full text-left p-2.5 rounded-md bg-[#FFF4EB] hover:bg-[#FFE8D5] transition-colors flex items-center justify-between cursor-pointer"
                    >
                      <span className="text-[#9A4A00] font-medium">Incomplete Checkouts</span>
                      <span className="font-mono-tabular font-semibold text-[#F2852A]">
                        {activeIncompleteCount}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onNavigate({ kind: 'admin', tab: 'reviews' });
                        setAlertsOpen(false);
                      }}
                      className="w-full text-left p-2.5 rounded-md bg-[#F5F6FA] hover:bg-[#E7ECFE] transition-colors flex items-center justify-between cursor-pointer"
                    >
                      <span className="text-[#444B5E]">Pending Product Reviews</span>
                      <span className="font-mono-tabular font-semibold text-[#2D49CE]">
                        {pendingReviewsCount}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onNavigate({ kind: 'admin', tab: 'operations' });
                        setAlertsOpen(false);
                      }}
                      className="w-full text-left p-2.5 rounded-md bg-[#F5F6FA] hover:bg-[#E7ECFE] transition-colors flex items-center justify-between cursor-pointer"
                    >
                      <span className="text-[#444B5E]">Pending Return Requests</span>
                      <span className="font-mono-tabular font-semibold text-[#2D49CE]">
                        {overview.metrics.pendingReturns}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onNavigate({ kind: 'admin', tab: 'comments' });
                        setAlertsOpen(false);
                      }}
                      className="w-full text-left p-2.5 rounded-md bg-[#F8FAFC] hover:bg-[#EEF5FF] transition-colors flex items-center justify-between cursor-pointer"
                    >
                      <span className="text-[#334155]">Pending Comments</span>
                      <span className="font-mono-tabular font-semibold text-[#2563EB]">
                        {pendingCommentsCount}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onNavigate({ kind: 'admin', tab: 'cron' });
                        setAlertsOpen(false);
                      }}
                      className="w-full text-left p-2.5 rounded-md bg-[#F8FAFC] hover:bg-[#EEF5FF] transition-colors flex items-center justify-between cursor-pointer"
                    >
                      <span className="text-[#334155]">Queued Cron Jobs</span>
                      <span className="font-mono-tabular font-semibold text-[#2563EB]">
                        {overview.metrics.pendingJobs}
                      </span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              title="Refresh live analytics"
              aria-label="Refresh live analytics"
              className="h-9 w-9 rounded-md text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#2563EB] flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`w-[16px] h-[16px] ${loading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
            </button>
          </div>
        </header>

        {/* Main Scrollable Workspace */}
        <main className="flex-1 p-4 sm:p-6 lg:p-7 min-w-0">{children}</main>
      </div>
    </div>
  );
}
