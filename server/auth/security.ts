import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import type { PermissionKey } from '../../src/shared/financeAndAccess';
import type { CommerceStore } from '../db/store';
import { getSessionSecret } from '../security/crypto';
import {
  hashPasswordScryptAsync,
  verifyPasswordScryptAsync,
  validatePasswordPolicy,
} from '../security/passwords';

export { hashPasswordScryptAsync, verifyPasswordScryptAsync, validatePasswordPolicy };

// Legacy sync aliases retained only for internal non-HTTP utilities if needed;
// all HTTP routes MUST use hashPasswordScryptAsync / verifyPasswordScryptAsync.
export function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPasswordScrypt(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export interface SessionClaims {
  role: 'ADMIN' | 'SELLER' | 'CUSTOMER';
  jti: string;
  tv: number;
  sellerId?: string;
  customerId?: string;
  customerPhone?: string;
  staffId?: string;
  staffName?: string;
  roleId?: string;
  permissions?: string[];
  email?: string;
  mfaVerified?: boolean;
  exp: number;
}

export function signSessionToken(
  claims: Omit<SessionClaims, 'exp' | 'jti' | 'tv'> & { jti?: string; tv?: number },
  ttlSeconds = 60 * 60 * 12
): string {
  const payload: SessionClaims = {
    ...claims,
    jti: claims.jti || crypto.randomBytes(12).toString('hex'),
    tv: typeof claims.tv === 'number' && claims.tv >= 1 ? claims.tv : 1,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionClaims | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  let secret: string;
  try {
    secret = getSessionSecret();
  } catch {
    return null;
  }

  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionClaims;
    if (!parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export interface AuthenticatedRequest extends Request {
  auth?: SessionClaims;
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

/**
 * Verifies live account active status, token revocation (`jti`), token version (`tv`),
 * and resolves current live RBAC permissions from the SQL database on every request
 * (fixes CRIT-04 and HIGH-08).
 */
export function verifyLiveSessionClaims(
  store: CommerceStore,
  token: string
): { valid: true; claims: SessionClaims } | { valid: false; status: number; error: string } {
  const claims = verifySessionToken(token);
  if (!claims) {
    return { valid: false, status: 401, error: 'Invalid or expired session token' };
  }

  if (claims.jti && store.sql.isTokenRevoked(claims.jti)) {
    return { valid: false, status: 401, error: 'Session has been revoked. Please sign in again.' };
  }
  if (claims.jti) {
    const durableSession = store.sql.getUserSession(claims.jti);
    if (durableSession) {
      if (durableSession.revokedAt) {
        return { valid: false, status: 401, error: 'Session has been revoked. Please sign in again.' };
      }
      if (Date.parse(durableSession.expiresAt) <= Date.now()) {
        return { valid: false, status: 401, error: 'Session expired. Please sign in again.' };
      }
    }
  }

  const db = store.snapshot();

  if (claims.role === 'ADMIN') {
    if (claims.staffId) {
      const staff = db.staffUsers.find((u) => u.id === claims.staffId);
      if (!staff) {
        return { valid: false, status: 401, error: 'Staff account not found.' };
      }
      const sec = store.sql.getAccountSecurity('STAFF', staff.id);
      if ((claims.tv ?? 1) !== sec.tokenVersion) {
        return { valid: false, status: 401, error: 'Session invalidated. Please sign in again.' };
      }
      if (staff.status !== 'ACTIVE') {
        return { valid: false, status: 403, error: 'Staff account is inactive or suspended.' };
      }
      // Refresh live permissions from the staff member's current role
      const role = db.roles.find((r) => r.id === staff.roleId);
      const livePermissions = Array.isArray(role?.permissions) ? role.permissions : [];
      return {
        valid: true,
        claims: {
          ...claims,
          roleId: staff.roleId,
          permissions: livePermissions,
        },
      };
    }

    // Super Admin
    const sec = store.sql.getAccountSecurity('ADMIN', 'super-admin');
    if ((claims.tv ?? 1) !== sec.tokenVersion) {
      return { valid: false, status: 401, error: 'Admin session invalidated. Please sign in again.' };
    }
    return {
      valid: true,
      claims: {
        ...claims,
        // Fail-closed: only accept explicit permissions array present in token
        permissions: Array.isArray(claims.permissions) ? claims.permissions : [],
      },
    };
  }

  if (claims.role === 'SELLER') {
    if (!claims.sellerId) {
      return { valid: false, status: 401, error: 'Invalid seller session token' };
    }
    const seller = db.sellers.find((s) => s.id === claims.sellerId);
    if (!seller) {
      return { valid: false, status: 401, error: 'Vendor account not found.' };
    }
    const sec = store.sql.getAccountSecurity('SELLER', seller.id);
    if ((claims.tv ?? 1) !== sec.tokenVersion) {
      return { valid: false, status: 401, error: 'Vendor session invalidated. Please sign in again.' };
    }
    if (seller.status !== 'ACTIVE') {
      return {
        valid: false,
        status: 403,
        error: 'Vendor account is pending approval or suspended.',
      };
    }
    return { valid: true, claims };
  }

  if (claims.role === 'CUSTOMER') {
    if (!claims.customerId || !claims.customerPhone) {
      return { valid: false, status: 401, error: 'Invalid customer session token' };
    }
    const customer = db.customers.find(
      (c) => c.id === claims.customerId || c.phone === claims.customerPhone
    );
    if (!customer) {
      return { valid: false, status: 401, error: 'Customer account not found.' };
    }
    const sec = store.sql.getAccountSecurity('CUSTOMER', customer.phone);
    if ((claims.tv ?? 1) !== sec.tokenVersion) {
      return {
        valid: false,
        status: 401,
        error: 'Customer session invalidated. Please sign in again.',
      };
    }
    if (customer.status !== 'ACTIVE') {
      return { valid: false, status: 403, error: 'Customer account is blocked or inactive.' };
    }
    return { valid: true, claims };
  }

  return { valid: false, status: 401, error: 'Unsupported session role' };
}

export function createAuthGuards(store: CommerceStore) {
  function requireRole(role: 'ADMIN' | 'SELLER' | 'CUSTOMER') {
    return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
      res.setHeader('Cache-Control', 'no-store');
      const token = extractBearerToken(req);
      if (!token) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }
      const verified = verifyLiveSessionClaims(store, token);
      if (!verified.valid) {
        res.status(verified.status).json({ error: verified.error });
        return;
      }
      if (verified.claims.role !== role) {
        res.status(403).json({ error: `Requires ${role} authorization` });
        return;
      }
      req.auth = verified.claims;
      next();
    };
  }

  const isAdminMfaRequired = (): boolean => process.env.ENFORCE_ADMIN_MFA === 'true';

  const SENSITIVE_ADMIN_PERMISSIONS = new Set<PermissionKey>([
    'finance.manage',
    'access.manage',
    'system.manage',
    'integrations.manage',
    'marketplace.manage',
  ]);

  function requirePermission(permission: PermissionKey) {
    return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
      res.setHeader('Cache-Control', 'no-store');
      const token = extractBearerToken(req);
      if (!token) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }
      const verified = verifyLiveSessionClaims(store, token);
      if (!verified.valid) {
        res.status(verified.status).json({ error: verified.error });
        return;
      }
      if (verified.claims.role !== 'ADMIN') {
        res.status(403).json({ error: 'Requires ADMIN authorization' });
        return;
      }
      // Fail-closed: default to empty permissions array (CRIT-04)
      const perms = Array.isArray(verified.claims.permissions) ? verified.claims.permissions : [];
      if (!perms.includes('*') && !perms.includes(permission)) {
        res.status(403).json({ error: `Missing permission: ${permission}` });
        return;
      }
      // C05: Enforce verified MFA on sensitive finance/security/RBAC mutations when ENFORCE_ADMIN_MFA=true
      const isMutation = req.method !== 'GET' && req.method !== 'HEAD';
      if (
        isAdminMfaRequired() &&
        isMutation &&
        SENSITIVE_ADMIN_PERMISSIONS.has(permission) &&
        !verified.claims.mfaVerified
      ) {
        res.status(403).json({
          error: 'Multi-factor authentication (MFA) verification is required for this privileged operation.',
          code: 'MFA_REQUIRED',
        });
        return;
      }
      req.auth = verified.claims;
      next();
    };
  }

  function requireSuperAdmin() {
    return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
      res.setHeader('Cache-Control', 'no-store');
      const token = extractBearerToken(req);
      if (!token) {
        res.status(401).json({ error: 'Authentication required' });
        return;
      }
      const verified = verifyLiveSessionClaims(store, token);
      if (!verified.valid) {
        res.status(verified.status).json({ error: verified.error });
        return;
      }
      const perms = Array.isArray(verified.claims.permissions) ? verified.claims.permissions : [];
      if (verified.claims.role !== 'ADMIN' || !perms.includes('*')) {
        res.status(403).json({ error: 'Requires Super Admin authorization' });
        return;
      }
      // C05: Mandatory MFA enforcement for Super Admin actions when ENFORCE_ADMIN_MFA=true
      if (isAdminMfaRequired() && !verified.claims.mfaVerified) {
        res.status(403).json({
          error: 'Multi-factor authentication (MFA) verification is required for Super Admin operations.',
          code: 'MFA_REQUIRED',
        });
        return;
      }
      req.auth = verified.claims;
      next();
    };
  }

  return { requireRole, requirePermission, requireSuperAdmin };
}

// Standalone fail-closed middleware fallbacks (for direct unit tests without store)
export function requireRole(role: 'ADMIN' | 'SELLER' | 'CUSTOMER') {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const claims = verifySessionToken(token);
    if (!claims) {
      res.status(401).json({ error: 'Invalid or expired session token' });
      return;
    }
    if (claims.role !== role) {
      res.status(403).json({ error: `Requires ${role} authorization` });
      return;
    }
    req.auth = claims;
    next();
  };
}

export function requirePermission(permission: PermissionKey) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const token = extractBearerToken(req);
    if (!token) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }
    const claims = verifySessionToken(token);
    if (!claims) {
      res.status(401).json({ error: 'Invalid or expired session token' });
      return;
    }
    if (claims.role !== 'ADMIN') {
      res.status(403).json({ error: 'Requires ADMIN authorization' });
      return;
    }
    // Fail-closed: NEVER default to ['*']
    const perms = Array.isArray(claims.permissions) ? claims.permissions : [];
    if (!perms.includes('*') && !perms.includes(permission)) {
      res.status(403).json({ error: `Missing permission: ${permission}` });
      return;
    }
    req.auth = claims;
    next();
  };
}
