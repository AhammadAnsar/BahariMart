import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { Response, Router } from 'express';
import type { CommerceStore, DatabaseState } from '../db/store';
import type { LocalDiskStorageProvider } from '../providers/defaults';
import type { ICacheProvider } from '../providers/interfaces';
import type { PimRepository } from '../db/pimRepository';
import {
  hashPasswordScryptAsync,
  validatePasswordPolicy,
  verifyPasswordScryptAsync,
  type AuthenticatedRequest,
} from '../auth/security';
import { generateSecureId, timingSafeStringEqual } from '../security/crypto';
import { validateRasterImageDataUrl } from '../security/mediaValidation';
import {
  brandingUpdateSchema,
  hasPrototypePollutionKeys,
  personalProfileUpdateSchema,
} from '../security/validationSchemas';
import {
  createDefaultBrandingSettings,
  normalizeBrandingSettings,
  type BrandingSettings,
} from '../../src/shared/contentAndSystem';
import type {
  AdminPrincipalProfile,
  AdminSessionView,
  PermissionKey,
} from '../../src/shared/financeAndAccess';
import { normalizeSlug } from '../../src/shared/cms';
import { bdtToPoisha } from '../../src/shared/money';
import type { PromotionRuleRecord } from '../../src/shared/merchandisingEngine';
import { resolveConfiguredEnvAdminPasscode } from './api';

export interface BrandingAndProfileDeps {
  store: CommerceStore;
  storage: LocalDiskStorageProvider;
  cache: ICacheProvider;
  pim: PimRepository;
  requireRole: (role: 'ADMIN' | 'SELLER' | 'CUSTOMER') => (req: AuthenticatedRequest, res: Response, next: () => void) => void;
  requirePermission: (perm: PermissionKey) => (req: AuthenticatedRequest, res: Response, next: () => void) => void;
  recordActivity: (
    req: AuthenticatedRequest,
    action: string,
    resource: string,
    summary: string,
    resourceId?: string
  ) => void;
}

export function resolvePrincipalIdentity(req: AuthenticatedRequest): {
  actorType: 'ADMIN' | 'STAFF';
  actorId: string;
} {
  if (req.auth?.staffId) {
    return { actorType: 'STAFF', actorId: req.auth.staffId };
  }
  return { actorType: 'ADMIN', actorId: 'super-admin' };
}

export function buildAdminPrincipalProfile(
  store: CommerceStore,
  req: AuthenticatedRequest
): AdminPrincipalProfile {
  const db = store.snapshot();
  const { actorType, actorId } = resolvePrincipalIdentity(req);
  const storedProfile = store.sql.getAdminProfile(actorType, actorId);
  const sec = store.sql.getAccountSecurity(actorType, actorId);

  if (actorType === 'STAFF') {
    const staff = db.staffUsers.find((u) => u.id === actorId);
    const role = staff ? db.roles.find((r) => r.id === staff.roleId) : undefined;
    const perms = (req.auth?.permissions || role?.permissions || []) as Array<PermissionKey | '*'>;
    return {
      actorType: 'STAFF',
      actorId,
      displayName: storedProfile?.displayName || staff?.name || req.auth?.staffName || 'Team Member',
      email: storedProfile?.email || staff?.email || req.auth?.email || '',
      phone: storedProfile?.phone || staff?.phone || '',
      avatarUrl: storedProfile?.avatarUrl || staff?.avatarUrl || '',
      avatarMediaId: storedProfile?.avatarMediaId || staff?.avatarMediaId || '',
      locale: storedProfile?.locale || staff?.locale || db.systemSettings.general.defaultLanguage || 'bn',
      roleId: role?.id || staff?.roleId || 'role-staff',
      roleName: role?.name || 'Staff',
      isSuperAdmin: perms.includes('*'),
      permissions: perms,
      mfaEnabled: sec.mfaEnabled,
      mfaVerified: Boolean(req.auth?.mfaVerified),
      updatedAt: storedProfile?.updatedAt || staff?.createdAt || new Date().toISOString(),
    };
  }

  return {
    actorType: 'ADMIN',
    actorId: 'super-admin',
    displayName: storedProfile?.displayName || 'Super Admin',
    email: storedProfile?.email || db.systemSettings.general.supportEmail || 'admin@baharimart.com',
    phone: storedProfile?.phone || db.systemSettings.general.supportPhone || '',
    avatarUrl: storedProfile?.avatarUrl || '',
    avatarMediaId: storedProfile?.avatarMediaId || '',
    locale: storedProfile?.locale || db.systemSettings.general.defaultLanguage || 'bn',
    roleId: 'role-super-admin',
    roleName: 'Super Admin',
    isSuperAdmin: true,
    permissions: ['*'],
    mfaEnabled: sec.mfaEnabled,
    mfaVerified: Boolean(req.auth?.mfaVerified),
    updatedAt: storedProfile?.updatedAt || db.systemSettings.updatedAt || new Date().toISOString(),
  };
}

export interface MediaAssetReference {
  entityType: 'PRODUCT' | 'BRANDING' | 'STUDIO' | 'CATEGORY' | 'BRAND' | 'ADMIN_PROFILE' | 'SELLER' | 'INVOICE';
  entityId: string;
  label: string;
}

export function findMediaAssetReferences(
  store: CommerceStore,
  assetId: string,
  assetUrl: string
): MediaAssetReference[] {
  const db = store.snapshot();
  const refs: MediaAssetReference[] = [];
  const normalizedUrl = (assetUrl || '').trim();

  const matchesUrl = (candidate: unknown): boolean =>
    Boolean(normalizedUrl && typeof candidate === 'string' && candidate.trim() === normalizedUrl);

  // 1. Products (main image & landing gallery)
  for (const p of db.products) {
    if (
      matchesUrl(p.imageUrl) ||
      (p.landingConfig?.galleryImages || []).some((img) => matchesUrl(img))
    ) {
      refs.push({ entityType: 'PRODUCT', entityId: p.id, label: `Product: ${p.titleEn}` });
    }
  }

  // 2. Centralized Business & Branding assets
  const branding = normalizeBrandingSettings(db.systemSettings.branding, db.systemSettings.general);
  const brandingSlots: Array<{ label: string; url: string; mediaId: string }> = [
    { label: 'Primary Logo', url: branding.primaryLogoUrl, mediaId: branding.primaryLogoMediaId },
    { label: 'Dark Mode Logo', url: branding.darkLogoUrl, mediaId: branding.darkLogoMediaId },
    { label: 'Compact Logo', url: branding.compactLogoUrl, mediaId: branding.compactLogoMediaId },
    { label: 'Favicon', url: branding.faviconUrl, mediaId: branding.faviconMediaId },
    { label: 'PWA App Icon', url: branding.pwaIconUrl, mediaId: branding.pwaIconMediaId },
    { label: 'Social Share Image', url: branding.socialShareImageUrl, mediaId: branding.socialShareImageMediaId },
  ];
  for (const slot of brandingSlots) {
    if (slot.mediaId === assetId || matchesUrl(slot.url)) {
      refs.push({ entityType: 'BRANDING', entityId: 'system-branding', label: `Branding: ${slot.label}` });
    }
  }

  // 3. Courier invoice logo
  if (matchesUrl(db.courierInvoiceSettings?.businessLogoUrl)) {
    refs.push({ entityType: 'INVOICE', entityId: 'courier-invoice', label: 'Courier Invoice Logo' });
  }

  // 4. Brands & Categories
  for (const brand of db.brands) {
    if (matchesUrl(brand.logoUrl)) {
      refs.push({ entityType: 'BRAND', entityId: brand.id, label: `Brand: ${brand.nameEn}` });
    }
  }
  for (const cat of db.categories) {
    if (matchesUrl(cat.imageUrl)) {
      refs.push({ entityType: 'CATEGORY', entityId: cat.id, label: `Category: ${cat.nameEn}` });
    }
  }

  // 5. Sellers
  for (const seller of db.sellers) {
    if (matchesUrl(seller.logoUrl)) {
      refs.push({ entityType: 'SELLER', entityId: seller.id, label: `Seller: ${seller.storeName}` });
    }
  }

  // 7. Personal Profiles / Avatars (SQLite admin_profiles + staffUsers)
  for (const profile of store.sql.listAdminProfiles()) {
    if (profile.avatarMediaId === assetId || matchesUrl(profile.avatarUrl)) {
      refs.push({
        entityType: 'ADMIN_PROFILE',
        entityId: `${profile.actorType}:${profile.actorId}`,
        label: `Admin Avatar: ${profile.displayName || profile.actorId}`,
      });
    }
  }
  for (const staff of db.staffUsers) {
    if (staff.avatarMediaId === assetId || matchesUrl(staff.avatarUrl)) {
      if (!refs.some((r) => r.entityType === 'ADMIN_PROFILE' && r.entityId === `STAFF:${staff.id}`)) {
        refs.push({
          entityType: 'ADMIN_PROFILE',
          entityId: `STAFF:${staff.id}`,
          label: `Staff Avatar: ${staff.name}`,
        });
      }
    }
  }

  return refs;
}

function applyBrandingToDraft(draft: DatabaseState, nextBranding: BrandingSettings): BrandingSettings {
  const nowIso = new Date().toISOString();
  const stamped: BrandingSettings = { ...nextBranding, updatedAt: nowIso };
  draft.systemSettings.branding = stamped;
  draft.systemSettings.general = {
    ...draft.systemSettings.general,
    storeName: stamped.storeNameEn,
    storeTaglineEn: stamped.taglineEn,
    storeTaglineBn: stamped.taglineBn,
    supportEmail: stamped.supportEmail,
    supportPhone: stamped.supportPhone,
    businessAddress: stamped.businessAddressEn,
  };
  draft.systemSettings.updatedAt = nowIso;

  // Synchronize Storefront Studio live & draft tokens so there is ONE branding authority
  for (const target of [draft.studioState.published, draft.studioState.draft]) {
    if (!target) continue;
    target.colors = {
      ...target.colors,
      primary: stamped.primaryColor,
      accent: stamped.accentColor,
      surface: stamped.backgroundColor,
      ink: stamped.inkColor,
    };
    target.footer = {
      ...target.footer,
      supportPhone: stamped.supportPhone,
      supportEmail: stamped.supportEmail,
      brandBlurbBn: stamped.taglineBn || target.footer.brandBlurbBn,
      brandBlurbEn: stamped.taglineEn || target.footer.brandBlurbEn,
      copyrightText: stamped.copyrightTextEn || target.footer.copyrightText,
    };
  }

  // Synchronize Marketing WhatsApp number
  if (draft.marketingConfig) {
    draft.marketingConfig.whatsappBusinessNumber = stamped.whatsappNumber;
  }

  // Synchronize Invoice identity
  if (draft.courierInvoiceSettings) {
    draft.courierInvoiceSettings.businessName = stamped.legalBusinessName || stamped.storeNameEn;
    draft.courierInvoiceSettings.businessNumber = stamped.supportPhone;
    draft.courierInvoiceSettings.businessAddress = stamped.businessAddressEn;
    draft.courierInvoiceSettings.businessEmail = stamped.supportEmail;
    draft.courierInvoiceSettings.termsAndConditions =
      stamped.invoiceFooterNote || draft.courierInvoiceSettings.termsAndConditions;
    if (stamped.primaryLogoUrl) {
      draft.courierInvoiceSettings.businessLogoUrl = stamped.primaryLogoUrl;
    } else if (
      !stamped.primaryLogoUrl &&
      draft.courierInvoiceSettings.businessLogoUrl?.startsWith('/api/v1/media/library/')
    ) {
      draft.courierInvoiceSettings.businessLogoUrl = null;
    }
  }

  return stamped;
}

export function registerBrandingAndProfileRoutes(router: Router, deps: BrandingAndProfileDeps): void {
  const { store, storage, cache, pim, requireRole, requirePermission, recordActivity } = deps;

  const hasAnyPerm = (req: AuthenticatedRequest, perms: PermissionKey[]): boolean => {
    const granted = req.auth?.permissions || [];
    if (granted.includes('*')) return true;
    return perms.some((p) => granted.includes(p));
  };

  // ===========================================================================
  // 1. CENTRALIZED BUSINESS & BRANDING AUTHORITY
  // ===========================================================================
  router.get(
    '/admin/branding',
    requirePermission('dashboard.view'),
    (_req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const db = store.snapshot();
      const branding = normalizeBrandingSettings(db.systemSettings.branding, db.systemSettings.general);
      res.json({ branding });
    }
  );

  router.put(
    '/admin/branding',
    requireRole('ADMIN'),
    (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      if (!hasAnyPerm(req, ['system.manage', 'studio.manage'])) {
        res.status(403).json({ error: 'Insufficient permissions: requires system.manage or studio.manage' });
        return;
      }
      if (hasPrototypePollutionKeys(req.body)) {
        res.status(400).json({ error: 'Invalid keys in request payload' });
        return;
      }
      const parsed = brandingUpdateSchema.safeParse(req.body || {});
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
        });
        return;
      }

      const updated = store.mutate((draft) => {
        const current = normalizeBrandingSettings(draft.systemSettings.branding, draft.systemSettings.general);
        const merged = normalizeBrandingSettings(
          { ...current, ...parsed.data },
          draft.systemSettings.general
        );
        return applyBrandingToDraft(draft, merged);
      });

      cache.invalidatePrefix('catalog:');
      recordActivity(req, 'UPDATE', 'branding', `Updated business & branding identity (${updated.storeNameEn})`);
      res.json({ branding: updated });
    }
  );

  router.post(
    '/admin/branding/reset',
    requirePermission('system.manage'),
    (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const reset = store.mutate((draft) => {
        const defaults = createDefaultBrandingSettings();
        return applyBrandingToDraft(draft, defaults);
      });
      cache.invalidatePrefix('catalog:');
      recordActivity(req, 'RESET', 'branding', 'Reset business & branding identity to BahariMart defaults');
      res.json({ branding: reset });
    }
  );

  // ===========================================================================
  // 2. PERSONAL ADMIN / STAFF PROFILE, AVATAR, PASSWORD & SESSIONS
  // ===========================================================================
  router.get('/admin/me/profile', requireRole('ADMIN'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { actorType, actorId } = resolvePrincipalIdentity(req);
    const profile = buildAdminPrincipalProfile(store, req);
    const rawSessions = store.sql.listSessionsForActor(actorType, actorId, 20);
    const currentJti = req.auth?.jti || '';
    const sessions: AdminSessionView[] = rawSessions.map((s) => ({
      jti: s.jti,
      ip: s.ip,
      userAgent: s.userAgent,
      mfaVerified: s.mfaVerified,
      createdAt: s.createdAt,
      expiresAt: s.expiresAt,
      revokedAt: s.revokedAt,
      isCurrent: Boolean(currentJti && s.jti === currentJti),
    }));

    const db = store.snapshot();
    const actorNames = new Set(
      [profile.displayName, req.auth?.staffName, req.auth?.email, actorId === 'super-admin' ? 'Super Admin' : '']
        .filter((v): v is string => Boolean(v && v.trim()))
        .map((v) => v.toLowerCase())
    );
    const securityHistory = db.activityLogs
      .filter((log) => actorNames.has((log.actorName || '').toLowerCase()) || log.resourceId === actorId)
      .slice(0, 20);

    res.json({ profile, sessions, securityHistory });
  });

  router.put('/admin/me/profile', requireRole('ADMIN'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (hasPrototypePollutionKeys(req.body)) {
      res.status(400).json({ error: 'Invalid keys in request payload' });
      return;
    }
    // Strictly reject privilege escalation attempts (roleId, permissions, status, isSuperAdmin)
    const parsed = personalProfileUpdateSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
      });
      return;
    }

    const { actorType, actorId } = resolvePrincipalIdentity(req);
    const current = buildAdminPrincipalProfile(store, req);
    const nowIso = new Date().toISOString();

    const nextRow = {
      actorType,
      actorId,
      displayName: parsed.data.displayName ?? current.displayName,
      email: parsed.data.email ? parsed.data.email.toLowerCase() : current.email,
      phone: parsed.data.phone !== undefined ? parsed.data.phone.trim() : current.phone,
      avatarUrl: current.avatarUrl,
      avatarMediaId: current.avatarMediaId,
      locale: parsed.data.locale ?? current.locale,
      updatedAt: nowIso,
    };

    store.sql.upsertAdminProfile(nextRow);

    if (actorType === 'STAFF') {
      store.mutate((draft) => {
        const staff = draft.staffUsers.find((u) => u.id === actorId);
        if (staff) {
          staff.name = nextRow.displayName;
          staff.email = nextRow.email;
          staff.phone = nextRow.phone;
          staff.locale = nextRow.locale;
        }
      });
    }

    recordActivity(req, 'UPDATE', 'personal_profile', `Updated personal profile (${nextRow.displayName})`, actorId);
    res.json({ profile: buildAdminPrincipalProfile(store, req) });
  });

  router.post(
    '/admin/me/avatar',
    requireRole('ADMIN'),
    express.json({ limit: '5mb' }),
    (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const { dataBase64, filename } = (req.body || {}) as { dataBase64?: string; filename?: string };
      if (!dataBase64 || typeof dataBase64 !== 'string') {
        res.status(400).json({ error: 'Image payload (dataBase64) is required' });
        return;
      }
      const checked = validateRasterImageDataUrl(dataBase64, 2 * 1024 * 1024);
      if (!checked.valid || !checked.buffer || !checked.mimeType || !checked.extension) {
        res.status(400).json({ error: checked.error || 'Avatar must be a valid PNG, JPEG, or WebP image (max 2MB)' });
        return;
      }

      const { actorType, actorId } = resolvePrincipalIdentity(req);
      const current = buildAdminPrincipalProfile(store, req);
      const safeStem = (filename || `avatar-${actorId}`).replace(/[^a-zA-Z0-9._-]/g, '-').replace(/\.[a-z0-9]+$/i, '');
      const cleanFilename = `avatar-${Date.now().toString(36)}-${safeStem.slice(0, 32)}.${checked.extension}`;
      const dest = storage.resolveSafePath(path.join('media-library', cleanFilename));
      const dir = path.dirname(dest);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(dest, checked.buffer);
      const finalUrl = `/api/v1/media/library/${cleanFilename}`;
      const nowIso = new Date().toISOString();

      const mediaAsset = store.mutate((draft) => {
        const asset = {
          id: `med-${generateSecureId('av').slice(3, 15)}`,
          filename: cleanFilename,
          url: finalUrl,
          mimeType: checked.mimeType!,
          sizeBytes: checked.buffer!.length,
          altText: `${current.displayName} avatar`,
          folder: 'branding' as const,
          uploadedBy: current.displayName,
          createdAt: nowIso,
        };
        draft.mediaLibrary.unshift(asset);
        if (actorType === 'STAFF') {
          const staff = draft.staffUsers.find((u) => u.id === actorId);
          if (staff) {
            staff.avatarUrl = finalUrl;
            staff.avatarMediaId = asset.id;
          }
        }
        return asset;
      });

      store.sql.upsertAdminProfile({
        actorType,
        actorId,
        displayName: current.displayName,
        email: current.email,
        phone: current.phone,
        avatarUrl: finalUrl,
        avatarMediaId: mediaAsset.id,
        locale: current.locale,
        updatedAt: nowIso,
      });

      recordActivity(req, 'UPDATE', 'personal_avatar', `Uploaded personal profile avatar`, actorId);
      res.status(201).json({
        profile: buildAdminPrincipalProfile(store, req),
        mediaAsset,
      });
    }
  );

  router.delete('/admin/me/avatar', requireRole('ADMIN'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const { actorType, actorId } = resolvePrincipalIdentity(req);
    const current = buildAdminPrincipalProfile(store, req);
    const nowIso = new Date().toISOString();

    store.sql.upsertAdminProfile({
      actorType,
      actorId,
      displayName: current.displayName,
      email: current.email,
      phone: current.phone,
      avatarUrl: '',
      avatarMediaId: '',
      locale: current.locale,
      updatedAt: nowIso,
    });

    if (actorType === 'STAFF') {
      store.mutate((draft) => {
        const staff = draft.staffUsers.find((u) => u.id === actorId);
        if (staff) {
          staff.avatarUrl = '';
          staff.avatarMediaId = '';
        }
      });
    }

    recordActivity(req, 'DELETE', 'personal_avatar', 'Removed personal profile avatar', actorId);
    res.json({ profile: buildAdminPrincipalProfile(store, req) });
  });

  router.post(
    '/admin/me/password',
    requireRole('ADMIN'),
    async (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const { currentPassword, newPassword } = (req.body || {}) as {
        currentPassword?: string;
        newPassword?: string;
      };
      if (typeof currentPassword !== 'string' || !currentPassword) {
        res.status(400).json({ error: 'Current password is required to change your password.' });
        return;
      }
      const { actorType, actorId } = resolvePrincipalIdentity(req);
      const pwPolicy = validatePasswordPolicy(
        typeof newPassword === 'string' ? newPassword : '',
        actorType === 'STAFF' ? 'STAFF' : 'ADMIN',
        true
      );
      if (!pwPolicy.valid) {
        res.status(400).json({ error: pwPolicy.error });
        return;
      }

      const db = store.snapshot();

      if (actorType === 'STAFF') {
        const cred = db.staffCredentials.find((c) => c.staffId === actorId);
        if (!cred || !(await verifyPasswordScryptAsync(currentPassword, cred.passwordHash))) {
          res.status(401).json({ error: 'Current password is incorrect.' });
          return;
        }
        const nextHash = await hashPasswordScryptAsync(newPassword!);
        store.mutate((draft) => {
          const c = draft.staffCredentials.find((item) => item.staffId === actorId);
          if (c) c.passwordHash = nextHash;
        });
      } else {
        const envPass = resolveConfiguredEnvAdminPasscode(process.env.ADMIN_PASSCODE);
        let verified = false;
        if (envPass) {
          verified =
            timingSafeStringEqual(currentPassword.trim(), envPass.raw) ||
            timingSafeStringEqual(currentPassword.trim(), envPass.unquoted);
          if (verified) {
            res.status(409).json({
              error:
                'Super Admin passcode is controlled by the server ADMIN_PASSCODE secret. Rotate ADMIN_PASSCODE in server environment secrets.',
            });
            return;
          }
          res.status(401).json({ error: 'Current password is incorrect.' });
          return;
        }
        if (db.adminPasswordHash) {
          verified = await verifyPasswordScryptAsync(currentPassword, db.adminPasswordHash);
        }
        if (!verified) {
          res.status(401).json({ error: 'Current password is incorrect.' });
          return;
        }
        const nextHash = await hashPasswordScryptAsync(newPassword!);
        store.mutate((draft) => {
          draft.adminPasswordHash = nextHash;
        });
      }

      const revokedCount = store.sql.revokeOtherSessionsForActor(actorType, actorId, req.auth?.jti);
      recordActivity(
        req,
        'UPDATE',
        'personal_password',
        `Changed own password (revoked ${revokedCount} other sessions)`,
        actorId
      );
      res.json({ ok: true, revokedOtherSessions: revokedCount });
    }
  );

  router.delete(
    '/admin/me/sessions/:jti',
    requireRole('ADMIN'),
    (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const targetJti = String(req.params.jti || '').trim();
      if (!targetJti) {
        res.status(400).json({ error: 'Session ID is required' });
        return;
      }
      const { actorType, actorId } = resolvePrincipalIdentity(req);
      const revoked = store.sql.revokeSessionForActor(actorType, actorId, targetJti);
      if (!revoked) {
        res.status(404).json({ error: 'Active session not found for your account.' });
        return;
      }
      store.sql.revokeToken(targetJti, Math.floor(Date.now() / 1000) + 24 * 3600);
      recordActivity(req, 'REVOKE', 'personal_session', `Revoked personal session ${targetJti.slice(0, 8)}…`, actorId);
      res.json({ ok: true, jti: targetJti });
    }
  );

  // ===========================================================================
  // 3. SERVER-BACKED FULL-DATABASE GLOBAL ADMIN SEARCH
  // ===========================================================================
  router.get(
    '/admin/search',
    requirePermission('dashboard.view'),
    (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
      const limit = Math.min(20, Math.max(1, Number(req.query.limit) || 8));
      if (q.length < 2) {
        res.json({ products: [], orders: [], customers: [], sellers: [] });
        return;
      }
      const db = store.snapshot();
      const canCommerce = hasAnyPerm(req, ['commerce.read', 'commerce.write']);
      const canMarketplace = hasAnyPerm(req, ['marketplace.manage', 'commerce.read']);

      const products = canCommerce
        ? db.products
            .filter(
              (p) =>
                p.titleEn.toLowerCase().includes(q) ||
                p.titleBn.toLowerCase().includes(q) ||
                p.slug.toLowerCase().includes(q) ||
                p.variants.some((v) => v.sku.toLowerCase().includes(q))
            )
            .slice(0, limit)
            .map((p) => ({
              id: p.id,
              slug: p.slug,
              titleEn: p.titleEn,
              titleBn: p.titleBn,
              productType: p.productType,
              active: p.active,
              priceBdt: p.variants[0]?.priceBdt ?? 0,
              sku: p.variants[0]?.sku ?? '',
              imageUrl: p.imageUrl,
            }))
        : [];

      const orders = canCommerce
        ? db.orders
            .filter(
              (o) =>
                o.orderNumber.toLowerCase().includes(q) ||
                o.customerName.toLowerCase().includes(q) ||
                o.phone.toLowerCase().includes(q)
            )
            .slice(0, limit)
        .map((o) => {
          const primarySub = db.subOrders.find((s) => s.orderId === o.id);
          return {
            id: o.id,
            orderNumber: o.orderNumber,
            customerName: o.customerName,
            phone: o.phone,
            status: primarySub?.status || o.paymentStatus,
            totalPayableBdt: o.totalPayableBdt,
            createdAt: o.createdAt,
          };
        })
        : [];

      const customers = canCommerce
        ? db.customers
            .filter(
              (c) =>
                c.name.toLowerCase().includes(q) ||
                c.phone.toLowerCase().includes(q) ||
                (c.email || '').toLowerCase().includes(q)
            )
            .slice(0, limit)
            .map((c) => {
              const custOrders = db.orders.filter(
                (o) => o.customerId === c.id || o.phone === c.phone
              );
              return {
                id: c.id,
                name: c.name,
                phone: c.phone,
                email: c.email,
                totalOrders: custOrders.length,
                totalSpentBdt: custOrders.reduce((acc, o) => acc + o.totalPayableBdt, 0),
              };
            })
        : [];

      const sellers = canMarketplace
        ? db.sellers
            .filter(
              (s) =>
                s.storeName.toLowerCase().includes(q) ||
                s.email.toLowerCase().includes(q) ||
                s.slug.toLowerCase().includes(q)
            )
            .slice(0, limit)
            .map((s) => ({
              id: s.id,
              storeName: s.storeName,
              slug: s.slug,
              status: s.status,
              verified: s.verified,
            }))
        : [];

      res.json({ products, orders, customers, sellers });
    }
  );

  // ===========================================================================
  // 4. IDEMPOTENT LEGACY-TO-CANONICAL PIM CONSOLIDATION MIGRATION
  // ===========================================================================
  router.post(
    '/admin/consolidation/migrate',
    requirePermission('system.manage'),
    (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const dryRun = Boolean((req.body as { dryRun?: boolean } | undefined)?.dryRun);
      const db = store.snapshot();
      const nowIso = new Date().toISOString();

      const existingDefs = pim.listAttributeDefinitions();
      const existingDefBySlug = new Map(existingDefs.map((d) => [d.slug.toLowerCase(), d]));
      const existingPromos = pim.listPromotionRules();
      const existingPromoByCode = new Map(
        existingPromos.filter((p) => p.code).map((p) => [p.code!.toUpperCase(), p])
      );
      const existingRedirects = pim.listCatalogRedirects();
      const existingRedirectBySource = new Map(
        existingRedirects.map((r) => [r.sourcePath.trim().replace(/\/+$/, '') || '/', r])
      );

      let attributesMigrated = 0;
      let attributeValuesMigrated = 0;
      let promotionsMigrated = 0;
      let redirectsMigrated = 0;
      let attributesAlreadyCanonical = 0;
      let promotionsAlreadyCanonical = 0;
      let redirectsAlreadyCanonical = 0;

      const applyMigration = () => {
        // 1. Legacy attributes -> PIM attribute_definitions + attribute_values
        for (const attr of db.attributes) {
          const cleanSlug = normalizeSlug(attr.slug || attr.nameEn || attr.id);
          const existingDef = existingDefBySlug.get(cleanSlug);
          const defId = existingDef?.id || `attr-legacy-${attr.id}`;
          if (!existingDef) {
            attributesMigrated += 1;
            if (!dryRun) {
              pim.upsertAttributeDefinition({
                id: defId,
                groupId: null,
                code: cleanSlug.replace(/-/g, '_'),
                slug: cleanSlug,
                nameEn: attr.nameEn,
                nameBn: attr.nameBn || attr.nameEn,
                dataType:
                  attr.type === 'text'
                    ? 'TEXT'
                    : attr.type === 'color'
                      ? 'COLOR'
                      : attr.type === 'size'
                        ? 'SIZE'
                        : 'SELECT',
                inputType: attr.type === 'color' ? 'COLOR_SWATCH' : 'SELECT',
                dimension: null,
                unit: null,
                precisionDigits: 0,
                minVal: null,
                maxVal: null,
                validationRules: {},
                sortOrder: 200,
                isPublic: true,
                isFilterable: true,
                isSearchable: true,
                isComparable: true,
                isVariation: attr.type === 'color' || attr.type === 'size',
                schemaProperty: attr.type === 'color' ? 'color' : attr.type === 'size' ? 'size' : null,
                feedMapping: null,
                status: 'ACTIVE',
                createdAt: attr.createdAt || nowIso,
                updatedAt: nowIso,
              });
            }
          } else {
            attributesAlreadyCanonical += 1;
          }

          const existingVals = existingDef ? pim.listAttributeValues(existingDef.id) : [];
          const valCodes = new Set(existingVals.map((v) => v.code.toLowerCase()));
          for (let i = 0; i < (attr.terms || []).length; i++) {
            const term = attr.terms[i];
            const valCode = normalizeSlug(term.slug || term.labelEn).replace(/-/g, '_');
            if (!valCode || valCodes.has(valCode)) continue;
            attributeValuesMigrated += 1;
            valCodes.add(valCode);
            if (!dryRun) {
              pim.upsertAttributeValue({
                id: `aval-legacy-${term.id}`,
                attributeId: defId,
                code: valCode,
                labelEn: term.labelEn,
                labelBn: term.labelBn || term.labelEn,
                aliases: [],
                numericValue: null,
                unit: null,
                hexColor: term.swatchColor || null,
                swatchImage: null,
                sortOrder: i * 10,
                status: 'ACTIVE',
                createdAt: nowIso,
                updatedAt: nowIso,
              });
            }
          }
        }

        // 2. Legacy offers/coupons -> PIM promotion_rules
        for (const offer of db.offers) {
          const codeKey = (offer.code || '').trim().toUpperCase();
          if (codeKey && existingPromoByCode.has(codeKey)) {
            promotionsAlreadyCanonical += 1;
            continue;
          }
          const promoId = `promo-legacy-${offer.id}`;
          if (existingPromos.some((p) => p.id === promoId)) {
            promotionsAlreadyCanonical += 1;
            continue;
          }
          promotionsMigrated += 1;
          if (!dryRun) {
            const rule: PromotionRuleRecord = {
              id: promoId,
              slug: normalizeSlug(offer.code || offer.titleEn || offer.id),
              code: codeKey || null,
              nameEn: offer.titleEn,
              nameBn: offer.titleBn || offer.titleEn,
              descriptionEn: offer.descriptionEn || '',
              descriptionBn: offer.descriptionBn || '',
              promotionType: offer.discountType === 'PERCENT' ? 'PERCENT_OFF' : 'FIXED_OFF',
              discountValue: offer.discountType === 'PERCENT' ? offer.discountValue : bdtToPoisha(offer.discountValue),
              maxDiscountPoisha: offer.maxDiscountBdt ? bdtToPoisha(offer.maxDiscountBdt) : null,
              minSpendPoisha: offer.minOrderBdt ? bdtToPoisha(offer.minOrderBdt) : 0,
              ruleGroupOp: 'AND',
              rules: [],
              exclusions: [],
              stackingPolicy: 'EXCLUSIVE',
              priority: 100,
              usageLimit: offer.usageLimit ?? null,
              usageCount: offer.usageCount ?? 0,
              perCustomerLimit: 1,
              budgetPoisha: null,
              spentPoisha: 0,
              fundingSplitSellerPct: 0,
              timezone: 'Asia/Dhaka',
              startsAt: offer.startsAt || null,
              endsAt: offer.endsAt || null,
              publicVisible: true,
              status: offer.active ? 'ACTIVE' : 'PAUSED',
              createdAt: offer.createdAt || nowIso,
              updatedAt: nowIso,
            };
            pim.upsertPromotionRule(rule);
          }
        }

        // 3. Legacy redirections -> PIM catalog_redirects
        for (const redir of db.redirections) {
          const cleanSrc = (redir.sourcePath || '').trim().replace(/\/+$/, '') || '/';
          const cleanDst = (redir.targetPath || '').trim().replace(/\/+$/, '') || '/';
          if (!cleanSrc || !cleanDst || cleanSrc === cleanDst) continue;
          if (existingRedirectBySource.has(cleanSrc)) {
            redirectsAlreadyCanonical += 1;
            continue;
          }
          redirectsMigrated += 1;
          if (!dryRun) {
            pim.upsertCatalogRedirect({
              id: `redir-legacy-${redir.id}`,
              sourcePath: cleanSrc,
              targetPath: cleanDst,
              statusCode: redir.statusCode === 302 ? 302 : 301,
              entityType: 'CUSTOM',
              entityId: redir.id,
            });
          }
        }
      };

      if (!dryRun) {
        store.mutateWithSqlHook(() => undefined, () => {
          applyMigration();
        });
        cache.invalidatePrefix('catalog:');
        recordActivity(
          req,
          'MIGRATE',
          'consolidation',
          `Consolidated legacy records into canonical PIM (${attributesMigrated} attrs, ${promotionsMigrated} promos, ${redirectsMigrated} redirects)`
        );
      } else {
        applyMigration();
      }

      res.json({
        dryRun,
        summary: {
          attributes: {
            legacyTotal: db.attributes.length,
            migrated: attributesMigrated,
            valuesMigrated: attributeValuesMigrated,
            alreadyCanonical: attributesAlreadyCanonical,
          },
          promotions: {
            legacyTotal: db.offers.length,
            migrated: promotionsMigrated,
            alreadyCanonical: promotionsAlreadyCanonical,
          },
          redirects: {
            legacyTotal: db.redirections.length,
            migrated: redirectsMigrated,
            alreadyCanonical: redirectsAlreadyCanonical,
          },
        },
        executedAt: nowIso,
      });
    }
  );
}
