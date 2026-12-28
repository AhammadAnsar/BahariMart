/**
 * BahariMart Unified PIM, Merchandising, Multi-Vendor Offers, SEO, Feeds & Agentic Commerce API Routes
 *
 * Security invariants enforced server-side on every endpoint:
 *  - Admin mutations require RBAC permissions (`commerce.write`, `marketing.write`, `seo.write`, `marketplace.manage`)
 *  - Seller offer mutations strictly isolate each seller to their own `sellerId` (vendors can NEVER edit another vendor's offer)
 *  - Rich-text product descriptions are strictly sanitized with allowlist sanitizer
 *  - Publishing products enforces Catalog Readiness Checker blocking errors
 *  - Bundle creation rejects circular DAG references & checks component stock
 *  - Promotion Eligibility Simulator runs the EXACT SAME `calculatePromotionsForCart` engine as Checkout
 *  - Optional AI Content Assistant is strictly server-side, grounded in verified DB fields, requires human approval, and returns honest 503 if not configured
 */

import type { Request, Response, Router } from 'express';
import type { CommerceStore } from '../db/store';
import type { ICacheProvider } from '../providers/interfaces';
import type { AuthenticatedRequest, SessionClaims } from '../auth/security';
import type { PermissionKey } from '../../src/shared/financeAndAccess';
import { PimRepository } from '../db/pimRepository';
import { generateSecureId } from '../security/crypto';
import { isSafeMediaUrl, normalizeSlug } from '../../src/shared/cms';
import { isProductPublishable } from '../../src/shared/commerce';
import { bdtToPoisha, poishaToBdt } from '../../src/shared/money';
import {
  buildCategoryAwareComparison,
  evaluateProductReadiness,
  generateVariantCombinations,
  normalizeAttributeValue,
  resolveCategoryAttributeTemplate,
  sanitizeRichTextHtml,
  wouldCreateCategoryCycle,
  type AttributeDataType,
  type AttributeDefinitionRecord,
  type AttributeGroupRecord,
  type AttributeValueRecord,
  type CategoryAttributeMappingRecord,
  type CategoryChannelMappingRecord,
  type InventoryBatchRecord,
  type ManufacturerRecord,
  type ProductAttributeValueRecord,
  type ProductRelationType,
  type SellerOfferRecord,
  type SeoEntityType,
  type SeoMetadataRecord,
} from '../../src/shared/pimEngine';
import {
  calculatePromotionsForCart,
  computeBundleAvailabilityAndPricing,
  evaluateCollectionProducts,
  wouldCreateBundleCycle,
  type CollectionRecord,
  type ProductBundleRecord,
  type PromotionEvaluationContext,
  type PromotionEvaluationLine,
  type PromotionRuleRecord,
} from '../../src/shared/merchandisingEngine';
import {
  buildCanonicalFeedItems,
  exportGoogleMerchantFeedXml,
  exportMetaCommerceCatalogCsv,
  exportOpenAiShoppingFeedJson,
  type FeedBuildContext,
  type FeedChannel,
} from '../../src/shared/merchantFeeds';
import { computeDeliveryEstimateForDivision } from '../../src/shared/catalogDiscovery';

type RequireRoleMiddleware = (
  role: SessionClaims['role']
) => (req: AuthenticatedRequest, res: Response, next: () => void) => void;

type RequirePermissionMiddleware = (
  perm: PermissionKey
) => (req: AuthenticatedRequest, res: Response, next: () => void) => void;

type RecordActivityFn = (
  req: AuthenticatedRequest,
  action: string,
  resource: string,
  summary: string,
  resourceId?: string,
  outcome?: 'SUCCESS' | 'FAILURE' | 'DENIED'
) => void;

const ALLOWED_DATA_TYPES = new Set<AttributeDataType>([
  'TEXT',
  'NUMBER',
  'DECIMAL',
  'BOOLEAN',
  'SELECT',
  'MULTISELECT',
  'COLOR',
  'SIZE',
  'DATE',
  'MEASUREMENT',
  'DIMENSION',
  'JSON',
]);

const ALLOWED_RELATION_TYPES = new Set<ProductRelationType>([
  'SIMILAR',
  'ALTERNATIVE',
  'UPSELL',
  'CROSS_SELL',
  'ACCESSORY',
  'REPLACEMENT',
  'BUNDLE_PART',
  'FBT',
]);

const ALLOWED_SEO_ENTITIES = new Set<SeoEntityType>([
  'PRODUCT',
  'CATEGORY',
  'BRAND',
  'TAG',
  'COLLECTION',
  'OFFER',
  'BUNDLE',
  'PAGE',
  'POST',
  'VENDOR',
]);

export function buildSalesCountByProduct(store: CommerceStore): Record<string, number> {
  const db = store.snapshot();
  const counts: Record<string, number> = {};
  for (const sub of db.subOrders) {
    if (sub.status === 'CANCELLED' || sub.status === 'REFUNDED') continue;
    for (const item of sub.items || []) {
      counts[item.productId] = (counts[item.productId] || 0) + Number(item.quantity || 1);
    }
  }
  return counts;
}

export function buildFeedContextFromStore(
  store: CommerceStore,
  pim: PimRepository,
  baseUrlOverride?: string
): FeedBuildContext {
  const db = store.snapshot();
  const baseUrl =
    baseUrlOverride ||
    process.env.APP_URL?.trim() ||
    db.seoConfig?.canonicalBaseUrl?.trim() ||
    'https://baharimart.com';
  return {
    baseUrl,
    products: db.products,
    sellers: db.sellers,
    categories: db.categories,
    brands: db.brands,
    attributeDefinitions: pim.listAttributeDefinitions(),
    attributeValues: pim.listAttributeValues(),
    productAttrValues: pim.listProductAttributeValues(),
    sellerOffers: pim.listSellerOffers(),
    bundles: pim.listProductBundles(),
    channelMappings: pim.listCategoryChannelMappings(),
  };
}

export function registerPimRoutes(
  router: Router,
  deps: {
    store: CommerceStore;
    cache: ICacheProvider;
    requireRole: RequireRoleMiddleware;
    requirePermission: RequirePermissionMiddleware;
    recordActivity: RecordActivityFn;
  }
): PimRepository {
  const { store, cache, requireRole, requirePermission, recordActivity } = deps;
  const pim = new PimRepository(store.sql);

  // =========================================================================
  // 1. UNIFIED ADMIN PIM OVERVIEW SNAPSHOT
  // =========================================================================
  router.get('/admin/pim/overview', requirePermission('commerce.read'), (_req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      attributeGroups: pim.listAttributeGroups(),
      attributeDefinitions: pim.listAttributeDefinitions(),
      attributeValues: pim.listAttributeValues(),
      categoryAttributes: pim.listCategoryAttributeMappings(),
      categoryChannelMappings: pim.listCategoryChannelMappings(),
      manufacturers: pim.listManufacturers(),
      sellerOffers: pim.listSellerOffers(),
      inventoryBatches: pim.listInventoryBatches(),
      productRelationships: pim.listProductRelationships(),
      bundles: pim.listProductBundles(),
      promotions: pim.listPromotionRules(),
      collections: pim.listCollections(),
      seoMetadata: pim.listSeoMetadata(),
      catalogRedirects: pim.listCatalogRedirects(),
    });
  });

  // =========================================================================
  // 2. ATTRIBUTE GROUPS, DEFINITIONS & CANONICAL VALUES
  // =========================================================================
  router.post('/admin/pim/attribute-groups', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = req.body as Partial<AttributeGroupRecord>;
    if (!body.nameEn?.trim()) {
      res.status(400).json({ error: 'Attribute group nameEn is required' });
      return;
    }
    const nowIso = new Date().toISOString();
    const slug = normalizeSlug(body.slug || body.code || body.nameEn);
    const code = (body.code || slug).trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_');
    try {
      const saved = pim.upsertAttributeGroup({
        id: body.id?.trim() || generateSecureId('agrp'),
        code,
        slug,
        nameEn: body.nameEn.trim(),
        nameBn: (body.nameBn || body.nameEn).trim(),
        sortOrder: Number.isFinite(Number(body.sortOrder)) ? Number(body.sortOrder) : 100,
        status: body.status === 'ARCHIVED' ? 'ARCHIVED' : 'ACTIVE',
        createdAt: body.createdAt || nowIso,
        updatedAt: nowIso,
      });
      recordActivity(req, 'UPSERT', 'attribute_group', `Saved attribute group "${saved.nameEn}"`, saved.id);
      res.status(201).json({ group: saved });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to save attribute group' });
    }
  });

  router.delete('/admin/pim/attribute-groups/:id', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const deleted = pim.deleteAttributeGroup(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Attribute group not found' });
      return;
    }
    res.json({ deleted: true, id: req.params.id });
  });

  router.post('/admin/pim/attributes', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = req.body as Partial<AttributeDefinitionRecord>;
    if (!body.nameEn?.trim()) {
      res.status(400).json({ error: 'Attribute nameEn is required' });
      return;
    }
    const dataType: AttributeDataType =
      body.dataType && ALLOWED_DATA_TYPES.has(body.dataType) ? body.dataType : 'SELECT';
    const slug = normalizeSlug(body.slug || body.code || body.nameEn);
    const code = (body.code || slug).trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_');
    const nowIso = new Date().toISOString();
    try {
      const saved = pim.upsertAttributeDefinition({
        id: body.id?.trim() || generateSecureId('adef'),
        groupId: body.groupId || null,
        code,
        slug,
        nameEn: body.nameEn.trim(),
        nameBn: (body.nameBn || body.nameEn).trim(),
        dataType,
        inputType: (body.inputType || dataType).trim(),
        dimension: body.dimension?.trim() || null,
        unit: body.unit?.trim() || null,
        precisionDigits: Math.max(0, Math.min(6, Math.floor(Number(body.precisionDigits ?? 2)))),
        minVal: body.minVal !== undefined && body.minVal !== null ? Number(body.minVal) : null,
        maxVal: body.maxVal !== undefined && body.maxVal !== null ? Number(body.maxVal) : null,
        validationRules: body.validationRules || {},
        sortOrder: Number.isFinite(Number(body.sortOrder)) ? Number(body.sortOrder) : 100,
        isPublic: body.isPublic !== false,
        isFilterable: body.isFilterable !== false,
        isSearchable: body.isSearchable !== false,
        isComparable: body.isComparable !== false,
        isVariation: Boolean(body.isVariation),
        schemaProperty: body.schemaProperty?.trim() || null,
        feedMapping: body.feedMapping?.trim() || null,
        status: body.status === 'ARCHIVED' ? 'ARCHIVED' : 'ACTIVE',
        createdAt: body.createdAt || nowIso,
        updatedAt: nowIso,
      });
      cache.invalidatePrefix('catalog:');
      recordActivity(req, 'UPSERT', 'attribute_definition', `Saved global attribute "${saved.code}"`, saved.id);
      res.status(201).json({ attribute: saved });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to save attribute definition' });
    }
  });

  router.delete('/admin/pim/attributes/:id', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const result = pim.deleteAttributeDefinition(req.params.id);
    if (result.blockedReason) {
      res.status(409).json({ error: result.blockedReason });
      return;
    }
    if (!result.deleted) {
      res.status(404).json({ error: 'Attribute definition not found' });
      return;
    }
    cache.invalidatePrefix('catalog:');
    res.json({ deleted: true, id: req.params.id });
  });

  router.post('/admin/pim/attributes/:attributeId/values', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { attributeId } = req.params;
    const def = pim.getAttributeDefinition(attributeId);
    if (!def) {
      res.status(404).json({ error: 'Attribute definition not found' });
      return;
    }
    const body = req.body as Partial<AttributeValueRecord>;
    if (!body.labelEn?.trim()) {
      res.status(400).json({ error: 'Attribute value labelEn is required' });
      return;
    }
    const code = normalizeSlug(body.code || body.labelEn);
    const existingValues = pim.listAttributeValues(attributeId);
    // Duplicate alias/code prevention across existing values
    const proposedTokens = new Set(
      [code, body.labelEn, body.labelBn || '', ...(body.aliases || [])]
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean)
    );
    for (const ev of existingValues) {
      if (body.id && ev.id === body.id) continue;
      const existingTokens = [ev.code, ev.labelEn, ev.labelBn, ...(ev.aliases || [])]
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean);
      const conflict = existingTokens.find((t) => proposedTokens.has(t));
      if (conflict) {
        res.status(409).json({
          error: `Duplicate value or alias "${conflict}" already exists on "${ev.labelEn}" (${ev.code}).`,
        });
        return;
      }
    }

    const nowIso = new Date().toISOString();
    const hexColor =
      typeof body.hexColor === 'string' && /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(body.hexColor.trim())
        ? body.hexColor.trim()
        : null;
    try {
      const saved = pim.upsertAttributeValue({
        id: body.id?.trim() || generateSecureId('aval'),
        attributeId,
        code,
        labelEn: body.labelEn.trim(),
        labelBn: (body.labelBn || body.labelEn).trim(),
        aliases: Array.isArray(body.aliases)
          ? Array.from(new Set(body.aliases.map((a) => String(a).trim()).filter(Boolean)))
          : [],
        numericValue:
          body.numericValue !== undefined && body.numericValue !== null && Number.isFinite(Number(body.numericValue))
            ? Number(body.numericValue)
            : null,
        unit: body.unit?.trim() || def.unit || null,
        hexColor,
        swatchImage: body.swatchImage && isSafeMediaUrl(body.swatchImage) ? body.swatchImage.trim() : null,
        sortOrder: Number.isFinite(Number(body.sortOrder)) ? Number(body.sortOrder) : 100,
        status: body.status === 'ARCHIVED' ? 'ARCHIVED' : 'ACTIVE',
        createdAt: body.createdAt || nowIso,
        updatedAt: nowIso,
      });
      cache.invalidatePrefix('catalog:');
      res.status(201).json({ value: saved });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to save attribute value' });
    }
  });

  router.delete('/admin/pim/attribute-values/:id', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const result = pim.deleteAttributeValue(req.params.id);
    if (result.blockedReason) {
      res.status(409).json({ error: result.blockedReason });
      return;
    }
    if (!result.deleted) {
      res.status(404).json({ error: 'Attribute value not found' });
      return;
    }
    cache.invalidatePrefix('catalog:');
    res.json({ deleted: true, id: req.params.id });
  });

  // =========================================================================
  // 3. CATEGORY-ATTRIBUTE MAPPING, CYCLE CHECK, TEMPLATE RESOLUTION & CHANNEL TAXONOMY
  // =========================================================================
  router.get('/admin/pim/categories/:categoryId/template', requirePermission('commerce.read'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const db = store.snapshot();
    const secondary =
      typeof req.query.secondaryIds === 'string'
        ? req.query.secondaryIds.split(',').map((s) => s.trim()).filter(Boolean)
        : [];
    const template = resolveCategoryAttributeTemplate(
      req.params.categoryId,
      secondary,
      db.categories,
      pim.listCategoryAttributeMappings(),
      pim.listAttributeDefinitions()
    );
    res.json({
      categoryId: req.params.categoryId,
      attributes: template,
      valuesByAttributeId: Object.fromEntries(
        template.map((t) => [t.definition.id, pim.listAttributeValues(t.definition.id)])
      ),
    });
  });

  router.post('/admin/pim/categories/:categoryId/attributes', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { categoryId } = req.params;
    const body = req.body as Partial<CategoryAttributeMappingRecord>;
    if (!body.attributeId?.trim()) {
      res.status(400).json({ error: 'attributeId is required' });
      return;
    }
    const def = pim.getAttributeDefinition(body.attributeId);
    if (!def) {
      res.status(404).json({ error: 'Attribute definition not found' });
      return;
    }
    const nowIso = new Date().toISOString();
    const saved = pim.upsertCategoryAttributeMapping({
      id: body.id?.trim() || generateSecureId('cmap'),
      categoryId,
      attributeId: def.id,
      groupOverrideId: body.groupOverrideId || null,
      isRequired: Boolean(body.isRequired),
      isVisibleSpec: body.isVisibleSpec !== false,
      isFilterable: body.isFilterable !== false,
      isSearchable: body.isSearchable !== false,
      isComparable: body.isComparable !== false,
      isVariation: Boolean(body.isVariation),
      allowedValueIds: Array.isArray(body.allowedValueIds) ? body.allowedValueIds : [],
      sortOrder: Number.isFinite(Number(body.sortOrder)) ? Number(body.sortOrder) : 100,
      inheritToChildren: body.inheritToChildren !== false,
      createdAt: body.createdAt || nowIso,
      updatedAt: nowIso,
    });
    cache.invalidatePrefix('catalog:');
    res.status(201).json({ mapping: saved });
  });

  router.delete('/admin/pim/categories/:categoryId/attributes/:attributeId', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const deleted = pim.deleteCategoryAttributeMapping(req.params.categoryId, req.params.attributeId);
    if (!deleted) {
      res.status(404).json({ error: 'Category attribute mapping not found' });
      return;
    }
    cache.invalidatePrefix('catalog:');
    res.json({ deleted: true });
  });

  router.post('/admin/pim/categories/:categoryId/move', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { categoryId } = req.params;
    const { parentId, slug } = req.body as { parentId?: string | null; slug?: string };
    try {
      const result = store.mutate((draft) => {
        const cat = draft.categories.find((c) => c.id === categoryId);
        if (!cat) throw new Error('Category not found');
        if (parentId !== undefined) {
          if (wouldCreateCategoryCycle(categoryId, parentId || null, draft.categories)) {
            throw new Error('Circular category hierarchy detected. A category cannot be moved inside its own descendant.');
          }
          if (parentId && !draft.categories.some((c) => c.id === parentId)) {
            throw new Error('Target parent category does not exist.');
          }
          cat.parentId = parentId || null;
        }
        let redirectCreated: { from: string; to: string } | null = null;
        if (typeof slug === 'string' && slug.trim()) {
          const nextSlug = normalizeSlug(slug);
          if (!nextSlug) throw new Error('Invalid category slug');
          if (draft.categories.some((c) => c.id !== categoryId && c.slug === nextSlug)) {
            throw new Error(`Category slug "${nextSlug}" already exists`);
          }
          if (nextSlug !== cat.slug) {
            const oldSlug = cat.slug;
            cat.slug = nextSlug;
            redirectCreated = { from: `/category/${oldSlug}`, to: `/category/${nextSlug}` };
            for (const p of draft.products) {
              if (p.categorySlug === oldSlug) p.categorySlug = nextSlug;
            }
          }
        }
        cat.updatedAt = new Date().toISOString();
        return { category: cat, redirectCreated };
      });
      if (result.redirectCreated) {
        pim.upsertCatalogRedirect({
          id: generateSecureId('redir'),
          sourcePath: result.redirectCreated.from,
          targetPath: result.redirectCreated.to,
          statusCode: 301,
          entityType: 'CATEGORY',
          entityId: categoryId,
        });
      }
      cache.invalidatePrefix('catalog:');
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to move category' });
    }
  });

  router.post('/admin/pim/categories/:categoryId/channel-mapping', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = req.body as Partial<CategoryChannelMappingRecord>;
    if (!body.channel || !body.taxonomyId?.trim() || !body.taxonomyPath?.trim()) {
      res.status(400).json({ error: 'channel, taxonomyId, and taxonomyPath are required' });
      return;
    }
    const saved = pim.upsertCategoryChannelMapping({
      id: body.id?.trim() || generateSecureId('chmap'),
      categoryId: req.params.categoryId,
      channel: body.channel,
      taxonomyId: body.taxonomyId.trim(),
      taxonomyPath: body.taxonomyPath.trim(),
      updatedAt: new Date().toISOString(),
    });
    res.status(201).json({ mapping: saved });
  });

  // =========================================================================
  // 4. MANUFACTURERS, BRAND MERGE & CONTROLLED TAG MERGE
  // =========================================================================
  router.post('/admin/pim/manufacturers', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = req.body as Partial<ManufacturerRecord>;
    if (!body.nameEn?.trim()) {
      res.status(400).json({ error: 'Manufacturer nameEn is required' });
      return;
    }
    if (body.website && !isSafeMediaUrl(body.website)) {
      res.status(400).json({ error: 'Invalid manufacturer website URL' });
      return;
    }
    const slug = normalizeSlug(body.slug || body.nameEn);
    const code = (body.code || slug).trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_');
    const nowIso = new Date().toISOString();
    try {
      const saved = pim.upsertManufacturer({
        id: body.id?.trim() || generateSecureId('mfr'),
        code,
        slug,
        nameEn: body.nameEn.trim(),
        nameBn: (body.nameBn || body.nameEn).trim(),
        countryOfOrigin: (body.countryOfOrigin || 'Bangladesh').trim(),
        website: body.website?.trim() || null,
        descriptionEn: (body.descriptionEn || '').trim(),
        descriptionBn: (body.descriptionBn || '').trim(),
        status: body.status === 'ARCHIVED' ? 'ARCHIVED' : 'ACTIVE',
        createdAt: body.createdAt || nowIso,
        updatedAt: nowIso,
      });
      res.status(201).json({ manufacturer: saved });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to save manufacturer' });
    }
  });

  router.delete('/admin/pim/manufacturers/:id', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const deleted = pim.deleteManufacturer(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Manufacturer not found' });
      return;
    }
    res.json({ deleted: true, id: req.params.id });
  });

  router.post('/admin/pim/brands/merge', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { sourceBrandId, targetBrandId } = req.body as { sourceBrandId?: string; targetBrandId?: string };
    if (!sourceBrandId || !targetBrandId || sourceBrandId === targetBrandId) {
      res.status(400).json({ error: 'Distinct sourceBrandId and targetBrandId are required' });
      return;
    }
    try {
      const merged = store.mutate((draft) => {
        const src = draft.brands.find((b) => b.id === sourceBrandId);
        const dst = draft.brands.find((b) => b.id === targetBrandId);
        if (!src || !dst) throw new Error('Source or target brand not found');
        let reassigned = 0;
        for (const p of draft.products) {
          if (p.brandId === sourceBrandId) {
            p.brandId = targetBrandId;
            reassigned += 1;
          }
        }
        draft.brands = draft.brands.filter((b) => b.id !== sourceBrandId);
        return { sourceSlug: src.slug, targetSlug: dst.slug, reassigned };
      });
      pim.upsertCatalogRedirect({
        id: generateSecureId('redir'),
        sourcePath: `/brand/${merged.sourceSlug}`,
        targetPath: `/brand/${merged.targetSlug}`,
        statusCode: 301,
        entityType: 'BRAND',
        entityId: targetBrandId,
      });
      cache.invalidatePrefix('catalog:');
      res.json({ merged: true, ...merged });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to merge brands' });
    }
  });

  // =========================================================================
  // 5. PRODUCT PIM ATTRIBUTE VALUES, SANITIZED RICH TEXT, VARIANT GENERATOR & READINESS
  // =========================================================================
  router.post('/admin/pim/variants/generate', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { axes, baseSku } = req.body as {
      axes?: Array<{ attributeId: string; valueIds: string[] }>;
      baseSku?: string;
    };
    if (!Array.isArray(axes) || axes.length === 0) {
      res.status(400).json({ error: 'At least one variation axis is required' });
      return;
    }
    const defs = new Map(pim.listAttributeDefinitions().map((d) => [d.id, d]));
    const axisInputs = axes.map((a) => {
      const def = defs.get(a.attributeId);
      if (!def) throw new Error(`Unknown attributeId "${a.attributeId}"`);
      const allVals = pim.listAttributeValues(def.id);
      const selected = allVals.filter((v) => a.valueIds.includes(v.id) && v.status === 'ACTIVE');
      return {
        attributeId: def.id,
        attributeCode: def.code,
        values: selected.map((v) => ({
          valueId: v.id,
          code: v.code,
          labelEn: v.labelEn,
          labelBn: v.labelBn,
        })),
      };
    });
    const combos = generateVariantCombinations(axisInputs, 200).map((c) => ({
      ...c,
      sku: baseSku?.trim() ? `${baseSku.trim().toUpperCase()}-${c.skuSuffix}` : c.skuSuffix,
    }));
    res.json({ combinations: combos, total: combos.length });
  });

  router.put('/admin/pim/products/:productId/attributes', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { productId } = req.params;
    const db = store.snapshot();
    const product = db.products.find((p) => p.id === productId);
    if (!product) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }

    const body = req.body as {
      values?: Array<{ attributeId: string; variantId?: string | null; rawValue: string | number | boolean }>;
      primaryCategoryId?: string;
      secondaryCategoryIds?: string[];
      relationships?: Array<{ targetProductId: string; relationType: ProductRelationType; sortOrder?: number }>;
      richDescriptionEn?: string;
      richDescriptionBn?: string;
      slug?: string;
      publish?: boolean;
    };

    const defsById = new Map(pim.listAttributeDefinitions().map((d) => [d.id, d]));
    const allVals = pim.listAttributeValues();
    const valsByAttr = new Map<string, AttributeValueRecord[]>();
    for (const v of allVals) {
      const list = valsByAttr.get(v.attributeId) || [];
      list.push(v);
      valsByAttr.set(v.attributeId, list);
    }

    const nowIso = new Date().toISOString();
    const normalizedRows: ProductAttributeValueRecord[] = [];
    const validationErrors: string[] = [];

    for (const item of body.values || []) {
      const def = defsById.get(item.attributeId);
      if (!def) {
        validationErrors.push(`Unknown attributeId "${item.attributeId}"`);
        continue;
      }
      if (item.variantId && !product.variants.some((v) => v.id === item.variantId)) {
        validationErrors.push(`Unknown variantId "${item.variantId}" for product "${productId}"`);
        continue;
      }
      const norm = normalizeAttributeValue(def, item.rawValue, valsByAttr.get(def.id) || []);
      if (!norm.valid) {
        validationErrors.push(norm.error || `Invalid value for ${def.nameEn}`);
        continue;
      }
      normalizedRows.push({
        id: generateSecureId('pav'),
        productId,
        variantId: item.variantId ?? null,
        attributeId: def.id,
        valueId: norm.valueId,
        rawValue: norm.rawValue,
        normalizedValue: norm.normalizedValue,
        numericValue: norm.numericValue,
        unit: norm.unit,
        booleanState: norm.booleanState,
        updatedAt: nowIso,
      });
    }

    if (validationErrors.length > 0) {
      res.status(400).json({ error: validationErrors.join('; '), validationErrors });
      return;
    }

    // Check sanitized rich text + slug redirect + publish readiness gate
    const sanitizedDescEn =
      typeof body.richDescriptionEn === 'string' ? sanitizeRichTextHtml(body.richDescriptionEn) : undefined;
    const sanitizedDescBn =
      typeof body.richDescriptionBn === 'string' ? sanitizeRichTextHtml(body.richDescriptionBn) : undefined;

    const primaryCat =
      (body.primaryCategoryId && db.categories.find((c) => c.id === body.primaryCategoryId)) ||
      db.categories.find((c) => c.slug === product.categorySlug);

    const template = primaryCat
      ? resolveCategoryAttributeTemplate(
          primaryCat.id,
          body.secondaryCategoryIds || [],
          db.categories,
          pim.listCategoryAttributeMappings(),
          pim.listAttributeDefinitions()
        )
      : [];

    const candidateProduct = {
      ...product,
      ...(sanitizedDescEn !== undefined ? { descriptionEn: sanitizedDescEn } : {}),
      ...(sanitizedDescBn !== undefined ? { descriptionBn: sanitizedDescBn } : {}),
      ...(body.slug?.trim() ? { slug: normalizeSlug(body.slug) } : {}),
    };

    const readiness = evaluateProductReadiness({
      product: candidateProduct,
      categories: db.categories,
      brands: db.brands,
      requiredAttributes: template,
      productAttrValues: normalizedRows,
      sellerOffers: pim.listSellerOffers({ productId }),
      seoMetadata: pim.getSeoMetadata('PRODUCT', productId),
    });

    if (body.publish === true && !readiness.canPublish) {
      res.status(422).json({
        error: 'Product failed Catalog Readiness blocking checks and cannot be published yet.',
        readiness,
      });
      return;
    }

    // Persist relational attributes, categories, relationships, sanitized content, and automatic slug redirect
    pim.replaceProductAttributeValues(productId, normalizedRows);
    if (primaryCat) {
      pim.setProductCategories(productId, primaryCat.id, body.secondaryCategoryIds || []);
    }
    if (Array.isArray(body.relationships)) {
      pim.replaceProductRelationships(
        productId,
        body.relationships
          .filter((r) => ALLOWED_RELATION_TYPES.has(r.relationType) && r.targetProductId !== productId)
          .map((r, idx) => ({
            id: generateSecureId('prel'),
            targetProductId: r.targetProductId,
            relationType: r.relationType,
            sortOrder: r.sortOrder ?? idx,
            createdAt: nowIso,
          }))
      );
    }

    let oldSlugForRedirect: string | null = null;
    if (
      sanitizedDescEn !== undefined ||
      sanitizedDescBn !== undefined ||
      body.slug !== undefined ||
      typeof body.publish === 'boolean'
    ) {
      store.mutate((draft) => {
        const p = draft.products.find((item) => item.id === productId);
        if (!p) return;
        if (sanitizedDescEn !== undefined) p.descriptionEn = sanitizedDescEn;
        if (sanitizedDescBn !== undefined) p.descriptionBn = sanitizedDescBn;
        if (typeof body.slug === 'string' && body.slug.trim()) {
          const nextSlug = normalizeSlug(body.slug);
          if (nextSlug && nextSlug !== p.slug && !draft.products.some((x) => x.id !== p.id && x.slug === nextSlug)) {
            oldSlugForRedirect = p.slug;
            p.slug = nextSlug;
          }
        }
        if (typeof body.publish === 'boolean') {
          p.active = body.publish;
        }
      });
    }

    if (oldSlugForRedirect && candidateProduct.slug !== oldSlugForRedirect) {
      pim.upsertCatalogRedirect({
        id: generateSecureId('redir'),
        sourcePath: `/product/${oldSlugForRedirect}`,
        targetPath: `/product/${candidateProduct.slug}`,
        statusCode: 301,
        entityType: 'PRODUCT',
        entityId: productId,
      });
    }

    cache.invalidatePrefix('catalog:');
    recordActivity(req, 'UPDATE', 'product_pim', `Updated PIM attributes/content for ${product.titleEn}`, productId);
    res.json({
      saved: true,
      productId,
      attributes: normalizedRows,
      readiness,
      sanitizedDescriptionEn: sanitizedDescEn,
    });
  });

  router.get('/admin/pim/products/:productId/readiness', requirePermission('commerce.read'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const db = store.snapshot();
    const product = db.products.find((p) => p.id === req.params.productId);
    if (!product) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }
    const assignedCats = pim.getProductCategories(product.id);
    const primaryCatId =
      assignedCats.find((c) => c.isPrimary)?.categoryId ||
      db.categories.find((c) => c.slug === product.categorySlug)?.id ||
      '';
    const secondaryCatIds = assignedCats.filter((c) => !c.isPrimary).map((c) => c.categoryId);
    const template = primaryCatId
      ? resolveCategoryAttributeTemplate(
          primaryCatId,
          secondaryCatIds,
          db.categories,
          pim.listCategoryAttributeMappings(),
          pim.listAttributeDefinitions()
        )
      : [];
    const readiness = evaluateProductReadiness({
      product,
      categories: db.categories,
      brands: db.brands,
      requiredAttributes: template,
      productAttrValues: pim.listProductAttributeValues(product.id),
      sellerOffers: pim.listSellerOffers({ productId: product.id }),
      seoMetadata: pim.getSeoMetadata('PRODUCT', product.id),
    });
    res.json({ readiness });
  });

  // =========================================================================
  // 6. MULTI-VENDOR SELLER OFFERS (ADMIN + STRICTLY ISOLATED SELLER ROUTES)
  // =========================================================================
  const handleUpsertSellerOffer = (
    req: AuthenticatedRequest,
    res: Response,
    enforcedSellerId: string | null
  ) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = req.body as Partial<SellerOfferRecord> & {
      priceBdt?: number;
      compareAtBdt?: number | null;
      costBdt?: number | null;
    };
    const sellerId = enforcedSellerId || body.sellerId?.trim();
    if (!sellerId || !body.productId?.trim() || !body.variantId?.trim()) {
      res.status(400).json({ error: 'sellerId, productId, and variantId are required' });
      return;
    }
    // Strict vendor isolation: if authenticated as SELLER, NEVER allow touching another vendor's offer
    if (enforcedSellerId && body.sellerId && body.sellerId !== enforcedSellerId) {
      res.status(403).json({ error: 'Forbidden: sellers can only manage their own offers.' });
      return;
    }
    const db = store.snapshot();
    const seller = db.sellers.find((s) => s.id === sellerId);
    if (!seller) {
      res.status(404).json({ error: 'Seller not found' });
      return;
    }
    const product = db.products.find((p) => p.id === body.productId);
    const variant = product?.variants.find((v) => v.id === body.variantId);
    if (!product || !variant) {
      res.status(404).json({ error: 'Master product or variant not found' });
      return;
    }

    const pricePoisha =
      body.pricePoisha !== undefined
        ? Math.round(Number(body.pricePoisha))
        : bdtToPoisha(Number(body.priceBdt ?? variant.priceBdt));
    if (!Number.isFinite(pricePoisha) || pricePoisha <= 0) {
      res.status(400).json({ error: 'Offer price must be greater than zero' });
      return;
    }

    const stock = Math.max(0, Math.floor(Number(body.stock ?? 0)));
    const existing = pim
      .listSellerOffers({ variantId: variant.id, sellerId })
      .find((o) => o.sellerId === sellerId);
    const reservedStock = existing ? existing.reservedStock : 0;
    if (!body.unlimitedStock && reservedStock > stock) {
      res.status(400).json({ error: `Stock (${stock}) cannot be lower than reserved stock (${reservedStock}).` });
      return;
    }

    const nowIso = new Date().toISOString();
    try {
      const saved = pim.upsertSellerOffer({
        id: existing?.id || body.id?.trim() || generateSecureId('sofr'),
        productId: product.id,
        variantId: variant.id,
        sellerId,
        sellerSku: (body.sellerSku || `${seller.slug.slice(0, 6).toUpperCase()}-${variant.sku}`).trim(),
        pricePoisha,
        compareAtPoisha:
          body.compareAtPoisha !== undefined
            ? body.compareAtPoisha
            : body.compareAtBdt
              ? bdtToPoisha(Number(body.compareAtBdt))
              : null,
        costPoisha:
          body.costPoisha !== undefined
            ? body.costPoisha
            : body.costBdt
              ? bdtToPoisha(Number(body.costBdt))
              : null,
        stock,
        reservedStock,
        unlimitedStock: Boolean(body.unlimitedStock),
        conditionGrade: body.conditionGrade || 'NEW',
        warrantyText: (body.warrantyText || '').trim().slice(0, 300),
        deliveryPolicy: (body.deliveryPolicy || '').trim().slice(0, 300),
        handlingDays: Math.max(0, Math.min(60, Math.floor(Number(body.handlingDays ?? 2)))),
        codAllowed: body.codAllowed !== false,
        status: body.status || 'ACTIVE',
        createdAt: existing?.createdAt || nowIso,
        updatedAt: nowIso,
      });
      cache.invalidatePrefix('catalog:');
      recordActivity(req, 'UPSERT', 'seller_offer', `Saved seller offer ${saved.sellerSku} (৳${poishaToBdt(saved.pricePoisha)})`, saved.id);
      res.status(201).json({ offer: saved });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to save seller offer' });
    }
  };

  router.post('/admin/pim/seller-offers', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    handleUpsertSellerOffer(req, res, null);
  });

  router.delete('/admin/pim/seller-offers/:offerId', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const deleted = pim.deleteSellerOffer(req.params.offerId);
    if (!deleted) {
      res.status(404).json({ error: 'Seller offer not found' });
      return;
    }
    cache.invalidatePrefix('catalog:');
    res.json({ deleted: true });
  });

  // Seller-scoped offer endpoints (strict vendor isolation)
  router.get('/seller/offers', requireRole('SELLER'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const sellerId = req.auth!.sellerId!;
    res.json({ offers: pim.listSellerOffers({ sellerId }) });
  });

  router.post('/seller/offers', requireRole('SELLER'), (req: AuthenticatedRequest, res: Response) => {
    handleUpsertSellerOffer(req, res, req.auth!.sellerId!);
  });

  router.patch('/seller/offers/:offerId', requireRole('SELLER'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const existing = pim.getSellerOfferById(req.params.offerId);
    if (!existing) {
      res.status(404).json({ error: 'Seller offer not found' });
      return;
    }
    if (existing.sellerId !== req.auth!.sellerId) {
      res.status(403).json({ error: 'Forbidden: you cannot modify another seller’s offer.' });
      return;
    }
    req.body = {
      ...existing,
      ...(req.body || {}),
      id: existing.id,
      productId: existing.productId,
      variantId: existing.variantId,
      sellerId: existing.sellerId,
    };
    handleUpsertSellerOffer(req, res, req.auth!.sellerId!);
  });

  router.delete('/seller/offers/:offerId', requireRole('SELLER'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const existing = pim.getSellerOfferById(req.params.offerId);
    if (!existing) {
      res.status(404).json({ error: 'Seller offer not found' });
      return;
    }
    if (existing.sellerId !== req.auth!.sellerId) {
      res.status(403).json({ error: 'Forbidden: you cannot delete another seller’s offer.' });
      return;
    }
    pim.deleteSellerOffer(existing.id);
    cache.invalidatePrefix('catalog:');
    res.json({ deleted: true });
  });

  // Inventory Batches
  router.post('/admin/pim/inventory-batches', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = req.body as Partial<InventoryBatchRecord>;
    if (!body.productId || !body.variantId || !body.batchNumber?.trim()) {
      res.status(400).json({ error: 'productId, variantId, and batchNumber are required' });
      return;
    }
    const nowIso = new Date().toISOString();
    try {
      const saved = pim.upsertInventoryBatch({
        id: body.id?.trim() || generateSecureId('batch'),
        productId: body.productId,
        variantId: body.variantId,
        sellerOfferId: body.sellerOfferId || null,
        warehouseCode: (body.warehouseCode || 'MAIN-DHAKA').trim(),
        batchNumber: body.batchNumber.trim(),
        lotCode: (body.lotCode || '').trim(),
        manufacturedAt: body.manufacturedAt || null,
        expiresAt: body.expiresAt || null,
        qtyAvailable: Math.max(0, Math.floor(Number(body.qtyAvailable ?? 0))),
        qtyReserved: Math.max(0, Math.floor(Number(body.qtyReserved ?? 0))),
        supplierRef: (body.supplierRef || '').trim(),
        createdAt: body.createdAt || nowIso,
        updatedAt: nowIso,
      });
      res.status(201).json({ batch: saved });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to save inventory batch' });
    }
  });

  // =========================================================================
  // 7. CENTRALIZED PROMOTION RULES & AUTHORITATIVE ELIGIBILITY SIMULATOR
  // =========================================================================
  router.post('/admin/pim/promotions', requirePermission('marketing.manage'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = req.body as Partial<PromotionRuleRecord> & {
      maxDiscountBdt?: number | null;
      minSpendBdt?: number;
      budgetBdt?: number | null;
    };
    if (!body.nameEn?.trim()) {
      res.status(400).json({ error: 'Promotion nameEn is required' });
      return;
    }
    const slug = normalizeSlug(body.slug || body.nameEn);
    const nowIso = new Date().toISOString();
    try {
      const saved = pim.upsertPromotionRule({
        id: body.id?.trim() || generateSecureId('promo'),
        slug,
        code: body.code?.trim() ? body.code.trim().toUpperCase() : null,
        nameEn: body.nameEn.trim(),
        nameBn: (body.nameBn || body.nameEn).trim(),
        descriptionEn: (body.descriptionEn || '').trim(),
        descriptionBn: (body.descriptionBn || '').trim(),
        promotionType: body.promotionType || 'PERCENT_OFF',
        discountValue: Math.max(0, Number(body.discountValue ?? 0)),
        maxDiscountPoisha:
          body.maxDiscountPoisha !== undefined
            ? body.maxDiscountPoisha
            : body.maxDiscountBdt !== undefined && body.maxDiscountBdt !== null
              ? bdtToPoisha(Number(body.maxDiscountBdt))
              : null,
        minSpendPoisha:
          body.minSpendPoisha !== undefined
            ? Math.max(0, Math.round(Number(body.minSpendPoisha)))
            : bdtToPoisha(Number(body.minSpendBdt ?? 0)),
        ruleGroupOp: body.ruleGroupOp === 'OR' ? 'OR' : 'AND',
        rules: Array.isArray(body.rules) ? body.rules : [],
        exclusions: Array.isArray(body.exclusions) ? body.exclusions : [],
        stackingPolicy: body.stackingPolicy || 'EXCLUSIVE',
        priority: Number.isFinite(Number(body.priority)) ? Number(body.priority) : 100,
        usageLimit: body.usageLimit !== undefined && body.usageLimit !== null ? Math.max(1, Math.floor(Number(body.usageLimit))) : null,
        usageCount: Number(body.usageCount ?? 0),
        perCustomerLimit:
          body.perCustomerLimit !== undefined && body.perCustomerLimit !== null
            ? Math.max(1, Math.floor(Number(body.perCustomerLimit)))
            : null,
        budgetPoisha:
          body.budgetPoisha !== undefined
            ? body.budgetPoisha
            : body.budgetBdt !== undefined && body.budgetBdt !== null
              ? bdtToPoisha(Number(body.budgetBdt))
              : null,
        spentPoisha: Number(body.spentPoisha ?? 0),
        fundingSplitSellerPct: Math.max(0, Math.min(100, Number(body.fundingSplitSellerPct ?? 0))),
        timezone: body.timezone || 'Asia/Dhaka',
        startsAt: body.startsAt || null,
        endsAt: body.endsAt || null,
        publicVisible: body.publicVisible !== false,
        status: body.status || 'ACTIVE',
        createdAt: body.createdAt || nowIso,
        updatedAt: nowIso,
      });
      cache.invalidatePrefix('catalog:');
      recordActivity(req, 'UPSERT', 'promotion_rule', `Saved promotion "${saved.nameEn}"`, saved.id);
      res.status(201).json({ promotion: saved });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to save promotion rule' });
    }
  });

  router.delete('/admin/pim/promotions/:id', requirePermission('marketing.manage'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const deleted = pim.deletePromotionRule(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Promotion not found' });
      return;
    }
    cache.invalidatePrefix('catalog:');
    res.json({ deleted: true });
  });

  // Authoritative Offer Eligibility Simulator (uses EXACT SAME engine as Checkout)
  router.post('/admin/pim/promotions/simulate', requirePermission('marketing.manage'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = req.body as {
      items?: Array<{ productId: string; variantId: string; quantity: number; sellerOfferId?: string }>;
      division?: string;
      paymentMethod?: string;
      couponCode?: string;
      customerPhone?: string;
      nowIso?: string;
    };
    if (!Array.isArray(body.items) || body.items.length === 0) {
      res.status(400).json({ error: 'Provide at least one cart item to simulate promotions' });
      return;
    }
    const db = store.snapshot();
    const allPavs = pim.listProductAttributeValues();
    const allCollections = pim.listCollections();
    const salesCounts = buildSalesCountByProduct(store);
    const colMembershipByProd = new Map<string, string[]>();
    for (const col of allCollections) {
      const members = evaluateCollectionProducts({
        collection: col,
        products: db.products,
        sellers: db.sellers,
        reviews: db.reviews,
        productAttrValues: allPavs,
        salesCountByProductId: salesCounts,
        nowIso: body.nowIso,
      });
      for (const m of members) {
        const list = colMembershipByProd.get(m.id) || [];
        list.push(col.id);
        colMembershipByProd.set(m.id, list);
      }
    }

    const lines: PromotionEvaluationLine[] = [];
    for (const item of body.items) {
      const p = db.products.find((x) => x.id === item.productId);
      const v = p?.variants.find((x) => x.id === item.variantId) || p?.variants[0];
      if (!p || !v) continue;
      const offer = item.sellerOfferId ? pim.getSellerOfferById(item.sellerOfferId) : null;
      const unitPoisha = offer ? offer.pricePoisha : bdtToPoisha(v.priceBdt);
      const qty = Math.max(1, Math.floor(Number(item.quantity || 1)));
      const attrTokens = allPavs
        .filter((r) => r.productId === p.id && (!r.variantId || r.variantId === v.id))
        .map((r) => `${r.attributeId}:${r.normalizedValue || r.rawValue}`);
      lines.push({
        productId: p.id,
        variantId: v.id,
        sellerId: offer?.sellerId || p.sellerId,
        categorySlug: p.categorySlug,
        brandId: p.brandId || null,
        tagIds: p.tagIds || [],
        collectionIds: colMembershipByProd.get(p.id) || [],
        attributeTokens: attrTokens,
        quantity: qty,
        unitPricePoisha: unitPoisha,
        lineTotalPoisha: unitPoisha * qty,
      });
    }

    const subtotalPoisha = lines.reduce((s, l) => s + l.lineTotalPoisha, 0);
    const deliveryEst = computeDeliveryEstimateForDivision(
      body.division || 'Dhaka Metro',
      db.shippingZones,
      poishaToBdt(subtotalPoisha),
      false
    );
    const custPhone = (body.customerPhone || '').trim();
    const customerOrderCount = custPhone
      ? db.orders.filter((o) => o.phone === custPhone).length
      : 0;
    const customerUsageByPromoId = custPhone
      ? pim.getCustomerPromotionUsageCounts(custPhone)
      : {};

    const ctx: PromotionEvaluationContext = {
      lines,
      subtotalPoisha,
      deliveryFeePoisha: bdtToPoisha(deliveryEst.feeBdt),
      deliveryZone: body.division || 'Dhaka Metro',
      paymentMethod: body.paymentMethod || 'COD',
      couponCode: body.couponCode || null,
      customerPhone: custPhone || null,
      customerOrderCount,
      customerUsageByPromoId,
      nowIso: body.nowIso,
    };

    const result = calculatePromotionsForCart(pim.listPromotionRules(), ctx);
    res.json({
      subtotalBdt: poishaToBdt(subtotalPoisha),
      deliveryFeeBdt: deliveryEst.feeBdt,
      ...result,
      finalPayableBdt: poishaToBdt(
        Math.max(0, subtotalPoisha - result.totalDiscountPoisha) +
          Math.max(0, bdtToPoisha(deliveryEst.feeBdt) - result.totalShippingDiscountPoisha)
      ),
    });
  });

  // =========================================================================
  // 8. PRODUCT BUNDLES & MULTIPACKS (DAG CYCLE PREVENTION + VIRTUAL STOCK)
  // =========================================================================
  router.post('/admin/pim/bundles', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = req.body as Partial<ProductBundleRecord> & { fixedPriceBdt?: number | null };
    if (!body.bundleProductId || !body.titleEn?.trim() || !Array.isArray(body.components) || body.components.length === 0) {
      res.status(400).json({ error: 'bundleProductId, titleEn, and at least one bundle component are required' });
      return;
    }
    const db = store.snapshot();
    if (!db.products.some((p) => p.id === body.bundleProductId)) {
      res.status(404).json({ error: 'Parent bundleProductId does not exist' });
      return;
    }
    const compProductIds = body.components.map((c) => c.componentProductId);
    if (wouldCreateBundleCycle(body.bundleProductId, compProductIds, pim.listProductBundles())) {
      res.status(400).json({ error: 'Circular bundle reference detected. A bundle cannot contain itself directly or indirectly.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const bundleId = body.id?.trim() || generateSecureId('bndl');
    try {
      const saved = pim.upsertProductBundle({
        id: bundleId,
        bundleProductId: body.bundleProductId,
        slug: normalizeSlug(body.slug || body.titleEn),
        titleEn: body.titleEn.trim(),
        titleBn: (body.titleBn || body.titleEn).trim(),
        bundleType: body.bundleType || 'FIXED',
        sourceType: body.sourceType === 'MANUFACTURER' ? 'MANUFACTURER' : 'MERCHANT',
        pricingMethod: body.pricingMethod || 'PERCENT_OFF',
        fixedPricePoisha:
          body.fixedPricePoisha !== undefined
            ? body.fixedPricePoisha
            : body.fixedPriceBdt !== undefined && body.fixedPriceBdt !== null
              ? bdtToPoisha(Number(body.fixedPriceBdt))
              : null,
        discountValue: Math.max(0, Number(body.discountValue ?? 0)),
        startsAt: body.startsAt || null,
        endsAt: body.endsAt || null,
        status: body.status || 'ACTIVE',
        components: body.components.map((c, idx) => ({
          id: c.id?.trim() || generateSecureId('bcomp'),
          bundleId,
          componentProductId: c.componentProductId,
          defaultVariantId: c.defaultVariantId || null,
          allowedVariantIds: Array.isArray(c.allowedVariantIds) ? c.allowedVariantIds : [],
          isRequired: c.isRequired !== false,
          defaultQty: Math.max(1, Math.floor(Number(c.defaultQty ?? 1))),
          minQty: Math.max(0, Math.floor(Number(c.minQty ?? 1))),
          maxQty: Math.max(1, Math.floor(Number(c.maxQty ?? 10))),
          componentDiscountPct: Math.max(0, Math.min(100, Number(c.componentDiscountPct ?? 0))),
          sortOrder: c.sortOrder ?? idx,
        })),
        createdAt: body.createdAt || nowIso,
        updatedAt: nowIso,
      });

      const availability = computeBundleAvailabilityAndPricing({
        bundle: saved,
        products: db.products,
        sellers: db.sellers,
      });
      cache.invalidatePrefix('catalog:');
      recordActivity(req, 'UPSERT', 'product_bundle', `Saved bundle "${saved.titleEn}"`, saved.id);
      res.status(201).json({ bundle: saved, availability });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to save bundle' });
    }
  });

  router.delete('/admin/pim/bundles/:id', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const deleted = pim.deleteProductBundle(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Bundle not found' });
      return;
    }
    cache.invalidatePrefix('catalog:');
    res.json({ deleted: true });
  });

  // =========================================================================
  // 9. MANUAL & DYNAMIC COLLECTIONS
  // =========================================================================
  router.post('/admin/pim/collections', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = req.body as Partial<CollectionRecord>;
    if (!body.nameEn?.trim()) {
      res.status(400).json({ error: 'Collection nameEn is required' });
      return;
    }
    const nowIso = new Date().toISOString();
    try {
      const saved = pim.upsertCollection({
        id: body.id?.trim() || generateSecureId('col'),
        slug: normalizeSlug(body.slug || body.nameEn),
        nameEn: body.nameEn.trim(),
        nameBn: (body.nameBn || body.nameEn).trim(),
        descriptionEn: (body.descriptionEn || '').trim(),
        descriptionBn: (body.descriptionBn || '').trim(),
        mode: body.mode === 'DYNAMIC' ? 'DYNAMIC' : 'MANUAL',
        ruleGroupOp: body.ruleGroupOp === 'OR' ? 'OR' : 'AND',
        rules: Array.isArray(body.rules) ? body.rules : [],
        sortBy: body.sortBy || 'featured',
        productLimit: Math.max(1, Math.min(500, Math.floor(Number(body.productLimit ?? 48)))),
        startsAt: body.startsAt || null,
        endsAt: body.endsAt || null,
        navPlacement: body.navPlacement || 'none',
        homePlacement: Boolean(body.homePlacement),
        seoIndexable: body.seoIndexable !== false,
        status: body.status || 'ACTIVE',
        manualProductIds: Array.isArray(body.manualProductIds) ? body.manualProductIds : [],
        createdAt: body.createdAt || nowIso,
        updatedAt: nowIso,
      });
      cache.invalidatePrefix('catalog:');
      recordActivity(req, 'UPSERT', 'collection', `Saved ${saved.mode} collection "${saved.nameEn}"`, saved.id);
      res.status(201).json({ collection: saved });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to save collection' });
    }
  });

  router.delete('/admin/pim/collections/:id', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const deleted = pim.deleteCollection(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Collection not found' });
      return;
    }
    cache.invalidatePrefix('catalog:');
    res.json({ deleted: true });
  });

  // =========================================================================
  // 10. SHARED SEO METADATA & REDIRECTS
  // =========================================================================
  router.put('/admin/pim/seo/:entityType/:entityId', requirePermission('seo.manage'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const entityType = String(req.params.entityType || '').toUpperCase() as SeoEntityType;
    if (!ALLOWED_SEO_ENTITIES.has(entityType)) {
      res.status(400).json({ error: `Unsupported SEO entityType "${entityType}"` });
      return;
    }
    const body = req.body as Partial<SeoMetadataRecord>;
    if (body.ogImage && !isSafeMediaUrl(body.ogImage)) {
      res.status(400).json({ error: 'Invalid ogImage URL' });
      return;
    }
    const existing = pim.getSeoMetadata(entityType, req.params.entityId);
    const saved = pim.upsertSeoMetadata({
      id: existing?.id || generateSecureId('seo'),
      entityType,
      entityId: req.params.entityId,
      seoTitleEn: (body.seoTitleEn || '').trim().slice(0, 160),
      seoTitleBn: (body.seoTitleBn || '').trim().slice(0, 160),
      metaDescEn: (body.metaDescEn || '').trim().slice(0, 320),
      metaDescBn: (body.metaDescBn || '').trim().slice(0, 320),
      h1En: (body.h1En || '').trim().slice(0, 160),
      h1Bn: (body.h1Bn || '').trim().slice(0, 160),
      canonicalUrl: (body.canonicalUrl || '').trim().slice(0, 400),
      robotsPolicy: (body.robotsPolicy || (entityType === 'TAG' ? 'noindex, follow' : 'index, follow')).trim(),
      ogTitle: (body.ogTitle || '').trim().slice(0, 160),
      ogDesc: (body.ogDesc || '').trim().slice(0, 320),
      ogImage: (body.ogImage || '').trim(),
      sitemapEligible:
        body.sitemapEligible !== undefined ? Boolean(body.sitemapEligible) : entityType !== 'TAG',
      hreflang: body.hreflang || {},
      schemaOverrides: body.schemaOverrides || {},
      updatedAt: new Date().toISOString(),
    });
    recordActivity(req, 'UPSERT', 'seo_metadata', `Updated SEO metadata for ${entityType}:${req.params.entityId}`, saved.id);
    res.json({ seo: saved });
  });

  router.post('/admin/pim/redirects', requirePermission('seo.manage'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = req.body as {
      id?: string;
      sourcePath?: string;
      targetPath?: string;
      statusCode?: number;
      entityType?: string;
      entityId?: string | null;
    };
    const sourcePath = (body.sourcePath || '').trim();
    const targetPath = (body.targetPath || '').trim();
    if (!sourcePath.startsWith('/') || !targetPath.startsWith('/')) {
      res.status(400).json({ error: 'sourcePath and targetPath must be site-relative paths starting with /' });
      return;
    }
    if (sourcePath === targetPath) {
      res.status(400).json({ error: 'Redirect sourcePath and targetPath cannot be identical' });
      return;
    }
    try {
      const saved = pim.upsertCatalogRedirect({
        id: body.id?.trim() || generateSecureId('redir'),
        sourcePath,
        targetPath,
        statusCode: body.statusCode === 302 ? 302 : 301,
        entityType: (body.entityType || 'CUSTOM').trim().toUpperCase(),
        entityId: body.entityId ?? null,
      });
      recordActivity(req, 'UPSERT', 'catalog_redirect', `Saved ${saved.statusCode} redirect ${saved.sourcePath} -> ${saved.targetPath}`, saved.id);
      res.status(201).json({ redirect: saved });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to save redirect' });
    }
  });

  // =========================================================================
  // 11. MERCHANT FEEDS & VALIDATION REPORTS + OPTIONAL GROUNDED AI ASSISTANT
  // =========================================================================
  router.get('/admin/pim/feeds/:channel/validate', requirePermission('marketing.manage'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const raw = String(req.params.channel || '').toUpperCase();
    const channel: FeedChannel =
      raw === 'OPENAI_SHOPPING' || raw === 'META_COMMERCE' ? raw : 'GOOGLE_MERCHANT';
    const ctx = buildFeedContextFromStore(store, pim);
    const { report } = buildCanonicalFeedItems(channel, ctx);
    res.json({ report });
  });

  router.get('/feeds/google-merchant.xml', (_req: Request, res: Response) => {
    const ctx = buildFeedContextFromStore(store, pim);
    const { xml } = exportGoogleMerchantFeedXml(ctx);
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(xml);
  });

  router.get('/feeds/openai-commerce.json', (_req: Request, res: Response) => {
    const ctx = buildFeedContextFromStore(store, pim);
    const { payload } = exportOpenAiShoppingFeedJson(ctx);
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json(payload);
  });

  router.get('/feeds/meta-catalog.csv', (_req: Request, res: Response) => {
    const ctx = buildFeedContextFromStore(store, pim);
    const { csv } = exportMetaCommerceCatalogCsv(ctx);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(csv);
  });

  // Optional Grounded AI Content Assistant (Server-side only; human approval required; honest 503 if unconfigured)
  router.post('/admin/pim/ai-assist', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(503).json({
        error:
          'AI Content Assistant is not configured on this server (GEMINI_API_KEY missing). Core catalog management works 100% without AI.',
        aiConfigured: false,
      });
      return;
    }
    const { productId } = req.body as { productId?: string };
    const db = store.snapshot();
    const product = db.products.find((p) => p.id === productId);
    if (!product) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }
    // Strictly grounded draft suggestion built ONLY from verified DB attributes (requires human review before saving)
    const attrs = pim.listProductAttributeValues(product.id);
    const defsById = new Map(pim.listAttributeDefinitions().map((d) => [d.id, d]));
    const verifiedFacts = attrs
      .map((a) => {
        const d = defsById.get(a.attributeId);
        return d ? `${d.nameEn}: ${a.normalizedValue || a.rawValue}` : null;
      })
      .filter(Boolean);

    res.json({
      requiresHumanApproval: true,
      groundedFactsUsed: verifiedFacts,
      draftSuggestions: {
        seoTitleEn: `${product.titleEn} | ${product.categoryEn} — BahariMart Bangladesh`.slice(0, 68),
        metaDescEn: `${product.titleEn} by ${product.sellerName}. ${verifiedFacts.slice(0, 3).join(', ')}. Genuine delivery across 64 districts of Bangladesh.`.slice(0, 155),
        highlightsEn: verifiedFacts.length > 0 ? verifiedFacts : [product.subtitleEn || product.categoryEn],
      },
    });
  });

  // =========================================================================
  // 12. PUBLIC CATALOG DISCOVERY, COMPARISON, MULTI-SELLER OFFERS, BUNDLES,
  //     COLLECTIONS, BRANDS & AGENTIC COMMERCE PROTOCOL (ACP/UCP) APIS
  // =========================================================================
  router.get('/catalog/products/:slugOrId/pim', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'public, max-age=30');
    const db = store.snapshot();
    const product = db.products.find(
      (p) => (p.slug === req.params.slugOrId || p.id === req.params.slugOrId) && isProductPublishable(p, db.sellers)
    );
    if (!product) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }

    const groups = new Map(pim.listAttributeGroups().map((g) => [g.id, g]));
    const defs = new Map(pim.listAttributeDefinitions().map((d) => [d.id, d]));
    const vals = new Map(pim.listAttributeValues().map((v) => [v.id, v]));
    const pavs = pim.listProductAttributeValues(product.id);

    const specifications = pavs
      .map((r) => {
        const def = defs.get(r.attributeId);
        if (!def || !def.isPublic) return null;
        const grp = def.groupId ? groups.get(def.groupId) : undefined;
        const cv = r.valueId ? vals.get(r.valueId) : undefined;
        return {
          attributeId: def.id,
          code: def.code,
          nameEn: def.nameEn,
          nameBn: def.nameBn,
          groupNameEn: grp?.nameEn || 'General Specifications',
          groupNameBn: grp?.nameBn || 'সাধারণ বিবরণ',
          variantId: r.variantId,
          valueId: r.valueId,
          valueEn: cv?.labelEn || r.normalizedValue || r.rawValue,
          valueBn: cv?.labelBn || cv?.labelEn || r.normalizedValue || r.rawValue,
          numericValue: r.numericValue,
          unit: r.unit || def.unit,
          hexColor: cv?.hexColor || null,
          isVariation: def.isVariation,
          schemaProperty: def.schemaProperty,
        };
      })
      .filter(Boolean);

    const sellerById = new Map(db.sellers.map((s) => [s.id, s]));
    const sellerOffers = pim
      .listSellerOffers({ productId: product.id })
      .filter((o) => o.status === 'ACTIVE' && sellerById.get(o.sellerId)?.status === 'ACTIVE')
      .map((o) => {
        const s = sellerById.get(o.sellerId);
        return {
          ...o,
          priceBdt: poishaToBdt(o.pricePoisha),
          compareAtBdt: o.compareAtPoisha ? poishaToBdt(o.compareAtPoisha) : null,
          availableStock: o.unlimitedStock ? 999999 : Math.max(0, o.stock - o.reservedStock),
          sellerName: s?.storeName || 'Verified Seller',
          sellerNameBn: s?.storeNameBn || s?.storeName || 'ভেরিফায়েড সেলার',
          sellerSlug: s?.slug || '',
          sellerVerified: Boolean(s?.verified),
          sellerCity: s?.city || 'Dhaka',
          warrantyEn: o.warrantyText || null,
          warrantyBn: o.warrantyText || null,
          condition: o.conditionGrade,
        };
      });

    const specGroupsMap = new Map<
      string,
      {
        groupId: string;
        nameEn: string;
        nameBn: string;
        items: Array<{
          attributeId: string;
          code: string;
          nameEn: string;
          nameBn: string;
          valueEn: string;
          valueBn: string;
          unit: string | null;
          isVariantLevel: boolean;
        }>;
      }
    >();
    for (const s of specifications) {
      if (!s) continue;
      const gKey = s.groupNameEn;
      let grp = specGroupsMap.get(gKey);
      if (!grp) {
        grp = {
          groupId: gKey.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
          nameEn: s.groupNameEn,
          nameBn: s.groupNameBn,
          items: [],
        };
        specGroupsMap.set(gKey, grp);
      }
      grp.items.push({
        attributeId: s.attributeId,
        code: s.code,
        nameEn: s.nameEn,
        nameBn: s.nameBn,
        valueEn: s.valueEn,
        valueBn: s.valueBn,
        unit: s.unit,
        isVariantLevel: Boolean(s.variantId),
      });
    }
    const specGroups = Array.from(specGroupsMap.values());

    const bundle = pim.getBundleByProductId(product.id);
    const prodByAllId = new Map(db.products.map((p) => [p.id, p]));
    const bundleDetail = bundle
      ? (() => {
          const availability = computeBundleAvailabilityAndPricing({
            bundle,
            products: db.products,
            sellers: db.sellers,
          });
          return {
            id: bundle.id,
            slug: bundle.slug,
            nameEn: bundle.titleEn,
            nameBn: bundle.titleBn,
            bundleType: bundle.bundleType,
            virtualStock: availability.virtualStock,
            available: availability.available,
            bundlePriceBdt: poishaToBdt(availability.bundlePricePoisha),
            componentSumBdt: poishaToBdt(availability.componentSumPoisha),
            savingsBdt: poishaToBdt(availability.savingsPoisha),
            savingsPct: availability.savingsPct,
            components: availability.resolvedComponents.map((c) => {
              const cp = prodByAllId.get(c.productId);
              return {
                componentProductId: c.productId,
                componentVariantId: c.variantId,
                quantity: c.quantity,
                titleEn: c.titleEn,
                titleBn: c.titleBn,
                slug: cp?.slug || '',
              };
            }),
            bundle,
            availability,
          };
        })()
      : null;

    const relRows = pim.listProductRelationships(product.id);
    const prodById = new Map(db.products.filter((p) => isProductPublishable(p, db.sellers)).map((p) => [p.id, p]));
    const relationships = relRows
      .map((r) => {
        const target = prodById.get(r.targetProductId);
        if (!target) return null;
        return {
          relationType: r.relationType,
          product: target,
        };
      })
      .filter(Boolean);

    res.json({
      productId: product.id,
      specGroups,
      specifications,
      sellerOffers,
      bundle: bundleDetail,
      relationships,
    });
  });

  const handleCatalogCompare = (rawIds: string[], res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const cleanIds = Array.from(new Set(rawIds.map((id) => id.trim()).filter(Boolean)));
    if (cleanIds.length < 2 || cleanIds.length > 6) {
      res.status(400).json({ error: 'Select between 2 and 6 products to compare.' });
      return;
    }
    const db = store.snapshot();
    const selected = cleanIds
      .map((id) => db.products.find((p) => (p.id === id || p.slug === id) && isProductPublishable(p, db.sellers)))
      .filter((p): p is NonNullable<typeof p> => Boolean(p));
    if (selected.length < 2) {
      res.status(404).json({ error: 'At least two publishable products are required for comparison.' });
      return;
    }
    const matrix = buildCategoryAwareComparison({
      products: selected,
      categories: db.categories,
      brands: db.brands,
      sellers: db.sellers,
      reviews: db.reviews,
      attributeGroups: pim.listAttributeGroups(),
      attributeDefinitions: pim.listAttributeDefinitions(),
      attributeValues: pim.listAttributeValues(),
      productAttrValues: pim.listProductAttributeValues(),
      sellerOffers: pim.listSellerOffers(),
    });
    res.json(matrix);
  };

  router.get('/catalog/compare', (req: Request, res: Response) => {
    const raw = typeof req.query.ids === 'string' ? req.query.ids.split(',') : [];
    handleCatalogCompare(raw, res);
  });

  router.post('/catalog/compare', (req: Request, res: Response) => {
    const { productIds } = req.body as { productIds?: unknown };
    const raw = Array.isArray(productIds)
      ? productIds.filter((id): id is string => typeof id === 'string')
      : [];
    handleCatalogCompare(raw, res);
  });

  router.get('/catalog/collections/:slug', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'public, max-age=30');
    const col = pim.listCollections().find((c) => c.slug === req.params.slug && c.status === 'ACTIVE');
    if (!col) {
      res.status(404).json({ error: 'Collection not found' });
      return;
    }
    const db = store.snapshot();
    const products = evaluateCollectionProducts({
      collection: col,
      products: db.products,
      sellers: db.sellers,
      reviews: db.reviews,
      productAttrValues: pim.listProductAttributeValues(),
      sellerOffers: pim.listSellerOffers(),
      salesCountByProductId: buildSalesCountByProduct(store),
    });
    res.json({ collection: col, products, total: products.length });
  });

  router.get('/catalog/collections', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'public, max-age=60');
    const active = pim.listCollections().filter((c) => c.status === 'ACTIVE');
    res.json({ collections: active });
  });

  router.get('/catalog/brands/:slug', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'public, max-age=60');
    const db = store.snapshot();
    const brand = db.brands.find((b) => b.slug === req.params.slug);
    if (!brand) {
      res.status(404).json({ error: 'Brand not found' });
      return;
    }
    const products = db.products.filter((p) => p.brandId === brand.id && isProductPublishable(p, db.sellers));
    res.json({ brand, products, total: products.length });
  });

  router.get('/catalog/bundles/:slug', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'public, max-age=30');
    const bundle = pim.getBundleBySlug(req.params.slug);
    if (!bundle || bundle.status !== 'ACTIVE') {
      res.status(404).json({ error: 'Bundle not found' });
      return;
    }
    const db = store.snapshot();
    const availability = computeBundleAvailabilityAndPricing({
      bundle,
      products: db.products,
      sellers: db.sellers,
    });
    res.json({ bundle, availability });
  });

  router.get('/catalog/offers/:slug', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'public, max-age=30');
    const promo = pim
      .listPromotionRules()
      .find((p) => p.slug === req.params.slug && p.status === 'ACTIVE' && p.publicVisible);
    if (!promo) {
      res.status(404).json({ error: 'Offer not found' });
      return;
    }
    res.json({ promotion: promo });
  });

  // Agentic Commerce Protocol (ACP/UCP) Versioned Discovery & Live Quote Adapter
  router.get('/agent-commerce/manifest.json', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'public, max-age=300');
    const db = store.snapshot();
    const baseUrl = (process.env.APP_URL || db.seoConfig?.canonicalBaseUrl || 'https://baharimart.com').replace(/\/+$/, '');
    res.json({
      protocol: 'baharimart-acp-ucp',
      version: '1.0.0',
      merchant: {
        name: 'BahariMart Bangladesh',
        country: 'BD',
        currency: 'BDT',
        languages: ['en', 'bn'],
        timezone: 'Asia/Dhaka',
      },
      endpoints: {
        catalogSearch: `${baseUrl}/api/v1/catalog/products`,
        productDetail: `${baseUrl}/api/v1/catalog/products/{slug}/pim`,
        productCompare: `${baseUrl}/api/v1/catalog/compare`,
        liveQuoteAndStock: `${baseUrl}/api/v1/agent-commerce/quote`,
        checkoutCreate: `${baseUrl}/api/v1/orders`,
        feeds: {
          googleMerchantXml: `${baseUrl}/api/v1/feeds/google-merchant.xml`,
          openAiShoppingJson: `${baseUrl}/api/v1/feeds/openai-commerce.json`,
          metaCatalogCsv: `${baseUrl}/api/v1/feeds/meta-catalog.csv`,
        },
      },
      capabilities: {
        realTimeStockVerification: true,
        multiVendorOffers: true,
        bangladeshDivisionDeliveryEstimation: true,
        supportedPaymentMethods: db.paymentGateways.filter((g) => g.enabled).map((g) => g.id),
      },
    });
  });

  router.post('/agent-commerce/quote', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = req.body as {
      items?: Array<{ productId: string; variantId: string; quantity: number; sellerOfferId?: string }>;
      division?: string;
      couponCode?: string;
      paymentMethod?: string;
    };
    if (!Array.isArray(body.items) || body.items.length === 0) {
      res.status(400).json({ error: 'items array is required' });
      return;
    }
    const db = store.snapshot();
    const lines: Array<Record<string, unknown>> = [];
    const evalLines: PromotionEvaluationLine[] = [];
    let allAvailable = true;

    for (const item of body.items) {
      const p = db.products.find((x) => x.id === item.productId && isProductPublishable(x, db.sellers));
      const v = p?.variants.find((x) => x.id === item.variantId);
      if (!p || !v) {
        allAvailable = false;
        lines.push({ productId: item.productId, variantId: item.variantId, available: false, reason: 'Unavailable' });
        continue;
      }
      const offer = item.sellerOfferId ? pim.getSellerOfferById(item.sellerOfferId) : null;
      const qty = Math.max(1, Math.floor(Number(item.quantity || 1)));
      const avail = offer
        ? offer.unlimitedStock
          ? 999999
          : Math.max(0, offer.stock - offer.reservedStock)
        : v.unlimitedStock
          ? 999999
          : Math.max(0, v.stock - v.reservedStock);
      const ok = avail >= qty;
      if (!ok) allAvailable = false;
      const unitPoisha = offer ? offer.pricePoisha : bdtToPoisha(v.priceBdt);
      lines.push({
        productId: p.id,
        variantId: v.id,
        sellerOfferId: offer?.id || null,
        sku: offer?.sellerSku || v.sku,
        titleEn: p.titleEn,
        unitPriceBdt: poishaToBdt(unitPoisha),
        quantity: qty,
        available: ok,
        availableStock: avail,
        lineTotalBdt: poishaToBdt(unitPoisha * qty),
      });
      evalLines.push({
        productId: p.id,
        variantId: v.id,
        sellerId: offer?.sellerId || p.sellerId,
        categorySlug: p.categorySlug,
        brandId: p.brandId || null,
        tagIds: p.tagIds || [],
        collectionIds: [],
        attributeTokens: [],
        quantity: qty,
        unitPricePoisha: unitPoisha,
        lineTotalPoisha: unitPoisha * qty,
      });
    }

    const subtotalPoisha = evalLines.reduce((s, l) => s + l.lineTotalPoisha, 0);
    const delivery = computeDeliveryEstimateForDivision(
      body.division || 'Dhaka Metro',
      db.shippingZones,
      poishaToBdt(subtotalPoisha),
      false
    );
    const promoResult = calculatePromotionsForCart(pim.listPromotionRules(), {
      lines: evalLines,
      subtotalPoisha,
      deliveryFeePoisha: bdtToPoisha(delivery.feeBdt),
      deliveryZone: delivery.division,
      paymentMethod: body.paymentMethod || 'COD',
      couponCode: body.couponCode || null,
    });

    res.json({
      verifiedAt: new Date().toISOString(),
      currency: 'BDT',
      allAvailable,
      lines,
      delivery,
      subtotalBdt: poishaToBdt(subtotalPoisha),
      promotionDiscountBdt: promoResult.totalDiscountBdt,
      shippingDiscountBdt: promoResult.totalShippingDiscountBdt,
      totalPayableBdt: poishaToBdt(
        Math.max(0, subtotalPoisha - promoResult.totalDiscountPoisha) +
          Math.max(0, bdtToPoisha(delivery.feeBdt) - promoResult.totalShippingDiscountPoisha)
      ),
      appliedPromotions: promoResult.appliedPromotions.map((a) => ({
        id: a.promotionId,
        nameEn: a.nameEn,
        code: a.code,
        discountBdt: poishaToBdt(a.discountPoisha),
      })),
    });
  });

  return pim;
}
