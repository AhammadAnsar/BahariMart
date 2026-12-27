import { useMemo, useState } from 'react';
import {
  ExternalLink,
  KeyRound,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { BangladeshDivision, ProductType } from '../../shared/commerce';
import {
  computeCustomerMetrics,
  resolveProductsForEvent,
  resolveProductsForTag,
  resolveProductsForTopic,
  type CustomerRecord,
  type CustomerStatus,
  type EventRecord,
  type OfferDiscountType,
  type OfferRecord,
  type PageRecord,
  type PageTemplate,
  type PostRecord,
  type TagRecord,
  type TopicRecord,
} from '../../shared/cms';
import type { AdminOverviewPayload } from '../../types/commerce';
import type { AppRoute } from '../../shared/router';
import { api } from '../../lib/api';

export type CmsEntityTab =
  | 'customers'
  | 'posts'
  | 'pages'
  | 'tags'
  | 'topics'
  | 'events'
  | 'offers';

interface AdminEntityCrudViewsProps {
  entity: CmsEntityTab;
  overview: AdminOverviewPayload;
  onChanged: (noticeMessage: string) => Promise<void>;
  onError: (errorMessage: string) => void;
  onNavigate: (route: AppRoute) => void;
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

function DeleteConfirmDialog({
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
        aria-labelledby="delete-confirm-title"
        className="w-full max-w-md bg-white border border-[#E6EAF2] rounded-xl shadow-2xl p-6 space-y-4"
      >
        <div className="space-y-1">
          <h2 id="delete-confirm-title" className="text-base font-semibold text-[#0F172A]">
            {title}
          </h2>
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

function ModalFrame({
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
        aria-labelledby="entity-modal-title"
        className="w-full max-w-2xl bg-white border border-[#E6EAF2] rounded-xl shadow-2xl overflow-hidden my-auto"
      >
        <div className="px-6 py-4 border-b border-[#E6EAF2] flex items-start justify-between gap-4">
          <div>
            <h2 id="entity-modal-title" className="text-base font-semibold text-[#0F172A]">
              {title}
            </h2>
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

function MultiCheckboxBox({
  label,
  items,
  selected,
  onToggle,
}: {
  label: string;
  items: Array<{ id: string; label: string }>;
  selected: string[];
  onToggle: (id: string) => void;
}) {
  return (
    <div className="p-3 bg-[#F8FAFC] border border-[#E6EAF2] rounded-lg space-y-2">
      <p className="text-xs font-semibold text-[#0F172A]">
        {label} ({selected.length})
      </p>
      <div className="max-h-28 overflow-y-auto space-y-1.5 text-xs">
        {items.length === 0 ? (
          <p className="text-[#64748B]">None available yet.</p>
        ) : (
          items.map((item) => (
            <label key={item.id} className="flex items-center gap-2 text-[#334155] cursor-pointer">
              <input
                type="checkbox"
                checked={selected.includes(item.id)}
                onChange={() => onToggle(item.id)}
                className="accent-[#111827]"
              />
              <span className="truncate">{item.label}</span>
            </label>
          ))
        )}
      </div>
    </div>
  );
}

export function AdminEntityCrudViews({
  entity,
  overview,
  onChanged,
  onError,
  onNavigate,
}: AdminEntityCrudViewsProps) {
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; label: string } | null>(null);
  const [passwordTarget, setPasswordTarget] = useState<CustomerRecord | null>(null);
  const [passwordInput, setPasswordInput] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);

  // Modal state per entity
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Shared form fields object (typed cleanly per entity on submit)
  const [form, setForm] = useState<Record<string, unknown>>({});

  const setField = (key: string, value: unknown) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const toggleArrayField = (key: string, id: string) => {
    setForm((prev) => {
      const current = Array.isArray(prev[key]) ? (prev[key] as string[]) : [];
      const next = current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
      return { ...prev, [key]: next };
    });
  };

  const uniqueCategories = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of overview.products) {
      if (!map.has(p.categorySlug)) map.set(p.categorySlug, p.categoryEn);
    }
    return Array.from(map.entries()).map(([slug, label]) => ({ id: slug, label }));
  }, [overview.products]);

  const customerMetrics = useMemo(
    () => computeCustomerMetrics(overview.customers, overview.orders),
    [overview.customers, overview.orders]
  );

  const eventById = useMemo(
    () => new Map(overview.events.map((e) => [e.id, e])),
    [overview.events]
  );
  const offerById = useMemo(
    () => new Map(overview.offers.map((o) => [o.id, o])),
    [overview.offers]
  );

  const openCreate = () => {
    setEditingId(null);
    setFormError(null);
    if (entity === 'customers') {
      setForm({
        name: '',
        phone: '',
        email: '',
        division: 'Dhaka Metro',
        address: '',
        notes: '',
        status: 'ACTIVE',
      });
    } else if (entity === 'tags') {
      setForm({ nameEn: '', nameBn: '', slug: '', descriptionEn: '', descriptionBn: '' });
    } else if (entity === 'topics') {
      setForm({
        titleEn: '',
        titleBn: '',
        slug: '',
        descEn: '',
        descBn: '',
        categorySlugs: [],
        tagIds: [],
        productIds: [],
        featured: true,
        status: 'ACTIVE',
      });
    } else if (entity === 'events') {
      setForm({
        titleEn: '',
        titleBn: '',
        slug: '',
        kickerEn: 'BahariMart Campaign',
        kickerBn: 'বাহারিমার্ট ইভেন্ট',
        descEn: '',
        descBn: '',
        ctaEn: 'Explore Event',
        ctaBn: 'ইভেন্ট দেখুন',
        dateLabelEn: 'Limited Time Event',
        dateLabelBn: 'চলমান ক্যাম্পেইন',
        image: '',
        imageAlt: '',
        categorySlugs: [],
        productIds: [],
        offerId: '',
        startsAt: '',
        endsAt: '',
        featuredOnHero: true,
        status: 'ACTIVE',
      });
    } else if (entity === 'offers') {
      setForm({
        code: '',
        titleEn: '',
        titleBn: '',
        descriptionEn: '',
        descriptionBn: '',
        discountType: 'FIXED',
        discountValue: '100',
        minOrderBdt: '0',
        maxDiscountBdt: '',
        appliesToProductType: 'all',
        productIds: [],
        eventId: '',
        usageLimit: '',
        active: true,
      });
    } else if (entity === 'posts') {
      setForm({
        titleEn: '',
        titleBn: '',
        slug: '',
        excerptEn: '',
        excerptBn: '',
        contentEn: '',
        contentBn: '',
        authorName: 'BahariMart Editorial',
        coverImage: '',
        status: 'PUBLISHED',
        tagIds: [],
        topicIds: [],
        relatedProductIds: [],
      });
    } else if (entity === 'pages') {
      setForm({
        titleEn: '',
        titleBn: '',
        slug: '',
        subtitleEn: '',
        subtitleBn: '',
        contentEn: '',
        contentBn: '',
        template: 'STANDARD',
        showInFooter: true,
        status: 'PUBLISHED',
      });
    }
    setModalOpen(true);
  };

  const openEdit = (record: unknown) => {
    setFormError(null);
    if (entity === 'customers') {
      const c = record as CustomerRecord;
      setEditingId(c.id);
      setForm({ ...c });
    } else if (entity === 'tags') {
      const t = record as TagRecord;
      setEditingId(t.id);
      setForm({ ...t });
    } else if (entity === 'topics') {
      const t = record as TopicRecord;
      setEditingId(t.id);
      setForm({ ...t });
    } else if (entity === 'events') {
      const ev = record as EventRecord;
      setEditingId(ev.id);
      setForm({
        ...ev,
        offerId: ev.offerId || '',
        startsAt: ev.startsAt ? ev.startsAt.slice(0, 16) : '',
        endsAt: ev.endsAt ? ev.endsAt.slice(0, 16) : '',
      });
    } else if (entity === 'offers') {
      const o = record as OfferRecord;
      setEditingId(o.id);
      setForm({
        ...o,
        discountValue: String(o.discountValue),
        minOrderBdt: String(o.minOrderBdt),
        maxDiscountBdt: o.maxDiscountBdt !== null ? String(o.maxDiscountBdt) : '',
        usageLimit: o.usageLimit !== null ? String(o.usageLimit) : '',
        eventId: o.eventId || '',
      });
    } else if (entity === 'posts') {
      const p = record as PostRecord;
      setEditingId(p.id);
      setForm({ ...p, coverImage: p.coverImage || '' });
    } else if (entity === 'pages') {
      const pg = record as PageRecord;
      setEditingId(pg.id);
      setForm({ ...pg });
    }
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFormError(null);
    try {
      let savedNotice = '';
      if (entity === 'customers') {
        const payload = {
          name: String(form.name || '').trim(),
          phone: String(form.phone || '').trim(),
          email: String(form.email || '').trim(),
          division: String(form.division || 'Dhaka Metro'),
          address: String(form.address || '').trim(),
          notes: String(form.notes || '').trim(),
          status: (form.status as CustomerStatus) || 'ACTIVE',
        };
        if (editingId) {
          await api.updateAdminCustomer(editingId, payload);
          savedNotice = `Customer "${payload.name}" updated.`;
        } else {
          await api.createAdminCustomer(payload);
          savedNotice = `Customer "${payload.name}" added.`;
        }
      } else if (entity === 'tags') {
        const payload = {
          nameEn: String(form.nameEn || '').trim(),
          nameBn: String(form.nameBn || '').trim() || String(form.nameEn || '').trim(),
          slug: String(form.slug || '').trim() || undefined,
          descriptionEn: String(form.descriptionEn || '').trim(),
          descriptionBn: String(form.descriptionBn || '').trim(),
        };
        if (editingId) {
          await api.updateAdminTag(editingId, payload);
          savedNotice = `Tag "#${payload.nameEn}" updated.`;
        } else {
          await api.createAdminTag(payload);
          savedNotice = `Tag "#${payload.nameEn}" created.`;
        }
      } else if (entity === 'topics') {
        const payload = {
          titleEn: String(form.titleEn || '').trim(),
          titleBn: String(form.titleBn || '').trim() || String(form.titleEn || '').trim(),
          slug: String(form.slug || '').trim() || undefined,
          descEn: String(form.descEn || '').trim(),
          descBn: String(form.descBn || '').trim(),
          categorySlugs: (form.categorySlugs as string[]) || [],
          tagIds: (form.tagIds as string[]) || [],
          productIds: (form.productIds as string[]) || [],
          featured: Boolean(form.featured),
          status: (form.status as 'ACTIVE' | 'DRAFT') || 'ACTIVE',
        };
        if (editingId) {
          await api.updateAdminTopic(editingId, payload);
          savedNotice = `Topic "${payload.titleEn}" updated.`;
        } else {
          await api.createAdminTopic(payload);
          savedNotice = `Topic "${payload.titleEn}" created.`;
        }
      } else if (entity === 'events') {
        const payload = {
          titleEn: String(form.titleEn || '').trim(),
          titleBn: String(form.titleBn || '').trim() || String(form.titleEn || '').trim(),
          slug: String(form.slug || '').trim() || undefined,
          kickerEn: String(form.kickerEn || '').trim(),
          kickerBn: String(form.kickerBn || '').trim(),
          descEn: String(form.descEn || '').trim(),
          descBn: String(form.descBn || '').trim(),
          ctaEn: String(form.ctaEn || 'Explore Event').trim(),
          ctaBn: String(form.ctaBn || 'ইভেন্ট দেখুন').trim(),
          dateLabelEn: String(form.dateLabelEn || '').trim(),
          dateLabelBn: String(form.dateLabelBn || '').trim(),
          startsAt: String(form.startsAt || '').trim()
            ? new Date(String(form.startsAt)).toISOString()
            : null,
          endsAt: String(form.endsAt || '').trim()
            ? new Date(String(form.endsAt)).toISOString()
            : null,
          image: String(form.image || '').trim(),
          imageAlt: String(form.imageAlt || form.titleEn || '').trim(),
          categorySlugs: (form.categorySlugs as string[]) || [],
          productIds: (form.productIds as string[]) || [],
          offerId: String(form.offerId || '').trim() || null,
          featuredOnHero: Boolean(form.featuredOnHero),
          status: (form.status as 'ACTIVE' | 'DRAFT') || 'ACTIVE',
        };
        if (editingId) {
          await api.updateAdminEvent(editingId, payload);
          savedNotice = `Event "${payload.titleEn}" updated.`;
        } else {
          await api.createAdminEvent(payload);
          savedNotice = `Event "${payload.titleEn}" created.`;
        }
      } else if (entity === 'offers') {
        const payload = {
          code: String(form.code || '').trim().toUpperCase(),
          titleEn: String(form.titleEn || '').trim(),
          titleBn: String(form.titleBn || '').trim() || String(form.titleEn || '').trim(),
          descriptionEn: String(form.descriptionEn || '').trim(),
          descriptionBn: String(form.descriptionBn || '').trim(),
          discountType: (form.discountType as OfferDiscountType) || 'FIXED',
          discountValue: Number(form.discountValue),
          minOrderBdt: Number(form.minOrderBdt) || 0,
          maxDiscountBdt: String(form.maxDiscountBdt || '').trim()
            ? Number(form.maxDiscountBdt)
            : null,
          appliesToProductType: (form.appliesToProductType as 'all' | ProductType) || 'all',
          productIds: (form.productIds as string[]) || [],
          eventId: String(form.eventId || '').trim() || null,
          usageLimit: String(form.usageLimit || '').trim() ? Number(form.usageLimit) : null,
          active: Boolean(form.active),
        };
        if (editingId) {
          await api.updateAdminOffer(editingId, payload);
          savedNotice = `Offer "${payload.code}" updated.`;
        } else {
          await api.createAdminOffer(payload);
          savedNotice = `Offer "${payload.code}" created and live in checkout.`;
        }
      } else if (entity === 'posts') {
        const payload = {
          titleEn: String(form.titleEn || '').trim(),
          titleBn: String(form.titleBn || '').trim() || String(form.titleEn || '').trim(),
          slug: String(form.slug || '').trim() || undefined,
          excerptEn: String(form.excerptEn || '').trim(),
          excerptBn: String(form.excerptBn || '').trim(),
          contentEn: String(form.contentEn || '').trim(),
          contentBn: String(form.contentBn || '').trim(),
          authorName: String(form.authorName || 'BahariMart Editorial').trim(),
          coverImage: String(form.coverImage || '').trim() || null,
          status: (form.status as 'PUBLISHED' | 'DRAFT') || 'PUBLISHED',
          tagIds: (form.tagIds as string[]) || [],
          topicIds: (form.topicIds as string[]) || [],
          relatedProductIds: (form.relatedProductIds as string[]) || [],
        };
        if (editingId) {
          await api.updateAdminPost(editingId, payload);
          savedNotice = `Post "${payload.titleEn}" updated.`;
        } else {
          await api.createAdminPost(payload);
          savedNotice = `Post "${payload.titleEn}" created.`;
        }
      } else if (entity === 'pages') {
        const payload = {
          titleEn: String(form.titleEn || '').trim(),
          titleBn: String(form.titleBn || '').trim() || String(form.titleEn || '').trim(),
          slug: String(form.slug || '').trim() || undefined,
          subtitleEn: String(form.subtitleEn || '').trim(),
          subtitleBn: String(form.subtitleBn || '').trim(),
          contentEn: String(form.contentEn || '').trim(),
          contentBn: String(form.contentBn || '').trim(),
          template: (form.template as PageTemplate) || 'STANDARD',
          showInFooter: Boolean(form.showInFooter),
          status: (form.status as 'PUBLISHED' | 'DRAFT') || 'PUBLISHED',
        };
        if (editingId) {
          await api.updateAdminPage(editingId, payload);
          savedNotice = `Page "${payload.titleEn}" updated.`;
        } else {
          await api.createAdminPage(payload);
          savedNotice = `Page "${payload.titleEn}" created.`;
        }
      }
      setModalOpen(false);
      await onChanged(savedNotice);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save record');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      if (entity === 'customers') await api.deleteAdminCustomer(deleteTarget.id);
      else if (entity === 'tags') await api.deleteAdminTag(deleteTarget.id);
      else if (entity === 'topics') await api.deleteAdminTopic(deleteTarget.id);
      else if (entity === 'events') await api.deleteAdminEvent(deleteTarget.id);
      else if (entity === 'offers') await api.deleteAdminOffer(deleteTarget.id);
      else if (entity === 'posts') await api.deleteAdminPost(deleteTarget.id);
      else if (entity === 'pages') await api.deleteAdminPage(deleteTarget.id);

      const deletedName = deleteTarget.label;
      setDeleteTarget(null);
      await onChanged(`Deleted "${deletedName}" and cleaned all relational references.`);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to delete record');
      setDeleteTarget(null);
    } finally {
      setBusy(false);
    }
  };

  const q = search.trim().toLowerCase();

  const entityHeader: Record<
    CmsEntityTab,
    { title: string; subtitle: string; addLabel: string; count: number }
  > = {
    customers: {
      title: 'Customers',
      subtitle: 'Relational customer profiles synced automatically with every storefront and admin order.',
      addLabel: 'Add Customer',
      count: overview.customers.length,
    },
    posts: {
      title: 'Posts & Blog Articles',
      subtitle: 'Publish buying guides and articles linked relationally to tags, topics, and catalog products.',
      addLabel: 'New Post',
      count: overview.posts.length,
    },
    pages: {
      title: 'CMS Pages',
      subtitle: 'Manage dynamic storefront pages (About, Policies, Landing pages) and footer navigation.',
      addLabel: 'New Page',
      count: overview.pages.length,
    },
    tags: {
      title: 'Tags',
      subtitle: 'Relational taxonomy tags linked to products, topics, and editorial posts.',
      addLabel: 'New Tag',
      count: overview.tags.length,
    },
    topics: {
      title: 'Topics & Collections',
      subtitle: 'Dynamic storefront collections joined by categories, tags, and featured products.',
      addLabel: 'New Topic',
      count: overview.topics.length,
    },
    events: {
      title: 'Events & Campaigns',
      subtitle: 'Dynamic hero banners and seasonal campaigns linked to products and live offers.',
      addLabel: 'New Event',
      count: overview.events.length,
    },
    offers: {
      title: 'Offers & Promo Codes',
      subtitle: 'Live percentage or fixed-BDT checkout discounts evaluated dynamically in cart and admin orders.',
      addLabel: 'New Offer',
      count: overview.offers.length,
    },
  };

  const meta = entityHeader[entity];

  return (
    <div className="max-w-[1480px] mx-auto space-y-5">
      {/* Header */}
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
          className="h-9 px-4 bg-[#111827] hover:bg-[#1F2937] text-white text-xs font-medium rounded-lg inline-flex items-center gap-1.5 self-start sm:self-auto cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{meta.addLabel}</span>
        </button>
      </div>

      {/* Table Card */}
      <section className="bg-white border border-[#E6EAF2] rounded-xl shadow-[0_1px_2px_rgba(15,23,42,0.025)]">
        <div className="p-4 border-b border-[#E6EAF2] flex items-center justify-between gap-3">
          <div className="relative w-full sm:w-72">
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
              className="w-full h-9 pl-8 pr-3 bg-[#F8FAFC] focus:bg-white border border-[#E6EAF2] focus:border-[#94A3B8] rounded-lg text-xs text-[#0F172A] focus:outline-none"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          {/* CUSTOMERS TABLE */}
          {entity === 'customers' && (
            <table className="w-full text-left text-xs min-w-[880px]">
              <thead className="bg-[#FAFBFD] border-b border-[#E6EAF2] text-[#64748B]">
                <tr>
                  <th className="py-3 px-4 font-medium">Customer ID (Mobile)</th>
                  <th className="py-3 px-4 font-medium">Customer</th>
                  <th className="py-3 px-4 font-medium">Email & Division</th>
                  <th className="py-3 px-4 font-medium text-right">Orders</th>
                  <th className="py-3 px-4 font-medium text-right">Total Spent</th>
                  <th className="py-3 px-4 font-medium">Account</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {overview.customers
                  .filter(
                    (c) =>
                      !q ||
                      c.name.toLowerCase().includes(q) ||
                      c.phone.includes(q) ||
                      (c.customerCode || '').includes(q) ||
                      c.email.toLowerCase().includes(q)
                  )
                  .map((c) => {
                    const m = customerMetrics.get(c.id) || { orderCount: 0, totalSpentBdt: 0 };
                    return (
                      <tr key={c.id} className="hover:bg-[#FAFBFD]">
                        <td className="py-3 px-4 font-mono-tabular font-semibold text-[#0F172A] whitespace-nowrap">
                          {c.customerCode || c.phone}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-semibold text-[#0F172A]">{c.name}</p>
                          <p className="text-[11px] text-[#64748B] truncate max-w-[220px]">
                            {c.address || 'No address'}
                          </p>
                        </td>
                        <td className="py-3 px-4">
                          <p className="text-[#0F172A]">{c.email || '—'}</p>
                          <p className="text-[11px] text-[#64748B]">{c.division}</p>
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-[#0F172A]">
                          {m.orderCount}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-[#0F172A]">
                          ৳{m.totalSpentBdt.toLocaleString('en-US')}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`font-medium ${
                              c.hasPassword ? 'text-[#059669]' : 'text-[#64748B]'
                            }`}
                          >
                            {c.hasPassword ? 'Password Active' : 'Not Activated'}
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`font-semibold ${
                              c.status === 'VIP'
                                ? 'text-[#2563EB]'
                                : c.status === 'BLOCKED'
                                  ? 'text-[#DC2626]'
                                  : 'text-[#059669]'
                            }`}
                          >
                            {c.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setPasswordTarget(c);
                              setPasswordInput('');
                              setPasswordError(null);
                            }}
                            className="px-2.5 py-1.5 border border-[#E6EAF2] rounded-md text-[#1D4ED8] hover:bg-[#EFF6FF] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <KeyRound className="w-3 h-3" aria-hidden="true" />
                            <span>{c.hasPassword ? 'Reset Pass' : 'Set Pass'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(c)}
                            className="px-2.5 py-1.5 border border-[#E6EAF2] rounded-md text-[#334155] hover:bg-[#F8FAFC] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" aria-hidden="true" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget({ id: c.id, label: c.name })}
                            className="px-2.5 py-1.5 border border-[#FECACA] rounded-md text-[#DC2626] hover:bg-[#FEF2F2] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" aria-hidden="true" />
                            <span>Delete</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          )}

          {/* TAGS TABLE */}
          {entity === 'tags' && (
            <table className="w-full text-left text-xs min-w-[680px]">
              <thead className="bg-[#FAFBFD] border-b border-[#E6EAF2] text-[#64748B]">
                <tr>
                  <th className="py-3 px-4 font-medium">Tag Name</th>
                  <th className="py-3 px-4 font-medium">Slug</th>
                  <th className="py-3 px-4 font-medium text-right">Linked Products</th>
                  <th className="py-3 px-4 font-medium text-right">Linked Posts</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {overview.tags
                  .filter(
                    (t) =>
                      !q ||
                      t.nameEn.toLowerCase().includes(q) ||
                      t.nameBn.toLowerCase().includes(q) ||
                      t.slug.includes(q)
                  )
                  .map((tag) => {
                    const prodCount = resolveProductsForTag(overview.products, tag).length;
                    const postCount = overview.posts.filter((p) => p.tagIds.includes(tag.id)).length;
                    return (
                      <tr key={tag.id} className="hover:bg-[#FAFBFD]">
                        <td className="py-3 px-4">
                          <p className="font-semibold text-[#0F172A]">#{tag.nameEn}</p>
                          <p className="text-[11px] text-[#64748B]">{tag.nameBn}</p>
                        </td>
                        <td className="py-3 px-4 font-mono-tabular text-[#475569]">/tag/{tag.slug}</td>
                        <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-[#0F172A]">
                          {prodCount}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular text-[#475569]">
                          {postCount}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                          <button
                            type="button"
                            onClick={() => onNavigate({ kind: 'tag', slug: tag.slug })}
                            className="px-2.5 py-1.5 border border-[#E6EAF2] rounded-md text-[#2563EB] hover:bg-[#EFF6FF] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                            <span>View</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(tag)}
                            className="px-2.5 py-1.5 border border-[#E6EAF2] rounded-md text-[#334155] hover:bg-[#F8FAFC] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" aria-hidden="true" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget({ id: tag.id, label: `#${tag.nameEn}` })}
                            className="px-2.5 py-1.5 border border-[#FECACA] rounded-md text-[#DC2626] hover:bg-[#FEF2F2] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" aria-hidden="true" />
                            <span>Delete</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          )}

          {/* TOPICS TABLE */}
          {entity === 'topics' && (
            <table className="w-full text-left text-xs min-w-[740px]">
              <thead className="bg-[#FAFBFD] border-b border-[#E6EAF2] text-[#64748B]">
                <tr>
                  <th className="py-3 px-4 font-medium">Topic Title</th>
                  <th className="py-3 px-4 font-medium">Slug</th>
                  <th className="py-3 px-4 font-medium text-right">Matched Products</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {overview.topics
                  .filter(
                    (t) =>
                      !q ||
                      t.titleEn.toLowerCase().includes(q) ||
                      t.titleBn.toLowerCase().includes(q) ||
                      t.slug.includes(q)
                  )
                  .map((topic) => {
                    const prodCount = resolveProductsForTopic(overview.products, topic).length;
                    return (
                      <tr key={topic.id} className="hover:bg-[#FAFBFD]">
                        <td className="py-3 px-4">
                          <p className="font-semibold text-[#0F172A]">{topic.titleEn}</p>
                          <p className="text-[11px] text-[#64748B]">{topic.titleBn}</p>
                        </td>
                        <td className="py-3 px-4 font-mono-tabular text-[#475569]">
                          /topic/{topic.slug}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-[#0F172A]">
                          {prodCount}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`font-semibold ${
                              topic.status === 'ACTIVE' ? 'text-[#059669]' : 'text-[#64748B]'
                            }`}
                          >
                            {topic.status}
                          </span>
                          {topic.featured && (
                            <span className="text-[11px] text-[#2563EB] ml-1.5">· Featured</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                          <button
                            type="button"
                            onClick={() => onNavigate({ kind: 'topic', slug: topic.slug })}
                            className="px-2.5 py-1.5 border border-[#E6EAF2] rounded-md text-[#2563EB] hover:bg-[#EFF6FF] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                            <span>View</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(topic)}
                            className="px-2.5 py-1.5 border border-[#E6EAF2] rounded-md text-[#334155] hover:bg-[#F8FAFC] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" aria-hidden="true" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget({ id: topic.id, label: topic.titleEn })}
                            className="px-2.5 py-1.5 border border-[#FECACA] rounded-md text-[#DC2626] hover:bg-[#FEF2F2] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" aria-hidden="true" />
                            <span>Delete</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          )}

          {/* EVENTS TABLE */}
          {entity === 'events' && (
            <table className="w-full text-left text-xs min-w-[780px]">
              <thead className="bg-[#FAFBFD] border-b border-[#E6EAF2] text-[#64748B]">
                <tr>
                  <th className="py-3 px-4 font-medium">Event Campaign</th>
                  <th className="py-3 px-4 font-medium">Linked Offer</th>
                  <th className="py-3 px-4 font-medium text-right">Matched Products</th>
                  <th className="py-3 px-4 font-medium">Placement</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {overview.events
                  .filter(
                    (ev) =>
                      !q ||
                      ev.titleEn.toLowerCase().includes(q) ||
                      ev.titleBn.toLowerCase().includes(q) ||
                      ev.slug.includes(q)
                  )
                  .map((ev) => {
                    const prodCount = resolveProductsForEvent(overview.products, ev).length;
                    const linkedOffer = ev.offerId ? offerById.get(ev.offerId) : null;
                    return (
                      <tr key={ev.id} className="hover:bg-[#FAFBFD]">
                        <td className="py-3 px-4 max-w-xs">
                          <p className="font-semibold text-[#0F172A] truncate">{ev.titleEn}</p>
                          <p className="text-[11px] text-[#64748B] truncate">{ev.dateLabelEn}</p>
                        </td>
                        <td className="py-3 px-4 font-mono-tabular text-[#2563EB]">
                          {linkedOffer ? linkedOffer.code : '—'}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-[#0F172A]">
                          {prodCount}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`font-semibold ${
                              ev.status === 'ACTIVE' ? 'text-[#059669]' : 'text-[#64748B]'
                            }`}
                          >
                            {ev.status}
                          </span>
                          {ev.featuredOnHero && (
                            <span className="text-[11px] text-[#2563EB] ml-1.5">· Hero Slide</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                          <button
                            type="button"
                            onClick={() => onNavigate({ kind: 'event', slug: ev.slug })}
                            className="px-2.5 py-1.5 border border-[#E6EAF2] rounded-md text-[#2563EB] hover:bg-[#EFF6FF] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                            <span>View</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(ev)}
                            className="px-2.5 py-1.5 border border-[#E6EAF2] rounded-md text-[#334155] hover:bg-[#F8FAFC] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" aria-hidden="true" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget({ id: ev.id, label: ev.titleEn })}
                            className="px-2.5 py-1.5 border border-[#FECACA] rounded-md text-[#DC2626] hover:bg-[#FEF2F2] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" aria-hidden="true" />
                            <span>Delete</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          )}

          {/* OFFERS TABLE */}
          {entity === 'offers' && (
            <table className="w-full text-left text-xs min-w-[820px]">
              <thead className="bg-[#FAFBFD] border-b border-[#E6EAF2] text-[#64748B]">
                <tr>
                  <th className="py-3 px-4 font-medium">Promo Code & Title</th>
                  <th className="py-3 px-4 font-medium">Discount Rule</th>
                  <th className="py-3 px-4 font-medium">Scope</th>
                  <th className="py-3 px-4 font-medium text-right">Usage</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {overview.offers
                  .filter(
                    (o) =>
                      !q ||
                      o.code.toLowerCase().includes(q) ||
                      o.titleEn.toLowerCase().includes(q) ||
                      o.titleBn.toLowerCase().includes(q)
                  )
                  .map((offer) => {
                    const ev = offer.eventId ? eventById.get(offer.eventId) : null;
                    return (
                      <tr key={offer.id} className="hover:bg-[#FAFBFD]">
                        <td className="py-3 px-4">
                          <p className="font-mono-tabular font-bold text-[#2563EB]">{offer.code}</p>
                          <p className="text-[11px] text-[#475569]">{offer.titleEn}</p>
                        </td>
                        <td className="py-3 px-4 font-mono-tabular text-[#0F172A]">
                          {offer.discountType === 'PERCENT'
                            ? `${offer.discountValue}%${
                                offer.maxDiscountBdt ? ` (max ৳${offer.maxDiscountBdt})` : ''
                              }`
                            : `৳${offer.discountValue.toLocaleString('en-US')} off`}
                          <span className="block text-[11px] text-[#64748B]">
                            Min ৳{offer.minOrderBdt.toLocaleString('en-US')}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-[#475569]">
                          <span className="capitalize">{offer.appliesToProductType}</span>
                          {ev && (
                            <span className="block text-[11px] text-[#64748B] truncate max-w-[160px]">
                              Event: {ev.titleEn}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-tabular text-[#0F172A]">
                          {offer.usageCount}
                          {offer.usageLimit !== null ? ` / ${offer.usageLimit}` : ''}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`font-semibold ${
                              offer.active ? 'text-[#059669]' : 'text-[#64748B]'
                            }`}
                          >
                            {offer.active ? 'Active' : 'Paused'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                          <button
                            type="button"
                            onClick={() => onNavigate({ kind: 'offers' })}
                            className="px-2.5 py-1.5 border border-[#E6EAF2] rounded-md text-[#2563EB] hover:bg-[#EFF6FF] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                            <span>Store</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(offer)}
                            className="px-2.5 py-1.5 border border-[#E6EAF2] rounded-md text-[#334155] hover:bg-[#F8FAFC] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" aria-hidden="true" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget({ id: offer.id, label: offer.code })}
                            className="px-2.5 py-1.5 border border-[#FECACA] rounded-md text-[#DC2626] hover:bg-[#FEF2F2] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" aria-hidden="true" />
                            <span>Delete</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          )}

          {/* POSTS TABLE */}
          {entity === 'posts' && (
            <table className="w-full text-left text-xs min-w-[780px]">
              <thead className="bg-[#FAFBFD] border-b border-[#E6EAF2] text-[#64748B]">
                <tr>
                  <th className="py-3 px-4 font-medium">Post Title & Slug</th>
                  <th className="py-3 px-4 font-medium">Author</th>
                  <th className="py-3 px-4 font-medium">Relations</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {overview.posts
                  .filter(
                    (p) =>
                      !q ||
                      p.titleEn.toLowerCase().includes(q) ||
                      p.titleBn.toLowerCase().includes(q) ||
                      p.slug.includes(q)
                  )
                  .map((post) => (
                    <tr key={post.id} className="hover:bg-[#FAFBFD]">
                      <td className="py-3 px-4 max-w-sm">
                        <p className="font-semibold text-[#0F172A] truncate">{post.titleEn}</p>
                        <p className="text-[11px] font-mono-tabular text-[#64748B] truncate">
                          /post/{post.slug}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-[#475569]">{post.authorName}</td>
                      <td className="py-3 px-4 font-mono-tabular text-[#475569]">
                        {post.tagIds.length} tags · {post.topicIds.length} topics ·{' '}
                        {post.relatedProductIds.length} items
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`font-semibold ${
                            post.status === 'PUBLISHED' ? 'text-[#059669]' : 'text-[#64748B]'
                          }`}
                        >
                          {post.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                        {post.status === 'PUBLISHED' && (
                          <button
                            type="button"
                            onClick={() => onNavigate({ kind: 'post', slug: post.slug })}
                            className="px-2.5 py-1.5 border border-[#E6EAF2] rounded-md text-[#2563EB] hover:bg-[#EFF6FF] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                            <span>Read</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEdit(post)}
                          className="px-2.5 py-1.5 border border-[#E6EAF2] rounded-md text-[#334155] hover:bg-[#F8FAFC] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" aria-hidden="true" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget({ id: post.id, label: post.titleEn })}
                          className="px-2.5 py-1.5 border border-[#FECACA] rounded-md text-[#DC2626] hover:bg-[#FEF2F2] inline-flex items-center gap-1 cursor-pointer"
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

          {/* PAGES TABLE */}
          {entity === 'pages' && (
            <table className="w-full text-left text-xs min-w-[740px]">
              <thead className="bg-[#FAFBFD] border-b border-[#E6EAF2] text-[#64748B]">
                <tr>
                  <th className="py-3 px-4 font-medium">Page Title & URL</th>
                  <th className="py-3 px-4 font-medium">Template</th>
                  <th className="py-3 px-4 font-medium">Footer Link</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {overview.pages
                  .filter(
                    (pg) =>
                      !q ||
                      pg.titleEn.toLowerCase().includes(q) ||
                      pg.titleBn.toLowerCase().includes(q) ||
                      pg.slug.includes(q)
                  )
                  .map((pg) => (
                    <tr key={pg.id} className="hover:bg-[#FAFBFD]">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-[#0F172A]">{pg.titleEn}</p>
                        <p className="text-[11px] font-mono-tabular text-[#64748B]">
                          /page/{pg.slug}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-[#475569]">{pg.template}</td>
                      <td className="py-3 px-4 text-[#475569]">
                        {pg.showInFooter ? 'Shown in Footer' : 'Hidden'}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`font-semibold ${
                            pg.status === 'PUBLISHED' ? 'text-[#059669]' : 'text-[#64748B]'
                          }`}
                        >
                          {pg.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                        {pg.status === 'PUBLISHED' && (
                          <button
                            type="button"
                            onClick={() => onNavigate({ kind: 'page', slug: pg.slug })}
                            className="px-2.5 py-1.5 border border-[#E6EAF2] rounded-md text-[#2563EB] hover:bg-[#EFF6FF] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                            <span>Open</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEdit(pg)}
                          className="px-2.5 py-1.5 border border-[#E6EAF2] rounded-md text-[#334155] hover:bg-[#F8FAFC] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" aria-hidden="true" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget({ id: pg.id, label: pg.titleEn })}
                          className="px-2.5 py-1.5 border border-[#FECACA] rounded-md text-[#DC2626] hover:bg-[#FEF2F2] inline-flex items-center gap-1 cursor-pointer"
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
        </div>
      </section>

      {/* ADD / EDIT MODAL */}
      {modalOpen && (
        <ModalFrame
          title={`${editingId ? 'Edit' : 'Create'} ${meta.title.replace(/s$/, '')}`}
          subtitle="Changes persist to the relational store and immediately update the live storefront."
          onClose={() => !busy && setModalOpen(false)}
        >
          <form onSubmit={handleSave} className="space-y-4 text-xs">
            {formError && (
              <div className="p-3 bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] rounded-lg">
                {formError}
              </div>
            )}

            {/* CUSTOMER FORM */}
            {entity === 'customers' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="cf-name" className="block font-medium text-[#334155] mb-1">
                    Full Name *
                  </label>
                  <input
                    id="cf-name"
                    type="text"
                    required
                    value={String(form.name || '')}
                    onChange={(e) => setField('name', e.target.value)}
                    className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="cf-phone" className="block font-medium text-[#334155] mb-1">
                    Phone (BD 11-digit) *
                  </label>
                  <input
                    id="cf-phone"
                    type="tel"
                    required
                    placeholder="01711000000"
                    value={String(form.phone || '')}
                    onChange={(e) => setField('phone', e.target.value)}
                    className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label htmlFor="cf-email" className="block font-medium text-[#334155] mb-1">
                    Email
                  </label>
                  <input
                    id="cf-email"
                    type="email"
                    value={String(form.email || '')}
                    onChange={(e) => setField('email', e.target.value)}
                    className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="cf-div" className="block font-medium text-[#334155] mb-1">
                    Division
                  </label>
                  <select
                    id="cf-div"
                    value={String(form.division || 'Dhaka Metro')}
                    onChange={(e) => setField('division', e.target.value)}
                    className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg bg-white"
                  >
                    {DIVISIONS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="cf-addr" className="block font-medium text-[#334155] mb-1">
                    Delivery Address
                  </label>
                  <input
                    id="cf-addr"
                    type="text"
                    value={String(form.address || '')}
                    onChange={(e) => setField('address', e.target.value)}
                    className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="cf-status" className="block font-medium text-[#334155] mb-1">
                    Account Status
                  </label>
                  <select
                    id="cf-status"
                    value={String(form.status || 'ACTIVE')}
                    onChange={(e) => setField('status', e.target.value)}
                    className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg bg-white"
                  >
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="VIP">VIP</option>
                    <option value="BLOCKED">BLOCKED</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="cf-notes" className="block font-medium text-[#334155] mb-1">
                    Internal Notes
                  </label>
                  <input
                    id="cf-notes"
                    type="text"
                    value={String(form.notes || '')}
                    onChange={(e) => setField('notes', e.target.value)}
                    className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg"
                  />
                </div>
              </div>
            )}

            {/* TAG FORM */}
            {entity === 'tags' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label htmlFor="tf-en" className="block font-medium text-[#334155] mb-1">
                    Tag Name (English) *
                  </label>
                  <input
                    id="tf-en"
                    type="text"
                    required
                    value={String(form.nameEn || '')}
                    onChange={(e) => setField('nameEn', e.target.value)}
                    className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="tf-bn" className="block font-medium text-[#334155] mb-1">
                    Tag Name (Bangla)
                  </label>
                  <input
                    id="tf-bn"
                    type="text"
                    value={String(form.nameBn || '')}
                    onChange={(e) => setField('nameBn', e.target.value)}
                    className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="tf-slug" className="block font-medium text-[#334155] mb-1">
                    URL Slug (auto-generated if blank)
                  </label>
                  <input
                    id="tf-slug"
                    type="text"
                    placeholder="e.g. winter-harvest"
                    value={String(form.slug || '')}
                    onChange={(e) => setField('slug', e.target.value)}
                    className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label htmlFor="tf-desc-en" className="block font-medium text-[#334155] mb-1">
                    Description (English)
                  </label>
                  <textarea
                    id="tf-desc-en"
                    rows={2}
                    value={String(form.descriptionEn || '')}
                    onChange={(e) => setField('descriptionEn', e.target.value)}
                    className="w-full p-2.5 border border-[#CBD5E1] rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="tf-desc-bn" className="block font-medium text-[#334155] mb-1">
                    Description (Bangla)
                  </label>
                  <textarea
                    id="tf-desc-bn"
                    rows={2}
                    value={String(form.descriptionBn || '')}
                    onChange={(e) => setField('descriptionBn', e.target.value)}
                    className="w-full p-2.5 border border-[#CBD5E1] rounded-lg"
                  />
                </div>
              </div>
            )}

            {/* TOPIC FORM */}
            {entity === 'topics' && (
              <div className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label htmlFor="tp-en" className="block font-medium text-[#334155] mb-1">
                      Topic Title (English) *
                    </label>
                    <input
                      id="tp-en"
                      type="text"
                      required
                      value={String(form.titleEn || '')}
                      onChange={(e) => setField('titleEn', e.target.value)}
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg"
                    />
                  </div>
                  <div>
                    <label htmlFor="tp-bn" className="block font-medium text-[#334155] mb-1">
                      Topic Title (Bangla)
                    </label>
                    <input
                      id="tp-bn"
                      type="text"
                      value={String(form.titleBn || '')}
                      onChange={(e) => setField('titleBn', e.target.value)}
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg"
                    />
                  </div>
                  <div>
                    <label htmlFor="tp-slug" className="block font-medium text-[#334155] mb-1">
                      URL Slug
                    </label>
                    <input
                      id="tp-slug"
                      type="text"
                      value={String(form.slug || '')}
                      onChange={(e) => setField('slug', e.target.value)}
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label htmlFor="tp-status" className="block font-medium text-[#334155] mb-1">
                      Status
                    </label>
                    <select
                      id="tp-status"
                      value={String(form.status || 'ACTIVE')}
                      onChange={(e) => setField('status', e.target.value)}
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg bg-white"
                    >
                      <option value="ACTIVE">ACTIVE</option>
                      <option value="DRAFT">DRAFT</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="tp-desc-en" className="block font-medium text-[#334155] mb-1">
                      Description (English)
                    </label>
                    <textarea
                      id="tp-desc-en"
                      rows={2}
                      value={String(form.descEn || '')}
                      onChange={(e) => setField('descEn', e.target.value)}
                      className="w-full p-2.5 border border-[#CBD5E1] rounded-lg"
                    />
                  </div>
                  <div>
                    <label htmlFor="tp-desc-bn" className="block font-medium text-[#334155] mb-1">
                      Description (Bangla)
                    </label>
                    <textarea
                      id="tp-desc-bn"
                      rows={2}
                      value={String(form.descBn || '')}
                      onChange={(e) => setField('descBn', e.target.value)}
                      className="w-full p-2.5 border border-[#CBD5E1] rounded-lg"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <MultiCheckboxBox
                    label="Categories"
                    items={uniqueCategories}
                    selected={(form.categorySlugs as string[]) || []}
                    onToggle={(id) => toggleArrayField('categorySlugs', id)}
                  />
                  <MultiCheckboxBox
                    label="Tags"
                    items={overview.tags.map((t) => ({ id: t.id, label: `#${t.nameEn}` }))}
                    selected={(form.tagIds as string[]) || []}
                    onToggle={(id) => toggleArrayField('tagIds', id)}
                  />
                  <MultiCheckboxBox
                    label="Products"
                    items={overview.products.slice(0, 30).map((p) => ({ id: p.id, label: p.titleEn }))}
                    selected={(form.productIds as string[]) || []}
                    onToggle={(id) => toggleArrayField('productIds', id)}
                  />
                </div>

                <label className="inline-flex items-center gap-2 font-medium text-[#0F172A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(form.featured)}
                    onChange={(e) => setField('featured', e.target.checked)}
                    className="accent-[#111827]"
                  />
                  <span>Featured on homepage Topics section</span>
                </label>
              </div>
            )}

            {/* EVENT FORM */}
            {entity === 'events' && (
              <div className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label htmlFor="ev-en" className="block font-medium text-[#334155] mb-1">
                      Event Title (English) *
                    </label>
                    <input
                      id="ev-en"
                      type="text"
                      required
                      value={String(form.titleEn || '')}
                      onChange={(e) => setField('titleEn', e.target.value)}
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg"
                    />
                  </div>
                  <div>
                    <label htmlFor="ev-bn" className="block font-medium text-[#334155] mb-1">
                      Event Title (Bangla)
                    </label>
                    <input
                      id="ev-bn"
                      type="text"
                      value={String(form.titleBn || '')}
                      onChange={(e) => setField('titleBn', e.target.value)}
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg"
                    />
                  </div>
                  <div>
                    <label htmlFor="ev-date-en" className="block font-medium text-[#334155] mb-1">
                      Schedule Label (EN)
                    </label>
                    <input
                      id="ev-date-en"
                      type="text"
                      value={String(form.dateLabelEn || '')}
                      onChange={(e) => setField('dateLabelEn', e.target.value)}
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg"
                    />
                  </div>
                  <div>
                    <label htmlFor="ev-offer" className="block font-medium text-[#334155] mb-1">
                      Linked Offer / Promo Code
                    </label>
                    <select
                      id="ev-offer"
                      value={String(form.offerId || '')}
                      onChange={(e) => setField('offerId', e.target.value)}
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg bg-white"
                    >
                      <option value="">No linked offer</option>
                      {overview.offers.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.code} — {o.titleEn}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="ev-img" className="block font-medium text-[#334155] mb-1">
                      Banner Image URL
                    </label>
                    <input
                      id="ev-img"
                      type="text"
                      placeholder="/src/assets/images/..."
                      value={String(form.image || '')}
                      onChange={(e) => setField('image', e.target.value)}
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg"
                    />
                  </div>
                  <div>
                    <label htmlFor="ev-status" className="block font-medium text-[#334155] mb-1">
                      Status
                    </label>
                    <select
                      id="ev-status"
                      value={String(form.status || 'ACTIVE')}
                      onChange={(e) => setField('status', e.target.value)}
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg bg-white"
                    >
                      <option value="ACTIVE">ACTIVE</option>
                      <option value="DRAFT">DRAFT</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="ev-starts" className="block font-medium text-[#334155] mb-1">
                      Countdown Start (Optional)
                    </label>
                    <input
                      id="ev-starts"
                      type="datetime-local"
                      value={String(form.startsAt || '')}
                      onChange={(e) => setField('startsAt', e.target.value)}
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg"
                    />
                  </div>
                  <div>
                    <label htmlFor="ev-ends" className="block font-medium text-[#334155] mb-1">
                      Flash Sale Ends At (Enables Live Countdown)
                    </label>
                    <input
                      id="ev-ends"
                      type="datetime-local"
                      value={String(form.endsAt || '')}
                      onChange={(e) => setField('endsAt', e.target.value)}
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="ev-desc-en" className="block font-medium text-[#334155] mb-1">
                      Event Description (EN)
                    </label>
                    <textarea
                      id="ev-desc-en"
                      rows={2}
                      value={String(form.descEn || '')}
                      onChange={(e) => setField('descEn', e.target.value)}
                      className="w-full p-2.5 border border-[#CBD5E1] rounded-lg"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <MultiCheckboxBox
                    label="Linked Categories"
                    items={uniqueCategories}
                    selected={(form.categorySlugs as string[]) || []}
                    onToggle={(id) => toggleArrayField('categorySlugs', id)}
                  />
                  <MultiCheckboxBox
                    label="Featured Event Products"
                    items={overview.products.slice(0, 30).map((p) => ({ id: p.id, label: p.titleEn }))}
                    selected={(form.productIds as string[]) || []}
                    onToggle={(id) => toggleArrayField('productIds', id)}
                  />
                </div>

                <label className="inline-flex items-center gap-2 font-medium text-[#0F172A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(form.featuredOnHero)}
                    onChange={(e) => setField('featuredOnHero', e.target.checked)}
                    className="accent-[#111827]"
                  />
                  <span>Show in Storefront Hero Carousel</span>
                </label>
              </div>
            )}

            {/* OFFER FORM */}
            {entity === 'offers' && (
              <div className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label htmlFor="of-code" className="block font-medium text-[#334155] mb-1">
                      Promo Code *
                    </label>
                    <input
                      id="of-code"
                      type="text"
                      required
                      placeholder="e.g. WINTER150"
                      value={String(form.code || '')}
                      onChange={(e) => setField('code', e.target.value.toUpperCase())}
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg font-mono-tabular uppercase"
                    />
                  </div>
                  <div>
                    <label htmlFor="of-title-en" className="block font-medium text-[#334155] mb-1">
                      Offer Title (English) *
                    </label>
                    <input
                      id="of-title-en"
                      type="text"
                      required
                      value={String(form.titleEn || '')}
                      onChange={(e) => setField('titleEn', e.target.value)}
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg"
                    />
                  </div>
                  <div>
                    <label htmlFor="of-type" className="block font-medium text-[#334155] mb-1">
                      Discount Type
                    </label>
                    <select
                      id="of-type"
                      value={String(form.discountType || 'FIXED')}
                      onChange={(e) => setField('discountType', e.target.value)}
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg bg-white"
                    >
                      <option value="FIXED">Fixed Amount (BDT)</option>
                      <option value="PERCENT">Percentage (%)</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="of-val" className="block font-medium text-[#334155] mb-1">
                      Discount Value *
                    </label>
                    <input
                      id="of-val"
                      type="number"
                      min={1}
                      required
                      value={String(form.discountValue || '')}
                      onChange={(e) => setField('discountValue', e.target.value)}
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label htmlFor="of-min" className="block font-medium text-[#334155] mb-1">
                      Minimum Order (BDT)
                    </label>
                    <input
                      id="of-min"
                      type="number"
                      min={0}
                      value={String(form.minOrderBdt || '0')}
                      onChange={(e) => setField('minOrderBdt', e.target.value)}
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label htmlFor="of-cap" className="block font-medium text-[#334155] mb-1">
                      Max Discount Cap (BDT, optional)
                    </label>
                    <input
                      id="of-cap"
                      type="number"
                      min={1}
                      value={String(form.maxDiscountBdt || '')}
                      onChange={(e) => setField('maxDiscountBdt', e.target.value)}
                      placeholder="No cap"
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label htmlFor="of-scope" className="block font-medium text-[#334155] mb-1">
                      Applies To Product System
                    </label>
                    <select
                      id="of-scope"
                      value={String(form.appliesToProductType || 'all')}
                      onChange={(e) => setField('appliesToProductType', e.target.value)}
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg bg-white"
                    >
                      <option value="all">All Systems</option>
                      <option value="book">Books & E-Books Only</option>
                      <option value="digital">Digital Products Only</option>
                      <option value="physical">Physical Goods Only</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="of-event" className="block font-medium text-[#334155] mb-1">
                      Linked Event (optional)
                    </label>
                    <select
                      id="of-event"
                      value={String(form.eventId || '')}
                      onChange={(e) => setField('eventId', e.target.value)}
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg bg-white"
                    >
                      <option value="">None</option>
                      {overview.events.map((ev) => (
                        <option key={ev.id} value={ev.id}>
                          {ev.titleEn}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="of-limit" className="block font-medium text-[#334155] mb-1">
                      Usage Limit (blank = unlimited)
                    </label>
                    <input
                      id="of-limit"
                      type="number"
                      min={1}
                      value={String(form.usageLimit || '')}
                      onChange={(e) => setField('usageLimit', e.target.value)}
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label htmlFor="of-title-bn" className="block font-medium text-[#334155] mb-1">
                      Offer Title (Bangla)
                    </label>
                    <input
                      id="of-title-bn"
                      type="text"
                      value={String(form.titleBn || '')}
                      onChange={(e) => setField('titleBn', e.target.value)}
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="of-desc-en" className="block font-medium text-[#334155] mb-1">
                      Description (EN)
                    </label>
                    <input
                      id="of-desc-en"
                      type="text"
                      value={String(form.descriptionEn || '')}
                      onChange={(e) => setField('descriptionEn', e.target.value)}
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg"
                    />
                  </div>
                </div>

                <label className="inline-flex items-center gap-2 font-medium text-[#0F172A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(form.active)}
                    onChange={(e) => setField('active', e.target.checked)}
                    className="accent-[#111827]"
                  />
                  <span>Active (redeemable in checkout immediately)</span>
                </label>
              </div>
            )}

            {/* POST FORM */}
            {entity === 'posts' && (
              <div className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label htmlFor="ps-en" className="block font-medium text-[#334155] mb-1">
                      Post Title (English) *
                    </label>
                    <input
                      id="ps-en"
                      type="text"
                      required
                      value={String(form.titleEn || '')}
                      onChange={(e) => setField('titleEn', e.target.value)}
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg"
                    />
                  </div>
                  <div>
                    <label htmlFor="ps-bn" className="block font-medium text-[#334155] mb-1">
                      Post Title (Bangla)
                    </label>
                    <input
                      id="ps-bn"
                      type="text"
                      value={String(form.titleBn || '')}
                      onChange={(e) => setField('titleBn', e.target.value)}
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg"
                    />
                  </div>
                  <div>
                    <label htmlFor="ps-author" className="block font-medium text-[#334155] mb-1">
                      Author Name
                    </label>
                    <input
                      id="ps-author"
                      type="text"
                      value={String(form.authorName || '')}
                      onChange={(e) => setField('authorName', e.target.value)}
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg"
                    />
                  </div>
                  <div>
                    <label htmlFor="ps-status" className="block font-medium text-[#334155] mb-1">
                      Status
                    </label>
                    <select
                      id="ps-status"
                      value={String(form.status || 'PUBLISHED')}
                      onChange={(e) => setField('status', e.target.value)}
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg bg-white"
                    >
                      <option value="PUBLISHED">PUBLISHED</option>
                      <option value="DRAFT">DRAFT</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="ps-cover" className="block font-medium text-[#334155] mb-1">
                      Cover Image URL (optional)
                    </label>
                    <input
                      id="ps-cover"
                      type="text"
                      value={String(form.coverImage || '')}
                      onChange={(e) => setField('coverImage', e.target.value)}
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="ps-excerpt-en" className="block font-medium text-[#334155] mb-1">
                      Summary Excerpt (EN)
                    </label>
                    <input
                      id="ps-excerpt-en"
                      type="text"
                      value={String(form.excerptEn || '')}
                      onChange={(e) => setField('excerptEn', e.target.value)}
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="ps-content-en" className="block font-medium text-[#334155] mb-1">
                      Article Body (EN — separate paragraphs with blank line)
                    </label>
                    <textarea
                      id="ps-content-en"
                      rows={4}
                      value={String(form.contentEn || '')}
                      onChange={(e) => setField('contentEn', e.target.value)}
                      className="w-full p-2.5 border border-[#CBD5E1] rounded-lg"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="ps-content-bn" className="block font-medium text-[#334155] mb-1">
                      Article Body (Bangla, optional)
                    </label>
                    <textarea
                      id="ps-content-bn"
                      rows={3}
                      value={String(form.contentBn || '')}
                      onChange={(e) => setField('contentBn', e.target.value)}
                      className="w-full p-2.5 border border-[#CBD5E1] rounded-lg"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <MultiCheckboxBox
                    label="Tags"
                    items={overview.tags.map((t) => ({ id: t.id, label: `#${t.nameEn}` }))}
                    selected={(form.tagIds as string[]) || []}
                    onToggle={(id) => toggleArrayField('tagIds', id)}
                  />
                  <MultiCheckboxBox
                    label="Topics"
                    items={overview.topics.map((t) => ({ id: t.id, label: t.titleEn }))}
                    selected={(form.topicIds as string[]) || []}
                    onToggle={(id) => toggleArrayField('topicIds', id)}
                  />
                  <MultiCheckboxBox
                    label="Related Products"
                    items={overview.products.slice(0, 30).map((p) => ({ id: p.id, label: p.titleEn }))}
                    selected={(form.relatedProductIds as string[]) || []}
                    onToggle={(id) => toggleArrayField('relatedProductIds', id)}
                  />
                </div>
              </div>
            )}

            {/* PAGE FORM */}
            {entity === 'pages' && (
              <div className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label htmlFor="pg-en" className="block font-medium text-[#334155] mb-1">
                      Page Title (English) *
                    </label>
                    <input
                      id="pg-en"
                      type="text"
                      required
                      value={String(form.titleEn || '')}
                      onChange={(e) => setField('titleEn', e.target.value)}
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg"
                    />
                  </div>
                  <div>
                    <label htmlFor="pg-bn" className="block font-medium text-[#334155] mb-1">
                      Page Title (Bangla)
                    </label>
                    <input
                      id="pg-bn"
                      type="text"
                      value={String(form.titleBn || '')}
                      onChange={(e) => setField('titleBn', e.target.value)}
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg"
                    />
                  </div>
                  <div>
                    <label htmlFor="pg-slug" className="block font-medium text-[#334155] mb-1">
                      URL Slug
                    </label>
                    <input
                      id="pg-slug"
                      type="text"
                      placeholder="e.g. shipping-policy"
                      value={String(form.slug || '')}
                      onChange={(e) => setField('slug', e.target.value)}
                      className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg font-mono-tabular"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label htmlFor="pg-tpl" className="block font-medium text-[#334155] mb-1">
                        Template
                      </label>
                      <select
                        id="pg-tpl"
                        value={String(form.template || 'STANDARD')}
                        onChange={(e) => setField('template', e.target.value)}
                        className="w-full h-9 px-2.5 border border-[#CBD5E1] rounded-lg bg-white"
                      >
                        <option value="STANDARD">STANDARD</option>
                        <option value="POLICY">POLICY</option>
                        <option value="LANDING">LANDING</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="pg-st" className="block font-medium text-[#334155] mb-1">
                        Status
                      </label>
                      <select
                        id="pg-st"
                        value={String(form.status || 'PUBLISHED')}
                        onChange={(e) => setField('status', e.target.value)}
                        className="w-full h-9 px-2.5 border border-[#CBD5E1] rounded-lg bg-white"
                      >
                        <option value="PUBLISHED">PUBLISHED</option>
                        <option value="DRAFT">DRAFT</option>
                      </select>
                    </div>
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="pg-content-en" className="block font-medium text-[#334155] mb-1">
                      Page Content (EN)
                    </label>
                    <textarea
                      id="pg-content-en"
                      rows={4}
                      value={String(form.contentEn || '')}
                      onChange={(e) => setField('contentEn', e.target.value)}
                      className="w-full p-2.5 border border-[#CBD5E1] rounded-lg"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="pg-content-bn" className="block font-medium text-[#334155] mb-1">
                      Page Content (Bangla, optional)
                    </label>
                    <textarea
                      id="pg-content-bn"
                      rows={3}
                      value={String(form.contentBn || '')}
                      onChange={(e) => setField('contentBn', e.target.value)}
                      className="w-full p-2.5 border border-[#CBD5E1] rounded-lg"
                    />
                  </div>
                </div>

                <label className="inline-flex items-center gap-2 font-medium text-[#0F172A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(form.showInFooter)}
                    onChange={(e) => setField('showInFooter', e.target.checked)}
                    className="accent-[#111827]"
                  />
                  <span>Display link in storefront Footer</span>
                </label>
              </div>
            )}

            <div className="pt-3 border-t border-[#E6EAF2] flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => setModalOpen(false)}
                className="h-9 px-4 rounded-lg border border-[#E6EAF2] bg-white hover:bg-[#F8FAFC] text-[#334155] font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="h-9 px-5 rounded-lg bg-[#111827] hover:bg-[#1F2937] text-white font-medium cursor-pointer disabled:opacity-50"
              >
                {busy ? 'Saving...' : editingId ? 'Save Changes' : 'Create'}
              </button>
            </div>
          </form>
        </ModalFrame>
      )}

      {/* CUSTOMER PASSWORD MODAL */}
      {passwordTarget && (
        <ModalFrame
          title={`Set Customer Password — ${passwordTarget.name}`}
          subtitle={`Customer ID (Mobile): ${passwordTarget.customerCode || passwordTarget.phone}`}
          onClose={() => {
            if (!busy) setPasswordTarget(null);
          }}
        >
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setPasswordError(null);
              if (passwordInput.trim().length < 8) {
                setPasswordError('Password must be at least 8 characters long.');
                return;
              }
              setBusy(true);
              try {
                await api.setAdminCustomerPassword(passwordTarget.id, passwordInput.trim());
                const label = passwordTarget.customerCode || passwordTarget.phone;
                setPasswordTarget(null);
                setPasswordInput('');
                await onChanged(`Dashboard password updated for Customer ID ${label}.`);
              } catch (err) {
                setPasswordError(err instanceof Error ? err.message : 'Unable to set password');
              } finally {
                setBusy(false);
              }
            }}
            className="space-y-4 text-xs"
          >
            {passwordError && (
              <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C]">
                {passwordError}
              </div>
            )}
            <div>
              <label htmlFor="cust-set-pass" className="block font-medium text-[#334155] mb-1">
                New Customer Dashboard Password (min 8 characters) *
              </label>
              <input
                id="cust-set-pass"
                type="password"
                required
                minLength={8}
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="Enter a strong password..."
                className="w-full h-9 px-3 border border-[#CBD5E1] rounded-lg"
              />
              <p className="text-[11px] text-[#64748B] mt-1">
                The customer will log in at <span className="font-mono-tabular">/account</span> using
                their mobile number <span className="font-mono-tabular font-semibold">{passwordTarget.customerCode || passwordTarget.phone}</span> and this password.
              </p>
            </div>
            <div className="pt-3 border-t border-[#E6EAF2] flex justify-end gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setPasswordTarget(null)}
                className="h-9 px-4 rounded-lg border border-[#E6EAF2] text-[#334155] font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="h-9 px-5 rounded-lg bg-[#111827] hover:bg-[#1F2937] text-white font-medium cursor-pointer disabled:opacity-50"
              >
                {busy ? 'Saving...' : 'Save Password'}
              </button>
            </div>
          </form>
        </ModalFrame>
      )}

      {/* DELETE CONFIRM DIALOG */}
      {deleteTarget && (
        <DeleteConfirmDialog
          title={`Delete ${deleteTarget.label}?`}
          message="This record will be permanently removed and any relational links referencing it across the catalog and CMS will be cleanly unlinked."
          busy={busy}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => void handleConfirmDelete()}
        />
      )}
    </div>
  );
}
