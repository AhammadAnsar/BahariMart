import crypto from 'node:crypto';
import express from 'express';
import type { Response, Router } from 'express';
import {
  hashPasswordScryptAsync,
  validatePasswordPolicy,
  type AuthenticatedRequest,
} from '../auth/security';
import type { CommerceStore } from '../db/store';
import type { ICacheProvider } from '../providers/interfaces';
import {
  ALL_PERMISSIONS,
  type PermissionKey,
} from '../../src/shared/financeAndAccess';
import { sanitizeCustomCss } from '../../src/shared/seoAndMarketing';
import { validateBackupSnapshot } from '../../src/shared/contentAndSystem';
import { deliverSignedWebhook } from '../providers/webhooks';
import { validateSafeOutboundUrlAsync } from '../security/ssrf';
import {
  backupRestorePayloadSchema,
  hasPrototypePollutionKeys,
  systemSettingsUpdateSchema,
} from '../security/validationSchemas';

export interface SystemAccessDeps {
  store: CommerceStore;
  cache: ICacheProvider;
  requirePermission: (perm: PermissionKey) => (req: AuthenticatedRequest, res: Response, next: () => void) => void;
  requireSuperAdmin: () => (req: AuthenticatedRequest, res: Response, next: () => void) => void;
  recordActivity: (req: AuthenticatedRequest, action: string, resource: string, summary: string, resourceId?: string) => void;
}

export function registerSystemAndAccessRoutes(router: Router, deps: SystemAccessDeps): void {
  const { store, cache, requirePermission, requireSuperAdmin, recordActivity } = deps;

  const isCallerSuperAdmin = (req: AuthenticatedRequest): boolean =>
    Array.isArray(req.auth?.permissions) && req.auth!.permissions.includes('*');

  // ---------------------------------------------------------------------------
  // Staff Accounts & Roles (RBAC — hardened against CRIT-04, HIGH-01, HIGH-08)
  // ---------------------------------------------------------------------------
  router.post('/admin/staff', requirePermission('access.manage'), async (req: AuthenticatedRequest, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const { name, email, phone, roleId, password } = (req.body || {}) as {
      name?: string;
      email?: string;
      phone?: string;
      roleId?: string;
      password?: string;
    };
    if (!name || name.trim().length < 2 || !email || !email.includes('@')) {
      res.status(400).json({ error: 'Name and valid email are required' });
      return;
    }

    const db = store.snapshot();
    const enforceStrong = db.systemSettings?.security?.enforceStrongStaffPasswords !== false;
    const pwPolicy = validatePasswordPolicy(password || '', 'STAFF', enforceStrong);
    if (!pwPolicy.valid) {
      res.status(400).json({ error: pwPolicy.error });
      return;
    }

    // CRIT-04: Non-Super-Admins cannot assign role-super-admin or escalate permissions
    if (roleId === 'role-super-admin' && !isCallerSuperAdmin(req)) {
      res.status(403).json({
        error: 'Only Super Administrators can assign the Super Administrator role.',
      });
      return;
    }

    const cleanEmail = email.trim().toLowerCase();

    try {
      const passwordHash = await hashPasswordScryptAsync(password!);
      const created = store.mutate((draft) => {
        if (draft.staffUsers.some((u) => u.email.toLowerCase() === cleanEmail)) {
          throw new Error('A staff account with this email already exists');
        }
        const targetRole = draft.roles.find((r) => r.id === roleId);
        if (targetRole && targetRole.permissions.includes('*') && !isCallerSuperAdmin(req)) {
          throw new Error('Only Super Administrators can assign wildcard roles');
        }
        const assignedRole = targetRole ? targetRole.id : 'role-store-manager';
        const nowIso = new Date().toISOString();
        const staff = {
          id: `stf-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`,
          name: name.trim().slice(0, 80),
          email: cleanEmail,
          phone: (phone || '').trim().slice(0, 20),
          roleId: assignedRole,
          status: 'ACTIVE' as const,
          lastLoginAt: null,
          createdAt: nowIso,
        };
        draft.staffUsers.unshift(staff);
        draft.staffCredentials.push({
          staffId: staff.id,
          email: cleanEmail,
          passwordHash,
        });
        return staff;
      });
      recordActivity(req, 'CREATE', 'staff_user', `Created staff account "${created.email}"`, created.id);
      res.status(201).json({ staffUser: created });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to create staff account';
      res.status(msg.includes('Super Administrators') ? 403 : 400).json({ error: msg });
    }
  });

  router.patch('/admin/staff/:id', requirePermission('access.manage'), (req: AuthenticatedRequest, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const { id } = req.params;
    const { status, roleId } = (req.body || {}) as { status?: 'ACTIVE' | 'SUSPENDED'; roleId?: string };

    // CRIT-04: Block non-Super-Admin elevation to role-super-admin
    if (roleId === 'role-super-admin' && !isCallerSuperAdmin(req)) {
      res.status(403).json({
        error: 'Only Super Administrators can assign the Super Administrator role.',
      });
      return;
    }

    try {
      const updated = store.mutate((draft) => {
        const staff = draft.staffUsers.find((u) => u.id === id);
        if (!staff) throw new Error('Staff account not found');
        if (staff.roleId === 'role-super-admin' && !isCallerSuperAdmin(req)) {
          throw new Error('Only Super Administrators can modify Super Administrator accounts');
        }
        if (status === 'ACTIVE' || status === 'SUSPENDED') staff.status = status;
        if (roleId) {
          const targetRole = draft.roles.find((r) => r.id === roleId);
          if (!targetRole) throw new Error('Target role not found');
          if (targetRole.permissions.includes('*') && !isCallerSuperAdmin(req)) {
            throw new Error('Only Super Administrators can assign wildcard roles');
          }
          staff.roleId = roleId;
        }
        return staff;
      });
      // HIGH-08: Immediately invalidate existing tokens when role or status changes
      store.sql.bumpTokenVersion('STAFF', updated.id);
      recordActivity(req, 'UPDATE', 'staff_user', `Updated staff "${updated.email}" (${updated.status})`, updated.id);
      res.json({ staffUser: updated });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Staff update failed';
      const statusCode = msg.includes('Super Administrators') ? 403 : msg.includes('not found') ? 404 : 400;
      res.status(statusCode).json({ error: msg });
    }
  });

  router.delete('/admin/staff/:id', requirePermission('access.manage'), (req: AuthenticatedRequest, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const { id } = req.params;
    try {
      const removed = store.mutate((draft) => {
        const idx = draft.staffUsers.findIndex((u) => u.id === id);
        if (idx === -1) return false;
        if (draft.staffUsers[idx].roleId === 'role-super-admin' && !isCallerSuperAdmin(req)) {
          throw new Error('Only Super Administrators can delete Super Administrator accounts');
        }
        draft.staffUsers.splice(idx, 1);
        draft.staffCredentials = draft.staffCredentials.filter((c) => c.staffId !== id);
        return true;
      });
      if (!removed) {
        res.status(404).json({ error: 'Staff account not found' });
        return;
      }
      store.sql.bumpTokenVersion('STAFF', id);
      recordActivity(req, 'DELETE', 'staff_user', `Deleted staff account ${id}`, id);
      res.json({ deleted: true, id });
    } catch (err) {
      res.status(403).json({ error: err instanceof Error ? err.message : 'Unable to delete staff account' });
    }
  });

  router.post('/admin/roles', requirePermission('access.manage'), (req: AuthenticatedRequest, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const { name, description, permissions } = (req.body || {}) as {
      name?: string;
      description?: string;
      permissions?: PermissionKey[];
    };
    if (!name || name.trim().length < 2) {
      res.status(400).json({ error: 'Role name is required' });
      return;
    }
    const validPermKeys = new Set(ALL_PERMISSIONS.map((p) => p.key));
    const callerPerms = new Set(req.auth?.permissions || []);
    const callerIsSuper = callerPerms.has('*');
    if (
      Array.isArray(permissions) &&
      !callerIsSuper &&
      permissions.some((p) => (p as string) === '*' || !callerPerms.has(p))
    ) {
      res.status(403).json({
        error: 'Cannot grant wildcard or permissions you do not hold.',
      });
      return;
    }
    const cleanedPerms = Array.isArray(permissions)
      ? permissions.filter((p) => validPermKeys.has(p) && (callerIsSuper || callerPerms.has(p)))
      : ['dashboard.view' as PermissionKey];

    const created = store.mutate((draft) => {
      const role = {
        id: `role-${Date.now().toString(36)}`,
        name: name.trim().slice(0, 60),
        description: (description || '').trim().slice(0, 200),
        permissions: cleanedPerms.length > 0 ? cleanedPerms : (['dashboard.view'] as PermissionKey[]),
        isSystem: false,
        createdAt: new Date().toISOString(),
      };
      draft.roles.push(role);
      return role;
    });
    recordActivity(req, 'CREATE', 'role', `Created custom role "${created.name}"`, created.id);
    res.status(201).json({ role: created });
  });

  router.patch('/admin/roles/:id', requirePermission('access.manage'), (req: AuthenticatedRequest, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const { id } = req.params;
    const { permissions, description } = (req.body || {}) as {
      permissions?: Array<PermissionKey | '*'>;
      description?: string;
    };
    const validPermKeys = new Set(ALL_PERMISSIONS.map((p) => p.key));
    const callerPerms = new Set(req.auth?.permissions || []);
    const callerIsSuper = callerPerms.has('*');

    if (
      Array.isArray(permissions) &&
      !callerIsSuper &&
      permissions.some((p) => p === '*' || !callerPerms.has(p as PermissionKey))
    ) {
      res.status(403).json({
        error: 'Cannot grant wildcard or permissions you do not hold.',
      });
      return;
    }

    try {
      const updated = store.mutate((draft) => {
        const role = draft.roles.find((r) => r.id === id);
        if (!role) throw new Error('Role not found');
        if (role.id === 'role-super-admin') {
          throw new Error('Super Administrator role permissions are locked');
        }
        if (Array.isArray(permissions)) {
          role.permissions = permissions.filter(
            (p) => p !== '*' && validPermKeys.has(p as PermissionKey) && (callerIsSuper || callerPerms.has(p))
          ) as PermissionKey[];
        }
        if (typeof description === 'string') role.description = description.trim().slice(0, 200);
        return role;
      });
      recordActivity(req, 'UPDATE', 'role', `Updated permissions for role "${updated.name}"`, updated.id);
      res.json({ role: updated });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Role update failed' });
    }
  });

  // ---------------------------------------------------------------------------
  // Integrations: Extensions, Webhooks (HIGH-07), Custom Code (MED-04)
  // ---------------------------------------------------------------------------
  router.patch('/admin/extensions/:id', requirePermission('integrations.manage'), (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const { id } = req.params;
    const { enabled } = (req.body || {}) as { enabled?: boolean };
    try {
      const updated = store.mutate((draft) => {
        const ext = draft.extensions.find((e) => e.id === id);
        if (!ext) throw new Error('Extension not found');
        if (typeof enabled === 'boolean') ext.enabled = enabled;
        ext.updatedAt = new Date().toISOString();
        return ext;
      });
      recordActivity(req, 'UPDATE', 'extension', `${updated.enabled ? 'Enabled' : 'Disabled'} ${updated.name}`, updated.id);
      res.json({ extension: updated });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Extension update failed' });
    }
  });

  router.post('/admin/webhooks', requirePermission('integrations.manage'), async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const { name, url, events } = (req.body || {}) as {
      name?: string;
      url?: string;
      events?: string[];
    };
    if (!name || name.trim().length < 2) {
      res.status(400).json({ error: 'Webhook name is required' });
      return;
    }
    const urlCheck = await validateSafeOutboundUrlAsync(url || '');
    if (!urlCheck.valid || !urlCheck.normalizedUrl) {
      res.status(400).json({ error: urlCheck.error || 'Unsafe or invalid webhook URL' });
      return;
    }
    const rawSecret = `whsec_${crypto.randomBytes(24).toString('hex')}`;
    const created = store.mutate((draft) => {
      const wh = {
        id: `wh-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`,
        name: name.trim().slice(0, 80),
        url: urlCheck.normalizedUrl,
        events:
          Array.isArray(events) && events.length > 0
            ? events.map((e) => e.trim()).filter(Boolean)
            : ['order.created', 'order.status_updated'],
        active: true,
        secretPreview: `••••••••${rawSecret.slice(-6)}`,
        lastDeliveryStatus: null,
        lastDeliveredAt: null,
        createdAt: new Date().toISOString(),
      };
      draft.webhooks.unshift(wh);
      return wh;
    });
    // Store AES-256-GCM encrypted per-webhook secret in SQL table (HIGH-07)
    store.sql.saveWebhookSecret(created.id, rawSecret);
    recordActivity(req, 'CREATE', 'webhook', `Added webhook "${created.name}"`, created.id);
    res.status(201).json({ webhook: created, signingSecretOnce: rawSecret });
  });

  router.post('/admin/webhooks/:id/test', requirePermission('integrations.manage'), async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const { id } = req.params;
    const db = store.snapshot();
    const wh = db.webhooks.find((w) => w.id === id);
    if (!wh) {
      res.status(404).json({ error: 'Webhook endpoint not found' });
      return;
    }
    const urlCheck = await validateSafeOutboundUrlAsync(wh.url);
    if (!urlCheck.valid || !urlCheck.normalizedUrl) {
      res.status(400).json({ error: urlCheck.error || 'Unsafe webhook URL' });
      return;
    }

    const outcome = await deliverSignedWebhook(store, wh.id, urlCheck.normalizedUrl, 'webhook.ping', {
      store: 'BahariMart',
      test: true,
    });

    const updated = store.mutate((draft) => {
      const target = draft.webhooks.find((w) => w.id === id);
      if (target) {
        target.lastDeliveryStatus = outcome.statusLabel;
        target.lastDeliveredAt = new Date().toISOString();
      }
      return target;
    });
    res.json({ ok: outcome.ok, statusText: outcome.statusLabel, webhook: updated });
  });

  router.delete('/admin/webhooks/:id', requirePermission('integrations.manage'), (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const { id } = req.params;
    const removed = store.mutate((draft) => {
      const idx = draft.webhooks.findIndex((w) => w.id === id);
      if (idx === -1) return false;
      draft.webhooks.splice(idx, 1);
      return true;
    });
    if (!removed) {
      res.status(404).json({ error: 'Webhook not found' });
      return;
    }
    store.sql.deleteWebhookSecret(id);
    recordActivity(req, 'DELETE', 'webhook', `Deleted webhook ${id}`, id);
    res.json({ deleted: true, id });
  });

  // MED-04: Restrict custom CSS/code updates to Super Admin + hardened CSS sanitization
  router.put('/admin/custom-code', requireSuperAdmin(), (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const { enabled, headCss, storefrontBannerText, footerNoteText } = (req.body || {}) as {
      enabled?: boolean;
      headCss?: string;
      storefrontBannerText?: string;
      footerNoteText?: string;
    };
    const updated = store.mutate((draft) => {
      if (typeof enabled === 'boolean') draft.customCode.enabled = enabled;
      if (typeof headCss === 'string') draft.customCode.headCss = sanitizeCustomCss(headCss);
      if (typeof storefrontBannerText === 'string') {
        draft.customCode.storefrontBannerText = storefrontBannerText.trim().slice(0, 240);
      }
      if (typeof footerNoteText === 'string') {
        draft.customCode.footerNoteText = footerNoteText.trim().slice(0, 240);
      }
      draft.customCode.updatedAt = new Date().toISOString();
      return draft.customCode;
    });
    recordActivity(req, 'UPDATE', 'custom_code', 'Updated sanitized storefront CSS & banner snippets');
    res.json({ customCode: updated });
  });

  // ---------------------------------------------------------------------------
  // System Settings (Zod-validated, MED-09), Cache Purge, Backup & Restore (HIGH-03)
  // ---------------------------------------------------------------------------
  router.put('/admin/system-settings', requirePermission('system.manage'), (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (hasPrototypePollutionKeys(req.body)) {
      res.status(400).json({ error: 'Invalid keys detected in system settings payload' });
      return;
    }
    const parsed = systemSettingsUpdateSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid system settings payload',
        details: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
      });
      return;
    }

    const body = parsed.data;
    const updated = store.mutate((draft) => {
      if (body.general) {
        draft.systemSettings.general = { ...draft.systemSettings.general, ...body.general };
      }
      if (body.localization) {
        draft.systemSettings.localization = { ...draft.systemSettings.localization, ...body.localization };
      }
      if (body.security) {
        draft.systemSettings.security = { ...draft.systemSettings.security, ...body.security };
      }
      if (body.maintenance) {
        draft.systemSettings.maintenance = { ...draft.systemSettings.maintenance, ...body.maintenance };
      }
      draft.systemSettings.updatedAt = new Date().toISOString();
      return draft.systemSettings;
    });
    cache.invalidatePrefix('catalog:');
    recordActivity(req, 'UPDATE', 'system_settings', 'Saved General, Localization, Security & Maintenance settings');
    res.json({ systemSettings: updated });
  });

  router.post('/admin/cache/purge', requirePermission('system.manage'), (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    cache.invalidatePrefix('');
    recordActivity(req, 'PURGE', 'cache', 'Cleared server catalog LRU cache');
    res.json({ purged: true, cacheStats: cache.stats() });
  });

  // HIGH-03: Super Admin only; redacts ALL credentials including customerCredentials
  router.get('/admin/backup/export', requireSuperAdmin(), (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const snap = store.snapshot();
    const safeData = {
      ...snap,
      adminPasswordHash: null,
      sellerCredentials: [],
      staffCredentials: [],
      customerCredentials: [],
      couriers: snap.couriers.map((c) => ({
        ...c,
        credentials: {
          ...c.credentials,
          apiKey: '',
          secretKey: '',
          webhookSecretToken: '',
          extraSecrets: {},
        },
      })),
    };
    recordActivity(req, 'EXPORT', 'backup', 'Exported sanitized BahariMart platform backup (all credentials redacted)');
    res.setHeader('Content-Disposition', `attachment; filename="baharimart-backup-${new Date().toISOString().slice(0, 10)}.json"`);
    res.json({
      exportedAt: new Date().toISOString(),
      version: 3,
      data: safeData,
    });
  });

  // HIGH-03 & MED-07: Super Admin only, route-scoped 10MB body parser, Zod validation, strict strip of credentials/RBAC
  router.post(
    '/admin/backup/restore',
    requireSuperAdmin(),
    express.json({ limit: '10mb' }),
    (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      if (hasPrototypePollutionKeys(req.body)) {
        res.status(400).json({ error: 'Rejected backup payload containing forbidden prototype keys' });
        return;
      }

      const check = validateBackupSnapshot(req.body);
      if (!check.valid) {
        res.status(400).json({ error: check.error || 'Invalid backup payload' });
        return;
      }

      const raw = req.body as { data?: Record<string, unknown> } & Record<string, unknown>;
      const payload = (raw.data && typeof raw.data === 'object' ? raw.data : raw) as Record<string, unknown>;

      const schemaCheck = backupRestorePayloadSchema.safeParse(payload);
      if (!schemaCheck.success) {
        res.status(400).json({
          error: 'Backup payload failed strict schema validation',
          details: schemaCheck.error.issues.slice(0, 5).map((i) => `${i.path.join('.')}: ${i.message}`),
        });
        return;
      }

      const safePayload = { ...schemaCheck.data } as Record<string, unknown>;
      delete safePayload.adminPasswordHash;
      delete safePayload.sellerCredentials;
      delete safePayload.staffCredentials;
      delete safePayload.customerCredentials;
      delete safePayload.staffUsers;
      delete safePayload.roles;
      delete safePayload.webhooks;
      delete safePayload.customCode;
      delete safePayload.couriers;
      delete safePayload.systemSettings;

      store.replaceSnapshot(safePayload as Partial<ReturnType<CommerceStore['snapshot']>>);
      cache.invalidatePrefix('');
      recordActivity(
        req,
        'RESTORE',
        'backup',
        `Restored validated BahariMart snapshot (${check.summary?.products ?? 0} products, ${check.summary?.orders ?? 0} orders)`
      );
      res.json({ restored: true, summary: check.summary });
    }
  );
}
