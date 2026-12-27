import { useMemo, useState } from 'react';
import {
  Check,
  Clock,
  ExternalLink,
  Heart,
  MessageSquareReply,
  Pencil,
  Plus,
  Search,
  ShieldAlert,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type { AdminOverviewPayload } from '../../types/commerce';
import type { AppRoute } from '../../shared/router';
import {
  aggregateWishlistAnalytics,
  buildCategoryTreeList,
  computeAttributeProductCounts,
  computeBrandProductCounts,
  computeCategoryProductCounts,
  computeReviewStats,
  computeSizeGuideProductCounts,
  type AttributeRecord,
  type AttributeTerm,
  type AttributeType,
  type BrandRecord,
  type CategoryRecord,
  type ProductReviewRecord,
  type ProductReviewStatus,
  type SizeGuideRecord,
  type SizeGuideUnit,
} from '../../shared/productCatalogMeta';
import { api } from '../../lib/api';

export type ProductCatalogMetaTab =
  | 'brands'
  | 'categories'
  | 'attributes'
  | 'size-guides'
  | 'reviews'
  | 'wishlists';

interface AdminProductCatalogViewsProps {
  section: ProductCatalogMetaTab;
  overview: AdminOverviewPayload;
  onChanged: (noticeMessage: string) => Promise<void>;
  onError: (errorMessage: string) => void;
  onNavigate: (route: AppRoute) => void;
  onOpenProductEditor: (productId: string) => void;
}

function ModalShell({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-4 py-6 overflow-y-auto bg-[#0F172A]/45 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-2xl bg-white border border-[#E6EAF2] rounded-xl shadow-2xl overflow-hidden my-auto"
      >
        <div className="px-6 py-4 border-b border-[#E6EAF2] flex items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[#0F172A]">{title}</h2>
            {subtitle && <p className="text-xs text-[#64748B] mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="h-8 w-8 rounded-lg text-[#64748B] hover:bg-[#F1F5F9] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
        <div className="p-6 max-h-[78vh] overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

function ConfirmDeleteModal({
  title,
  message,
  busy,
  onCancel,
  onConfirm,
}: {
  title: string;
  message: string;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F172A]/45 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-md bg-white border border-[#E6EAF2] rounded-xl shadow-2xl p-6 space-y-4"
      >
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-[#0F172A]">{title}</h2>
          <p className="text-xs text-[#64748B] leading-relaxed">{message}</p>
        </div>
        <div className="flex items-center justify-end gap-2.5 pt-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="h-9 px-4 rounded-lg border border-[#E6EAF2] bg-white hover:bg-[#F8FAFC] text-xs font-medium text-[#334155] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="h-9 px-4 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-medium cursor-pointer disabled:opacity-50"
          >
            {busy ? 'Deleting...' : 'Delete Permanently'}
          </button>
        </div>
      </div>
    </div>
  );
}

function StarRow({ rating }: { rating: number }) {
  const safe = Math.min(5, Math.max(1, Math.round(rating)));
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${safe} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          className={`w-3.5 h-3.5 ${
            i <= safe ? 'fill-[#F59E0B] text-[#F59E0B]' : 'text-[#CBD5E1]'
          }`}
          aria-hidden="true"
        />
      ))}
    </span>
  );
}

export function AdminProductCatalogViews({
  section,
  overview,
  onChanged,
  onError,
  onNavigate,
  onOpenProductEditor,
}: AdminProductCatalogViewsProps) {
  const [search, setSearch] = useState('');
  const [reviewFilter, setReviewFilter] = useState<'ALL' | ProductReviewStatus>('ALL');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; label: string } | null>(null);

  // Brand / Category / Review / Wishlist generic form state
  const [form, setForm] = useState<Record<string, unknown>>({});

  // Attribute terms editor state
  const [attrTerms, setAttrTerms] = useState<AttributeTerm[]>([]);
  const [newTermEn, setNewTermEn] = useState('');
  const [newTermBn, setNewTermBn] = useState('');
  const [newTermColor, setNewTermColor] = useState('#2563EB');

  // Size guide matrix state
  const [sgColumns, setSgColumns] = useState<string[]>(['Size', 'Measurement', 'Notes']);
  const [sgRows, setSgRows] = useState<string[][]>([['Standard', '500g', 'Ideal for 2–3 weeks']]);

  const setField = (key: string, value: unknown) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const toggleCategorySlug = (slug: string) => {
    setForm((prev) => {
      const current = Array.isArray(prev.categorySlugs) ? (prev.categorySlugs as string[]) : [];
      const next = current.includes(slug)
        ? current.filter((item) => item !== slug)
        : [...current, slug];
      return { ...prev, categorySlugs: next };
    });
  };

  const brands = overview.brands || [];
  const categories = overview.categories || [];
  const attributes = overview.attributes || [];
  const sizeGuides = overview.sizeGuides || [];
  const reviews = overview.reviews || [];
  const wishlists = overview.wishlists || [];

  const productById = useMemo(
    () => new Map(overview.products.map((p) => [p.id, p])),
    [overview.products]
  );

  const brandCounts = useMemo(
    () => computeBrandProductCounts(brands, overview.products),
    [brands, overview.products]
  );

  const categoryCounts = useMemo(
    () => computeCategoryProductCounts(categories, overview.products),
    [categories, overview.products]
  );

  const categoryTree = useMemo(() => buildCategoryTreeList(categories), [categories]);

  const attributeCounts = useMemo(
    () => computeAttributeProductCounts(attributes, overview.products),
    [attributes, overview.products]
  );

  const sizeGuideCounts = useMemo(
    () => computeSizeGuideProductCounts(sizeGuides, overview.products),
    [sizeGuides, overview.products]
  );

  const reviewStats = useMemo(() => computeReviewStats(reviews), [reviews]);

  const wishlistRanking = useMemo(
    () => aggregateWishlistAnalytics(wishlists, overview.products),
    [wishlists, overview.products]
  );

  const uniqueWishlistSessions = useMemo(
    () => new Set(wishlists.map((w) => w.sessionKey)).size,
    [wishlists]
  );

  const openCreate = () => {
    setEditingId(null);
    setFormError(null);
    if (section === 'brands') {
      setForm({
        nameEn: '',
        nameBn: '',
        slug: '',
        descriptionEn: '',
        descriptionBn: '',
        logoUrl: '',
        website: '',
      });
    } else if (section === 'categories') {
      setForm({
        nameEn: '',
        nameBn: '',
        slug: '',
        parentId: '',
        descriptionEn: '',
        descriptionBn: '',
        imageUrl: '',
      });
    } else if (section === 'attributes') {
      setForm({ nameEn: '', nameBn: '', slug: '', type: 'select' });
      setAttrTerms([]);
      setNewTermEn('');
      setNewTermBn('');
    } else if (section === 'size-guides') {
      setForm({
        titleEn: '',
        titleBn: '',
        slug: '',
        unit: 'cm',
        categorySlugs: [],
        notes: '',
      });
      setSgColumns(['Size', 'Measurement', 'Recommended For']);
      setSgRows([
        ['Small', '38', 'Compact fit'],
        ['Medium', '40', 'Regular fit'],
      ]);
    } else if (section === 'reviews') {
      setForm({
        productId: overview.products[0]?.id || '',
        authorName: '',
        authorEmail: '',
        rating: 5,
        comment: '',
        status: 'APPROVED',
        verifiedPurchase: true,
        adminReply: '',
      });
    } else if (section === 'wishlists') {
      setForm({
        productId: overview.products[0]?.id || '',
        customerName: '',
        customerPhone: '',
        customerEmail: '',
      });
    }
    setModalOpen(true);
  };

  const openEdit = (record: unknown) => {
    setFormError(null);
    if (section === 'brands') {
      const b = record as BrandRecord;
      setEditingId(b.id);
      setForm({ ...b, logoUrl: b.logoUrl || '' });
    } else if (section === 'categories') {
      const c = record as CategoryRecord;
      setEditingId(c.id);
      setForm({ ...c, parentId: c.parentId || '', imageUrl: c.imageUrl || '' });
    } else if (section === 'attributes') {
      const a = record as AttributeRecord;
      setEditingId(a.id);
      setForm({ nameEn: a.nameEn, nameBn: a.nameBn, slug: a.slug, type: a.type });
      setAttrTerms([...a.terms]);
      setNewTermEn('');
      setNewTermBn('');
    } else if (section === 'size-guides') {
      const sg = record as SizeGuideRecord;
      setEditingId(sg.id);
      setForm({
        titleEn: sg.titleEn,
        titleBn: sg.titleBn,
        slug: sg.slug,
        unit: sg.unit,
        categorySlugs: [...sg.categorySlugs],
        notes: sg.notes,
      });
      setSgColumns([...sg.columns]);
      setSgRows(sg.rows.map((r) => [...r]));
    } else if (section === 'reviews') {
      const r = record as ProductReviewRecord;
      setEditingId(r.id);
      setForm({ ...r });
    }
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFormError(null);
    try {
      let notice = '';
      if (section === 'brands') {
        const payload = {
          nameEn: String(form.nameEn || '').trim(),
          nameBn: String(form.nameBn || '').trim() || String(form.nameEn || '').trim(),
          slug: String(form.slug || '').trim() || undefined,
          descriptionEn: String(form.descriptionEn || '').trim(),
          descriptionBn: String(form.descriptionBn || '').trim(),
          logoUrl: String(form.logoUrl || '').trim() || null,
          website: String(form.website || '').trim(),
        };
        if (editingId) {
          await api.updateAdminBrand(editingId, payload);
          notice = `Brand "${payload.nameEn}" updated.`;
        } else {
          await api.createAdminBrand(payload);
          notice = `Brand "${payload.nameEn}" added.`;
        }
      } else if (section === 'categories') {
        const payload = {
          nameEn: String(form.nameEn || '').trim(),
          nameBn: String(form.nameBn || '').trim() || String(form.nameEn || '').trim(),
          slug: String(form.slug || '').trim() || undefined,
          parentId: String(form.parentId || '').trim() || null,
          descriptionEn: String(form.descriptionEn || '').trim(),
          descriptionBn: String(form.descriptionBn || '').trim(),
          imageUrl: String(form.imageUrl || '').trim() || null,
        };
        if (editingId) {
          await api.updateAdminCategory(editingId, payload);
          notice = `Category "${payload.nameEn}" updated.`;
        } else {
          await api.createAdminCategory(payload);
          notice = `Category "${payload.nameEn}" created.`;
        }
      } else if (section === 'attributes') {
        const payload = {
          nameEn: String(form.nameEn || '').trim(),
          nameBn: String(form.nameBn || '').trim() || String(form.nameEn || '').trim(),
          slug: String(form.slug || '').trim() || undefined,
          type: (form.type as AttributeType) || 'select',
          terms: attrTerms,
        };
        if (editingId) {
          await api.updateAdminAttribute(editingId, payload);
          notice = `Attribute "${payload.nameEn}" updated.`;
        } else {
          await api.createAdminAttribute(payload);
          notice = `Attribute "${payload.nameEn}" created.`;
        }
      } else if (section === 'size-guides') {
        const payload = {
          titleEn: String(form.titleEn || '').trim(),
          titleBn: String(form.titleBn || '').trim() || String(form.titleEn || '').trim(),
          slug: String(form.slug || '').trim() || undefined,
          unit: (form.unit as SizeGuideUnit) || 'cm',
          categorySlugs: (form.categorySlugs as string[]) || [],
          columns: sgColumns,
          rows: sgRows,
          notes: String(form.notes || '').trim(),
        };
        if (editingId) {
          await api.updateAdminSizeGuide(editingId, payload);
          notice = `Size guide "${payload.titleEn}" updated.`;
        } else {
          await api.createAdminSizeGuide(payload);
          notice = `Size guide "${payload.titleEn}" created.`;
        }
      } else if (section === 'reviews') {
        const payload = {
          productId: String(form.productId || ''),
          authorName: String(form.authorName || '').trim(),
          authorEmail: String(form.authorEmail || '').trim(),
          rating: Number(form.rating) || 5,
          comment: String(form.comment || '').trim(),
          status: (form.status as ProductReviewStatus) || 'APPROVED',
          verifiedPurchase: Boolean(form.verifiedPurchase),
          adminReply: String(form.adminReply || '').trim(),
        };
        if (editingId) {
          await api.updateAdminReview(editingId, payload);
          notice = 'Review updated.';
        } else {
          await api.createAdminReview(payload);
          notice = 'Product review added.';
        }
      } else if (section === 'wishlists') {
        const payload = {
          productId: String(form.productId || ''),
          customerName: String(form.customerName || '').trim() || 'Storefront Shopper',
          customerPhone: String(form.customerPhone || '').trim(),
          customerEmail: String(form.customerEmail || '').trim(),
        };
        await api.createAdminWishlist(payload);
        notice = 'Wishlist entry added.';
      }

      setModalOpen(false);
      await onChanged(notice);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save record');
    } finally {
      setBusy(false);
    }
  };

  const handleQuickReviewStatus = async (review: ProductReviewRecord, status: ProductReviewStatus) => {
    setBusy(true);
    try {
      await api.updateAdminReview(review.id, { status });
      await onChanged(
        `Review by "${review.authorName}" marked as ${status.toLowerCase()}.`
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to update review status');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      if (section === 'brands') await api.deleteAdminBrand(deleteTarget.id);
      else if (section === 'categories') await api.deleteAdminCategory(deleteTarget.id);
      else if (section === 'attributes') await api.deleteAdminAttribute(deleteTarget.id);
      else if (section === 'size-guides') await api.deleteAdminSizeGuide(deleteTarget.id);
      else if (section === 'reviews') await api.deleteAdminReview(deleteTarget.id);
      else if (section === 'wishlists') await api.deleteAdminWishlist(deleteTarget.id);

      const label = deleteTarget.label;
      setDeleteTarget(null);
      await onChanged(`Deleted "${label}" and synchronized catalog relations.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to delete record');
      setDeleteTarget(null);
    } finally {
      setBusy(false);
    }
  };

  const addAttributeTerm = () => {
    const labelEn = newTermEn.trim();
    if (!labelEn) return;
    const labelBn = newTermBn.trim() || labelEn;
    const slug = labelEn
      .toLowerCase()
      .replace(/[^a-z0-9\u0980-\u09ff]+/g, '-')
      .replace(/^-|-$/g, '');
    if (attrTerms.some((t) => t.slug === slug)) return;
    setAttrTerms((prev) => [
      ...prev,
      {
        id: `term-${Date.now().toString(36)}`,
        labelEn,
        labelBn,
        slug: slug || `term-${prev.length + 1}`,
        swatchColor: form.type === 'color' ? newTermColor : undefined,
      },
    ]);
    setNewTermEn('');
    setNewTermBn('');
  };

  const q = search.trim().toLowerCase();

  const headerMeta: Record<
    ProductCatalogMetaTab,
    { title: string; subtitle: string; addLabel: string; count: number }
  > = {
    brands: {
      title: 'Brands',
      subtitle: 'Manage verified producers, publishers, and store brands linked across products.',
      addLabel: 'Add Brand',
      count: brands.length,
    },
    categories: {
      title: 'Categories',
      subtitle: 'Organize storefront navigation with hierarchical product categories and live counts.',
      addLabel: 'Add Category',
      count: categories.length,
    },
    attributes: {
      title: 'Attributes',
      subtitle: 'Define reusable product specifications such as pack weight, binding, file format, and packaging.',
      addLabel: 'Add Attribute',
      count: attributes.length,
    },
    'size-guides': {
      title: 'Size Guides',
      subtitle: 'Build structured measurement and edition charts displayed on matching product pages.',
      addLabel: 'Add Size Guide',
      count: sizeGuides.length,
    },
    reviews: {
      title: 'Reviews',
      subtitle: 'Moderate customer ratings, approve pending storefront reviews, and publish official replies.',
      addLabel: 'Add Review',
      count: reviews.length,
    },
    wishlists: {
      title: 'Wishlists',
      subtitle: 'Track live customer-saved products and wishlist demand across the storefront.',
      addLabel: 'Add Entry',
      count: wishlists.length,
    },
  };

  const meta = headerMeta[section];

  return (
    <div className="max-w-[1480px] mx-auto space-y-5">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[#0F172A]">
            {meta.title}{' '}
            <span className="font-mono-tabular text-sm font-normal text-[#64748B]">
              ({meta.count})
            </span>
          </h1>
          <p className="text-xs text-[#64748B] mt-0.5">{meta.subtitle}</p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="h-9 px-4 bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium rounded-md inline-flex items-center gap-1.5 self-start sm:self-auto cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{meta.addLabel}</span>
        </button>
      </div>

      {/* WISHLISTS ANALYTICS STRIP */}
      {section === 'wishlists' && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white border border-[#E6EAF2] rounded-md p-4">
            <p className="text-xs text-[#64748B]">Total Saved Items</p>
            <p className="mt-1 text-2xl font-bold font-mono-tabular text-[#0F172A]">
              {wishlists.length}
            </p>
          </div>
          <div className="bg-white border border-[#E6EAF2] rounded-md p-4">
            <p className="text-xs text-[#64748B]">Active Shopper Lists</p>
            <p className="mt-1 text-2xl font-bold font-mono-tabular text-[#0F172A]">
              {uniqueWishlistSessions}
            </p>
          </div>
          <div className="bg-white border border-[#E6EAF2] rounded-md p-4">
            <p className="text-xs text-[#64748B]">Most Wishlisted Product</p>
            <p className="mt-1 text-sm font-semibold text-[#2563EB] truncate">
              {wishlistRanking[0]
                ? `${wishlistRanking[0].productTitleEn} (${wishlistRanking[0].saveCount})`
                : 'No saves yet'}
            </p>
          </div>
        </div>
      )}

      {/* WISHLIST RANKING TABLE */}
      {section === 'wishlists' && wishlistRanking.length > 0 && (
        <section className="bg-white border border-[#E6EAF2] rounded-md shadow-[0_1px_2px_rgba(15,23,42,0.025)]">
          <div className="px-4 py-3 border-b border-[#E6EAF2] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#0F172A]">Most Wishlisted Products</h2>
            <span className="text-[11px] font-mono-tabular text-[#64748B]">
              {wishlistRanking.length} products
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[640px]">
              <thead className="bg-[#FAFBFD] border-b border-[#E6EAF2] text-[#64748B]">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Product</th>
                  <th className="py-2.5 px-4 font-medium text-right">Price</th>
                  <th className="py-2.5 px-4 font-medium text-right">Wishlist Saves</th>
                  <th className="py-2.5 px-4 font-medium text-right">Latest Save</th>
                  <th className="py-2.5 px-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {wishlistRanking.map((item) => (
                  <tr key={item.productId} className="hover:bg-[#FAFBFD]">
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => onOpenProductEditor(item.productId)}
                        className="font-semibold text-[#2563EB] hover:underline text-left cursor-pointer"
                      >
                        {item.productTitleEn}
                      </button>
                      <p className="text-[11px] text-[#64748B]">{item.productTitleBn}</p>
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-[#0F172A]">
                      ৳{item.priceBdt.toLocaleString('en-US')}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-[#0F172A]">
                      <span className="inline-flex items-center gap-1 text-[#DC2626]">
                        <Heart className="w-3.5 h-3.5 fill-[#DC2626]" aria-hidden="true" />
                        {item.saveCount}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular text-[#64748B]">
                      {new Date(item.latestSavedAt).toLocaleDateString('en-GB')}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onNavigate({ kind: 'product', slug: item.productSlug })}
                        className="px-2.5 py-1 border border-[#E6EAF2] rounded text-[#2563EB] hover:bg-[#EFF6FF] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        <span>View</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* MAIN DATA CARD */}
      <section className="bg-white border border-[#E6EAF2] rounded-md shadow-[0_1px_2px_rgba(15,23,42,0.025)]">
        <div className="p-4 border-b border-[#E6EAF2] flex flex-col md:flex-row md:items-center justify-between gap-3">
          {section === 'reviews' ? (
            <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#F4F6FA] rounded-md">
              {(
                [
                  { id: 'ALL', label: 'All', count: reviewStats.total },
                  { id: 'PENDING', label: 'Pending', count: reviewStats.pending },
                  { id: 'APPROVED', label: 'Approved', count: reviewStats.approved },
                  { id: 'SPAM', label: 'Spam', count: reviewStats.spam },
                ] as const
              ).map((tab) => {
                const active = reviewFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setReviewFilter(tab.id)}
                    className={`px-3 py-1.5 rounded text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-white text-[#2563EB] shadow-2xs'
                        : 'text-[#64748B] hover:text-[#0F172A]'
                    }`}
                  >
                    {tab.label}{' '}
                    <span className="font-mono-tabular text-[11px] opacity-80">({tab.count})</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="text-xs font-medium text-[#475569]">
              {section === 'wishlists' ? 'Individual Wishlist Entries' : `Manage ${meta.title}`}
            </p>
          )}

          <div className="relative w-full md:w-72">
            <Search
              className="w-3.5 h-3.5 text-[#94A3B8] absolute left-3 top-2.5 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search ${meta.title.toLowerCase()}...`}
              aria-label={`Search ${meta.title}`}
              className="w-full h-9 pl-8 pr-3 bg-[#F8FAFC] focus:bg-white border border-[#E6EAF2] focus:border-[#93C5FD] rounded-md text-xs text-[#0F172A] focus:outline-none"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          {/* BRANDS TABLE */}
          {section === 'brands' && (
            <table className="w-full text-left text-xs min-w-[700px]">
              <thead className="bg-[#FAFBFD] border-b border-[#E6EAF2] text-[#64748B]">
                <tr>
                  <th className="py-3 px-4 font-medium">Brand</th>
                  <th className="py-3 px-4 font-medium">Slug</th>
                  <th className="py-3 px-4 font-medium">Description</th>
                  <th className="py-3 px-4 font-medium text-right">Products</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {brands
                  .filter(
                    (b) =>
                      !q ||
                      b.nameEn.toLowerCase().includes(q) ||
                      b.nameBn.toLowerCase().includes(q) ||
                      b.slug.includes(q)
                  )
                  .map((brand) => (
                    <tr key={brand.id} className="hover:bg-[#FAFBFD]">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          {brand.logoUrl ? (
                            <img
                              src={brand.logoUrl}
                              alt={brand.nameEn}
                              className="w-9 h-9 rounded-md object-cover border border-[#E6EAF2] shrink-0"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-md bg-[#EEF5FF] border border-[#DBEAFE] text-[#2563EB] font-semibold flex items-center justify-center shrink-0">
                              {brand.nameEn.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="font-semibold text-[#0F172A] truncate">{brand.nameEn}</p>
                            <p className="text-[11px] text-[#64748B] truncate">{brand.nameBn}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-[#475569]">{brand.slug}</td>
                      <td className="py-3 px-4 text-[#64748B] max-w-xs truncate">
                        {brand.descriptionEn || '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-[#0F172A]">
                        {brandCounts.get(brand.id) ?? 0}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(brand)}
                          className="px-2.5 py-1.5 border border-[#E6EAF2] rounded text-[#334155] hover:bg-[#F8FAFC] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" aria-hidden="true" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget({ id: brand.id, label: brand.nameEn })}
                          className="px-2.5 py-1.5 border border-[#FECACA] rounded text-[#DC2626] hover:bg-[#FEF2F2] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" aria-hidden="true" />
                          <span>Delete</span>
                        </button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          )}

          {/* CATEGORIES TABLE */}
          {section === 'categories' && (
            <table className="w-full text-left text-xs min-w-[740px]">
              <thead className="bg-[#FAFBFD] border-b border-[#E6EAF2] text-[#64748B]">
                <tr>
                  <th className="py-3 px-4 font-medium">Category Name</th>
                  <th className="py-3 px-4 font-medium">Slug</th>
                  <th className="py-3 px-4 font-medium">Parent</th>
                  <th className="py-3 px-4 font-medium text-right">Products</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {categoryTree
                  .filter(
                    ({ category }) =>
                      !q ||
                      category.nameEn.toLowerCase().includes(q) ||
                      category.nameBn.toLowerCase().includes(q) ||
                      category.slug.includes(q)
                  )
                  .map(({ category, depth, parentNameEn }) => (
                    <tr key={category.id} className="hover:bg-[#FAFBFD]">
                      <td className="py-3 px-4">
                        <div
                          className="flex items-center gap-2.5"
                          style={{ paddingLeft: `${depth * 20}px` }}
                        >
                          {depth > 0 && (
                            <span className="text-[#94A3B8] font-mono-tabular">└─</span>
                          )}
                          <div>
                            <p className="font-semibold text-[#0F172A]">{category.nameEn}</p>
                            <p className="text-[11px] text-[#64748B]">{category.nameBn}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-[#475569]">
                        /category/{category.slug}
                      </td>
                      <td className="py-3 px-4 text-[#64748B]">{parentNameEn || 'Top Level'}</td>
                      <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-[#0F172A]">
                        {categoryCounts.get(category.id) ?? 0}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                        <button
                          type="button"
                          onClick={() => onNavigate({ kind: 'category', slug: category.slug })}
                          className="px-2.5 py-1.5 border border-[#E6EAF2] rounded text-[#2563EB] hover:bg-[#EFF6FF] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                          <span>View</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openEdit(category)}
                          className="px-2.5 py-1.5 border border-[#E6EAF2] rounded text-[#334155] hover:bg-[#F8FAFC] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" aria-hidden="true" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDeleteTarget({ id: category.id, label: category.nameEn })
                          }
                          className="px-2.5 py-1.5 border border-[#FECACA] rounded text-[#DC2626] hover:bg-[#FEF2F2] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" aria-hidden="true" />
                          <span>Delete</span>
                        </button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          )}

          {/* ATTRIBUTES TABLE */}
          {section === 'attributes' && (
            <table className="w-full text-left text-xs min-w-[760px]">
              <thead className="bg-[#FAFBFD] border-b border-[#E6EAF2] text-[#64748B]">
                <tr>
                  <th className="py-3 px-4 font-medium">Attribute</th>
                  <th className="py-3 px-4 font-medium">Type</th>
                  <th className="py-3 px-4 font-medium">Terms / Values</th>
                  <th className="py-3 px-4 font-medium text-right">Products</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {attributes
                  .filter(
                    (a) =>
                      !q ||
                      a.nameEn.toLowerCase().includes(q) ||
                      a.nameBn.toLowerCase().includes(q) ||
                      a.terms.some((t) => t.labelEn.toLowerCase().includes(q))
                  )
                  .map((attr) => (
                    <tr key={attr.id} className="hover:bg-[#FAFBFD]">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-[#0F172A]">{attr.nameEn}</p>
                        <p className="text-[11px] text-[#64748B]">
                          {attr.nameBn} · <span className="font-mono-tabular">{attr.slug}</span>
                        </p>
                      </td>
                      <td className="py-3 px-4 capitalize text-[#475569]">{attr.type}</td>
                      <td className="py-3 px-4">
                        {attr.terms.length === 0 ? (
                          <span className="text-[#94A3B8]">No terms defined</span>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {attr.terms.map((term) => (
                              <span
                                key={term.id}
                                className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-[#F8FAFC] border border-[#E6EAF2] rounded text-[11px] text-[#334155]"
                              >
                                {term.swatchColor && (
                                  <span
                                    className="w-2.5 h-2.5 rounded-full border border-[#CBD5E1]"
                                    style={{ backgroundColor: term.swatchColor }}
                                    aria-hidden="true"
                                  />
                                )}
                                {term.labelEn}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-[#0F172A]">
                        {attributeCounts.get(attr.id) ?? 0}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(attr)}
                          className="px-2.5 py-1.5 border border-[#E6EAF2] rounded text-[#334155] hover:bg-[#F8FAFC] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" aria-hidden="true" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget({ id: attr.id, label: attr.nameEn })}
                          className="px-2.5 py-1.5 border border-[#FECACA] rounded text-[#DC2626] hover:bg-[#FEF2F2] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" aria-hidden="true" />
                          <span>Delete</span>
                        </button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          )}

          {/* SIZE GUIDES TABLE */}
          {section === 'size-guides' && (
            <table className="w-full text-left text-xs min-w-[780px]">
              <thead className="bg-[#FAFBFD] border-b border-[#E6EAF2] text-[#64748B]">
                <tr>
                  <th className="py-3 px-4 font-medium">Size Guide</th>
                  <th className="py-3 px-4 font-medium">Unit & Grid</th>
                  <th className="py-3 px-4 font-medium">Assigned Categories</th>
                  <th className="py-3 px-4 font-medium text-right">Matched Products</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {sizeGuides
                  .filter(
                    (sg) =>
                      !q ||
                      sg.titleEn.toLowerCase().includes(q) ||
                      sg.titleBn.toLowerCase().includes(q) ||
                      sg.slug.includes(q)
                  )
                  .map((guide) => (
                    <tr key={guide.id} className="hover:bg-[#FAFBFD]">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-[#0F172A]">{guide.titleEn}</p>
                        <p className="text-[11px] text-[#64748B]">{guide.titleBn}</p>
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-[#475569]">
                        {guide.columns.length} cols × {guide.rows.length} rows ({guide.unit})
                      </td>
                      <td className="py-3 px-4 text-[#475569]">
                        {guide.categorySlugs.length > 0 ? guide.categorySlugs.join(', ') : 'Manual product link'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-[#0F172A]">
                        {sizeGuideCounts.get(guide.id) ?? 0}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(guide)}
                          className="px-2.5 py-1.5 border border-[#E6EAF2] rounded text-[#334155] hover:bg-[#F8FAFC] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" aria-hidden="true" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget({ id: guide.id, label: guide.titleEn })}
                          className="px-2.5 py-1.5 border border-[#FECACA] rounded text-[#DC2626] hover:bg-[#FEF2F2] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" aria-hidden="true" />
                          <span>Delete</span>
                        </button>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          )}

          {/* REVIEWS MODERATION TABLE */}
          {section === 'reviews' && (
            <table className="w-full text-left text-xs min-w-[860px]">
              <thead className="bg-[#FAFBFD] border-b border-[#E6EAF2] text-[#64748B]">
                <tr>
                  <th className="py-3 px-4 font-medium">Author</th>
                  <th className="py-3 px-4 font-medium">Rating & Review</th>
                  <th className="py-3 px-4 font-medium">Product</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Moderation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {reviews
                  .filter((rev) => (reviewFilter === 'ALL' ? true : rev.status === reviewFilter))
                  .filter((rev) => {
                    if (!q) return true;
                    const prod = productById.get(rev.productId);
                    return (
                      rev.authorName.toLowerCase().includes(q) ||
                      rev.comment.toLowerCase().includes(q) ||
                      (prod?.titleEn.toLowerCase().includes(q) ?? false)
                    );
                  })
                  .map((rev) => {
                    const prod = productById.get(rev.productId);
                    return (
                      <tr key={rev.id} className="hover:bg-[#FAFBFD] align-top">
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <p className="font-semibold text-[#0F172A]">{rev.authorName}</p>
                          <p className="text-[11px] text-[#64748B]">{rev.authorEmail || 'Guest'}</p>
                          <p className="text-[10px] font-mono-tabular text-[#94A3B8] mt-0.5">
                            {new Date(rev.createdAt).toLocaleDateString('en-GB')}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 max-w-md space-y-1.5">
                          <div className="flex items-center gap-2">
                            <StarRow rating={rev.rating} />
                            {rev.verifiedPurchase && (
                              <span className="text-[10px] font-medium text-[#059669]">
                                Verified buyer
                              </span>
                            )}
                          </div>
                          <p className="text-[#1E293B] leading-relaxed">{rev.comment}</p>
                          {rev.adminReply && (
                            <p className="text-[11px] text-[#475569] bg-[#F8FAFC] border-l-2 border-[#2563EB] pl-2.5 py-1">
                              <span className="font-semibold text-[#0F172A]">Store Reply: </span>
                              {rev.adminReply}
                            </p>
                          )}
                        </td>
                        <td className="py-3.5 px-4 max-w-[200px]">
                          {prod ? (
                            <button
                              type="button"
                              onClick={() => onOpenProductEditor(prod.id)}
                              className="font-medium text-[#2563EB] hover:underline text-left line-clamp-2 cursor-pointer"
                            >
                              {prod.titleEn}
                            </button>
                          ) : (
                            <span className="text-[#94A3B8]">Deleted product</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <span
                            className={`font-semibold ${
                              rev.status === 'APPROVED'
                                ? 'text-[#059669]'
                                : rev.status === 'PENDING'
                                  ? 'text-[#D97706]'
                                  : 'text-[#DC2626]'
                            }`}
                          >
                            {rev.status === 'APPROVED'
                              ? 'Approved'
                              : rev.status === 'PENDING'
                                ? 'Pending'
                                : 'Spam'}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap space-x-1">
                          {rev.status !== 'APPROVED' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleQuickReviewStatus(rev, 'APPROVED')}
                              className="px-2 py-1 border border-[#A7F3D0] bg-[#ECFDF5] text-[#059669] hover:bg-[#D1FAE5] rounded inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Check className="w-3 h-3" aria-hidden="true" />
                              <span>Approve</span>
                            </button>
                          )}
                          {rev.status === 'APPROVED' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleQuickReviewStatus(rev, 'PENDING')}
                              className="px-2 py-1 border border-[#E6EAF2] text-[#475569] hover:bg-[#F8FAFC] rounded inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Clock className="w-3 h-3" aria-hidden="true" />
                              <span>Hold</span>
                            </button>
                          )}
                          {rev.status !== 'SPAM' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleQuickReviewStatus(rev, 'SPAM')}
                              title="Mark as spam"
                              className="px-2 py-1 border border-[#E6EAF2] text-[#64748B] hover:text-[#DC2626] rounded inline-flex items-center gap-1 cursor-pointer"
                            >
                              <ShieldAlert className="w-3 h-3" aria-hidden="true" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEdit(rev)}
                            className="px-2 py-1 border border-[#E6EAF2] rounded text-[#334155] hover:bg-[#F8FAFC] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <MessageSquareReply className="w-3 h-3" aria-hidden="true" />
                            <span>Reply</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteTarget({ id: rev.id, label: `Review by ${rev.authorName}` })
                            }
                            className="px-2 py-1 border border-[#FECACA] rounded text-[#DC2626] hover:bg-[#FEF2F2] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" aria-hidden="true" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          )}

          {/* WISHLISTS ENTRIES TABLE */}
          {section === 'wishlists' && (
            <table className="w-full text-left text-xs min-w-[740px]">
              <thead className="bg-[#FAFBFD] border-b border-[#E6EAF2] text-[#64748B]">
                <tr>
                  <th className="py-3 px-4 font-medium">Shopper</th>
                  <th className="py-3 px-4 font-medium">Saved Product</th>
                  <th className="py-3 px-4 font-medium">Contact / Session</th>
                  <th className="py-3 px-4 font-medium text-right">Saved On</th>
                  <th className="py-3 px-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {wishlists
                  .filter((w) => {
                    if (!q) return true;
                    const prod = productById.get(w.productId);
                    return (
                      w.customerName.toLowerCase().includes(q) ||
                      w.customerPhone.includes(q) ||
                      w.sessionKey.toLowerCase().includes(q) ||
                      (prod?.titleEn.toLowerCase().includes(q) ?? false)
                    );
                  })
                  .map((entry) => {
                    const prod = productById.get(entry.productId);
                    return (
                      <tr key={entry.id} className="hover:bg-[#FAFBFD]">
                        <td className="py-3 px-4 font-semibold text-[#0F172A]">
                          {entry.customerName}
                        </td>
                        <td className="py-3 px-4">
                          {prod ? (
                            <button
                              type="button"
                              onClick={() => onOpenProductEditor(prod.id)}
                              className="font-medium text-[#2563EB] hover:underline text-left cursor-pointer"
                            >
                              {prod.titleEn}
                            </button>
                          ) : (
                            <span className="text-[#94A3B8]">Deleted product</span>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono-tabular text-[#64748B]">
                          {entry.customerPhone || entry.customerEmail || entry.sessionKey}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular text-[#64748B]">
                          {new Date(entry.createdAt).toLocaleDateString('en-GB')}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteTarget({
                                id: entry.id,
                                label: `Wishlist item (${entry.customerName})`,
                              })
                            }
                            className="px-2.5 py-1.5 border border-[#FECACA] rounded text-[#DC2626] hover:bg-[#FEF2F2] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" aria-hidden="true" />
                            <span>Remove</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* CREATE / EDIT MODAL */}
      {modalOpen && (
        <ModalShell
          title={`${editingId ? 'Edit' : 'Add'} ${meta.title.replace(/s$/, '')}`}
          subtitle={meta.subtitle}
          onClose={() => !busy && setModalOpen(false)}
        >
          <form onSubmit={handleSave} className="space-y-4 text-xs">
            {formError && (
              <div className="p-3 bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] rounded-lg">
                {formError}
              </div>
            )}

            {/* BRANDS FORM */}
            {section === 'brands' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Brand Name (English) *</label>
                  <input
                    type="text"
                    required
                    value={String(form.nameEn || '')}
                    onChange={(e) => setField('nameEn', e.target.value)}
                    className="w-full h-9 px-3 border border-[#CBD5E1] rounded-md text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Brand Name (Bangla)</label>
                  <input
                    type="text"
                    value={String(form.nameBn || '')}
                    onChange={(e) => setField('nameBn', e.target.value)}
                    className="w-full h-9 px-3 border border-[#CBD5E1] rounded-md text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Slug (auto if blank)</label>
                  <input
                    type="text"
                    value={String(form.slug || '')}
                    onChange={(e) => setField('slug', e.target.value)}
                    className="w-full h-9 px-3 border border-[#CBD5E1] rounded-md font-mono-tabular text-[#0F172A]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Logo URL (optional)</label>
                  <input
                    type="text"
                    value={String(form.logoUrl || '')}
                    onChange={(e) => setField('logoUrl', e.target.value)}
                    placeholder="https://... or /..."
                    className="w-full h-9 px-3 border border-[#CBD5E1] rounded-md text-[#0F172A]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-medium text-[#334155] mb-1">Description</label>
                  <textarea
                    rows={2}
                    value={String(form.descriptionEn || '')}
                    onChange={(e) => setField('descriptionEn', e.target.value)}
                    className="w-full p-2.5 border border-[#CBD5E1] rounded-md text-[#0F172A]"
                  />
                </div>
              </div>
            )}

            {/* CATEGORIES FORM */}
            {section === 'categories' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Category Name (English) *</label>
                  <input
                    type="text"
                    required
                    value={String(form.nameEn || '')}
                    onChange={(e) => setField('nameEn', e.target.value)}
                    className="w-full h-9 px-3 border border-[#CBD5E1] rounded-md text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Category Name (Bangla)</label>
                  <input
                    type="text"
                    value={String(form.nameBn || '')}
                    onChange={(e) => setField('nameBn', e.target.value)}
                    className="w-full h-9 px-3 border border-[#CBD5E1] rounded-md text-[#0F172A] focus:outline-none focus:border-[#2563EB]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Slug (auto if blank)</label>
                  <input
                    type="text"
                    value={String(form.slug || '')}
                    onChange={(e) => setField('slug', e.target.value)}
                    className="w-full h-9 px-3 border border-[#CBD5E1] rounded-md font-mono-tabular text-[#0F172A]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Parent Category</label>
                  <select
                    value={String(form.parentId || '')}
                    onChange={(e) => setField('parentId', e.target.value)}
                    className="w-full h-9 px-3 border border-[#CBD5E1] rounded-md bg-white text-[#0F172A]"
                  >
                    <option value="">None (Top Level)</option>
                    {categories
                      .filter((c) => c.id !== editingId)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nameEn}
                        </option>
                      ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-medium text-[#334155] mb-1">Description</label>
                  <textarea
                    rows={2}
                    value={String(form.descriptionEn || '')}
                    onChange={(e) => setField('descriptionEn', e.target.value)}
                    className="w-full p-2.5 border border-[#CBD5E1] rounded-md text-[#0F172A]"
                  />
                </div>
              </div>
            )}

            {/* ATTRIBUTES FORM */}
            {section === 'attributes' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-medium text-[#334155] mb-1">Attribute Name *</label>
                    <input
                      type="text"
                      required
                      value={String(form.nameEn || '')}
                      onChange={(e) => setField('nameEn', e.target.value)}
                      placeholder="e.g. Pack Size"
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-md text-[#0F172A]"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-[#334155] mb-1">Bangla Label</label>
                    <input
                      type="text"
                      value={String(form.nameBn || '')}
                      onChange={(e) => setField('nameBn', e.target.value)}
                      placeholder="প্যাক সাইজ"
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-md text-[#0F172A]"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-[#334155] mb-1">Display Type</label>
                    <select
                      value={String(form.type || 'select')}
                      onChange={(e) => setField('type', e.target.value)}
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-md bg-white text-[#0F172A]"
                    >
                      <option value="select">Select / Dropdown</option>
                      <option value="size">Size / Weight</option>
                      <option value="color">Color Swatch</option>
                      <option value="text">Text Spec</option>
                    </select>
                  </div>
                </div>

                {/* Terms Builder */}
                <div className="p-3.5 bg-[#F8FAFC] border border-[#E6EAF2] rounded-lg space-y-3">
                  <p className="font-semibold text-[#0F172A]">Attribute Terms ({attrTerms.length})</p>
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      value={newTermEn}
                      onChange={(e) => setNewTermEn(e.target.value)}
                      placeholder="Term value (e.g. 500g)"
                      className="flex-1 min-w-[140px] h-8.5 px-2.5 bg-white border border-[#CBD5E1] rounded-md"
                    />
                    <input
                      type="text"
                      value={newTermBn}
                      onChange={(e) => setNewTermBn(e.target.value)}
                      placeholder="Bangla (optional)"
                      className="flex-1 min-w-[120px] h-8.5 px-2.5 bg-white border border-[#CBD5E1] rounded-md"
                    />
                    {form.type === 'color' && (
                      <input
                        type="color"
                        value={newTermColor}
                        onChange={(e) => setNewTermColor(e.target.value)}
                        aria-label="Swatch color"
                        className="h-8.5 w-10 p-0.5 bg-white border border-[#CBD5E1] rounded-md cursor-pointer"
                      />
                    )}
                    <button
                      type="button"
                      onClick={addAttributeTerm}
                      className="h-8.5 px-3 bg-[#111827] hover:bg-[#1F2937] text-white rounded-md font-medium cursor-pointer"
                    >
                      Add Term
                    </button>
                  </div>

                  {attrTerms.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {attrTerms.map((term) => (
                        <span
                          key={term.id}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white border border-[#E6EAF2] rounded-md text-[#0F172A]"
                        >
                          {term.swatchColor && (
                            <span
                              className="w-2.5 h-2.5 rounded-full border border-[#CBD5E1]"
                              style={{ backgroundColor: term.swatchColor }}
                            />
                          )}
                          <span>{term.labelEn}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setAttrTerms((prev) => prev.filter((item) => item.id !== term.id))
                            }
                            aria-label={`Remove ${term.labelEn}`}
                            className="text-[#94A3B8] hover:text-[#DC2626] cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* SIZE GUIDES FORM */}
            {section === 'size-guides' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-medium text-[#334155] mb-1">Guide Title (English) *</label>
                    <input
                      type="text"
                      required
                      value={String(form.titleEn || '')}
                      onChange={(e) => setField('titleEn', e.target.value)}
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-md text-[#0F172A]"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-[#334155] mb-1">Guide Title (Bangla)</label>
                    <input
                      type="text"
                      value={String(form.titleBn || '')}
                      onChange={(e) => setField('titleBn', e.target.value)}
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-md text-[#0F172A]"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-[#334155] mb-1">Unit</label>
                    <select
                      value={String(form.unit || 'cm')}
                      onChange={(e) => setField('unit', e.target.value)}
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-md bg-white text-[#0F172A]"
                    >
                      <option value="cm">Centimeters (cm)</option>
                      <option value="inch">Inches (inch)</option>
                      <option value="g">Weight (g / kg)</option>
                      <option value="pages">Book Pages</option>
                    </select>
                  </div>
                </div>

                {/* Category Assignment */}
                <div className="p-3 bg-[#F8FAFC] border border-[#E6EAF2] rounded-lg space-y-2">
                  <p className="font-semibold text-[#0F172A]">Apply to Categories</p>
                  <div className="flex flex-wrap gap-3">
                    {categories.map((cat) => {
                      const checked = ((form.categorySlugs as string[]) || []).includes(cat.slug);
                      return (
                        <label key={cat.id} className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleCategorySlug(cat.slug)}
                            className="accent-[#2563EB]"
                          />
                          <span>{cat.nameEn}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* Interactive Matrix Editor */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="font-semibold text-[#0F172A]">Measurement Table</p>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          if (sgColumns.length >= 6) return;
                          setSgColumns((prev) => [...prev, `Col ${prev.length + 1}`]);
                          setSgRows((prev) => prev.map((row) => [...row, '']));
                        }}
                        className="px-2.5 py-1 border border-[#E6EAF2] rounded bg-white hover:bg-[#F8FAFC] text-[#334155] cursor-pointer"
                      >
                        + Column
                      </button>
                      <button
                        type="button"
                        onClick={() => setSgRows((prev) => [...prev, sgColumns.map(() => '')])}
                        className="px-2.5 py-1 border border-[#E6EAF2] rounded bg-white hover:bg-[#F8FAFC] text-[#334155] cursor-pointer"
                      >
                        + Row
                      </button>
                    </div>
                  </div>
                  <div className="overflow-x-auto border border-[#E6EAF2] rounded-lg">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#FAFBFD] border-b border-[#E6EAF2]">
                        <tr>
                          {sgColumns.map((col, cIdx) => (
                            <th key={cIdx} className="p-2">
                              <div className="flex items-center gap-1">
                                <input
                                  type="text"
                                  value={col}
                                  onChange={(e) =>
                                    setSgColumns((prev) =>
                                      prev.map((v, i) => (i === cIdx ? e.target.value : v))
                                    )
                                  }
                                  className="w-full h-7.5 px-2 bg-white border border-[#CBD5E1] rounded font-semibold"
                                />
                                {sgColumns.length > 2 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSgColumns((prev) => prev.filter((_, i) => i !== cIdx));
                                      setSgRows((prev) =>
                                        prev.map((row) => row.filter((_, i) => i !== cIdx))
                                      );
                                    }}
                                    aria-label="Remove column"
                                    className="text-[#94A3B8] hover:text-[#DC2626] cursor-pointer"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </th>
                          ))}
                          <th className="w-8" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F1F5F9]">
                        {sgRows.map((row, rIdx) => (
                          <tr key={rIdx}>
                            {sgColumns.map((_, cIdx) => (
                              <td key={cIdx} className="p-2">
                                <input
                                  type="text"
                                  value={row[cIdx] ?? ''}
                                  onChange={(e) =>
                                    setSgRows((prev) =>
                                      prev.map((r, ri) =>
                                        ri === rIdx
                                          ? r.map((cell, ci) => (ci === cIdx ? e.target.value : cell))
                                          : r
                                      )
                                    )
                                  }
                                  className="w-full h-7.5 px-2 bg-white border border-[#E2E8F0] rounded"
                                />
                              </td>
                            ))}
                            <td className="p-2 text-right">
                              {sgRows.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSgRows((prev) => prev.filter((_, ri) => ri !== rIdx))
                                  }
                                  aria-label="Remove row"
                                  className="text-[#94A3B8] hover:text-[#DC2626] cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div>
                  <label className="block font-medium text-[#334155] mb-1">Care / Measurement Notes</label>
                  <textarea
                    rows={2}
                    value={String(form.notes || '')}
                    onChange={(e) => setField('notes', e.target.value)}
                    className="w-full p-2.5 border border-[#CBD5E1] rounded-md text-[#0F172A]"
                  />
                </div>
              </div>
            )}

            {/* REVIEWS FORM */}
            {section === 'reviews' && (
              <div className="space-y-3.5">
                {!editingId && (
                  <div>
                    <label className="block font-medium text-[#334155] mb-1">Product *</label>
                    <select
                      required
                      value={String(form.productId || '')}
                      onChange={(e) => setField('productId', e.target.value)}
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-md bg-white text-[#0F172A]"
                    >
                      {overview.products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.titleEn}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-medium text-[#334155] mb-1">Author Name *</label>
                    <input
                      type="text"
                      required
                      disabled={Boolean(editingId)}
                      value={String(form.authorName || '')}
                      onChange={(e) => setField('authorName', e.target.value)}
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-md text-[#0F172A] disabled:bg-[#F8FAFC]"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-[#334155] mb-1">Rating</label>
                    <select
                      value={Number(form.rating || 5)}
                      onChange={(e) => setField('rating', Number(e.target.value))}
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-md bg-white text-[#0F172A]"
                    >
                      {[5, 4, 3, 2, 1].map((n) => (
                        <option key={n} value={n}>
                          {n} Stars
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium text-[#334155] mb-1">Moderation Status</label>
                    <select
                      value={String(form.status || 'APPROVED')}
                      onChange={(e) => setField('status', e.target.value)}
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-md bg-white text-[#0F172A]"
                    >
                      <option value="APPROVED">Approved (Live)</option>
                      <option value="PENDING">Pending Review</option>
                      <option value="SPAM">Spam / Hidden</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Review Text *</label>
                  <textarea
                    rows={3}
                    required
                    value={String(form.comment || '')}
                    onChange={(e) => setField('comment', e.target.value)}
                    className="w-full p-2.5 border border-[#CBD5E1] rounded-md text-[#0F172A]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Official Store Reply</label>
                  <textarea
                    rows={2}
                    value={String(form.adminReply || '')}
                    onChange={(e) => setField('adminReply', e.target.value)}
                    placeholder="Write a public response displayed under the customer's review..."
                    className="w-full p-2.5 border border-[#CBD5E1] rounded-md text-[#0F172A]"
                  />
                </div>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(form.verifiedPurchase)}
                    onChange={(e) => setField('verifiedPurchase', e.target.checked)}
                    className="accent-[#2563EB]"
                  />
                  <span className="text-[#334155]">Verified purchase badge</span>
                </label>
              </div>
            )}

            {/* WISHLISTS FORM */}
            {section === 'wishlists' && (
              <div className="space-y-3.5">
                <div>
                  <label className="block font-medium text-[#334155] mb-1">Product *</label>
                  <select
                    required
                    value={String(form.productId || '')}
                    onChange={(e) => setField('productId', e.target.value)}
                    className="w-full h-9 px-3 border border-[#CBD5E1] rounded-md bg-white text-[#0F172A]"
                  >
                    {overview.products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.titleEn}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-[#334155] mb-1">Customer Name</label>
                    <input
                      type="text"
                      value={String(form.customerName || '')}
                      onChange={(e) => setField('customerName', e.target.value)}
                      placeholder="e.g. Nusrat Jahan"
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-md text-[#0F172A]"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-[#334155] mb-1">Phone (optional)</label>
                    <input
                      type="text"
                      value={String(form.customerPhone || '')}
                      onChange={(e) => setField('customerPhone', e.target.value)}
                      placeholder="017XXXXXXXX"
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-md font-mono-tabular text-[#0F172A]"
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="pt-3 border-t border-[#E6EAF2] flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => setModalOpen(false)}
                className="h-9 px-4 rounded-md border border-[#E6EAF2] bg-white hover:bg-[#F8FAFC] text-[#334155] font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="h-9 px-5 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-white font-medium cursor-pointer disabled:opacity-50"
              >
                {busy ? 'Saving...' : editingId ? 'Save Changes' : 'Create'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {deleteTarget && (
        <ConfirmDeleteModal
          title={`Delete "${deleteTarget.label}"?`}
          message="This record will be permanently removed and any product references will be cleanly unlinked."
          busy={busy}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => void handleConfirmDelete()}
        />
      )}
    </div>
  );
}
