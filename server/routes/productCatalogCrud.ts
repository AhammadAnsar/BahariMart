import type { Request, Response, Router } from 'express';
import type { CommerceStore } from '../db/store';
import type { ICacheProvider } from '../providers/interfaces';
import {
  extractBearerToken,
  verifyLiveSessionClaims,
  type AuthenticatedRequest,
  type SessionClaims,
} from '../auth/security';
import { cascadeDeleteProduct, isSafeMediaUrl, normalizeSlug } from '../../src/shared/cms';
import {
  cascadeDeleteAttribute,
  cascadeDeleteBrand,
  cascadeDeleteCategory,
  cascadeDeleteSizeGuide,
  cleanupProductCatalogRelations,
  computeReviewStats,
  resolveSizeGuideForProduct,
  validateSizeGuideTable,
  type AttributeRecord,
  type AttributeTerm,
  type AttributeType,
  type BrandRecord,
  type CategoryRecord,
  type ProductReviewRecord,
  type ProductReviewStatus,
  type SizeGuideRecord,
  type SizeGuideUnit,
  type WishlistEntryRecord,
} from '../../src/shared/productCatalogMeta';

import type { PermissionKey } from '../../src/shared/financeAndAccess';
import { publicWriteRateLimiter } from '../security/rateLimiters';
import { PimRepository } from '../db/pimRepository';
import { wouldCreateCategoryCycle } from '../../src/shared/pimEngine';
import { generateSecureId } from '../security/crypto';

type RequireRoleMiddleware = (
  role: SessionClaims['role']
) => (req: AuthenticatedRequest, res: Response, next: () => void) => void;

type RequirePermissionMiddleware = (
  perm: PermissionKey
) => (req: AuthenticatedRequest, res: Response, next: () => void) => void;

const ALLOWED_ATTR_TYPES = new Set<AttributeType>(['select', 'color', 'size', 'text']);
const ALLOWED_SIZE_UNITS = new Set<SizeGuideUnit>(['cm', 'inch', 'g', 'pages']);
const ALLOWED_REVIEW_STATUSES = new Set<ProductReviewStatus>(['APPROVED', 'PENDING', 'SPAM']);

function sanitizeTerms(rawTerms: unknown): AttributeTerm[] {
  if (!Array.isArray(rawTerms)) return [];
  const seen = new Set<string>();
  const out: AttributeTerm[] = [];
  for (let i = 0; i < rawTerms.length; i++) {
    const item = rawTerms[i] as Partial<AttributeTerm> | string;
    const labelEn =
      typeof item === 'string'
        ? item.trim()
        : typeof item?.labelEn === 'string'
          ? item.labelEn.trim()
          : '';
    if (!labelEn) continue;
    const labelBn =
      typeof item === 'object' && item && typeof item.labelBn === 'string' && item.labelBn.trim()
        ? item.labelBn.trim()
        : labelEn;
    const slug = normalizeSlug(
      typeof item === 'object' && item && typeof item.slug === 'string' && item.slug.trim()
        ? item.slug
        : labelEn
    );
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);
    const swatchRaw =
      typeof item === 'object' && item && typeof item.swatchColor === 'string'
        ? item.swatchColor.trim()
        : '';
    const swatchColor = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(swatchRaw) ? swatchRaw : undefined;
    out.push({
      id:
        typeof item === 'object' && item && typeof item.id === 'string' && item.id.trim()
          ? item.id.trim()
          : `term-${Date.now().toString(36)}-${i}`,
      labelEn,
      labelBn,
      slug,
      swatchColor,
    });
  }
  return out;
}

export function registerProductCatalogCrudRoutes(
  router: Router,
  deps: {
    store: CommerceStore;
    cache: ICacheProvider;
    requireRole: RequireRoleMiddleware;
    requirePermission: RequirePermissionMiddleware;
  }
): void {
  const { store, cache, requirePermission } = deps;

  // ---------------------------------------------------------------------------
  // PRODUCTS BULK ACTIONS (Publish / Set Draft / Delete Selected)
  // ---------------------------------------------------------------------------
  router.post(
    '/admin/products/bulk',
    requirePermission('commerce.write'),
    (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const { ids, action } = req.body as {
        ids?: unknown;
        action?: 'publish' | 'draft' | 'delete';
      };

      if (!Array.isArray(ids) || ids.length === 0 || ids.length > 100) {
        res.status(400).json({ error: 'Select between 1 and 100 products for bulk action' });
        return;
      }
      if (action !== 'publish' && action !== 'draft' && action !== 'delete') {
        res.status(400).json({ error: 'Invalid bulk action (must be publish, draft, or delete)' });
        return;
      }

      const cleanIds = Array.from(
        new Set(ids.filter((id): id is string => typeof id === 'string' && id.trim().length > 0))
      );

      const affected = store.mutate((draft) => {
        let count = 0;
        if (action === 'delete') {
          for (const id of cleanIds) {
            if (cascadeDeleteProduct(draft, id)) {
              cleanupProductCatalogRelations(draft, id);
              count += 1;
            }
          }
        } else {
          const nextActive = action === 'publish';
          for (const prod of draft.products) {
            if (cleanIds.includes(prod.id)) {
              prod.active = nextActive;
              count += 1;
            }
          }
        }
        return count;
      });

      cache.invalidatePrefix('catalog:');
      res.json({ action, affected });
    }
  );

  // ---------------------------------------------------------------------------
  // BRANDS — Add, Edit, Delete
  // ---------------------------------------------------------------------------
  router.post('/admin/brands', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = req.body as Partial<BrandRecord>;
    if (!body.nameEn?.trim() && !body.nameBn?.trim()) {
      res.status(400).json({ error: 'Brand name is required' });
      return;
    }
    if (body.logoUrl && !isSafeMediaUrl(body.logoUrl)) {
      res.status(400).json({ error: 'Invalid brand logo URL' });
      return;
    }
    if (body.website && !isSafeMediaUrl(body.website)) {
      res.status(400).json({ error: 'Invalid brand website URL' });
      return;
    }

    try {
      const created = store.mutate((draft) => {
        const slug = normalizeSlug(body.slug || body.nameEn || body.nameBn || '');
        if (!slug) throw new Error('Valid brand slug is required');
        if (draft.brands.some((b) => b.slug === slug)) {
          throw new Error(`Brand slug "${slug}" already exists`);
        }
        const nowIso = new Date().toISOString();
        const brand: BrandRecord = {
          id: `brand-${Date.now().toString(36)}`,
          slug,
          nameEn: (body.nameEn || body.nameBn || '').trim(),
          nameBn: (body.nameBn || body.nameEn || '').trim(),
          descriptionEn: (body.descriptionEn || '').trim(),
          descriptionBn: (body.descriptionBn || '').trim(),
          logoUrl: body.logoUrl?.trim() ? body.logoUrl.trim() : null,
          website: (body.website || '').trim(),
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        draft.brands.unshift(brand);
        return brand;
      });
      res.status(201).json({ brand: created });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to create brand' });
    }
  });

  router.patch('/admin/brands/:id', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { id } = req.params;
    const body = req.body as Partial<BrandRecord>;
    if (body.logoUrl !== undefined && !isSafeMediaUrl(body.logoUrl)) {
      res.status(400).json({ error: 'Invalid brand logo URL' });
      return;
    }
    if (body.website !== undefined && body.website.trim() && !isSafeMediaUrl(body.website)) {
      res.status(400).json({ error: 'Invalid brand website URL' });
      return;
    }

    try {
      const updated = store.mutate((draft) => {
        const brand = draft.brands.find((b) => b.id === id);
        if (!brand) throw new Error('Brand not found');
        if (typeof body.slug === 'string' && body.slug.trim()) {
          const nextSlug = normalizeSlug(body.slug);
          if (!nextSlug) throw new Error('Invalid brand slug');
          if (draft.brands.some((b) => b.id !== id && b.slug === nextSlug)) {
            throw new Error(`Brand slug "${nextSlug}" already exists`);
          }
          brand.slug = nextSlug;
        }
        if (typeof body.nameEn === 'string' && body.nameEn.trim()) brand.nameEn = body.nameEn.trim();
        if (typeof body.nameBn === 'string' && body.nameBn.trim()) brand.nameBn = body.nameBn.trim();
        if (typeof body.descriptionEn === 'string') brand.descriptionEn = body.descriptionEn.trim();
        if (typeof body.descriptionBn === 'string') brand.descriptionBn = body.descriptionBn.trim();
        if (body.logoUrl !== undefined) brand.logoUrl = body.logoUrl?.trim() ? body.logoUrl.trim() : null;
        if (typeof body.website === 'string') brand.website = body.website.trim();
        brand.updatedAt = new Date().toISOString();
        return brand;
      });
      res.json({ brand: updated });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to update brand' });
    }
  });

  router.delete('/admin/brands/:id', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const deleted = store.mutate((draft) => cascadeDeleteBrand(draft, req.params.id));
    if (!deleted) {
      res.status(404).json({ error: 'Brand not found' });
      return;
    }
    cache.invalidatePrefix('catalog:');
    res.json({ deleted: true, id: req.params.id });
  });

  // ---------------------------------------------------------------------------
  // CATEGORIES — Add, Edit, Delete (Hierarchical with Parent Support)
  // ---------------------------------------------------------------------------
  router.post('/admin/categories', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = req.body as Partial<CategoryRecord>;
    if (!body.nameEn?.trim() && !body.nameBn?.trim()) {
      res.status(400).json({ error: 'Category name is required' });
      return;
    }
    if (body.imageUrl && !isSafeMediaUrl(body.imageUrl)) {
      res.status(400).json({ error: 'Invalid category image URL' });
      return;
    }

    try {
      const created = store.mutate((draft) => {
        const slug = normalizeSlug(body.slug || body.nameEn || body.nameBn || '');
        if (!slug) throw new Error('Valid category slug is required');
        if (draft.categories.some((c) => c.slug === slug)) {
          throw new Error(`Category slug "${slug}" already exists`);
        }
        const parentId =
          body.parentId && draft.categories.some((c) => c.id === body.parentId)
            ? body.parentId
            : null;
        const nowIso = new Date().toISOString();
        const category: CategoryRecord = {
          id: `cat-${Date.now().toString(36)}`,
          slug,
          nameEn: (body.nameEn || body.nameBn || '').trim(),
          nameBn: (body.nameBn || body.nameEn || '').trim(),
          parentId,
          descriptionEn: (body.descriptionEn || '').trim(),
          descriptionBn: (body.descriptionBn || '').trim(),
          imageUrl: body.imageUrl?.trim() ? body.imageUrl.trim() : null,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        draft.categories.push(category);
        return category;
      });
      cache.invalidatePrefix('catalog:');
      res.status(201).json({ category: created });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to create category' });
    }
  });

  router.patch('/admin/categories/:id', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { id } = req.params;
    const body = req.body as Partial<CategoryRecord>;
    if (body.imageUrl !== undefined && !isSafeMediaUrl(body.imageUrl)) {
      res.status(400).json({ error: 'Invalid category image URL' });
      return;
    }

    try {
      let changedSlug: { from: string; to: string; id: string } | null = null;
      const updated = store.mutate((draft) => {
        const cat = draft.categories.find((c) => c.id === id);
        if (!cat) throw new Error('Category not found');
        const oldSlug = cat.slug;
        if (typeof body.slug === 'string' && body.slug.trim()) {
          const nextSlug = normalizeSlug(body.slug);
          if (!nextSlug) throw new Error('Invalid category slug');
          if (draft.categories.some((c) => c.id !== id && c.slug === nextSlug)) {
            throw new Error(`Category slug "${nextSlug}" already exists`);
          }
          cat.slug = nextSlug;
        }
        if (typeof body.nameEn === 'string' && body.nameEn.trim()) cat.nameEn = body.nameEn.trim();
        if (typeof body.nameBn === 'string' && body.nameBn.trim()) cat.nameBn = body.nameBn.trim();
        if (body.parentId !== undefined) {
          if (!body.parentId) {
            cat.parentId = null;
          } else if (wouldCreateCategoryCycle(id, body.parentId, draft.categories)) {
            throw new Error('Circular category hierarchy is not allowed');
          } else if (draft.categories.some((c) => c.id === body.parentId)) {
            cat.parentId = body.parentId;
          }
        }
        if (typeof body.descriptionEn === 'string') cat.descriptionEn = body.descriptionEn.trim();
        if (typeof body.descriptionBn === 'string') cat.descriptionBn = body.descriptionBn.trim();
        if (body.imageUrl !== undefined) cat.imageUrl = body.imageUrl?.trim() ? body.imageUrl.trim() : null;
        cat.updatedAt = new Date().toISOString();

        if (oldSlug !== cat.slug) {
          changedSlug = { from: oldSlug, to: cat.slug, id: cat.id };
        }

        // Sync renamed category across matching products
        for (const prod of draft.products) {
          if (prod.categorySlug === oldSlug) {
            prod.categorySlug = cat.slug;
            prod.categoryEn = cat.nameEn;
            prod.categoryBn = cat.nameBn;
          }
        }
        return cat;
      });
      if (changedSlug) {
        const pim = new PimRepository(store.sql);
        const slugChange = changedSlug as { from: string; to: string; id: string };
        pim.upsertCatalogRedirect({
          id: generateSecureId('redir'),
          entityType: 'CATEGORY',
          entityId: slugChange.id,
          sourcePath: `/category/${slugChange.from}`,
          targetPath: `/category/${slugChange.to}`,
          statusCode: 301,
        });
      }
      cache.invalidatePrefix('catalog:');
      res.json({ category: updated });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to update category' });
    }
  });

  router.delete('/admin/categories/:id', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const deleted = store.mutate((draft) => cascadeDeleteCategory(draft, req.params.id));
    if (!deleted) {
      res.status(404).json({ error: 'Category not found' });
      return;
    }
    cache.invalidatePrefix('catalog:');
    res.json({ deleted: true, id: req.params.id });
  });

  // ---------------------------------------------------------------------------
  // ATTRIBUTES — Add, Edit, Delete (with Terms & Swatches)
  // ---------------------------------------------------------------------------
  router.post('/admin/attributes', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = req.body as Partial<AttributeRecord>;
    if (!body.nameEn?.trim() && !body.nameBn?.trim()) {
      res.status(400).json({ error: 'Attribute name is required' });
      return;
    }

    try {
      const created = store.mutate((draft) => {
        const slug = normalizeSlug(body.slug || body.nameEn || body.nameBn || '');
        if (!slug) throw new Error('Valid attribute slug is required');
        if (draft.attributes.some((a) => a.slug === slug)) {
          throw new Error(`Attribute slug "${slug}" already exists`);
        }
        const nowIso = new Date().toISOString();
        const attr: AttributeRecord = {
          id: `attr-${Date.now().toString(36)}`,
          slug,
          nameEn: (body.nameEn || body.nameBn || '').trim(),
          nameBn: (body.nameBn || body.nameEn || '').trim(),
          type: body.type && ALLOWED_ATTR_TYPES.has(body.type) ? body.type : 'select',
          terms: sanitizeTerms(body.terms),
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        draft.attributes.unshift(attr);
        return attr;
      });
      res.status(201).json({ attribute: created });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to create attribute' });
    }
  });

  router.patch('/admin/attributes/:id', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { id } = req.params;
    const body = req.body as Partial<AttributeRecord>;
    try {
      const updated = store.mutate((draft) => {
        const attr = draft.attributes.find((a) => a.id === id);
        if (!attr) throw new Error('Attribute not found');
        if (typeof body.slug === 'string' && body.slug.trim()) {
          const nextSlug = normalizeSlug(body.slug);
          if (!nextSlug) throw new Error('Invalid attribute slug');
          if (draft.attributes.some((a) => a.id !== id && a.slug === nextSlug)) {
            throw new Error(`Attribute slug "${nextSlug}" already exists`);
          }
          attr.slug = nextSlug;
        }
        if (typeof body.nameEn === 'string' && body.nameEn.trim()) attr.nameEn = body.nameEn.trim();
        if (typeof body.nameBn === 'string' && body.nameBn.trim()) attr.nameBn = body.nameBn.trim();
        if (body.type && ALLOWED_ATTR_TYPES.has(body.type)) attr.type = body.type;
        if (body.terms !== undefined) attr.terms = sanitizeTerms(body.terms);
        attr.updatedAt = new Date().toISOString();
        return attr;
      });
      res.json({ attribute: updated });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to update attribute' });
    }
  });

  router.delete('/admin/attributes/:id', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const deleted = store.mutate((draft) => cascadeDeleteAttribute(draft, req.params.id));
    if (!deleted) {
      res.status(404).json({ error: 'Attribute not found' });
      return;
    }
    res.json({ deleted: true, id: req.params.id });
  });

  // ---------------------------------------------------------------------------
  // SIZE GUIDES — Add, Edit, Delete (Structured Measurement Tables)
  // ---------------------------------------------------------------------------
  router.post('/admin/size-guides', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = req.body as Partial<SizeGuideRecord>;
    if (!body.titleEn?.trim() && !body.titleBn?.trim()) {
      res.status(400).json({ error: 'Size guide title is required' });
      return;
    }
    const tableCheck = validateSizeGuideTable(body.columns, body.rows);
    if (!tableCheck.valid) {
      res.status(400).json({ error: tableCheck.error || 'Invalid size guide table' });
      return;
    }

    try {
      const created = store.mutate((draft) => {
        const slug = normalizeSlug(body.slug || body.titleEn || body.titleBn || '');
        if (!slug) throw new Error('Valid slug is required');
        if (draft.sizeGuides.some((sg) => sg.slug === slug)) {
          throw new Error(`Size guide slug "${slug}" already exists`);
        }
        const nowIso = new Date().toISOString();
        const catSlugs = Array.isArray(body.categorySlugs)
          ? Array.from(new Set(body.categorySlugs.map((s) => normalizeSlug(String(s))).filter(Boolean)))
          : [];
        const guide: SizeGuideRecord = {
          id: `sg-${Date.now().toString(36)}`,
          slug,
          titleEn: (body.titleEn || body.titleBn || '').trim(),
          titleBn: (body.titleBn || body.titleEn || '').trim(),
          unit: body.unit && ALLOWED_SIZE_UNITS.has(body.unit) ? body.unit : 'cm',
          categorySlugs: catSlugs,
          columns: tableCheck.columns,
          rows: tableCheck.rows,
          notes: (body.notes || '').trim(),
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        draft.sizeGuides.unshift(guide);
        return guide;
      });
      res.status(201).json({ sizeGuide: created });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to create size guide' });
    }
  });

  router.patch('/admin/size-guides/:id', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { id } = req.params;
    const body = req.body as Partial<SizeGuideRecord>;
    try {
      const updated = store.mutate((draft) => {
        const guide = draft.sizeGuides.find((sg) => sg.id === id);
        if (!guide) throw new Error('Size guide not found');
        if (typeof body.slug === 'string' && body.slug.trim()) {
          const nextSlug = normalizeSlug(body.slug);
          if (!nextSlug) throw new Error('Invalid slug');
          if (draft.sizeGuides.some((sg) => sg.id !== id && sg.slug === nextSlug)) {
            throw new Error(`Size guide slug "${nextSlug}" already exists`);
          }
          guide.slug = nextSlug;
        }
        if (typeof body.titleEn === 'string' && body.titleEn.trim()) guide.titleEn = body.titleEn.trim();
        if (typeof body.titleBn === 'string' && body.titleBn.trim()) guide.titleBn = body.titleBn.trim();
        if (body.unit && ALLOWED_SIZE_UNITS.has(body.unit)) guide.unit = body.unit;
        if (Array.isArray(body.categorySlugs)) {
          guide.categorySlugs = Array.from(
            new Set(body.categorySlugs.map((s) => normalizeSlug(String(s))).filter(Boolean))
          );
        }
        if (body.columns !== undefined || body.rows !== undefined) {
          const tableCheck = validateSizeGuideTable(
            body.columns ?? guide.columns,
            body.rows ?? guide.rows
          );
          if (!tableCheck.valid) {
            throw new Error(tableCheck.error || 'Invalid size guide table');
          }
          guide.columns = tableCheck.columns;
          guide.rows = tableCheck.rows;
        }
        if (typeof body.notes === 'string') guide.notes = body.notes.trim();
        guide.updatedAt = new Date().toISOString();
        return guide;
      });
      res.json({ sizeGuide: updated });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to update size guide' });
    }
  });

  router.delete('/admin/size-guides/:id', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const deleted = store.mutate((draft) => cascadeDeleteSizeGuide(draft, req.params.id));
    if (!deleted) {
      res.status(404).json({ error: 'Size guide not found' });
      return;
    }
    res.json({ deleted: true, id: req.params.id });
  });

  // ---------------------------------------------------------------------------
  // REVIEWS — Admin Moderation, Reply, Add & Delete + Public Storefront Sync
  // ---------------------------------------------------------------------------
  router.post('/admin/reviews', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = req.body as Partial<ProductReviewRecord>;
    if (!body.productId?.trim()) {
      res.status(400).json({ error: 'Product selection is required' });
      return;
    }
    if (!body.authorName?.trim() || body.authorName.trim().length < 2) {
      res.status(400).json({ error: 'Reviewer name must be at least 2 characters' });
      return;
    }
    const rating = Math.round(Number(body.rating ?? 5));
    if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
      res.status(400).json({ error: 'Rating must be between 1 and 5 stars' });
      return;
    }
    if (!body.comment?.trim() || body.comment.trim().length < 3) {
      res.status(400).json({ error: 'Review comment must be at least 3 characters' });
      return;
    }

    try {
      const created = store.mutate((draft) => {
        if (!draft.products.some((p) => p.id === body.productId)) {
          throw new Error('Selected product does not exist');
        }
        const nowIso = new Date().toISOString();
        const review: ProductReviewRecord = {
          id: `rev-${Date.now().toString(36)}`,
          productId: body.productId!,
          authorName: body.authorName!.trim().slice(0, 80),
          authorEmail: (body.authorEmail || '').trim().slice(0, 120),
          rating,
          comment: body.comment!.trim().slice(0, 1000),
          status:
            body.status && ALLOWED_REVIEW_STATUSES.has(body.status) ? body.status : 'APPROVED',
          // D09: Never allow manual spoofing of verifiedPurchase; derive strictly from delivered orders
          verifiedPurchase: false,
          adminReply: (body.adminReply || '').trim().slice(0, 600),
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        draft.reviews.unshift(review);
        return review;
      });
      res.status(201).json({ review: created });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to create review' });
    }
  });

  router.patch('/admin/reviews/:id', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { id } = req.params;
    const body = req.body as Partial<ProductReviewRecord>;
    try {
      const updated = store.mutate((draft) => {
        const rev = draft.reviews.find((r) => r.id === id);
        if (!rev) throw new Error('Review not found');
        if (body.status && ALLOWED_REVIEW_STATUSES.has(body.status)) rev.status = body.status;
        if (typeof body.adminReply === 'string') rev.adminReply = body.adminReply.trim().slice(0, 600);
        if (typeof body.comment === 'string' && body.comment.trim().length >= 3) {
          rev.comment = body.comment.trim().slice(0, 1000);
        }
        if (typeof body.rating === 'number' && Number.isFinite(body.rating) && body.rating >= 1 && body.rating <= 5) {
          rev.rating = Math.round(body.rating);
        }
        // D09: verifiedPurchase is immutable server-derived evidence and cannot be overridden via admin PATCH
        rev.updatedAt = new Date().toISOString();
        return rev;
      });
      res.json({ review: updated });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to update review' });
    }
  });

  router.delete('/admin/reviews/:id', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const deleted = store.mutate((draft) => {
      const idx = draft.reviews.findIndex((r) => r.id === req.params.id);
      if (idx === -1) return false;
      draft.reviews.splice(idx, 1);
      return true;
    });
    if (!deleted) {
      res.status(404).json({ error: 'Review not found' });
      return;
    }
    res.json({ deleted: true, id: req.params.id });
  });

  // Public Storefront Product Reviews + Resolved Size Guide (Sanitized — Never Exposes Emails)
  router.get('/catalog/products/:productId/reviews', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { productId } = req.params;
    const db = store.snapshot();
    const product = db.products.find((p) => p.id === productId || p.slug === productId);
    if (!product) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }
    const productReviews = db.reviews.filter((r) => r.productId === product.id);
    const approved = productReviews
      .filter((r) => r.status === 'APPROVED')
      .map((r) => ({
        id: r.id,
        productId: r.productId,
        authorName: r.authorName,
        rating: r.rating,
        comment: r.comment,
        verifiedPurchase: r.verifiedPurchase,
        adminReply: r.adminReply,
        createdAt: r.createdAt,
      }));
    const stats = computeReviewStats(productReviews);
    const sizeGuide = resolveSizeGuideForProduct(product, db.sizeGuides);
    res.json({
      reviews: approved,
      averageRating: stats.averageApprovedRating,
      totalApproved: stats.approved,
      sizeGuide,
    });
  });

  router.post('/catalog/products/:productId/reviews', publicWriteRateLimiter, (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { productId } = req.params;
    const body = req.body as {
      authorName?: string;
      authorEmail?: string;
      rating?: number;
      comment?: string;
    };

    const authorName = (body.authorName || '').trim();
    const comment = (body.comment || '').trim();
    const rating = Math.round(Number(body.rating ?? 5));

    if (authorName.length < 2) {
      res.status(400).json({ error: 'Please enter your name (at least 2 characters)' });
      return;
    }
    if (comment.length < 4) {
      res.status(400).json({ error: 'Please write a short review (at least 4 characters)' });
      return;
    }
    if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
      res.status(400).json({ error: 'Rating must be between 1 and 5 stars' });
      return;
    }

    const bearer = extractBearerToken(req);
    let authCustomerPhone: string | null = null;
    if (bearer) {
      const verified = verifyLiveSessionClaims(store, bearer);
      if (verified.valid && verified.claims.role === 'CUSTOMER' && verified.claims.customerPhone) {
        authCustomerPhone = verified.claims.customerPhone;
      }
    }

    try {
      const created = store.mutate((draft) => {
        const product = draft.products.find((p) => p.id === productId || p.slug === productId);
        if (!product) throw new Error('Product not found');
        const nowIso = new Date().toISOString();
        const cleanEmail = (body.authorEmail || '').trim().toLowerCase().slice(0, 120);

        // D09: Derive verifiedPurchase strictly from DELIVERED orders server-side
        const verifiedPurchase = draft.orders.some((ord) => {
          const matchesBuyer =
            (authCustomerPhone && ord.phone === authCustomerPhone) ||
            (cleanEmail.length > 3 && (ord.email || '').trim().toLowerCase() === cleanEmail);
          if (!matchesBuyer) return false;
          return draft.subOrders.some(
            (sub) =>
              sub.orderId === ord.id &&
              sub.status === 'DELIVERED' &&
              sub.items.some((it) => it.productId === product.id)
          );
        });

        const requireModeration =
          process.env.NODE_ENV === 'production' ||
          draft.systemSettings?.security?.requireReviewModeration !== false;
        const review: ProductReviewRecord = {
          id: `rev-${Date.now().toString(36)}`,
          productId: product.id,
          authorName: authorName.slice(0, 80),
          authorEmail: cleanEmail,
          rating,
          comment: comment.slice(0, 1000),
          status: requireModeration ? 'PENDING' : 'APPROVED',
          verifiedPurchase,
          adminReply: '',
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        draft.reviews.unshift(review);
        return review;
      });
      res.status(201).json({
        review: {
          id: created.id,
          productId: created.productId,
          authorName: created.authorName,
          rating: created.rating,
          comment: created.comment,
          status: created.status,
          verifiedPurchase: created.verifiedPurchase,
          adminReply: created.adminReply,
          createdAt: created.createdAt,
        },
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to submit review' });
    }
  });

  // ---------------------------------------------------------------------------
  // WISHLISTS — Admin CRUD + Storefront Live Telemetry Sync
  // ---------------------------------------------------------------------------
  router.post('/admin/wishlists', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = req.body as Partial<WishlistEntryRecord>;
    if (!body.productId?.trim()) {
      res.status(400).json({ error: 'Product selection is required' });
      return;
    }
    try {
      const created = store.mutate((draft) => {
        if (!draft.products.some((p) => p.id === body.productId)) {
          throw new Error('Selected product does not exist');
        }
        const entry: WishlistEntryRecord = {
          id: `wl-${Date.now().toString(36)}`,
          productId: body.productId!,
          sessionKey: (body.sessionKey || `admin-${Date.now().toString(36)}`).trim().slice(0, 64),
          customerName: (body.customerName || 'Storefront Shopper').trim().slice(0, 80),
          customerPhone: (body.customerPhone || '').trim().slice(0, 24),
          customerEmail: (body.customerEmail || '').trim().slice(0, 120),
          createdAt: new Date().toISOString(),
        };
        draft.wishlists.unshift(entry);
        return entry;
      });
      res.status(201).json({ wishlistEntry: created });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to add wishlist entry' });
    }
  });

  router.delete('/admin/wishlists/:id', requirePermission('commerce.write'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const deleted = store.mutate((draft) => {
      const idx = draft.wishlists.findIndex((w) => w.id === req.params.id);
      if (idx === -1) return false;
      draft.wishlists.splice(idx, 1);
      return true;
    });
    if (!deleted) {
      res.status(404).json({ error: 'Wishlist entry not found' });
      return;
    }
    res.json({ deleted: true, id: req.params.id });
  });

  router.post('/wishlists/sync', publicWriteRateLimiter, (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { productId, sessionKey, action } = req.body as {
      productId?: string;
      sessionKey?: string;
      action?: 'add' | 'remove';
    };

    if (!productId || typeof productId !== 'string' || !sessionKey || typeof sessionKey !== 'string') {
      res.status(400).json({ error: 'productId and sessionKey are required' });
      return;
    }
    const cleanKey = sessionKey.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
    if (cleanKey.length < 4) {
      res.status(400).json({ error: 'Invalid sessionKey' });
      return;
    }

    store.mutate((draft) => {
      if (!draft.products.some((p) => p.id === productId)) return;
      if (action === 'remove') {
        const kept = draft.wishlists.filter(
          (w) => !(w.productId === productId && w.sessionKey === cleanKey)
        );
        draft.wishlists.splice(0, draft.wishlists.length, ...kept);
      } else {
        const exists = draft.wishlists.some(
          (w) => w.productId === productId && w.sessionKey === cleanKey
        );
        if (!exists) {
          draft.wishlists.unshift({
            id: `wl-${Date.now().toString(36)}`,
            productId,
            sessionKey: cleanKey,
            customerName: 'Guest Shopper',
            customerPhone: '',
            customerEmail: '',
            createdAt: new Date().toISOString(),
          });
        }
      }
    });

    res.json({ synced: true });
  });
}
