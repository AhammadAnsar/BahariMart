import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { Request, Response, Router } from 'express';
import type { AuthenticatedRequest } from '../auth/security';
import type { CommerceStore } from '../db/store';
import type { LocalDiskStorageProvider } from '../providers/defaults';
import type { ICacheProvider } from '../providers/interfaces';
import type { PermissionKey } from '../../src/shared/financeAndAccess';
import {
  publishStudioDraft,
  restoreStudioVersion,
  sanitizeStudioConfig,
  type StudioConfig,
} from '../../src/shared/storefrontStudio';
import { isSafeMediaUrl, normalizeSlug } from '../../src/shared/cms';
import { sanitizeCustomCss } from '../../src/shared/seoAndMarketing';
import { normalizeBrandingSettings } from '../../src/shared/contentAndSystem';
import { validateRasterImageDataUrl } from '../security/mediaValidation';
import { publicWriteRateLimiter, verifyTurnstileChallenge } from '../security/rateLimiters';
import { findMediaAssetReferences } from './brandingAndProfileRoutes';

export interface StudioContentDeps {
  store: CommerceStore;
  storage: LocalDiskStorageProvider;
  cache: ICacheProvider;
  requirePermission: (perm: PermissionKey) => (req: AuthenticatedRequest, res: Response, next: () => void) => void;
  recordActivity: (req: AuthenticatedRequest, action: string, resource: string, summary: string, resourceId?: string) => void;
}

export function registerStudioAndContentRoutes(router: Router, deps: StudioContentDeps): void {
  const { store, storage, cache, requirePermission, recordActivity } = deps;

  // ---------------------------------------------------------------------------
  // Public Storefront Studio Payload & Live Store Config
  // ---------------------------------------------------------------------------
  router.get('/public/studio', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const db = store.snapshot();
    res.json({
      studio: db.studioState.published,
      customCss: db.customCode.enabled ? sanitizeCustomCss(db.customCode.headCss) : '',
      customBannerText: db.customCode.enabled ? db.customCode.storefrontBannerText : '',
      customFooterNote: db.customCode.enabled ? db.customCode.footerNoteText : '',
      shippingZones: db.shippingZones.filter((z) => z.active),
      paymentGateways: db.paymentGateways
        .filter((g) => g.enabled)
        .map((g) => ({
          id: g.id,
          nameEn: g.nameEn,
          nameBn: g.nameBn,
          channelType: g.channelType,
          minOrderBdt: g.minOrderBdt,
          maxOrderBdt: g.maxOrderBdt,
          instructionsEn: g.instructionsEn,
          instructionsBn: g.instructionsBn,
        })),
      maintenance: db.systemSettings.maintenance,
      general: db.systemSettings.general,
      branding: normalizeBrandingSettings(db.systemSettings.branding, db.systemSettings.general),
      localization: db.systemSettings.localization,
      seo: {
        googleSiteVerification: db.seoConfig.googleSiteVerification,
        bingSiteVerification: db.seoConfig.bingSiteVerification,
        canonicalBaseUrl: db.seoConfig.canonicalBaseUrl,
        siteTitleTemplate: db.seoConfig.siteTitleTemplate,
        defaultMetaDescEn: db.seoConfig.defaultMetaDescEn,
        defaultMetaDescBn: db.seoConfig.defaultMetaDescBn,
        enableJsonLdProduct: db.seoConfig.enableJsonLdProduct,
        enableJsonLdOrganization: db.seoConfig.enableJsonLdOrganization,
      },
      marketing: {
        whatsappBusinessNumber: db.marketingConfig.whatsappBusinessNumber,
        whatsappGreetingBn: db.marketingConfig.whatsappGreetingBn,
        whatsappGreetingEn: db.marketingConfig.whatsappGreetingEn,
      },
      forms: db.cmsForms.filter((f) => f.active),
      projects: db.projects.filter((p) => p.status === 'PUBLISHED'),
    });
  });

  // Admin Storefront Studio Draft / Publish / Restore
  router.put('/admin/studio/draft', requirePermission('studio.manage'), (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = req.body as Partial<StudioConfig>;
    const updated = store.mutate((draft) => {
      draft.studioState.draft = sanitizeStudioConfig(body, draft.studioState.draft);
      return draft.studioState;
    });
    recordActivity(req, 'UPDATE', 'studio_draft', 'Saved Storefront Studio draft layout & design tokens');
    res.json({ studioState: updated });
  });

  router.post('/admin/studio/publish', requirePermission('studio.manage'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { label } = (req.body || {}) as { label?: string };
    const actor = req.auth?.staffName || req.auth?.email || 'Store Admin';
    const updated = store.mutate((draft) => {
      draft.studioState = publishStudioDraft(
        draft.studioState,
        actor,
        label || 'Published Storefront Update'
      );
      return draft.studioState;
    });
    cache.invalidatePrefix('catalog:');
    recordActivity(req, 'PUBLISH', 'studio_live', `Published Storefront Studio: ${updated.versions[0]?.label}`);
    res.json({ studioState: updated });
  });

  router.post('/admin/studio/restore', requirePermission('studio.manage'), (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const { versionId } = req.body as { versionId?: string };
    if (!versionId) {
      res.status(400).json({ error: 'versionId is required' });
      return;
    }
    try {
      const updated = store.mutate((draft) => {
        const next = restoreStudioVersion(draft.studioState, versionId);
        if (!next) throw new Error('Studio version snapshot not found');
        draft.studioState = next;
        return draft.studioState;
      });
      recordActivity(req, 'RESTORE', 'studio_draft', `Restored Studio draft to snapshot ${versionId}`);
      res.json({ studioState: updated });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Restore failed' });
    }
  });

  // ---------------------------------------------------------------------------
  // Media Library (Strict Raster Magic-Byte Validation + Sandbox CSP — CRIT-05, LOW-02)
  // ---------------------------------------------------------------------------
  router.get('/media/library/:filename', (req: Request, res: Response) => {
    const safeName = path.basename(req.params.filename || '').replace(/[^a-zA-Z0-9._-]/g, '');
    const ext = path.extname(safeName).toLowerCase();
    // Never serve active/scriptable formats (SVG, HTML, XML, JS) from media library
    if (!safeName || !['.png', '.jpg', '.jpeg', '.webp'].includes(ext)) {
      res.status(400).end();
      return;
    }
    const target = storage.resolveSafePath(path.join('media-library', safeName));
    if (!fs.existsSync(target)) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.sendFile(target);
  });

  router.post(
    '/admin/media',
    requirePermission('content.manage'),
    express.json({ limit: '8mb' }),
    (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const body = (req.body || {}) as {
        filename?: string;
        dataBase64?: string;
        url?: string;
        altText?: string;
        folder?: 'products' | 'editorial' | 'branding' | 'documents';
      };

      try {
        let finalUrl = '';
        let mimeType = 'image/png';
        let sizeBytes = 0;
        let cleanFilename = (body.filename || 'asset.png').replace(/[^a-zA-Z0-9._-]/g, '-');

        if (body.dataBase64 && typeof body.dataBase64 === 'string') {
          const checked = validateRasterImageDataUrl(body.dataBase64, 4 * 1024 * 1024);
          if (!checked.valid || !checked.buffer || !checked.mimeType || !checked.extension) {
            res.status(400).json({ error: checked.error || 'Invalid raster image upload' });
            return;
          }
          mimeType = checked.mimeType;
          sizeBytes = checked.buffer.length;
          cleanFilename = `${Date.now().toString(36)}-${cleanFilename.replace(/\.[a-z0-9]+$/i, '')}.${checked.extension}`;
          const dest = storage.resolveSafePath(path.join('media-library', cleanFilename));
          const dir = path.dirname(dest);
          if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
          fs.writeFileSync(dest, checked.buffer);
          finalUrl = `/api/v1/media/library/${cleanFilename}`;
        } else if (body.url && isSafeMediaUrl(body.url)) {
          if (/\.svg(\?.*)?$/i.test(body.url.trim())) {
            res.status(400).json({ error: 'SVG media URLs are not permitted.' });
            return;
          }
          finalUrl = body.url.trim();
          mimeType = 'image/external';
        } else {
          res.status(400).json({ error: 'Provide a valid PNG/JPEG/WebP image file or safe image URL' });
          return;
        }

        const created = store.mutate((draft) => {
          const asset = {
            id: `med-${Date.now().toString(36)}`,
            filename: cleanFilename,
            url: finalUrl,
            mimeType,
            sizeBytes,
            altText: (body.altText || cleanFilename).trim().slice(0, 160),
            folder: body.folder || 'editorial',
            uploadedBy: req.auth?.staffName || 'Store Admin',
            createdAt: new Date().toISOString(),
          };
          draft.mediaLibrary.unshift(asset);
          return asset;
        });
        recordActivity(req, 'CREATE', 'media_asset', `Added media "${created.filename}"`, created.id);
        res.status(201).json({ mediaAsset: created });
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Media upload failed' });
      }
    }
  );

  router.delete('/admin/media/:id', requirePermission('content.manage'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { id } = req.params;
    const existing = store.snapshot().mediaLibrary.find((m) => m.id === id);
    if (!existing) {
      res.status(404).json({ error: 'Media asset not found' });
      return;
    }

    const references = findMediaAssetReferences(store, existing.id, existing.url);
    if (references.length > 0) {
      res.status(409).json({
        error: `Cannot delete media "${existing.filename}" because it is currently referenced by ${references.length} item(s). Replace or detach it first.`,
        references,
      });
      return;
    }

    const removed = store.mutate((draft) => {
      const idx = draft.mediaLibrary.findIndex((m) => m.id === id);
      if (idx === -1) return null;
      const [item] = draft.mediaLibrary.splice(idx, 1);
      return item;
    });
    if (!removed) {
      res.status(404).json({ error: 'Media asset not found' });
      return;
    }
    // LOW-02: Physically unlink removed local media file from disk
    if (removed.url && removed.url.startsWith('/api/v1/media/library/')) {
      try {
        const diskFile = storage.resolveSafePath(
          path.join('media-library', path.basename(removed.filename))
        );
        if (fs.existsSync(diskFile)) {
          fs.unlinkSync(diskFile);
        }
      } catch {
        // Ignore filesystem unlink error if already removed
      }
    }
    recordActivity(req, 'DELETE', 'media_asset', `Deleted media "${removed.filename}"`, removed.id);
    res.json({ deleted: true, id });
  });

  // ---------------------------------------------------------------------------
  // Comments & Product Q&A Moderation (+ Public Read & Submission)
  // ---------------------------------------------------------------------------
  router.get('/public/comments', (req: Request, res: Response) => {
    const targetType = String(req.query.targetType || '').trim();
    const targetId = String(req.query.targetId || '').trim();
    if ((targetType !== 'product' && targetType !== 'post') || !targetId) {
      res.status(400).json({ error: 'targetType (product|post) and targetId are required' });
      return;
    }
    const db = store.snapshot();
    const comments = db.comments
      .filter((c) => c.targetType === targetType && c.targetId === targetId && c.status === 'APPROVED')
      .map((c) => ({
        id: c.id,
        targetType: c.targetType,
        targetId: c.targetId,
        targetTitle: c.targetTitle,
        authorName: c.authorName,
        content: c.content,
        replyText: c.replyText,
        createdAt: c.createdAt,
      }));
    res.json({ comments });
  });

  router.post('/public/comments', publicWriteRateLimiter, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { targetType, targetId, authorName, authorEmail, content, turnstileToken } = (req.body || {}) as {
      targetType?: 'product' | 'post';
      targetId?: string;
      authorName?: string;
      authorEmail?: string;
      content?: string;
      turnstileToken?: string;
    };
    const turnstile = await verifyTurnstileChallenge(turnstileToken, req.ip);
    if (!turnstile.ok) {
      res.status(400).json({ error: turnstile.error || 'Bot verification failed.' });
      return;
    }
    if (!targetId || !authorName || authorName.trim().length < 2 || !content || content.trim().length < 4) {
      res.status(400).json({ error: 'Name, target, and comment text are required' });
      return;
    }
    const created = store.mutate((draft) => {
      const targetTitle =
        targetType === 'post'
          ? draft.posts.find((p) => p.id === targetId)?.titleEn || 'Blog Post'
          : draft.products.find((p) => p.id === targetId)?.titleEn || 'Product';
      const comment = {
        id: `cmt-${Date.now().toString(36)}`,
        targetType: targetType === 'post' ? ('post' as const) : ('product' as const),
        targetId,
        targetTitle,
        authorName: authorName.trim().slice(0, 80),
        authorEmail: (authorEmail || '').trim().slice(0, 120),
        content: content.trim().slice(0, 1000),
        status: draft.systemSettings.security.requireReviewModeration ? ('PENDING' as const) : ('APPROVED' as const),
        replyText: '',
        createdAt: new Date().toISOString(),
      };
      draft.comments.unshift(comment);
      return comment;
    });
    res.status(201).json({ comment: created });
  });

  router.patch('/admin/comments/:id', requirePermission('content.manage'), (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const { id } = req.params;
    const { status, replyText } = req.body as {
      status?: 'APPROVED' | 'PENDING' | 'SPAM';
      replyText?: string;
    };
    try {
      const updated = store.mutate((draft) => {
        const c = draft.comments.find((item) => item.id === id);
        if (!c) throw new Error('Comment not found');
        if (status === 'APPROVED' || status === 'PENDING' || status === 'SPAM') c.status = status;
        if (typeof replyText === 'string') c.replyText = replyText.trim().slice(0, 800);
        return c;
      });
      res.json({ comment: updated });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Comment update failed' });
    }
  });

  router.delete('/admin/comments/:id', requirePermission('content.manage'), (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const { id } = req.params;
    const removed = store.mutate((draft) => {
      const idx = draft.comments.findIndex((item) => item.id === id);
      if (idx === -1) return false;
      draft.comments.splice(idx, 1);
      return true;
    });
    if (!removed) {
      res.status(404).json({ error: 'Comment not found' });
      return;
    }
    res.json({ deleted: true, id });
  });

  // ---------------------------------------------------------------------------
  // Projects CRUD
  // ---------------------------------------------------------------------------
  router.post('/admin/projects', requirePermission('content.manage'), (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = req.body as Partial<{
      titleEn: string;
      titleBn: string;
      slug: string;
      clientName: string;
      category: string;
      summaryEn: string;
      summaryBn: string;
      coverImage: string | null;
      externalUrl: string;
      status: 'PUBLISHED' | 'DRAFT';
      featured: boolean;
    }>;
    if (!body.titleEn || body.titleEn.trim().length < 2) {
      res.status(400).json({ error: 'Project title is required' });
      return;
    }
    const nowIso = new Date().toISOString();
    const created = store.mutate((draft) => {
      const slug = normalizeSlug(body.slug || body.titleEn!) || `proj-${Date.now().toString(36)}`;
      const proj = {
        id: `proj-${Date.now().toString(36)}`,
        slug,
        titleBn: (body.titleBn || body.titleEn!).trim(),
        titleEn: body.titleEn!.trim(),
        clientName: (body.clientName || 'BahariMart Partner').trim(),
        category: (body.category || 'Showcase').trim(),
        summaryBn: (body.summaryBn || '').trim(),
        summaryEn: (body.summaryEn || '').trim(),
        coverImage: body.coverImage && isSafeMediaUrl(body.coverImage) ? body.coverImage : null,
        externalUrl: body.externalUrl && isSafeMediaUrl(body.externalUrl) ? body.externalUrl : '/',
        status: body.status === 'DRAFT' ? ('DRAFT' as const) : ('PUBLISHED' as const),
        featured: Boolean(body.featured),
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      draft.projects.unshift(proj);
      return proj;
    });
    res.status(201).json({ project: created });
  });

  router.patch('/admin/projects/:id', requirePermission('content.manage'), (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const { id } = req.params;
    const body = req.body as Partial<{
      titleEn: string;
      titleBn: string;
      clientName: string;
      category: string;
      summaryEn: string;
      summaryBn: string;
      status: 'PUBLISHED' | 'DRAFT';
      featured: boolean;
    }>;
    try {
      const updated = store.mutate((draft) => {
        const p = draft.projects.find((item) => item.id === id);
        if (!p) throw new Error('Project not found');
        if (typeof body.titleEn === 'string' && body.titleEn.trim()) p.titleEn = body.titleEn.trim();
        if (typeof body.titleBn === 'string') p.titleBn = body.titleBn.trim();
        if (typeof body.clientName === 'string') p.clientName = body.clientName.trim();
        if (typeof body.category === 'string') p.category = body.category.trim();
        if (typeof body.summaryEn === 'string') p.summaryEn = body.summaryEn.trim();
        if (typeof body.summaryBn === 'string') p.summaryBn = body.summaryBn.trim();
        if (body.status === 'PUBLISHED' || body.status === 'DRAFT') p.status = body.status;
        if (typeof body.featured === 'boolean') p.featured = body.featured;
        p.updatedAt = new Date().toISOString();
        return p;
      });
      res.json({ project: updated });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Project update failed' });
    }
  });

  router.delete('/admin/projects/:id', requirePermission('content.manage'), (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const { id } = req.params;
    const removed = store.mutate((draft) => {
      const idx = draft.projects.findIndex((item) => item.id === id);
      if (idx === -1) return false;
      draft.projects.splice(idx, 1);
      return true;
    });
    if (!removed) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    res.json({ deleted: true, id });
  });

  // ---------------------------------------------------------------------------
  // Forms & Public Submissions
  // ---------------------------------------------------------------------------
  router.post('/admin/forms', requirePermission('content.manage'), (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = req.body as Partial<{
      titleEn: string;
      titleBn: string;
      slug: string;
      description: string;
      submitLabel: string;
      notifyEmail: string;
      fields: Array<{ id?: string; label: string; name: string; type: 'text' | 'email' | 'phone' | 'textarea' | 'select'; required?: boolean; placeholder?: string; options?: string[] }>;
      active: boolean;
    }>;
    if (!body.titleEn || body.titleEn.trim().length < 2) {
      res.status(400).json({ error: 'Form title is required' });
      return;
    }
    const nowIso = new Date().toISOString();
    const created = store.mutate((draft) => {
      const form = {
        id: `form-${Date.now().toString(36)}`,
        slug: normalizeSlug(body.slug || body.titleEn!) || `form-${Date.now().toString(36)}`,
        titleBn: (body.titleBn || body.titleEn!).trim(),
        titleEn: body.titleEn!.trim(),
        description: (body.description || '').trim(),
        submitLabel: (body.submitLabel || 'Submit').trim(),
        notifyEmail: (body.notifyEmail || draft.systemSettings.general.supportEmail).trim(),
        fields:
          Array.isArray(body.fields) && body.fields.length > 0
            ? body.fields.map((f, idx) => ({
                id: f.id || `fld-${idx + 1}`,
                label: f.label.trim(),
                name: normalizeSlug(f.name || f.label) || `field_${idx + 1}`,
                type: f.type || 'text',
                required: Boolean(f.required),
                placeholder: f.placeholder,
                options: f.options,
              }))
            : [
                { id: 'fld-1', label: 'Name', name: 'name', type: 'text' as const, required: true },
                { id: 'fld-2', label: 'Phone', name: 'phone', type: 'phone' as const, required: true },
                { id: 'fld-3', label: 'Message', name: 'message', type: 'textarea' as const, required: true },
              ],
        active: body.active !== false,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      draft.cmsForms.unshift(form);
      return form;
    });
    res.status(201).json({ form: created });
  });

  router.patch('/admin/forms/:id', requirePermission('content.manage'), (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const { id } = req.params;
    const body = req.body as Partial<{ titleEn: string; active: boolean; submitLabel: string }>;
    try {
      const updated = store.mutate((draft) => {
        const form = draft.cmsForms.find((f) => f.id === id);
        if (!form) throw new Error('Form not found');
        if (typeof body.titleEn === 'string' && body.titleEn.trim()) form.titleEn = body.titleEn.trim();
        if (typeof body.active === 'boolean') form.active = body.active;
        if (typeof body.submitLabel === 'string' && body.submitLabel.trim()) form.submitLabel = body.submitLabel.trim();
        form.updatedAt = new Date().toISOString();
        return form;
      });
      res.json({ form: updated });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Form update failed' });
    }
  });

  router.delete('/admin/forms/:id', requirePermission('content.manage'), (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const { id } = req.params;
    const removed = store.mutate((draft) => {
      const idx = draft.cmsForms.findIndex((f) => f.id === id);
      if (idx === -1) return false;
      draft.cmsForms.splice(idx, 1);
      return true;
    });
    if (!removed) {
      res.status(404).json({ error: 'Form not found' });
      return;
    }
    res.json({ deleted: true, id });
  });

  router.post('/public/forms/:slug/submit', publicWriteRateLimiter, async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { slug } = req.params;
    const body = (req.body || {}) as Record<string, unknown>;
    const turnstile = await verifyTurnstileChallenge(
      typeof body.turnstileToken === 'string' ? body.turnstileToken : undefined,
      req.ip
    );
    if (!turnstile.ok) {
      res.status(400).json({ error: turnstile.error || 'Bot verification failed.' });
      return;
    }
    try {
      const submission = store.mutate((draft) => {
        const form = draft.cmsForms.find((f) => f.slug === slug && f.active);
        if (!form) throw new Error('Form not found or inactive');
        const cleanedData: Record<string, string> = {};
        for (const fld of form.fields) {
          const val = typeof body[fld.name] === 'string' ? (body[fld.name] as string).trim() : '';
          if (fld.required && !val) {
            throw new Error(`Field "${fld.label}" is required`);
          }
          cleanedData[fld.name] = val.slice(0, 1000);
        }
        const rec = {
          id: `subm-${Date.now().toString(36)}`,
          formId: form.id,
          formSlug: form.slug,
          formTitle: form.titleEn,
          data: cleanedData,
          status: 'NEW' as const,
          submittedAt: new Date().toISOString(),
        };
        draft.formSubmissions.unshift(rec);
        return rec;
      });
      res.status(201).json({ submission });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Form submission failed' });
    }
  });

  router.patch('/admin/form-submissions/:id', requirePermission('content.manage'), (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const { id } = req.params;
    const { status } = req.body as { status?: 'NEW' | 'REVIEWED' | 'ARCHIVED' };
    try {
      const updated = store.mutate((draft) => {
        const sub = draft.formSubmissions.find((s) => s.id === id);
        if (!sub) throw new Error('Submission not found');
        if (status === 'NEW' || status === 'REVIEWED' || status === 'ARCHIVED') sub.status = status;
        return sub;
      });
      res.json({ submission: updated });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Submission update failed' });
    }
  });
}
