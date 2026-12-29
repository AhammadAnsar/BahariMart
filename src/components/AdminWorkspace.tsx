import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  FileText,
  Package,
  Pencil,
  Play,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { AdminOverviewPayload, ProductRecord } from '../types/commerce';
import { getProductType, isVariantUnlimitedStock, type ProductType } from '../shared/commerce';
import type { AdminTabRoute, AppRoute } from '../shared/router';
import { api, getAdminToken, setAdminToken } from '../lib/api';
import { AppLink } from './AppLink';
import { BrandLogo, applyBrandingToDocument } from './BrandIdentity';
import { AdminShell } from './admin/AdminShell';
import { AdminOverviewView } from './admin/AdminOverviewView';
import { AdminOrderManagementView } from './admin/AdminOrderManagementView';
import { AdminInvoiceView } from './admin/AdminInvoiceView';
import { AdminCourierDashboard } from './admin/AdminCourierDashboard';
import { UnifiedProductEditor } from './admin/UnifiedProductEditor';
import { AdminBusinessBrandingPanel } from './admin/AdminBusinessBrandingPanel';
import { AdminPersonalProfileView } from './admin/AdminPersonalProfileView';
import { AdminEntityCrudViews, type CmsEntityTab } from './admin/AdminEntityCrudViews';
import {
  AdminProductCatalogViews,
  type ProductCatalogMetaTab,
} from './admin/AdminProductCatalogViews';
import { AdminMarketplaceView } from './admin/AdminMarketplaceView';
import { AdminFinanceView } from './admin/AdminFinanceView';
import { AdminStudioView } from './admin/AdminStudioView';
import {
  AdminExtendedContentViews,
  type ExtendedContentSection,
} from './admin/AdminExtendedContentViews';
import { AdminMarketingView } from './admin/AdminMarketingView';
import { AdminSeoAiView } from './admin/AdminSeoAiView';
import { AdminAnalyticsView } from './admin/AdminAnalyticsView';
import { AdminAccessView } from './admin/AdminAccessView';
import { AdminIntegrationsView } from './admin/AdminIntegrationsView';
import { AdminSettingsView } from './admin/AdminSettingsView';
import { AdminFraudCheckView } from './admin/AdminFraudCheckView';

const AdminPimHub = lazy(() =>
  import('./admin/AdminPimHub').then((m) => ({ default: m.AdminPimHub }))
);

function AdminProductThumb({ product }: { product: ProductRecord }) {
  const [failed, setFailed] = useState(false);
  const pType = getProductType(product);

  if (product.imageUrl && !failed) {
    return (
      <img
        src={product.imageUrl}
        alt={product.titleEn}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-11 h-11 rounded border border-[#E6EAF2] object-cover bg-[#F8FAFC] shrink-0"
      />
    );
  }

  return (
    <div
      className="w-11 h-11 rounded border border-[#E6EAF2] bg-[#F8FAFC] flex items-center justify-center shrink-0 text-[#64748B]"
      aria-hidden="true"
    >
      {pType === 'book' ? (
        <BookOpen className="w-4 h-4 text-[#2563EB]" />
      ) : pType === 'digital' ? (
        <FileText className="w-4 h-4 text-[#0D9488]" />
      ) : (
        <Package className="w-4 h-4 text-[#475569]" />
      )}
    </div>
  );
}

interface AdminWorkspaceProps {
  activeTab: AdminTabRoute;
  onCatalogMutated: () => void;
  onStudioPublished?: () => void;
  onNavigate: (route: AppRoute) => void;
}

type AdminTab = AdminTabRoute;

export function AdminWorkspace({
  activeTab,
  onCatalogMutated,
  onStudioPublished,
  onNavigate,
}: AdminWorkspaceProps) {
  const [authenticated, setAuthenticated] = useState(Boolean(getAdminToken()));
  const [adminStatus, setAdminStatus] = useState<{ configured: boolean; envOverride: boolean } | null>(
    null
  );
  const [authMode, setAuthMode] = useState<'passcode' | 'staff'>('passcode');
  const [passcode, setPasscode] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [overview, setOverview] = useState<AdminOverviewPayload | null>(null);
  const tab = activeTab;
  const setTab = (nextTab: AdminTab) => onNavigate({ kind: 'admin', tab: nextTab });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [fraudCheckPhone, setFraudCheckPhone] = useState('');
  const [ordersInitialSubView, setOrdersInitialSubView] = useState<
    'orders' | 'incomplete' | 'returns' | 'downloads'
  >('orders');

  const [productSearch, setProductSearch] = useState('');
  const [productVendorFilter, setProductVendorFilter] = useState('all');
  const [productBrandFilter, setProductBrandFilter] = useState('all');
  const [productTypeFilter, setProductTypeFilter] = useState<'all' | ProductType>('all');
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [bulkActionBusy, setBulkActionBusy] = useState(false);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ProductRecord | null>(null);
  const [deletingProduct, setDeletingProduct] = useState<ProductRecord | null>(null);
  const [deletingProductBusy, setDeletingProductBusy] = useState(false);

  const [wpPayload, setWpPayload] = useState('');
  const [targetSellerId, setTargetSellerId] = useState('seller-baharimart-official');
  const [xmlImporting, setXmlImporting] = useState(false);
  const [xmlSummary, setXmlSummary] = useState<{
    importedCount: number;
    skippedDuplicates: number;
    variationsCount: number;
    couponsFound: number;
    hasCustomersOrOrders: boolean;
  } | null>(null);

  useEffect(() => {
    api
      .getAdminStatus()
      .then(setAdminStatus)
      .catch(() => setAdminStatus({ configured: false, envOverride: false }));
  }, []);

  const loadOverview = async () => {
    if (!getAdminToken()) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.getAdminOverview();
      setOverview(data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load admin console';
      setError(msg);
      if (/auth|token|expired|401/i.test(msg)) {
        setAdminToken(null);
        setAuthenticated(false);
        setOverview(null);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (authenticated) {
      void loadOverview();
    }
  }, [authenticated]);

  useEffect(() => {
    if (overview?.branding) {
      applyBrandingToDocument(overview.branding);
    }
  }, [overview?.branding]);

  const productTypeCounts = useMemo(() => {
    const counts = { all: 0, book: 0, digital: 0, physical: 0 };
    if (!overview) return counts;
    counts.all = overview.products.length;
    for (const p of overview.products) {
      counts[getProductType(p)] += 1;
    }
    return counts;
  }, [overview]);

  const brandById = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of overview?.brands ?? []) {
      map.set(b.id, b.nameEn);
    }
    return map;
  }, [overview]);

  const filteredProducts = useMemo(() => {
    if (!overview) return [];
    const q = productSearch.trim().toLowerCase();
    return overview.products.filter((p) => {
      if (productTypeFilter !== 'all' && getProductType(p) !== productTypeFilter) return false;
      if (productVendorFilter !== 'all' && p.sellerId !== productVendorFilter) return false;
      if (productBrandFilter !== 'all' && (p.brandId ?? '') !== productBrandFilter) return false;
      if (!q) return true;
      return (
        p.titleEn.toLowerCase().includes(q) ||
        p.titleBn.toLowerCase().includes(q) ||
        p.categoryEn.toLowerCase().includes(q) ||
        p.variants.some((v) => v.sku.toLowerCase().includes(q))
      );
    });
  }, [overview, productSearch, productVendorFilter, productBrandFilter, productTypeFilter]);

  const allFilteredSelected =
    filteredProducts.length > 0 &&
    filteredProducts.every((p) => selectedProductIds.includes(p.id));

  const toggleSelectAllFiltered = () => {
    if (allFilteredSelected) {
      const visibleIds = new Set(filteredProducts.map((p) => p.id));
      setSelectedProductIds((prev) => prev.filter((id) => !visibleIds.has(id)));
    } else {
      setSelectedProductIds((prev) => {
        const merged = new Set(prev);
        for (const p of filteredProducts) merged.add(p.id);
        return Array.from(merged);
      });
    }
  };

  const toggleSelectProduct = (productId: string) => {
    setSelectedProductIds((prev) =>
      prev.includes(productId) ? prev.filter((id) => id !== productId) : [...prev, productId]
    );
  };

  const handleBulkAction = async (action: 'publish' | 'draft' | 'delete') => {
    if (selectedProductIds.length === 0) return;
    setBulkActionBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.bulkAdminProducts(selectedProductIds, action);
      setSelectedProductIds([]);
      setConfirmBulkDelete(false);
      const label =
        action === 'publish' ? 'published' : action === 'draft' ? 'moved to draft' : 'deleted';
      setNotice(`Bulk action complete: ${res.affected} product(s) ${label}.`);
      await loadOverview();
      onCatalogMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bulk product action failed');
    } finally {
      setBulkActionBusy(false);
    }
  };

  const handleAdminAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminStatus) return;
    setError(null);
    setLoading(true);
    try {
      const res = !adminStatus.configured
        ? await api.claimAdminPasscode(passcode)
        : authMode === 'staff'
          ? await api.loginAdmin({ email: staffEmail.trim(), password: staffPassword })
          : await api.loginAdmin(passcode);
      setAdminToken(res.token);
      setAuthenticated(true);
      setPasscode('');
      setStaffPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Admin authentication failed');
    } finally {
      setLoading(false);
    }
  };

  const handleToggleProductActive = async (productId: string, nextActive: boolean) => {
    setError(null);
    setNotice(null);
    try {
      await api.updateAdminProduct(productId, nextActive);
      setNotice(`Product visibility updated to ${nextActive ? 'Published' : 'Draft'}.`);
      await loadOverview();
      onCatalogMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update product');
    }
  };

  const handleConfirmDeleteProduct = async () => {
    if (!deletingProduct) return;
    setDeletingProductBusy(true);
    setError(null);
    setNotice(null);
    try {
      const deletedTitle = deletingProduct.titleEn;
      await api.deleteAdminProduct(deletingProduct.id);
      setSelectedProductIds((prev) => prev.filter((id) => id !== deletingProduct.id));
      setDeletingProduct(null);
      setNotice(`Deleted "${deletedTitle}" and cleaned all relational links, reviews, and wishlists.`);
      await loadOverview();
      onCatalogMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete product');
      setDeletingProduct(null);
    } finally {
      setDeletingProductBusy(false);
    }
  };

  const handleRunCronBatch = async () => {
    setError(null);
    setNotice(null);
    try {
      const res = await api.runCronBatch();
      setNotice(`Cron batch completed: ${res.processed} processed, ${res.succeeded} succeeded.`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cron execution failed');
    }
  };

  const handleWooImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const res = await api.importWooCommerce(wpPayload, targetSellerId);
      setNotice(`Imported ${res.importedCount} WooCommerce products into BahariMart.`);
      await loadOverview();
      onCatalogMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'WooCommerce import failed');
    }
  };

  const runWxrImport = async (payload: { xmlPayload: string }) => {
    setError(null);
    setNotice(null);
    setXmlImporting(true);
    try {
      const res = await api.importWordPressXml({ ...payload, targetSellerId });
      setXmlSummary({
        importedCount: res.importedCount,
        skippedDuplicates: res.skippedDuplicates,
        variationsCount: res.variationsCount,
        couponsFound: res.couponsFound,
        hasCustomersOrOrders: res.hasCustomersOrOrders,
      });
      setNotice(
        `WordPress WXR import finished: ${res.importedCount} products added (${res.variationsCount} variations linked, ${res.skippedDuplicates} duplicates skipped).`
      );
      await loadOverview();
      onCatalogMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'WordPress XML import failed');
    } finally {
      setXmlImporting(false);
    }
  };

  const handleXmlFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 9 * 1024 * 1024) {
      setError('XML file exceeds 9 MB upload limit.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      if (content) {
        void runWxrImport({ xmlPayload: content });
      }
    };
    reader.onerror = () => {
      setError('Unable to read selected XML file.');
    };
    reader.readAsText(file);
  };

  // Daylight Master Admin Sign-In Screen
  if (!authenticated || !overview) {
    if (authenticated && !overview) {
      return (
        <div className="min-h-screen bg-[#F4F6FA] flex flex-col items-center justify-center px-4 py-12 text-[#0F172A]">
          <div className="bg-white border border-[#E6EAF2] rounded-md px-6 py-5 shadow-xs flex items-center gap-3 text-sm text-[#475569]">
            <span className="h-4 w-4 rounded-full border-2 border-[#3B82F6] border-t-transparent animate-spin" />
            <span>Loading BahariMart Admin Dashboard...</span>
          </div>
        </div>
      );
    }

    const statusLoading = adminStatus === null;
    const needsSetup = Boolean(adminStatus && !adminStatus.configured);
    return (
      <div className="min-h-screen bg-[#F4F6FA] flex flex-col items-center justify-center px-4 py-12 text-[#0F172A]">
        <div className="w-full max-w-[420px] space-y-6">
          <div className="flex flex-col items-center text-center">
            <BrandLogo variant="login" size="lg" />
            <p className="text-xs text-[#64748B] mt-2">
              Marketplace Operations, Catalog &amp; Finance Console
            </p>
          </div>

          <div className="bg-white border border-[#E3E6EE] rounded-2xl p-6 sm:p-7 shadow-[0_4px_16px_rgba(2,6,29,0.05)] space-y-4">
            <div>
              <h1 className="text-lg font-semibold text-[#0F172A]">
                {statusLoading
                  ? 'Checking Admin Access...'
                  : needsSetup
                    ? 'Claim First-Run Admin Passcode'
                    : 'Admin Console Sign In'}
              </h1>
              <p className="text-xs text-[#64748B] mt-1 leading-relaxed">
                {statusLoading
                  ? 'Verifying administrator authentication mode...'
                  : needsSetup
                    ? 'প্রথমবার অ্যাডমিন পাসকোড সেট করুন (কমপক্ষে ১২ অক্ষর) — Set your initial administrator passcode (at least 12 characters) to unlock the dashboard.'
                    : 'আপনার অ্যাডমিন পাসকোড দিয়ে লগইন করুন — Enter your administrator passcode to access analytics, products, orders, and vendors.'}
              </p>
            </div>

            {adminStatus?.envOverride && (
              <div className="p-3.5 bg-[#EFF6FF] border border-[#BFDBFE] text-[11.5px] text-[#1E3A8A] rounded-md leading-relaxed">
                <p className="font-semibold text-[#1D4ED8]">
                  ADMIN_PASSCODE Environment Secret Active
                </p>
                <p className="mt-1 text-[#334155]">
                  পাসকোডটি বর্তমানে সার্ভারের{' '}
                  <span className="font-mono-tabular font-semibold">ADMIN_PASSCODE</span> এনভায়রনমেন্ট
                  ভেরিয়েবল থেকে নেওয়া হচ্ছে। পাসকোড ভুলে গেলে বা বদলাতে চাইলে সার্ভারের{' '}
                  <strong>Environment Secrets</strong> থেকে{' '}
                  <span className="font-mono-tabular">ADMIN_PASSCODE</span> আপডেট বা খালি করে
                  সার্ভার রিস্টার্ট করুন।
                </p>
              </div>
            )}

            {error && (
              <div className="p-3 bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B] rounded-md">
                {error}
              </div>
            )}

            {adminStatus?.configured && (
              <div className="grid grid-cols-2 gap-1 p-1 bg-[#F4F6FA] rounded-md text-xs">
                <button
                  type="button"
                  onClick={() => setAuthMode('passcode')}
                  className={`py-1.5 rounded font-medium cursor-pointer ${
                    authMode === 'passcode' ? 'bg-white text-[#14532D] shadow-2xs' : 'text-[#64748B]'
                  }`}
                >
                  Master Passcode
                </button>
                <button
                  type="button"
                  onClick={() => setAuthMode('staff')}
                  className={`py-1.5 rounded font-medium cursor-pointer ${
                    authMode === 'staff' ? 'bg-white text-[#14532D] shadow-2xs' : 'text-[#64748B]'
                  }`}
                >
                  Staff Account
                </button>
              </div>
            )}

            <form onSubmit={handleAdminAuth} className="space-y-4">
              {adminStatus?.configured && authMode === 'staff' ? (
                <>
                  <div>
                    <label
                      htmlFor="staff-email"
                      className="block text-xs font-medium text-[#334155] mb-1.5"
                    >
                      Staff Email
                    </label>
                    <input
                      id="staff-email"
                      type="email"
                      required
                      value={staffEmail}
                      onChange={(e) => setStaffEmail(e.target.value)}
                      placeholder="staff@baharimart.com"
                      className="w-full h-10 px-3.5 bg-white border border-[#CBD5E1] rounded-md text-sm text-[#0F172A] focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#DBEAFE]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="staff-pass"
                      className="block text-xs font-medium text-[#334155] mb-1.5"
                    >
                      Password
                    </label>
                    <input
                      id="staff-pass"
                      type={showPasscode ? 'text' : 'password'}
                      required
                      value={staffPassword}
                      onChange={(e) => setStaffPassword(e.target.value)}
                      placeholder="Enter staff password"
                      className="w-full h-10 px-3.5 bg-white border border-[#CBD5E1] rounded-md text-sm text-[#0F172A] focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#DBEAFE]"
                    />
                  </div>
                </>
              ) : (
                <div>
                  <label
                    htmlFor="admin-pass"
                    className="block text-xs font-medium text-[#334155] mb-1.5"
                  >
                    {needsSetup ? 'Create Admin Passcode' : 'Administrator Passcode'}
                  </label>
                  <div className="relative">
                    <input
                      id="admin-pass"
                      type={showPasscode ? 'text' : 'password'}
                      required
                      minLength={needsSetup ? 6 : 1}
                      autoComplete="current-password"
                      value={passcode}
                      onChange={(e) => setPasscode(e.target.value)}
                      placeholder={needsSetup ? 'Minimum 6 characters' : 'Enter administrator passcode'}
                      className="w-full h-10 pl-3.5 pr-10 bg-white border border-[#CBD5E1] rounded-md text-sm text-[#0F172A] focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#DBEAFE]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPasscode((prev) => !prev)}
                      aria-label={showPasscode ? 'Hide passcode' : 'Show passcode'}
                      className="absolute right-2.5 top-2.5 text-[#64748B] hover:text-[#0F172A] cursor-pointer"
                    >
                      {showPasscode ? (
                        <EyeOff className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Eye className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={loading || statusLoading}
                className="w-full py-2.5 px-4 bg-[#14532D] hover:bg-[#0F3F22] text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              >
                {loading
                  ? 'Verifying...'
                  : statusLoading
                    ? 'Loading...'
                    : needsSetup
                      ? 'Claim Admin Access'
                      : 'Sign In to Dashboard'}
              </button>
            </form>
          </div>

          <div className="text-center">
            <AppLink
              to={{ kind: 'home' }}
              onNavigate={onNavigate}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B] hover:text-[#2563EB] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Return to BahariMart Storefront</span>
            </AppLink>
          </div>
        </div>
      </div>
    );
  }

  return (
    <AdminShell
      activeTab={tab}
      overview={overview}
      loading={loading}
      onNavigate={onNavigate}
      onJumpToProductSearch={(query) => {
        setProductSearch(query);
        setProductTypeFilter('all');
        setProductBrandFilter('all');
        setTab('products');
      }}
      onRefresh={() => void loadOverview()}
      onSignOut={() => {
        void api.logoutSession('ADMIN');
        setAdminToken(null);
        setAuthenticated(false);
        setOverview(null);
      }}
    >
      {/* Inline Status / Error Feedback */}
      {(error || notice) && (
        <div className="max-w-[1480px] mx-auto mb-5 space-y-2">
          {error && (
            <div className="p-3.5 bg-[#FEF2F2] border border-[#FECACA] text-xs text-[#991B1B] rounded-md flex items-center justify-between gap-3">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => setError(null)}
                aria-label="Dismiss error"
                className="text-[#991B1B] hover:text-[#7F1D1D] cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}
          {notice && (
            <div className="p-3.5 bg-[#ECFDF5] border border-[#A7F3D0] text-xs text-[#065F46] rounded-md flex items-center justify-between gap-3">
              <span className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0" aria-hidden="true" />
                <span>{notice}</span>
              </span>
              <button
                type="button"
                onClick={() => setNotice(null)}
                aria-label="Dismiss notice"
                className="text-[#065F46] hover:text-[#064E3B] cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* VIEW 1: Executive Overview Dashboard */}
      {tab === 'dashboard' && (
        <AdminOverviewView
          overview={overview}
          onInspectProduct={(title) => {
            setProductSearch(title);
            setProductTypeFilter('all');
            setProductBrandFilter('all');
            setTab('products');
          }}
          onOpenTab={(nextTab) => {
            if (nextTab === 'operations') setOrdersInitialSubView('orders');
            setTab(nextTab);
          }}
          onOpenIncompleteCheckouts={() => {
            setOrdersInitialSubView('incomplete');
            setTab('operations');
          }}
          onOpenReturns={() => {
            setOrdersInitialSubView('returns');
            setTab('operations');
          }}
          onOrderCreated={async (orderNumber) => {
            setError(null);
            setNotice(`Order ${orderNumber} placed — all dashboard charts and ledgers updated.`);
            await loadOverview();
            onCatalogMutated();
          }}
        />
      )}

      {/* VIEW 1B: HelloSquare Fraud Check & COD Shield */}
      {tab === 'fraud-check' && (
        <AdminFraudCheckView
          overview={overview}
          initialPhone={fraudCheckPhone}
          onRefresh={loadOverview}
          onNotice={(msg) => {
            setError(null);
            setNotice(msg);
          }}
          onError={(msg) => {
            setNotice(null);
            setError(msg);
          }}
        />
      )}

      {/* VIEW 2: All Products Catalog */}
      {tab === 'products' && (
        <div className="max-w-[1480px] mx-auto space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-xl font-semibold text-[#0F172A]">All Products</h1>
              <p className="text-xs text-[#64748B] mt-0.5">
                Manage Books & E-Books, Digital Products, and Physical Goods across all vendors.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setTab('product-new')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Add new product</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('migration')}
                className="px-3.5 py-2 bg-white hover:bg-[#F8FAFC] border border-[#E6EAF2] text-[#334155] text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap"
              >
                WP / Woo Import
              </button>
            </div>
          </div>

          <section className="bg-white border border-[#E6EAF2] rounded-md shadow-[0_1px_2px_rgba(15,23,42,0.025)]">
            <div className="p-4 border-b border-[#E6EAF2] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              {/* Segmented 3-System Filter Bar */}
              <div
                role="tablist"
                aria-label="Filter products by system"
                className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#F4F6FA] rounded-md"
              >
                {(
                  [
                    { id: 'all', label: 'All', count: productTypeCounts.all },
                    { id: 'book', label: 'Books', count: productTypeCounts.book },
                    { id: 'digital', label: 'Digital', count: productTypeCounts.digital },
                    { id: 'physical', label: 'Physical', count: productTypeCounts.physical },
                  ] as Array<{ id: 'all' | ProductType; label: string; count: number }>
                ).map((item) => {
                  const active = productTypeFilter === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setProductTypeFilter(item.id)}
                      className={`px-3 py-1.5 rounded text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-white text-[#2563EB] shadow-2xs'
                          : 'text-[#64748B] hover:text-[#0F172A]'
                      }`}
                    >
                      {item.label}{' '}
                      <span className="font-mono-tabular text-[11px] opacity-75">
                        ({item.count})
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search
                    className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-2.5 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    placeholder="Filter name or SKU..."
                    className="h-9 pl-8 pr-3 bg-[#F8FAFC] focus:bg-white border border-[#E6EAF2] focus:border-[#93C5FD] rounded-md text-xs w-52 focus:outline-none"
                  />
                </div>
                <select
                  aria-label="Filter by brand"
                  value={productBrandFilter}
                  onChange={(e) => setProductBrandFilter(e.target.value)}
                  className="h-9 px-3 bg-[#F8FAFC] border border-[#E6EAF2] rounded-md text-xs text-[#334155] focus:outline-none focus:border-[#93C5FD]"
                >
                  <option value="all">All Brands ({overview.brands.length})</option>
                  {overview.brands.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.nameEn}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter by vendor"
                  value={productVendorFilter}
                  onChange={(e) => setProductVendorFilter(e.target.value)}
                  className="h-9 px-3 bg-[#F8FAFC] border border-[#E6EAF2] rounded-md text-xs text-[#334155] focus:outline-none focus:border-[#93C5FD]"
                >
                  <option value="all">All Vendors ({overview.sellers.length})</option>
                  {overview.sellers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.storeName}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Bulk Actions Toolbar */}
            {selectedProductIds.length > 0 && (
              <div className="px-4 py-2.5 bg-[#EFF6FF] border-b border-[#BFDBFE] flex flex-wrap items-center justify-between gap-3 text-xs">
                <span className="font-semibold text-[#1E3A8A] font-mono-tabular">
                  {selectedProductIds.length} product{selectedProductIds.length === 1 ? '' : 's'} selected
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={bulkActionBusy}
                    onClick={() => void handleBulkAction('publish')}
                    className="px-3 py-1.5 bg-white hover:bg-[#F8FAFC] border border-[#CBD5E1] text-[#0F172A] font-medium rounded-md cursor-pointer disabled:opacity-50"
                  >
                    Publish
                  </button>
                  <button
                    type="button"
                    disabled={bulkActionBusy}
                    onClick={() => void handleBulkAction('draft')}
                    className="px-3 py-1.5 bg-white hover:bg-[#F8FAFC] border border-[#CBD5E1] text-[#334155] font-medium rounded-md cursor-pointer disabled:opacity-50"
                  >
                    Set Draft
                  </button>
                  <button
                    type="button"
                    disabled={bulkActionBusy}
                    onClick={() => setConfirmBulkDelete(true)}
                    className="px-3 py-1.5 bg-[#DC2626] hover:bg-[#B91C1C] text-white font-medium rounded-md cursor-pointer disabled:opacity-50"
                  >
                    Delete Selected
                  </button>
                  <button
                    type="button"
                    disabled={bulkActionBusy}
                    onClick={() => setSelectedProductIds([])}
                    className="px-2.5 py-1.5 text-[#475569] hover:text-[#0F172A] font-medium cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs min-w-[780px]">
                <thead className="bg-[#F8FAFC] border-b border-[#E6EAF2] text-[#475569]">
                  <tr>
                    <th className="py-3 pl-4 pr-2 w-9">
                      <input
                        type="checkbox"
                        aria-label="Select all visible products"
                        checked={allFilteredSelected}
                        onChange={toggleSelectAllFiltered}
                        className="w-4 h-4 rounded border-[#CBD5E1] accent-[#2563EB] cursor-pointer align-middle"
                      />
                    </th>
                    <th className="py-3 px-2.5 font-semibold">Product / SKU</th>
                    <th className="py-3 px-2.5 font-semibold">System</th>
                    <th className="py-3 px-2.5 font-semibold">Category &amp; Brand</th>
                    <th className="py-3 px-2.5 font-semibold">Inventory</th>
                    <th className="py-3 px-2.5 font-semibold text-right">Price</th>
                    <th className="py-3 px-2.5 font-semibold">Status</th>
                    <th className="py-3 pl-2.5 pr-4 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {filteredProducts.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 px-4 text-center text-[#64748B]">
                        No products match your current filter.
                      </td>
                    </tr>
                  ) : (
                    filteredProducts.map((p) => {
                      const v0 = p.variants[0];
                      const pType = getProductType(p);
                      const typeLabel =
                        pType === 'book' ? 'Book' : pType === 'digital' ? 'Digital' : 'Physical';
                      const allUnlimited = p.variants.every((v) => isVariantUnlimitedStock(p, v));
                      const hasUnlimited = p.variants.some((v) => isVariantUnlimitedStock(p, v));
                      const totalStock = p.variants.reduce(
                        (acc, v) =>
                          isVariantUnlimitedStock(p, v)
                            ? acc
                            : acc + Math.max(0, v.stock - v.reservedStock),
                        0
                      );
                      const checked = selectedProductIds.includes(p.id);
                      const brandName = p.brandId ? brandById.get(p.brandId) : null;
                      return (
                        <tr
                          key={p.id}
                          className={`transition-colors ${
                            checked ? 'bg-[#EFF6FF]/60' : 'hover:bg-[#F8FAFC]'
                          }`}
                        >
                          <td className="py-3 pl-4 pr-2 align-middle">
                            <input
                              type="checkbox"
                              aria-label={`Select ${p.titleEn}`}
                              checked={checked}
                              onChange={() => toggleSelectProduct(p.id)}
                              className="w-4 h-4 rounded border-[#CBD5E1] accent-[#2563EB] cursor-pointer align-middle"
                            />
                          </td>
                          <td className="py-3 px-2.5 max-w-[300px]">
                            <div className="flex items-center gap-3 min-w-0">
                              <AdminProductThumb product={p} />
                              <div className="min-w-0">
                                <button
                                  type="button"
                                  onClick={() => setEditingProduct(p)}
                                  className="font-semibold text-[#2563EB] hover:text-[#1D4ED8] hover:underline text-left leading-snug line-clamp-2 cursor-pointer"
                                >
                                  {p.titleEn}
                                </button>
                                <p className="text-[11px] font-mono-tabular text-[#64748B] mt-0.5 truncate">
                                  {v0?.sku ?? 'N/A'}
                                  {p.variants.length > 1 ? ` · ${p.variants.length} vars` : ''}
                                  {' · '}
                                  {p.sellerName}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-2.5 font-medium text-[#334155] whitespace-nowrap">
                            {typeLabel}
                          </td>
                          <td className="py-3 px-2.5 max-w-[160px]">
                            <p className="text-[#334155] font-medium truncate">{p.categoryEn}</p>
                            <p className="text-[11px] text-[#64748B] truncate mt-0.5">
                              {brandName ?? 'No brand'}
                            </p>
                          </td>
                          <td className="py-3 px-2.5 font-mono-tabular whitespace-nowrap">
                            {allUnlimited ? (
                              <span className="text-[#0D9488]">Unlimited</span>
                            ) : totalStock > 0 ? (
                              <span className="text-[#10B981]">
                                {totalStock} in stock{hasUnlimited ? ' + E-Book' : ''}
                              </span>
                            ) : (
                              <span className="text-[#EF4444]">Out of stock</span>
                            )}
                          </td>
                          <td className="py-3 px-2.5 text-right font-mono-tabular font-semibold text-[#0F172A] whitespace-nowrap">
                            ৳{(v0?.priceBdt ?? 0).toLocaleString('en-US')}
                          </td>
                          <td className="py-3 px-2.5 whitespace-nowrap">
                            <span
                              className={
                                p.active ? 'text-[#10B981] font-medium' : 'text-[#64748B]'
                              }
                            >
                              {p.active ? 'Published' : 'Draft'}
                            </span>
                          </td>
                          <td className="py-3 pl-2.5 pr-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingProduct(p)}
                                className="px-2.5 py-1.5 bg-white hover:bg-[#F1F5F9] border border-[#E6EAF2] text-[#334155] font-medium rounded inline-flex items-center gap-1 transition-colors cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" aria-hidden="true" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleToggleProductActive(p.id, !p.active)}
                                className="px-2.5 py-1.5 bg-white hover:bg-[#F1F5F9] border border-[#E6EAF2] text-[#334155] font-medium rounded transition-colors cursor-pointer"
                              >
                                {p.active ? 'Draft' : 'Publish'}
                              </button>
                              <button
                                type="button"
                                aria-label={`Delete ${p.titleEn}`}
                                title="Delete product"
                                onClick={() => setDeletingProduct(p)}
                                className="p-1.5 bg-white hover:bg-[#FEF2F2] border border-[#FECACA] text-[#DC2626] rounded inline-flex items-center justify-center transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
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

          {deletingProduct && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F172A]/45 backdrop-blur-[2px]"
              onMouseDown={(e) => {
                if (e.target === e.currentTarget && !deletingProductBusy) setDeletingProduct(null);
              }}
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="delete-product-title"
                className="w-full max-w-md bg-white border border-[#E6EAF2] rounded-xl shadow-2xl p-6 space-y-4"
              >
                <div className="space-y-1">
                  <h2 id="delete-product-title" className="text-base font-semibold text-[#0F172A]">
                    Delete “{deletingProduct.titleEn}”?
                  </h2>
                  <p className="text-xs text-[#64748B] leading-relaxed">
                    This product will be permanently deleted from the catalog and unlinked from any
                    topics, events, offers, posts, reviews, and wishlists.
                  </p>
                </div>
                <div className="flex justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    disabled={deletingProductBusy}
                    onClick={() => setDeletingProduct(null)}
                    className="h-9 px-4 rounded-lg border border-[#E6EAF2] bg-white hover:bg-[#F8FAFC] text-xs font-medium text-[#334155] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={deletingProductBusy}
                    onClick={() => void handleConfirmDeleteProduct()}
                    className="h-9 px-4 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-medium cursor-pointer disabled:opacity-50"
                  >
                    {deletingProductBusy ? 'Deleting...' : 'Delete Product'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {confirmBulkDelete && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F172A]/45 backdrop-blur-[2px]"
              onMouseDown={(e) => {
                if (e.target === e.currentTarget && !bulkActionBusy) setConfirmBulkDelete(false);
              }}
            >
              <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="bulk-delete-title"
                className="w-full max-w-md bg-white border border-[#E6EAF2] rounded-xl shadow-2xl p-6 space-y-4"
              >
                <div className="space-y-1">
                  <h2 id="bulk-delete-title" className="text-base font-semibold text-[#0F172A]">
                    Delete {selectedProductIds.length} selected product
                    {selectedProductIds.length === 1 ? '' : 's'}?
                  </h2>
                  <p className="text-xs text-[#64748B] leading-relaxed">
                    Selected products and their related reviews, wishlist entries, and campaign links
                    will be permanently removed.
                  </p>
                </div>
                <div className="flex justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    disabled={bulkActionBusy}
                    onClick={() => setConfirmBulkDelete(false)}
                    className="h-9 px-4 rounded-lg border border-[#E6EAF2] bg-white hover:bg-[#F8FAFC] text-xs font-medium text-[#334155] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={bulkActionBusy}
                    onClick={() => void handleBulkAction('delete')}
                    className="h-9 px-4 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-medium cursor-pointer disabled:opacity-50"
                  >
                    {bulkActionBusy ? 'Deleting...' : 'Delete Selected'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* VIEW 2B: Canonical Unified Product Editor (Create) */}
      {tab === 'product-new' && (
        <div className="max-w-[1280px] mx-auto">
          <UnifiedProductEditor
            mode="create"
            sellers={overview.sellers}
            categories={overview.categories}
            brands={overview.brands}
            tags={overview.tags}
            sizeGuides={overview.sizeGuides}
            mediaLibrary={overview.mediaLibrary || []}
            onSaved={async (created) => {
              setError(null);
              setNotice(`Saved "${created.titleEn}" to BahariMart catalog.`);
              await loadOverview();
              onCatalogMutated();
              setTab('products');
            }}
            onCancel={() => setTab('products')}
            onTaxonomyCreated={() => {
              void loadOverview();
            }}
          />
        </div>
      )}

      {/* VIEW 2C: Product Catalog Sub-Views (Brands, Categories, Attributes, Size Guides, Reviews, Wishlists) */}
      {(tab === 'brands' ||
        tab === 'categories' ||
        tab === 'attributes' ||
        tab === 'size-guides' ||
        tab === 'reviews' ||
        tab === 'wishlists') && (
        <AdminProductCatalogViews
          section={tab as ProductCatalogMetaTab}
          overview={overview}
          onChanged={async (msg) => {
            setError(null);
            setNotice(msg);
            await loadOverview();
            onCatalogMutated();
          }}
          onError={setError}
          onNavigate={onNavigate}
          onOpenProductEditor={(productId) => {
            const found = overview.products.find((p) => p.id === productId);
            if (found) setEditingProduct(found);
          }}
        />
      )}

      {/* VIEW 3: Order Management (Full Add / Edit / Delete + Incomplete Checkouts + Send to Courier + Fraud Check) */}
      {tab === 'operations' && (
        <AdminOrderManagementView
          overview={overview}
          initialSubView={ordersInitialSubView}
          onRefresh={async () => {
            await loadOverview();
            onCatalogMutated();
          }}
          onOpenTab={(nextTab) => setTab(nextTab)}
          onCheckPhoneFraud={(phone) => {
            setFraudCheckPhone(phone);
            setTab('fraud-check');
          }}
          onNotice={setNotice}
          onError={setError}
        />
      )}

      {/* VIEW 3I: Sales Invoices & Billing */}
      {tab === 'invoices' && (
        <AdminInvoiceView
          overview={overview}
          onRefresh={async () => {
            await loadOverview();
            onCatalogMutated();
          }}
          onOpenTab={(nextTab) => setTab(nextTab)}
          onNotice={(msg) => {
            setError(null);
            setNotice(msg);
          }}
          onError={(msg) => {
            setNotice(null);
            setError(msg);
          }}
        />
      )}

      {/* VIEW 3A: Courier Operations Dashboard & SteadFast Integration Hub */}
      {tab === 'couriers' && (
        <AdminCourierDashboard
          overview={overview}
          onRefresh={async () => {
            await loadOverview();
            onCatalogMutated();
          }}
          onNotice={(msg) => {
            setError(null);
            setNotice(msg);
          }}
          onError={(msg) => {
            setNotice(null);
            setError(msg);
          }}
        />
      )}

      {/* VIEW 3B: Relational CMS & Commerce Entities (Customers, Posts, Pages, Tags, Topics, Events, Offers) */}
      {(tab === 'customers' ||
        tab === 'posts' ||
        tab === 'pages' ||
        tab === 'tags' ||
        tab === 'topics' ||
        tab === 'events' ||
        tab === 'offers') && (
        <AdminEntityCrudViews
          entity={tab as CmsEntityTab}
          overview={overview}
          onChanged={async (msg) => {
            setError(null);
            setNotice(msg);
            await loadOverview();
            onCatalogMutated();
          }}
          onError={setError}
          onNavigate={onNavigate}
        />
      )}

      {/* VIEW 4: Marketplace & Vendors (Stores, Commission Tiers, Settlements, Performance) */}
      {tab === 'vendors' && (
        <AdminMarketplaceView
          overview={overview}
          onRefresh={async () => {
            await loadOverview();
            onCatalogMutated();
          }}
          onNotice={(msg) => {
            setError(null);
            setNotice(msg);
          }}
          onError={(msg) => {
            setNotice(null);
            setError(msg);
          }}
        />
      )}

      {/* VIEW 4B: Finance & Payments */}
      {tab === 'finance' && (
        <AdminFinanceView
          overview={overview}
          onRefresh={async () => {
            await loadOverview();
            onCatalogMutated();
          }}
          onNotice={(msg) => {
            setError(null);
            setNotice(msg);
          }}
          onError={(msg) => {
            setNotice(null);
            setError(msg);
          }}
        />
      )}

      {/* VIEW 4C: Storefront Studio */}
      {tab === 'studio' && (
        <AdminStudioView
          overview={overview}
          onRefresh={loadOverview}
          onStudioPublished={onStudioPublished}
          onNotice={(msg) => {
            setError(null);
            setNotice(msg);
          }}
          onError={(msg) => {
            setNotice(null);
            setError(msg);
          }}
        />
      )}

      {/* VIEW 4D: Extended Content Management (Media, Comments, Projects, Forms) */}
      {(tab === 'media' || tab === 'comments' || tab === 'projects' || tab === 'forms') && (
        <AdminExtendedContentViews
          section={tab as ExtendedContentSection}
          overview={overview}
          onRefresh={async () => {
            await loadOverview();
            onCatalogMutated();
          }}
          onOpenTab={(nextTab) => setTab(nextTab)}
          onNotice={(msg) => {
            setError(null);
            setNotice(msg);
          }}
          onError={(msg) => {
            setNotice(null);
            setError(msg);
          }}
        />
      )}

      {/* VIEW 4E: Marketing & Growth Hub */}
      {tab === 'marketing' && (
        <AdminMarketingView
          overview={overview}
          onRefresh={async () => {
            await loadOverview();
            onCatalogMutated();
          }}
          onOpenTab={(nextTab) => setTab(nextTab)}
          onNotice={(msg) => {
            setError(null);
            setNotice(msg);
          }}
          onError={(msg) => {
            setNotice(null);
            setError(msg);
          }}
        />
      )}

      {/* VIEW 4F: SEO & AI Visibility */}
      {tab === 'seo' && (
        <AdminSeoAiView
          overview={overview}
          onRefresh={loadOverview}
          onNotice={(msg) => {
            setError(null);
            setNotice(msg);
          }}
          onError={(msg) => {
            setNotice(null);
            setError(msg);
          }}
        />
      )}

      {/* VIEW 4F-2: Unified PIM, Merchandising, Offers, Feeds & Readiness Hub */}
      {tab === 'pim-hub' && (
        <Suspense
          fallback={
            <div className="bg-white border border-[#E5E4DF] rounded-xl p-8 text-center text-xs text-[#52525B]">
              Loading Unified PIM & Merchandising Hub…
            </div>
          }
        >
          <AdminPimHub
            overview={overview}
            onRefresh={async () => {
              await loadOverview();
              onCatalogMutated();
            }}
            onNotice={(msg) => {
              setError(null);
              setNotice(msg);
            }}
            onError={(msg) => {
              setNotice(null);
              setError(msg);
            }}
          />
        </Suspense>
      )}

      {/* VIEW 4G: Unified Analytics & Reports */}
      {tab === 'analytics' && <AdminAnalyticsView overview={overview} />}

      {/* VIEW 4H: Users, Roles & Access Control */}
      {tab === 'access' && (
        <AdminAccessView
          overview={overview}
          onRefresh={loadOverview}
          onNotice={(msg) => {
            setError(null);
            setNotice(msg);
          }}
          onError={(msg) => {
            setNotice(null);
            setError(msg);
          }}
        />
      )}

      {/* VIEW 4I: Integrations, Webhooks, Custom Code & Licenses */}
      {tab === 'integrations' && (
        <AdminIntegrationsView
          overview={overview}
          onRefresh={loadOverview}
          onStudioPublished={onStudioPublished}
          onNotice={(msg) => {
            setError(null);
            setNotice(msg);
          }}
          onError={(msg) => {
            setNotice(null);
            setError(msg);
          }}
        />
      )}

      {/* VIEW 4J: System & Settings */}
      {tab === 'settings' && (
        <AdminSettingsView
          overview={overview}
          onRefresh={async () => {
            await loadOverview();
            onCatalogMutated();
          }}
          onStudioPublished={onStudioPublished}
          onOpenTab={(nextTab) => setTab(nextTab)}
          onNotice={(msg) => {
            setError(null);
            setNotice(msg);
          }}
          onError={(msg) => {
            setNotice(null);
            setError(msg);
          }}
        />
      )}

      {/* VIEW 4K: Centralized Business & Branding Manager */}
      {tab === 'branding' && (
        <div className="max-w-[1360px] mx-auto">
          <AdminBusinessBrandingPanel
            initialBranding={overview.branding}
            mediaLibrary={overview.mediaLibrary || []}
            onBrandingSaved={async (savedBranding) => {
              applyBrandingToDocument(savedBranding);
              setOverview((prev) => (prev ? { ...prev, branding: savedBranding } : prev));
              setNotice('Business identity and branding updated across storefront, admin, and invoices.');
              await loadOverview();
              onStudioPublished?.();
            }}
          />
        </div>
      )}

      {/* VIEW 4L: Personal Admin/Staff Profile & Account Security */}
      {tab === 'profile' && (
        <div className="max-w-[1100px] mx-auto">
          <AdminPersonalProfileView
            onProfileUpdated={async (updatedProfile) => {
              setOverview((prev) =>
                prev ? { ...prev, currentPrincipal: updatedProfile } : prev
              );
              setNotice(`Profile updated for ${updatedProfile.displayName}.`);
              await loadOverview();
            }}
          />
        </div>
      )}

      {/* VIEW 5: WordPress WXR XML & WooCommerce JSON Importer */}
      {tab === 'migration' && (
        <div className="max-w-[1480px] mx-auto space-y-5">
          <div>
            <h1 className="text-xl font-semibold text-[#0F172A]">
              WordPress & WooCommerce Import
            </h1>
            <p className="text-xs text-[#64748B] mt-0.5">
              Migrate legacy WXR XML exports or WooCommerce REST JSON catalogs directly into
              BahariMart.
            </p>
          </div>

          <section className="bg-white border border-[#E6EAF2] rounded-md shadow-[0_1px_2px_rgba(15,23,42,0.025)]">
            <div className="px-5 py-3.5 border-b border-[#E6EAF2] text-sm font-semibold text-[#0F172A]">
              WordPress WXR XML Importer (baharimart.com)
            </div>
            <div className="p-5 space-y-4">
              <p className="text-xs text-[#64748B] leading-relaxed">
                Upload a WordPress Tools Export (.xml) file or re-sync the attached
                baharimart.WordPress.2026-12-06.xml catalog directly. Extracts published products,
                child variations, categories, prices, stock, and coupon counts.
              </p>

              <div>
                <label
                  htmlFor="wxr-seller"
                  className="block text-xs font-medium text-[#334155] mb-1.5"
                >
                  Assign Migrated Products to Vendor
                </label>
                <select
                  id="wxr-seller"
                  value={targetSellerId}
                  onChange={(e) => setTargetSellerId(e.target.value)}
                  className="w-full sm:w-72 h-9 px-3 bg-white border border-[#CBD5E1] rounded-md text-xs text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
                >
                  {overview.sellers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.storeName}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <label className="inline-flex items-center gap-2 px-4 py-2 bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium rounded-md transition-colors cursor-pointer">
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{xmlImporting ? 'Importing WXR XML...' : 'Upload WordPress .xml Export File'}</span>
                  <input
                    type="file"
                    accept=".xml,text/xml,application/xml"
                    onChange={handleXmlFileChange}
                    disabled={xmlImporting}
                    className="sr-only"
                  />
                </label>
              </div>

              {xmlSummary && (
                <div className="p-4 bg-[#F8FAFC] border border-[#E6EAF2] rounded-md text-xs space-y-1.5">
                  <p className="font-semibold text-[#0F172A]">WXR XML Migration Summary</p>
                  <p className="text-[#475569] font-mono-tabular">
                    Imported Products: {xmlSummary.importedCount} · Linked Variations:{' '}
                    {xmlSummary.variationsCount} · Coupons Detected: {xmlSummary.couponsFound} ·
                    Skipped Duplicates: {xmlSummary.skippedDuplicates}
                  </p>
                  {!xmlSummary.hasCustomersOrOrders && (
                    <p className="text-[#64748B]">
                      Note: Standard WordPress WXR XML does not include WooCommerce customer
                      accounts or historical orders.
                    </p>
                  )}
                </div>
              )}
            </div>
          </section>

          <form
            onSubmit={handleWooImport}
            className="bg-white border border-[#E6EAF2] rounded-md shadow-[0_1px_2px_rgba(15,23,42,0.025)]"
          >
            <div className="px-5 py-3.5 border-b border-[#E6EAF2] text-sm font-semibold text-[#0F172A]">
              WooCommerce REST / JSON Bulk Importer
            </div>
            <div className="p-5 space-y-4">
              <p className="text-xs text-[#64748B]">
                Paste an exported WooCommerce REST/JSON product array below to normalize SKUs, strip
                HTML descriptions, and publish directly into BahariMart.
              </p>

              <div>
                <label
                  htmlFor="wp-json"
                  className="block text-xs font-medium text-[#334155] mb-1.5"
                >
                  WooCommerce JSON Payload
                </label>
                <textarea
                  id="wp-json"
                  rows={8}
                  required
                  value={wpPayload}
                  onChange={(e) => setWpPayload(e.target.value)}
                  placeholder='[{"name":"Product Title","sku":"SKU-001","regular_price":"650","sale_price":"590","stock_quantity":25,"category":"General"}]'
                  className="w-full p-3.5 border border-[#CBD5E1] focus:border-[#2563EB] rounded-md text-xs font-mono-tabular bg-[#F8FAFC] focus:bg-white focus:outline-none"
                />
              </div>

              <button
                type="submit"
                className="px-4 py-2 bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium rounded-md transition-colors cursor-pointer"
              >
                Import JSON Products into BahariMart
              </button>
            </div>
          </form>
        </div>
      )}

      {/* VIEW 6: Analysis, Cache & Cron Queue */}
      {tab === 'cron' && (
        <div className="max-w-[1480px] mx-auto space-y-5">
          <div>
            <h1 className="text-xl font-semibold text-[#0F172A]">
              System Analysis & Background Queue
            </h1>
            <p className="text-xs text-[#64748B] mt-0.5">
              Inspect catalog cache performance and dispatch persistent shared-hosting cron batches.
            </p>
          </div>

          <section className="bg-white border border-[#E6EAF2] rounded-md p-5 shadow-[0_1px_2px_rgba(15,23,42,0.025)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <span className="h-10 w-10 rounded-md bg-[#EEF5FF] text-[#2563EB] flex items-center justify-center shrink-0">
                <Database className="w-5 h-5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm font-semibold text-[#0F172A]">
                  Shared-Hosting Persistent Job Queue
                </p>
                <p className="text-xs font-mono-tabular text-[#64748B] mt-0.5">
                  Cache Entries: {overview.cacheStats.entries} · Hits: {overview.cacheStats.hits} ·
                  Misses: {overview.cacheStats.misses}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleRunCronBatch}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium rounded-md whitespace-nowrap transition-colors cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Run Cron Batch</span>
            </button>
          </section>

          <section className="bg-white border border-[#E6EAF2] rounded-md shadow-[0_1px_2px_rgba(15,23,42,0.025)] overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[600px]">
              <thead className="bg-[#F8FAFC] border-b border-[#E6EAF2] text-[#475569]">
                <tr>
                  <th className="py-3 px-5 font-semibold">Job Type</th>
                  <th className="py-3 px-5 font-semibold">Idempotency Key</th>
                  <th className="py-3 px-5 font-semibold">Attempts</th>
                  <th className="py-3 px-5 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {overview.jobs.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 px-5 text-center text-[#64748B]">
                      No background jobs queued.
                    </td>
                  </tr>
                ) : (
                  overview.jobs.map((job) => (
                    <tr key={job.id} className="hover:bg-[#F8FAFC]">
                      <td className="py-3 px-5 font-mono-tabular font-medium text-[#0F172A]">
                        {job.type}
                      </td>
                      <td className="py-3 px-5 font-mono-tabular text-[#64748B]">
                        {job.idempotencyKey}
                      </td>
                      <td className="py-3 px-5 font-mono-tabular text-[#334155]">
                        {job.attempts}/{job.maxAttempts}
                      </td>
                      <td className="py-3 px-5 font-semibold text-[#10B981]">{job.status}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </section>
        </div>
      )}

      {/* Canonical Unified Product Editor Drawer (Edit mode accessible from Products, Reviews, Wishlists) */}
      {editingProduct && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Edit ${editingProduct.titleEn}`}
          className="fixed inset-0 z-50 bg-[#0F172A]/45 overflow-y-auto p-3 sm:p-6"
        >
          <div className="max-w-[1280px] mx-auto bg-[#FAFAF8] border border-[#E5E4DF] rounded-2xl p-4 sm:p-6 shadow-xl">
            <UnifiedProductEditor
              key={editingProduct.id}
              mode="edit"
              product={editingProduct}
              sellers={overview.sellers}
              categories={overview.categories}
              brands={overview.brands}
              tags={overview.tags}
              sizeGuides={overview.sizeGuides}
              mediaLibrary={overview.mediaLibrary || []}
              onSaved={async (updated) => {
                setEditingProduct(null);
                setError(null);
                setNotice(`Updated "${updated.titleEn}" across catalog, variants, and taxonomies.`);
                await loadOverview();
                onCatalogMutated();
              }}
              onCancel={() => setEditingProduct(null)}
              onTaxonomyCreated={() => {
                void loadOverview();
              }}
            />
          </div>
        </div>
      )}
    </AdminShell>
  );
}
