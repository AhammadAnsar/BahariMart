import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  ExternalLink,
  Layers,
  Percent,
  Play,
  Plus,
  RefreshCw,
  Rss,
  ShieldAlert,
  Store,
  Trash2,
} from 'lucide-react';
import type { AdminOverviewPayload } from '../../types/commerce';
import type { AttributeDataType, ProductReadinessReport } from '../../shared/pimEngine';
import type { CartPromotionsSummary } from '../../shared/merchandisingEngine';
import type { FeedValidationReport } from '../../shared/merchantFeeds';
import { api } from '../../lib/api';

type PimSubTab =
  | 'attributes'
  | 'readiness'
  | 'offers'
  | 'promotions'
  | 'bundles'
  | 'feeds';

type PimOverviewData = Awaited<ReturnType<typeof api.getAdminPimOverview>>;

interface AdminPimHubProps {
  overview: AdminOverviewPayload;
  onRefresh: () => Promise<void> | void;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

export function AdminPimHub({ overview, onRefresh, onNotice, onError }: AdminPimHubProps) {
  const [subTab, setSubTab] = useState<PimSubTab>('attributes');
  const [pimData, setPimData] = useState<PimOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  // Attributes & Category Matrix form state
  const [groupNameEn, setGroupNameEn] = useState('');
  const [groupNameBn, setGroupNameBn] = useState('');
  const [attrNameEn, setAttrNameEn] = useState('');
  const [attrNameBn, setAttrNameBn] = useState('');
  const [attrCode, setAttrCode] = useState('');
  const [attrType, setAttrType] = useState<AttributeDataType>('SELECT');
  const [attrUnit, setAttrUnit] = useState('');
  const [attrGroupId, setAttrGroupId] = useState('');
  const [attrFilterable, setAttrFilterable] = useState(true);
  const [attrComparable, setAttrComparable] = useState(true);
  const [attrVariation, setAttrVariation] = useState(false);

  const [valAttrId, setValAttrId] = useState('');
  const [valLabelEn, setValLabelEn] = useState('');
  const [valLabelBn, setValLabelBn] = useState('');
  const [valAliases, setValAliases] = useState('');
  const [valColorHex, setValColorHex] = useState('');

  const [mapCatId, setMapCatId] = useState(overview.categories?.[0]?.id || '');
  const [mapAttrId, setMapAttrId] = useState('');
  const [mapRequired, setMapRequired] = useState(false);

  // Product Readiness & Specs state
  const [selectedProductId, setSelectedProductId] = useState(overview.products?.[0]?.id || '');
  const [readiness, setReadiness] = useState<ProductReadinessReport | null>(null);
  const [productAttrValues, setProductAttrValues] = useState<
    Array<{ attributeId: string; variantId: string | null; rawValue: string }>
  >([]);
  const [newSpecAttrId, setNewSpecAttrId] = useState('');
  const [newSpecValue, setNewSpecValue] = useState('');

  // Seller Offers state
  const [offerProductId, setOfferProductId] = useState(overview.products?.[0]?.id || '');
  const [offerSellerId, setOfferSellerId] = useState(overview.sellers?.[0]?.id || '');
  const [offerPriceBdt, setOfferPriceBdt] = useState('500');
  const [offerStock, setOfferStock] = useState('25');
  const [offerWarrantyEn, setOfferWarrantyEn] = useState('7-day official replacement');
  const [offerHandlingDays, setOfferHandlingDays] = useState('1');

  // Promotions & Simulator state
  const [promoNameEn, setPromoNameEn] = useState('');
  const [promoCode, setPromoCode] = useState('');
  const [promoType, setPromoType] = useState<
    'PERCENT_OFF' | 'FIXED_AMOUNT_OFF' | 'FREE_SHIPPING'
  >('PERCENT_OFF');
  const [promoValue, setPromoValue] = useState('10');
  const [promoMinSpend, setPromoMinSpend] = useState('500');
  const [promoMaxDisc, setPromoMaxDisc] = useState('300');
  const [promoUsageLimit, setPromoUsageLimit] = useState('100');
  const [promoPerCustomer, setPromoPerCustomer] = useState('2');
  const [simProductId, setSimProductId] = useState(overview.products?.[0]?.id || '');
  const [simQty, setSimQty] = useState('2');
  const [simCode, setSimCode] = useState('');
  const [simDivision, setSimDivision] = useState('Dhaka Metro');
  const [simPayment, setSimPayment] = useState('COD');
  const [simResult, setSimResult] = useState<CartPromotionsSummary | null>(null);

  // Bundles & Collections state
  const [bundleHostProductId, setBundleHostProductId] = useState(overview.products?.[0]?.id || '');
  const [bundleNameEn, setBundleNameEn] = useState('');
  const [bundleComp1Id, setBundleComp1Id] = useState(overview.products?.[1]?.id || overview.products?.[0]?.id || '');
  const [bundleComp2Id, setBundleComp2Id] = useState(overview.products?.[2]?.id || overview.products?.[0]?.id || '');
  const [bundlePriceBdt, setBundlePriceBdt] = useState('950');

  const [collNameEn, setCollNameEn] = useState('');
  const [collNameBn, setCollNameBn] = useState('');
  const [collType, setCollType] = useState<'DYNAMIC' | 'MANUAL'>('DYNAMIC');
  const [collCategorySlug, setCollCategorySlug] = useState('');
  const [collInStockOnly, setCollInStockOnly] = useState(true);

  // Feeds, SEO & AI API state
  const [feedReport, setFeedReport] = useState<FeedValidationReport | null>(null);
  const [manifestJson, setManifestJson] = useState<Record<string, unknown> | null>(null);
  const [redirSource, setRedirSource] = useState('');
  const [redirTarget, setRedirTarget] = useState('');

  const loadPim = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getAdminPimOverview();
      setPimData(data);
      if (!valAttrId && data.attributeDefinitions[0]) {
        setValAttrId(data.attributeDefinitions[0].id);
      }
      if (!mapAttrId && data.attributeDefinitions[0]) {
        setMapAttrId(data.attributeDefinitions[0].id);
      }
      if (!newSpecAttrId && data.attributeDefinitions[0]) {
        setNewSpecAttrId(data.attributeDefinitions[0].id);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to load PIM overview');
    } finally {
      setLoading(false);
    }
  }, [mapAttrId, newSpecAttrId, onError, valAttrId]);

  useEffect(() => {
    void loadPim();
  }, [loadPim]);

  const loadProductReadiness = useCallback(
    async (pid: string) => {
      if (!pid) return;
      try {
        const res = await api.getPimProductReadiness(pid);
        setReadiness(res.readiness);
        setProductAttrValues(
          res.attributeValues.map((v) => ({
            attributeId: v.attributeId,
            variantId: v.variantId,
            rawValue: v.rawValue,
          }))
        );
      } catch (err) {
        onError(err instanceof Error ? err.message : 'Unable to evaluate readiness');
      }
    },
    [onError]
  );

  useEffect(() => {
    if (subTab === 'readiness' && selectedProductId) {
      void loadProductReadiness(selectedProductId);
    }
  }, [subTab, selectedProductId, loadProductReadiness]);

  const subTabs: Array<{ id: PimSubTab; label: string; icon: typeof Layers }> = [
    { id: 'attributes', label: 'Attributes & Categories', icon: Layers },
    { id: 'readiness', label: 'Product PIM & Readiness', icon: CheckCircle2 },
    { id: 'offers', label: 'Multi-Vendor Offers', icon: Store },
    { id: 'promotions', label: 'Promotions & Simulator', icon: Percent },
    { id: 'bundles', label: 'Bundles & Collections', icon: Boxes },
    { id: 'feeds', label: 'Feeds, SEO & AI API', icon: Rss },
  ];

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupNameEn.trim()) return;
    setBusy(true);
    try {
      await api.upsertPimAttributeGroup({
        nameEn: groupNameEn.trim(),
        nameBn: groupNameBn.trim() || groupNameEn.trim(),
      });
      setGroupNameEn('');
      setGroupNameBn('');
      onNotice('Attribute group saved.');
      await loadPim();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save attribute group');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateAttribute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!attrNameEn.trim()) return;
    setBusy(true);
    try {
      await api.upsertPimAttributeDefinition({
        nameEn: attrNameEn.trim(),
        nameBn: attrNameBn.trim() || attrNameEn.trim(),
        code: attrCode.trim() || undefined,
        groupId: attrGroupId || null,
        dataType: attrType,
        unit: attrUnit.trim() || null,
        isFilterable: attrFilterable,
        isComparable: attrComparable,
        isVariation: attrVariation,
        showInSpecTable: true,
        includeInSchema: true,
        includeInFeeds: true,
      });
      setAttrNameEn('');
      setAttrNameBn('');
      setAttrCode('');
      setAttrUnit('');
      onNotice('Canonical attribute definition saved.');
      await loadPim();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save attribute');
    } finally {
      setBusy(false);
    }
  };

  const handleAddAttributeValue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valAttrId || !valLabelEn.trim()) return;
    setBusy(true);
    try {
      await api.upsertPimAttributeValue(valAttrId, {
        labelEn: valLabelEn.trim(),
        labelBn: valLabelBn.trim() || valLabelEn.trim(),
        aliases: valAliases
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        colorHex: valColorHex.trim() || null,
      });
      setValLabelEn('');
      setValLabelBn('');
      setValAliases('');
      setValColorHex('');
      onNotice('Canonical attribute value saved.');
      await loadPim();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save attribute value');
    } finally {
      setBusy(false);
    }
  };

  const handleBindCategoryAttribute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mapCatId || !mapAttrId) return;
    setBusy(true);
    try {
      await api.upsertPimCategoryAttribute(mapCatId, {
        attributeId: mapAttrId,
        isRequired: mapRequired,
        isFilterable: true,
        isComparable: true,
        isSpec: true,
        inheritToChildren: true,
      });
      onNotice('Category attribute template updated.');
      await loadPim();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to bind category attribute');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProductSpec = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProductId || !newSpecAttrId || !newSpecValue.trim()) return;
    setBusy(true);
    try {
      const next = [
        ...productAttrValues.filter(
          (v) => !(v.attributeId === newSpecAttrId && v.variantId === null)
        ),
        { attributeId: newSpecAttrId, variantId: null, rawValue: newSpecValue.trim() },
      ];
      await api.setPimProductAttributes(selectedProductId, next);
      setNewSpecValue('');
      onNotice('Product specification normalized and saved.');
      await loadProductReadiness(selectedProductId);
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save product attribute');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateSellerOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!offerProductId || !offerSellerId) return;
    const prod = overview.products.find((p) => p.id === offerProductId);
    setBusy(true);
    try {
      await api.upsertPimSellerOffer({
        productId: offerProductId,
        variantId: prod?.variants[0]?.id ?? null,
        sellerId: offerSellerId,
        priceBdt: Number(offerPriceBdt) || 500,
        stock: Number(offerStock) || 10,
        warrantyText: offerWarrantyEn.trim() || '',
        handlingDays: Number(offerHandlingDays) || 1,
        status: 'ACTIVE',
      });
      onNotice('Multi-vendor seller offer saved.');
      await loadPim();
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save seller offer');
    } finally {
      setBusy(false);
    }
  };

  const handleCreatePromotion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promoNameEn.trim()) return;
    setBusy(true);
    try {
      await api.upsertPimPromotionRule({
        nameEn: promoNameEn.trim(),
        nameBn: promoNameEn.trim(),
        code: promoCode.trim() ? promoCode.trim().toUpperCase() : null,
        promotionType: promoType,
        discountValue: Number(promoValue) || 10,
        minSpendBdt: Number(promoMinSpend) || 0,
        maxDiscountBdt: Number(promoMaxDisc) || null,
        usageLimit: Number(promoUsageLimit) || null,
        perCustomerLimit: Number(promoPerCustomer) || null,
        stackingPolicy: 'STACKABLE',
        status: 'ACTIVE',
        publicVisible: true,
      });
      setPromoNameEn('');
      setPromoCode('');
      onNotice('Promotion rule created.');
      await loadPim();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to create promotion');
    } finally {
      setBusy(false);
    }
  };

  const handleRunSimulator = async (e: React.FormEvent) => {
    e.preventDefault();
    const prod = overview.products.find((p) => p.id === simProductId);
    if (!prod || !prod.variants[0]) return;
    setBusy(true);
    try {
      const result = await api.simulatePimPromotions({
        items: [
          {
            productId: prod.id,
            variantId: prod.variants[0].id,
            quantity: Math.max(1, Number(simQty) || 1),
          },
        ],
        division: simDivision,
        paymentMethod: simPayment,
        couponCode: simCode.trim() || null,
      });
      setSimResult(result);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Simulation failed');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateBundle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bundleHostProductId || !bundleNameEn.trim()) return;
    setBusy(true);
    try {
      const comps = [bundleComp1Id, bundleComp2Id]
        .filter((id) => id && id !== bundleHostProductId)
        .filter((id, idx, arr) => arr.indexOf(id) === idx)
        .map((id) => {
          const p = overview.products.find((x) => x.id === id);
          return {
            componentProductId: id,
            defaultVariantId: p?.variants[0]?.id ?? null,
            defaultQty: 1,
          };
        });
      await api.upsertPimBundle({
        bundleProductId: bundleHostProductId,
        titleEn: bundleNameEn.trim(),
        titleBn: bundleNameEn.trim(),
        bundleType: 'FIXED',
        pricingMethod: 'FIXED',
        fixedPriceBdt: Number(bundlePriceBdt) || 950,
        status: 'ACTIVE',
        components: comps,
      });
      setBundleNameEn('');
      onNotice('Component-backed product bundle saved.');
      await loadPim();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save bundle');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!collNameEn.trim()) return;
    setBusy(true);
    try {
      const rules: Array<{ field: string; values: Array<string | number | boolean> }> = [];
      if (collType === 'DYNAMIC') {
        if (collInStockOnly) {
          rules.push({ field: 'IN_STOCK', values: [true] });
        }
        if (collCategorySlug) {
          rules.push({ field: 'CATEGORY_SLUG', values: [collCategorySlug] });
        }
      }
      await api.upsertPimCollection({
        nameEn: collNameEn.trim(),
        nameBn: collNameBn.trim() || collNameEn.trim(),
        mode: collType,
        rules,
        status: 'ACTIVE',
        seoIndexable: true,
      });
      setCollNameEn('');
      setCollNameBn('');
      onNotice('Collection saved.');
      await loadPim();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save collection');
    } finally {
      setBusy(false);
    }
  };

  const handleValidateFeed = async (
    channel: 'GOOGLE_MERCHANT' | 'OPENAI_SHOPPING' | 'META_COMMERCE'
  ) => {
    setBusy(true);
    try {
      const report = await api.validatePimFeed(channel);
      setFeedReport(report);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Feed validation failed');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateRedirect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!redirSource.trim() || !redirTarget.trim()) return;
    setBusy(true);
    try {
      await api.upsertPimRedirect({
        entityType: 'PRODUCT',
        sourcePath: redirSource.trim(),
        targetPath: redirTarget.trim(),
        statusCode: 301,
      });
      setRedirSource('');
      setRedirTarget('');
      onNotice('301 redirect rule saved.');
      await loadPim();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save redirect');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-[#E5E4DF] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#14532D]">
            Unified Catalog & Merchandising
          </p>
          <h1 className="text-xl font-bold text-[#18181B] mt-0.5">
            PIM, Offers, Promotions, Bundles, Feeds & AI Readiness
          </h1>
          <p className="text-xs text-[#52525B] mt-1">
            Single relational source of truth driving storefront specs, faceted filters, comparison,
            checkout promotions, Schema.org JSON-LD, merchant feeds, and agentic quotes.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadPim()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg border border-[#E5E4DF] bg-white hover:bg-[#FAFAF8] text-xs font-semibold text-[#18181B] cursor-pointer self-start sm:self-center"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh PIM</span>
        </button>
      </div>

      {/* Sub-tab Strip */}
      <div
        role="tablist"
        aria-label="PIM and Merchandising sections"
        className="flex flex-wrap gap-1.5 bg-white border border-[#E5E4DF] rounded-xl p-1.5"
      >
        {subTabs.map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSubTab(t.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                active
                  ? 'bg-[#14532D] text-white'
                  : 'text-[#52525B] hover:bg-[#F3F2EE] hover:text-[#18181B]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: ATTRIBUTES & CATEGORY MATRIX */}
      {subTab === 'attributes' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <form
            onSubmit={handleCreateGroup}
            className="bg-white border border-[#E5E4DF] rounded-xl p-5 space-y-3"
          >
            <h2 className="text-sm font-bold text-[#18181B]">1. Attribute Groups</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                value={groupNameEn}
                onChange={(e) => setGroupNameEn(e.target.value)}
                placeholder="Group Name (EN) e.g. Hardware"
                className="h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs"
                required
              />
              <input
                type="text"
                value={groupNameBn}
                onChange={(e) => setGroupNameBn(e.target.value)}
                placeholder="Group Name (BN) e.g. হার্ডওয়্যার"
                className="h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="h-9 px-4 rounded-lg bg-[#14532D] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Save Attribute Group</span>
            </button>
            <div className="pt-2 border-t border-[#E5E4DF] text-xs text-[#52525B] flex flex-wrap gap-1.5">
              {(pimData?.attributeGroups || []).map((g) => (
                <span
                  key={g.id}
                  className="px-2.5 py-1 rounded-md bg-[#FAFAF8] border border-[#E5E4DF] text-[#18181B]"
                >
                  {g.nameEn} ({g.nameBn})
                </span>
              ))}
              {pimData && pimData.attributeGroups.length === 0 && (
                <span>No attribute groups yet.</span>
              )}
            </div>
          </form>

          <form
            onSubmit={handleCreateAttribute}
            className="bg-white border border-[#E5E4DF] rounded-xl p-5 space-y-3"
          >
            <h2 className="text-sm font-bold text-[#18181B]">2. Global Attribute Definition</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                value={attrNameEn}
                onChange={(e) => setAttrNameEn(e.target.value)}
                placeholder="Name (EN) e.g. Color, RAM, Weight"
                className="h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs"
                required
              />
              <input
                type="text"
                value={attrNameBn}
                onChange={(e) => setAttrNameBn(e.target.value)}
                placeholder="Name (BN) e.g. রঙ, র‍্যাম"
                className="h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs"
              />
              <input
                type="text"
                value={attrCode}
                onChange={(e) => setAttrCode(e.target.value)}
                placeholder="Code e.g. color, ram_gb"
                className="h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs"
              />
              <select
                value={attrType}
                onChange={(e) => setAttrType(e.target.value as AttributeDataType)}
                className="h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs bg-white"
              >
                <option value="SELECT">SELECT</option>
                <option value="MULTISELECT">MULTISELECT</option>
                <option value="COLOR">COLOR</option>
                <option value="SIZE">SIZE</option>
                <option value="MEASUREMENT">MEASUREMENT</option>
                <option value="NUMBER">NUMBER</option>
                <option value="DECIMAL">DECIMAL</option>
                <option value="BOOLEAN">BOOLEAN</option>
                <option value="TEXT">TEXT</option>
              </select>
              <input
                type="text"
                value={attrUnit}
                onChange={(e) => setAttrUnit(e.target.value)}
                placeholder="Unit e.g. GB, g, kg, ml"
                className="h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs"
              />
              <select
                value={attrGroupId}
                onChange={(e) => setAttrGroupId(e.target.value)}
                className="h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs bg-white"
              >
                <option value="">No Group</option>
                {(pimData?.attributeGroups || []).map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.nameEn}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap gap-4 text-xs text-[#18181B]">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={attrFilterable}
                  onChange={(e) => setAttrFilterable(e.target.checked)}
                />
                <span>Filterable</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={attrComparable}
                  onChange={(e) => setAttrComparable(e.target.checked)}
                />
                <span>Comparable</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={attrVariation}
                  onChange={(e) => setAttrVariation(e.target.checked)}
                />
                <span>Variation Axis</span>
              </label>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="h-9 px-4 rounded-lg bg-[#14532D] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Save Attribute Definition</span>
            </button>
          </form>

          <form
            onSubmit={handleAddAttributeValue}
            className="bg-white border border-[#E5E4DF] rounded-xl p-5 space-y-3"
          >
            <h2 className="text-sm font-bold text-[#18181B]">
              3. Canonical Values & Bilingual Aliases
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <select
                value={valAttrId}
                onChange={(e) => setValAttrId(e.target.value)}
                className="h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs bg-white sm:col-span-2"
              >
                <option value="">Select Attribute...</option>
                {(pimData?.attributeDefinitions || []).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.nameEn} ({a.code} · {a.dataType})
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={valLabelEn}
                onChange={(e) => setValLabelEn(e.target.value)}
                placeholder="Label (EN) e.g. Black"
                className="h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs"
                required
              />
              <input
                type="text"
                value={valLabelBn}
                onChange={(e) => setValLabelBn(e.target.value)}
                placeholder="Label (BN) e.g. কালো"
                className="h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs"
              />
              <input
                type="text"
                value={valAliases}
                onChange={(e) => setValAliases(e.target.value)}
                placeholder="Aliases (comma separated) e.g. blk, jet black"
                className="h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs"
              />
              <input
                type="text"
                value={valColorHex}
                onChange={(e) => setValColorHex(e.target.value)}
                placeholder="Color Hex (optional) e.g. #18181B"
                className="h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={busy || !valAttrId}
              className="h-9 px-4 rounded-lg bg-[#14532D] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Save Canonical Value</span>
            </button>
          </form>

          <form
            onSubmit={handleBindCategoryAttribute}
            className="bg-white border border-[#E5E4DF] rounded-xl p-5 space-y-3"
          >
            <h2 className="text-sm font-bold text-[#18181B]">
              4. Category Attribute Inheritance Matrix
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <select
                value={mapCatId}
                onChange={(e) => setMapCatId(e.target.value)}
                className="h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs bg-white"
              >
                {(overview.categories || []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nameEn} ({c.slug})
                  </option>
                ))}
              </select>
              <select
                value={mapAttrId}
                onChange={(e) => setMapAttrId(e.target.value)}
                className="h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs bg-white"
              >
                <option value="">Select Attribute...</option>
                {(pimData?.attributeDefinitions || []).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.nameEn} ({a.code})
                  </option>
                ))}
              </select>
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-[#18181B] cursor-pointer">
              <input
                type="checkbox"
                checked={mapRequired}
                onChange={(e) => setMapRequired(e.target.checked)}
              />
              <span>Required to publish products in this category (inherited by children)</span>
            </label>
            <div>
              <button
                type="submit"
                disabled={busy || !mapCatId || !mapAttrId}
                className="h-9 px-4 rounded-lg bg-[#14532D] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Bind Attribute to Category</span>
              </button>
            </div>
            <div className="pt-2 border-t border-[#E5E4DF] space-y-1 max-h-40 overflow-y-auto text-xs">
              {(pimData?.attributeDefinitions || []).map((a) => (
                <div
                  key={a.id}
                  className="flex items-center justify-between gap-2 py-1 border-b border-[#F3F2EE]"
                >
                  <span className="font-medium text-[#18181B]">
                    {a.nameEn}{' '}
                    <span className="text-[#71717A] font-mono">
                      [{a.code} · {a.dataType}
                      {a.unit ? ` · ${a.unit}` : ''}]
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await api.deletePimAttributeDefinition(a.id);
                        onNotice(`Deleted attribute ${a.nameEn}`);
                        await loadPim();
                      } catch (err) {
                        onError(err instanceof Error ? err.message : 'Delete blocked');
                      }
                    }}
                    className="text-[#DC2626] hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Delete</span>
                  </button>
                </div>
              ))}
            </div>
          </form>
        </div>
      )}

      {/* TAB 2: PRODUCT PIM & CATALOG READINESS CHECKER */}
      {subTab === 'readiness' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 bg-white border border-[#E5E4DF] rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-bold text-[#18181B]">Select Product for PIM Inspection</h2>
            <select
              value={selectedProductId}
              onChange={(e) => setSelectedProductId(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs bg-white"
            >
              {(overview.products || []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.titleEn} ({p.categorySlug})
                </option>
              ))}
            </select>

            <form
              onSubmit={handleSaveProductSpec}
              className="pt-3 border-t border-[#E5E4DF] space-y-2.5"
            >
              <p className="text-xs font-semibold text-[#18181B]">
                Assign Normalized Specification Attribute
              </p>
              <select
                value={newSpecAttrId}
                onChange={(e) => setNewSpecAttrId(e.target.value)}
                className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs bg-white"
              >
                <option value="">Choose Attribute...</option>
                {(pimData?.attributeDefinitions || []).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.nameEn} ({a.dataType}
                    {a.unit ? `, ${a.unit}` : ''})
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={newSpecValue}
                onChange={(e) => setNewSpecValue(e.target.value)}
                placeholder="Value (auto-normalizes e.g. 8GB, ৮ জিবি, 0.5 kg, কালো)"
                className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs"
              />
              <button
                type="submit"
                disabled={busy || !newSpecAttrId || !newSpecValue.trim()}
                className="h-9 px-4 rounded-lg bg-[#14532D] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                Save Normalized Specification
              </button>
            </form>

            {productAttrValues.length > 0 && (
              <div className="pt-3 border-t border-[#E5E4DF] space-y-1.5 text-xs">
                <p className="font-semibold text-[#18181B]">Assigned Relational Attributes</p>
                {productAttrValues.map((v, idx) => {
                  const def = pimData?.attributeDefinitions.find((a) => a.id === v.attributeId);
                  return (
                    <div
                      key={`${v.attributeId}-${idx}`}
                      className="flex justify-between gap-2 py-1 border-b border-[#F3F2EE]"
                    >
                      <span className="text-[#52525B]">{def?.nameEn || v.attributeId}</span>
                      <span className="font-mono font-medium text-[#18181B]">{v.rawValue}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="lg:col-span-7 bg-white border border-[#E5E4DF] rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-[#18181B]">Catalog Readiness Checker</h2>
                <p className="text-[11px] text-[#71717A] mt-0.5">
                  Internal data-quality metric only — does not claim or guarantee search or AI
                  ranking outcomes.
                </p>
              </div>
              {readiness && (
                <div className="text-right">
                  <p className="text-2xl font-bold font-mono-tabular text-[#14532D]">
                    {readiness.readinessPct}/100
                  </p>
                  <p
                    className={`text-[11px] font-semibold ${
                      readiness.canPublish ? 'text-[#14532D]' : 'text-[#DC2626]'
                    }`}
                  >
                    {readiness.canPublish ? 'Publishable' : 'Blocked by Errors'}
                  </p>
                </div>
              )}
            </div>

            {readiness && (
              <div className="space-y-3 text-xs">
                {readiness.blockingErrors.length > 0 && (
                  <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3 space-y-1">
                    <p className="font-bold text-[#991B1B] flex items-center gap-1.5">
                      <ShieldAlert className="w-4 h-4" />
                      <span>Blocking Errors ({readiness.blockingErrors.length})</span>
                    </p>
                    {readiness.blockingErrors.map((err) => (
                      <p key={err.code} className="text-[#7F1D1D]">
                        • [{err.code}] {err.message}
                      </p>
                    ))}
                  </div>
                )}

                {readiness.advisoryWarnings.length > 0 && (
                  <div className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] p-3 space-y-1">
                    <p className="font-bold text-[#92400E] flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4" />
                      <span>Advisory Warnings ({readiness.advisoryWarnings.length})</span>
                    </p>
                    {readiness.advisoryWarnings.map((w) => (
                      <p key={w.code} className="text-[#78350F]">
                        • [{w.code}] {w.message}
                      </p>
                    ))}
                  </div>
                )}

                <div className="rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] p-3 space-y-1">
                  <p className="font-bold text-[#14532D] flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Passed Checks ({readiness.passedChecks.length})</span>
                  </p>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {readiness.passedChecks.map((chk) => (
                      <span
                        key={chk.code}
                        title={chk.message}
                        className="px-2 py-0.5 rounded bg-white border border-[#BBF7D0] text-[#14532D] font-mono text-[11px]"
                      >
                        {chk.code}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: MULTI-VENDOR SELLER OFFERS */}
      {subTab === 'offers' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={handleCreateSellerOffer}
            className="lg:col-span-5 bg-white border border-[#E5E4DF] rounded-xl p-5 space-y-3"
          >
            <h2 className="text-sm font-bold text-[#18181B]">
              Add / Update Multi-Vendor Seller Offer
            </h2>
            <p className="text-xs text-[#52525B]">
              Multiple verified sellers can offer the same master product & variant with independent
              price, stock, warranty, and handling time.
            </p>
            <select
              value={offerProductId}
              onChange={(e) => setOfferProductId(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs bg-white"
            >
              {(overview.products || []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.titleEn}
                </option>
              ))}
            </select>
            <select
              value={offerSellerId}
              onChange={(e) => setOfferSellerId(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs bg-white"
            >
              {(overview.sellers || []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.storeName} ({s.status})
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="number"
                value={offerPriceBdt}
                onChange={(e) => setOfferPriceBdt(e.target.value)}
                placeholder="Offer Price (BDT)"
                className="h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs"
                required
              />
              <input
                type="number"
                value={offerStock}
                onChange={(e) => setOfferStock(e.target.value)}
                placeholder="Offer Stock"
                className="h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs"
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="text"
                value={offerWarrantyEn}
                onChange={(e) => setOfferWarrantyEn(e.target.value)}
                placeholder="Warranty Terms (EN)"
                className="h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs"
              />
              <input
                type="number"
                value={offerHandlingDays}
                onChange={(e) => setOfferHandlingDays(e.target.value)}
                placeholder="Handling Days"
                className="h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="h-9 px-4 rounded-lg bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
            >
              Save Seller Offer
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-[#E5E4DF] rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-bold text-[#18181B]">
              Active Seller Offers ({pimData?.sellerOffers.length ?? 0})
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-[#E5E4DF] text-[#71717A]">
                    <th className="py-2 pr-3">Product</th>
                    <th className="py-2 pr-3">Seller</th>
                    <th className="py-2 pr-3">Price</th>
                    <th className="py-2 pr-3">Stock</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3F2EE]">
                  {(pimData?.sellerOffers || []).map((o) => {
                    const prod = overview.products.find((p) => p.id === o.productId);
                    const seller = overview.sellers.find((s) => s.id === o.sellerId);
                    return (
                      <tr key={o.id}>
                        <td className="py-2 pr-3 font-medium text-[#18181B]">
                          {prod?.titleEn || o.productId}
                        </td>
                        <td className="py-2 pr-3 text-[#52525B]">
                          {seller?.storeName || o.sellerId}
                        </td>
                        <td className="py-2 pr-3 font-mono-tabular font-semibold">
                          ৳{Math.round(o.pricePoisha / 100)}
                        </td>
                        <td className="py-2 pr-3 font-mono-tabular">
                          {o.stock - o.reservedStock}/{o.stock}
                        </td>
                        <td className="py-2 pr-3">{o.status}</td>
                        <td className="py-2 text-right">
                          <button
                            type="button"
                            onClick={async () => {
                              await api.deletePimSellerOffer(o.id);
                              onNotice('Seller offer removed.');
                              await loadPim();
                            }}
                            className="text-[#DC2626] hover:underline cursor-pointer"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {pimData && pimData.sellerOffers.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-[#71717A]">
                        No competing multi-vendor seller offers configured yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: PROMOTIONS & ELIGIBILITY SIMULATOR */}
      {subTab === 'promotions' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <form
            onSubmit={handleCreatePromotion}
            className="bg-white border border-[#E5E4DF] rounded-xl p-5 space-y-3"
          >
            <h2 className="text-sm font-bold text-[#18181B]">Create Promotion Rule</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                value={promoNameEn}
                onChange={(e) => setPromoNameEn(e.target.value)}
                placeholder="Campaign Name e.g. Eid 15% Off"
                className="h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs"
                required
              />
              <input
                type="text"
                value={promoCode}
                onChange={(e) => setPromoCode(e.target.value)}
                placeholder="Coupon Code (leave blank for auto)"
                className="h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs uppercase"
              />
              <select
                value={promoType}
                onChange={(e) =>
                  setPromoType(
                    e.target.value as 'PERCENT_OFF' | 'FIXED_AMOUNT_OFF' | 'FREE_SHIPPING'
                  )
                }
                className="h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs bg-white"
              >
                <option value="PERCENT_OFF">Percentage Off (%)</option>
                <option value="FIXED_AMOUNT_OFF">Fixed Amount Off (BDT)</option>
                <option value="FREE_SHIPPING">Free Shipping</option>
              </select>
              <input
                type="number"
                value={promoValue}
                onChange={(e) => setPromoValue(e.target.value)}
                placeholder="Discount Value"
                className="h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs"
              />
              <input
                type="number"
                value={promoMinSpend}
                onChange={(e) => setPromoMinSpend(e.target.value)}
                placeholder="Min Subtotal (BDT)"
                className="h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs"
              />
              <input
                type="number"
                value={promoMaxDisc}
                onChange={(e) => setPromoMaxDisc(e.target.value)}
                placeholder="Max Discount Cap (BDT)"
                className="h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs"
              />
              <input
                type="number"
                value={promoUsageLimit}
                onChange={(e) => setPromoUsageLimit(e.target.value)}
                placeholder="Global Usage Limit"
                className="h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs"
              />
              <input
                type="number"
                value={promoPerCustomer}
                onChange={(e) => setPromoPerCustomer(e.target.value)}
                placeholder="Per-Customer Limit"
                className="h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="h-9 px-4 rounded-lg bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
            >
              Save Promotion Rule
            </button>

            <div className="pt-3 border-t border-[#E5E4DF] space-y-1.5 text-xs">
              <p className="font-semibold text-[#18181B]">
                Configured Rules ({pimData?.promotions.length ?? 0})
              </p>
              {(pimData?.promotions || []).map((pr) => (
                <div
                  key={pr.id}
                  className="flex items-center justify-between gap-2 py-1.5 border-b border-[#F3F2EE]"
                >
                  <div>
                    <span className="font-semibold text-[#18181B]">{pr.nameEn}</span>{' '}
                    {pr.code && (
                      <span className="font-mono text-[#14532D] bg-[#EDF5F0] px-1.5 py-0.5 rounded">
                        {pr.code}
                      </span>
                    )}
                    <span className="text-[#71717A] ml-1.5">
                      ({pr.promotionType} · used {pr.usageCount}
                      {pr.usageLimit ? `/${pr.usageLimit}` : ''})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.deletePimPromotionRule(pr.id);
                      onNotice('Promotion deleted.');
                      await loadPim();
                    }}
                    className="text-[#DC2626] hover:underline cursor-pointer"
                  >
                    Delete
                  </button>
                </div>
              ))}
            </div>
          </form>

          <form
            onSubmit={handleRunSimulator}
            className="bg-white border border-[#E5E4DF] rounded-xl p-5 space-y-3"
          >
            <h2 className="text-sm font-bold text-[#18181B]">
              Promotion Eligibility Simulator (Checkout Engine Parity)
            </h2>
            <p className="text-xs text-[#52525B]">
              Runs the exact same server-side promotion calculator used during checkout.
            </p>
            <select
              value={simProductId}
              onChange={(e) => setSimProductId(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs bg-white"
            >
              {(overview.products || []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.titleEn} (৳{p.variants[0]?.priceBdt ?? 0})
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="number"
                min={1}
                value={simQty}
                onChange={(e) => setSimQty(e.target.value)}
                placeholder="Quantity"
                className="h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs"
              />
              <input
                type="text"
                value={simCode}
                onChange={(e) => setSimCode(e.target.value)}
                placeholder="Coupon Code (optional)"
                className="h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs uppercase"
              />
              <input
                type="text"
                value={simDivision}
                onChange={(e) => setSimDivision(e.target.value)}
                placeholder="Division"
                className="h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs"
              />
              <select
                value={simPayment}
                onChange={(e) => setSimPayment(e.target.value)}
                className="h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs bg-white"
              >
                <option value="COD">COD</option>
                <option value="BKASH">bKash</option>
                <option value="NAGAD">Nagad</option>
                <option value="SSLCOMMERZ">SSLCommerz</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="h-9 px-4 rounded-lg bg-[#14532D] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Run Eligibility Simulation</span>
            </button>

            {simResult && (
              <div className="pt-3 border-t border-[#E5E4DF] space-y-2 text-xs">
                <div className="flex justify-between font-semibold text-[#14532D]">
                  <span>Total Merchandise Discount:</span>
                  <span className="font-mono-tabular">৳{simResult.totalDiscountBdt}</span>
                </div>
                <div className="flex justify-between font-semibold text-[#18181B]">
                  <span>Shipping Discount:</span>
                  <span className="font-mono-tabular">৳{simResult.totalShippingDiscountBdt}</span>
                </div>
                {simResult.appliedPromotions.map((p) => (
                  <div
                    key={p.promotionId}
                    className="p-2 rounded bg-[#F0FDF4] border border-[#BBF7D0]"
                  >
                    <strong>APPLIED:</strong> {p.nameEn} (−৳{Math.round(p.discountPoisha / 100)})
                  </div>
                ))}
                {simResult.rejectedPromotions.map((p) => (
                  <div
                    key={p.promotionId}
                    className="p-2 rounded bg-[#FAFAF8] border border-[#E5E4DF] text-[#52525B]"
                  >
                    <strong>REJECTED:</strong> {p.nameEn} — {p.reasons.join('; ')}
                  </div>
                ))}
              </div>
            )}
          </form>
        </div>
      )}

      {/* TAB 5: BUNDLES & COLLECTIONS */}
      {subTab === 'bundles' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <form
            onSubmit={handleCreateBundle}
            className="bg-white border border-[#E5E4DF] rounded-xl p-5 space-y-3"
          >
            <h2 className="text-sm font-bold text-[#18181B]">Component-Backed Product Bundle</h2>
            <p className="text-xs text-[#52525B]">
              Virtual stock is automatically calculated from component inventory; checkout reserves
              underlying components atomically and blocks circular bundle cycles.
            </p>
            <input
              type="text"
              value={bundleNameEn}
              onChange={(e) => setBundleNameEn(e.target.value)}
              placeholder="Bundle Name e.g. Pantry Essentials Combo"
              className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs"
              required
            />
            <label className="block text-[11px] font-semibold text-[#52525B]">
              Bundle Listing Product
            </label>
            <select
              value={bundleHostProductId}
              onChange={(e) => setBundleHostProductId(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs bg-white"
            >
              {(overview.products || []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.titleEn}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-2.5">
              <select
                value={bundleComp1Id}
                onChange={(e) => setBundleComp1Id(e.target.value)}
                className="h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs bg-white"
              >
                {(overview.products || []).map((p) => (
                  <option key={p.id} value={p.id}>
                    Comp 1: {p.titleEn}
                  </option>
                ))}
              </select>
              <select
                value={bundleComp2Id}
                onChange={(e) => setBundleComp2Id(e.target.value)}
                className="h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs bg-white"
              >
                {(overview.products || []).map((p) => (
                  <option key={p.id} value={p.id}>
                    Comp 2: {p.titleEn}
                  </option>
                ))}
              </select>
            </div>
            <input
              type="number"
              value={bundlePriceBdt}
              onChange={(e) => setBundlePriceBdt(e.target.value)}
              placeholder="Fixed Bundle Price (BDT)"
              className="w-full h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs"
            />
            <button
              type="submit"
              disabled={busy}
              className="h-9 px-4 rounded-lg bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
            >
              Save Product Bundle
            </button>

            <div className="pt-3 border-t border-[#E5E4DF] space-y-1.5 text-xs">
              {(pimData?.bundles || []).map((b) => (
                <div
                  key={b.id}
                  className="flex items-center justify-between py-1.5 border-b border-[#F3F2EE]"
                >
                  <span>
                    <strong>{b.titleEn}</strong> ({b.components.length} components · {b.status})
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.deletePimBundle(b.id);
                      onNotice('Bundle deleted.');
                      await loadPim();
                    }}
                    className="text-[#DC2626] hover:underline cursor-pointer"
                  >
                    Delete
                  </button>
                </div>
              ))}
            </div>
          </form>

          <form
            onSubmit={handleCreateCollection}
            className="bg-white border border-[#E5E4DF] rounded-xl p-5 space-y-3"
          >
            <h2 className="text-sm font-bold text-[#18181B]">Manual & Dynamic Collections</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                value={collNameEn}
                onChange={(e) => setCollNameEn(e.target.value)}
                placeholder="Collection Name (EN)"
                className="h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs"
                required
              />
              <input
                type="text"
                value={collNameBn}
                onChange={(e) => setCollNameBn(e.target.value)}
                placeholder="Collection Name (BN)"
                className="h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs"
              />
              <select
                value={collType}
                onChange={(e) => setCollType(e.target.value as 'DYNAMIC' | 'MANUAL')}
                className="h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs bg-white"
              >
                <option value="DYNAMIC">DYNAMIC (Rule-based)</option>
                <option value="MANUAL">MANUAL (Curated)</option>
              </select>
              <select
                value={collCategorySlug}
                onChange={(e) => setCollCategorySlug(e.target.value)}
                className="h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs bg-white"
              >
                <option value="">All Categories</option>
                {(overview.categories || []).map((c) => (
                  <option key={c.id} value={c.slug}>
                    {c.nameEn}
                  </option>
                ))}
              </select>
            </div>
            <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={collInStockOnly}
                onChange={(e) => setCollInStockOnly(e.target.checked)}
              />
              <span>In-stock products only</span>
            </label>
            <div>
              <button
                type="submit"
                disabled={busy}
                className="h-9 px-4 rounded-lg bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
              >
                Save Collection
              </button>
            </div>

            <div className="pt-3 border-t border-[#E5E4DF] space-y-1.5 text-xs">
              {(pimData?.collections || []).map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between py-1.5 border-b border-[#F3F2EE]"
                >
                  <span>
                    <strong>{c.nameEn}</strong> ({c.mode} · /collection/{c.slug})
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.deletePimCollection(c.id);
                      onNotice('Collection deleted.');
                      await loadPim();
                    }}
                    className="text-[#DC2626] hover:underline cursor-pointer"
                  >
                    Delete
                  </button>
                </div>
              ))}
            </div>
          </form>
        </div>
      )}

      {/* TAB 6: FEEDS, SEO, REDIRECTS & AI COMMERCE API */}
      {subTab === 'feeds' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white border border-[#E5E4DF] rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-bold text-[#18181B]">
              Merchant Feed Exports & Channel Validation
            </h2>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleValidateFeed('GOOGLE_MERCHANT')}
                disabled={busy}
                className="h-8 px-3 rounded-lg bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
              >
                Validate Google Merchant
              </button>
              <button
                type="button"
                onClick={() => void handleValidateFeed('OPENAI_SHOPPING')}
                disabled={busy}
                className="h-8 px-3 rounded-lg bg-[#18181B] text-white text-xs font-semibold cursor-pointer"
              >
                Validate OpenAI Shopping
              </button>
              <button
                type="button"
                onClick={() => void handleValidateFeed('META_COMMERCE')}
                disabled={busy}
                className="h-8 px-3 rounded-lg border border-[#E5E4DF] bg-white text-[#18181B] text-xs font-semibold cursor-pointer"
              >
                Validate Meta Catalog
              </button>
            </div>

            <div className="flex flex-wrap gap-3 text-xs">
              <a
                href="/api/v1/feeds/google-merchant.xml"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[#14532D] font-semibold hover:underline"
              >
                <span>Google XML</span>
                <ExternalLink className="w-3 h-3" />
              </a>
              <a
                href="/api/v1/feeds/openai-commerce.json"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[#14532D] font-semibold hover:underline"
              >
                <span>OpenAI JSON</span>
                <ExternalLink className="w-3 h-3" />
              </a>
              <a
                href="/api/v1/feeds/meta-catalog.csv"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[#14532D] font-semibold hover:underline"
              >
                <span>Meta CSV</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            {feedReport && (
              <div className="rounded-lg border border-[#E5E4DF] bg-[#FAFAF8] p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between font-semibold">
                  <span>Channel: {feedReport.channel}</span>
                  <span className="font-mono-tabular">
                    Eligible: {feedReport.eligibleItems} / {feedReport.totalCandidateItems} · Skipped:{' '}
                    {feedReport.skippedItems}
                  </span>
                </div>
                {feedReport.issues.slice(0, 6).map((issue, idx) => (
                  <div
                    key={`${issue.productId}-${issue.variantSku}-${issue.code}-${idx}`}
                    className="text-[11px] flex justify-between gap-2 border-t border-[#E5E4DF] pt-1"
                  >
                    <span className="truncate font-mono">{issue.variantSku || issue.productId}</span>
                    <span
                      className={
                        issue.severity === 'BLOCKING'
                          ? 'text-[#DC2626] font-semibold'
                          : 'text-[#B45309]'
                      }
                    >
                      [{issue.severity}] {issue.message}
                    </span>
                  </div>
                ))}
                {feedReport.issues.length === 0 && (
                  <p className="text-[11px] text-[#14532D] font-medium">
                    All candidate SKUs passed validation with zero issues.
                  </p>
                )}
              </div>
            )}

            <div className="pt-3 border-t border-[#E5E4DF] space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-[#18181B]">
                  Agentic Commerce Protocol (ACP/UCP)
                </h3>
                <button
                  type="button"
                  onClick={async () => {
                    const m = await api.getAgentCommerceManifest();
                    setManifestJson(m);
                  }}
                  className="text-xs font-semibold text-[#14532D] hover:underline cursor-pointer"
                >
                  Inspect Manifest
                </button>
              </div>
              {manifestJson && (
                <pre className="p-2.5 rounded-lg bg-[#18181B] text-[#E4E4E7] text-[10px] overflow-auto max-h-40">
                  {JSON.stringify(manifestJson, null, 2)}
                </pre>
              )}
            </div>
          </div>

          <form
            onSubmit={handleCreateRedirect}
            className="bg-white border border-[#E5E4DF] rounded-xl p-5 space-y-3"
          >
            <h2 className="text-sm font-bold text-[#18181B]">
              Catalog Slug 301 Redirects ({pimData?.catalogRedirects.length ?? 0})
            </h2>
            <p className="text-xs text-[#52525B]">
              Slug changes on products, categories, and merged brands automatically generate 301
              redirects here.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                value={redirSource}
                onChange={(e) => setRedirSource(e.target.value)}
                placeholder="From e.g. /product/old-slug"
                className="h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs"
                required
              />
              <input
                type="text"
                value={redirTarget}
                onChange={(e) => setRedirTarget(e.target.value)}
                placeholder="To e.g. /product/new-slug"
                className="h-9 px-3 rounded-lg border border-[#E5E4DF] text-xs"
                required
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="h-9 px-4 rounded-lg bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
            >
              Add 301 Redirect
            </button>
            <div className="pt-2 border-t border-[#E5E4DF] space-y-1.5 max-h-56 overflow-y-auto text-xs">
              {(pimData?.catalogRedirects || []).map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between gap-2 py-1 border-b border-[#F3F2EE] font-mono text-[11px]"
                >
                  <span className="truncate">
                    [{r.statusCode}] {r.sourcePath} → {r.targetPath}
                  </span>
                  <span className="text-[#71717A] shrink-0">{r.hits} hits</span>
                </div>
              ))}
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
