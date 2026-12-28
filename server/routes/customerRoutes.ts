import fs from 'node:fs';
import type { Request, Response, Router } from 'express';
import type { CommerceStore } from '../db/store';
import type { LocalDiskStorageProvider } from '../providers/defaults';
import {
  createAuthGuards,
  hashPasswordScryptAsync,
  signSessionToken,
  validatePasswordPolicy,
  verifyPasswordScryptAsync,
  type AuthenticatedRequest,
} from '../auth/security';
import {
  sanitizeDownloadFilename,
  validateBdPhone,
} from '../../src/shared/commerce';
import type { PermissionKey } from '../../src/shared/financeAndAccess';
import { buildInvoiceForOrder } from '../../src/shared/invoiceManagement';
import { resolveOrderPaidAmountBdt } from '../../src/shared/orderIdFormat';
import { sanitizeBdAddressSelection } from '../../src/shared/customerAutofill';
import { buildCheckoutAutofillProfile } from './customerAutofillHelper';
import { generateOtpCode, generateSecureId, hashOtpChallengeCode, sha256Hex } from '../security/crypto';
import { asyncHandler } from './asyncHandler';
import { emitStructuredAuditLog, securityLogger } from '../security/logger';
import { authRateLimiter, otpRateLimiter, verifyTurnstileChallenge } from '../security/rateLimiters';
import { safeOutboundFetch } from '../security/ssrf';

function normalizePhoneStrict(raw: unknown): { valid: boolean; normalized: string } {
  if (typeof raw !== 'string') return { valid: false, normalized: '' };
  return validateBdPhone(raw);
}

function maskPhoneForAudit(phone: string): string {
  return phone.length >= 7 ? `${phone.slice(0, 3)}*****${phone.slice(-3)}` : phone;
}

export interface CustomerRouteDeps {
  store: CommerceStore;
  storage?: LocalDiskStorageProvider;
  requireRole?: (role: 'ADMIN' | 'SELLER' | 'CUSTOMER') => (req: AuthenticatedRequest, res: Response, next: () => void) => void;
  requirePermission?: (perm: PermissionKey) => (req: AuthenticatedRequest, res: Response, next: () => void) => void;
  recordActivity?: (req: AuthenticatedRequest, action: string, resource: string, summary: string, resourceId?: string) => void;
}

export function registerCustomerRoutes(
  router: Router,
  deps: CustomerRouteDeps
): void {
  const { store } = deps;
  const guards = createAuthGuards(store);
  const requireRole = deps.requireRole || guards.requireRole;
  const requirePermission = deps.requirePermission || guards.requirePermission;

  const getSessionTtlSeconds = () => {
    const hours = Number(store.snapshot().systemSettings?.security?.sessionTtlHours ?? 12);
    return Math.max(1, Math.min(168, hours)) * 3600;
  };

  // ---------------------------------------------------------------------------
  // GET /api/v1/checkout/customer-lookup
  // Authenticated-only self-profile autofill (fixes CRIT-03 bulk PII harvesting).
  // ---------------------------------------------------------------------------
  router.get(
    '/checkout/customer-lookup',
    requireRole('CUSTOMER'),
    (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const authPhone = req.auth?.customerPhone;
      if (!authPhone) {
        res.status(401).json({ error: 'Customer authentication required.' });
        return;
      }

      const rawQueryPhone = typeof req.query.phone === 'string' ? req.query.phone.trim() : '';
      if (rawQueryPhone) {
        const normalizedQuery = normalizePhoneStrict(rawQueryPhone);
        if (!normalizedQuery.valid || normalizedQuery.normalized !== authPhone) {
          res.json({ found: false });
          return;
        }
      }

      const db = store.snapshot();
      const customer = db.customers.find(
        (c) => c.phone === authPhone || c.customerCode === authPhone
      );
      const latestOrder = db.orders
        .filter((o) => o.phone === authPhone)
        .sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0))[0];

      if (!customer && !latestOrder) {
        res.json({ found: false });
        return;
      }

      const sourceCustomer = customer || {
        id: authPhone,
        customerCode: authPhone,
        name: latestOrder!.customerName,
        phone: authPhone,
        email: latestOrder!.email || '',
        division: latestOrder!.division || 'Dhaka Metro',
        address: latestOrder!.address || '',
        notes: '',
        status: 'ACTIVE' as const,
        createdAt: latestOrder!.createdAt,
        updatedAt: latestOrder!.createdAt,
      };

      const profile = buildCheckoutAutofillProfile(sourceCustomer, latestOrder);
      res.json({
        found: true,
        profile,
      });
    }
  );

  // ---------------------------------------------------------------------------
  // POST /api/v1/auth/customer-otp/request
  // Issues a cryptographically random 6-digit OTP (SHA-256 hashed at rest,
  // 5-min TTL, max 5 attempts) required before claiming an existing phone record
  // (fixes CRIT-02 account takeover).
  // ---------------------------------------------------------------------------
  router.post('/auth/customer-otp/request', otpRateLimiter, asyncHandler(async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = (req.body || {}) as { phone?: string; purpose?: string; turnstileToken?: string };

    const turnstile = await verifyTurnstileChallenge(body.turnstileToken, req.ip);
    if (!turnstile.ok) {
      res.status(400).json({ error: turnstile.error || 'Bot verification failed.' });
      return;
    }

    const phoneCheck = normalizePhoneStrict(body.phone);
    if (!phoneCheck.valid) {
      res.status(400).json({
        error: 'Valid 11-digit Bangladesh mobile number is required (e.g. 017XXXXXXXX).',
      });
      return;
    }

    const purpose =
      body.purpose === 'PASSWORD_RESET'
        ? 'PASSWORD_RESET'
        : body.purpose === 'CHECKOUT_RISK'
          ? 'CHECKOUT_RISK'
          : 'CUSTOMER_CLAIM';
    const smsGatewayUrl = process.env.SMS_OTP_WEBHOOK_URL?.trim();
    if (process.env.NODE_ENV === 'production' && !smsGatewayUrl) {
      res.status(503).json({
        error: 'SMS verification provider is not configured on the server.',
        code: 'SMS_PROVIDER_UNCONFIGURED',
      });
      return;
    }

    const otpCode = generateOtpCode();
    const challengeId = generateSecureId('otp', 8);

    // Dispatch via configured SMS gateway webhook (C02: honest delivery — fail with 503 if provider rejects)
    if (smsGatewayUrl) {
      try {
        const smsRes = await safeOutboundFetch(
          smsGatewayUrl,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(process.env.SMS_OTP_API_KEY
                ? { Authorization: `Bearer ${process.env.SMS_OTP_API_KEY.trim()}` }
                : {}),
            },
            body: JSON.stringify({
              phone: phoneCheck.normalized,
              message: `Your BahariMart verification code is ${otpCode}. Valid for 5 minutes.`,
              purpose,
            }),
          },
          { timeoutMs: 6000, maxResponseBytes: 64 * 1024 }
        );
        if (!smsRes.ok) {
          securityLogger.warn(
            { purpose, status: smsRes.status },
            'SMS OTP gateway webhook rejected dispatch'
          );
          res.status(503).json({
            error: 'SMS verification service failed to deliver the code. Please try again.',
            code: 'SMS_DISPATCH_FAILED',
          });
          return;
        }
      } catch (err) {
        securityLogger.warn(
          { purpose, err: err instanceof Error ? err.message : String(err) },
          'SMS OTP gateway webhook delivery failed'
        );
        res.status(503).json({
          error: 'SMS verification service is temporarily unavailable. Please try again.',
          code: 'SMS_DISPATCH_FAILED',
        });
        return;
      }
    }

    store.sql.createOtpChallenge({
      id: challengeId,
      phone: phoneCheck.normalized,
      purpose,
      codeHash: hashOtpChallengeCode(phoneCheck.normalized, purpose, otpCode),
      ttlSeconds: 300,
      maxAttempts: 5,
    });

    emitStructuredAuditLog({
      actorName: phoneCheck.normalized,
      actorRole: 'CUSTOMER',
      action: 'OTP_REQUEST',
      resource: 'customer_auth',
      outcome: 'SUCCESS',
      ip: req.ip,
      summary: `Issued ${purpose} OTP challenge for ${phoneCheck.normalized.slice(0, 3)}*****${phoneCheck.normalized.slice(-3)}`,
    });

    // Uniform anti-enumeration response. Never expose OTP in production!
    const exposeTestOtp =
      process.env.NODE_ENV !== 'production' && process.env.ALLOW_DEV_OTP_PREVIEW === '1';
    res.json({
      ok: true,
      expiresInSeconds: 300,
      message: 'If this mobile number is eligible, a 6-digit verification code has been dispatched.',
      ...(exposeTestOtp ? { devOtpCode: otpCode } : {}),
    });
  }));

  // ---------------------------------------------------------------------------
  // POST /api/v1/auth/customer-register
  // Registers a new customer OR claims an existing guest checkout customer
  // ONLY after verified out-of-band OTP proof of phone ownership (fixes CRIT-02).
  // ---------------------------------------------------------------------------
  router.post('/auth/customer-register', authRateLimiter, asyncHandler(async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = (req.body || {}) as {
      phone?: string;
      password?: string;
      otpCode?: string;
      name?: string;
      email?: string;
      division?: string;
      address?: string;
      turnstileToken?: string;
    };

    const turnstile = await verifyTurnstileChallenge(body.turnstileToken, req.ip);
    if (!turnstile.ok) {
      res.status(400).json({ error: turnstile.error || 'Bot verification failed.' });
      return;
    }

    const phoneCheck = normalizePhoneStrict(body.phone);
    if (!phoneCheck.valid) {
      res.status(400).json({
        error: 'Valid 11-digit Bangladesh mobile number is required (e.g. 017XXXXXXXX).',
      });
      return;
    }

    const password = typeof body.password === 'string' ? body.password : '';
    const pwPolicy = validatePasswordPolicy(password, 'CUSTOMER');
    if (!pwPolicy.valid) {
      res.status(400).json({ error: pwPolicy.error });
      return;
    }

    const db = store.snapshot();
    const existingCred = db.customerCredentials.find(
      (c) => c.customerPhone === phoneCheck.normalized
    );
    if (existingCred) {
      res.status(409).json({
        error: 'Unable to register with this mobile number. Please sign in or reset your password.',
      });
      return;
    }

    const existingCustomer = db.customers.find(
      (c) => c.phone === phoneCheck.normalized || c.customerCode === phoneCheck.normalized
    );
    const hasHistoricalGuestOrders = db.orders.some((o) => o.phone === phoneCheck.normalized);

    if (existingCustomer && existingCustomer.status === 'BLOCKED') {
      res.status(403).json({
        error: 'This customer account is restricted. Please contact BahariMart support.',
      });
      return;
    }

    // CRIT-02 & C01: Claiming an existing phone record OR registering when REQUIRE_REGISTRATION_OTP=true
    // (or in production by default unless explicitly disabled) strictly requires a verified 6-digit OTP!
    const requireRegistrationOtp =
      process.env.REQUIRE_REGISTRATION_OTP === 'true' ||
      (process.env.NODE_ENV === 'production' && process.env.REQUIRE_REGISTRATION_OTP !== 'false');

    if (existingCustomer || hasHistoricalGuestOrders || requireRegistrationOtp) {
      const otpCode = typeof body.otpCode === 'string' ? body.otpCode.trim() : '';
      if (!/^\d{6}$/.test(otpCode)) {
        res.status(403).json({
          error:
            'A 6-digit verification code (OTP) is required to verify ownership of this mobile number.',
          requiresOtp: true,
        });
        return;
      }
      const otpResult = store.sql.verifyAndConsumeOtp(
        phoneCheck.normalized,
        'CUSTOMER_CLAIM',
        hashOtpChallengeCode(phoneCheck.normalized, 'CUSTOMER_CLAIM', otpCode),
        sha256Hex(otpCode)
      );
      if (!otpResult.ok) {
        emitStructuredAuditLog({
          actorName: phoneCheck.normalized,
          actorRole: 'CUSTOMER',
          action: 'CUSTOMER_CLAIM_OTP_FAILED',
          resource: 'customer_auth',
          outcome: 'FAILURE',
          ip: req.ip,
          summary: `Rejected unverified phone registration/claim attempt for ${phoneCheck.normalized}`,
        });
        res.status(403).json({
          error: otpResult.error || 'Invalid or expired verification code.',
          requiresOtp: true,
        });
        return;
      }
    }

    const cleanName = typeof body.name === 'string' ? body.name.trim() : '';
    if (!existingCustomer && cleanName.length < 2) {
      res.status(400).json({
        error: 'Please enter your full name to create your customer account.',
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const passwordHash = await hashPasswordScryptAsync(password);

    const customer = store.mutate((draft) => {
      let target = draft.customers.find(
        (c) => c.phone === phoneCheck.normalized || c.customerCode === phoneCheck.normalized
      );
      if (!target) {
        target = {
          id: generateSecureId('cust'),
          customerCode: phoneCheck.normalized,
          name: cleanName,
          phone: phoneCheck.normalized,
          email: typeof body.email === 'string' ? body.email.trim().slice(0, 120) : '',
          division:
            typeof body.division === 'string' && body.division.trim()
              ? body.division.trim()
              : 'Dhaka Metro',
          address: typeof body.address === 'string' ? body.address.trim().slice(0, 260) : '',
          notes: '',
          status: 'ACTIVE',
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        draft.customers.unshift(target);
      } else {
        target.customerCode = phoneCheck.normalized;
        if (cleanName.length >= 2) target.name = cleanName;
        if (typeof body.email === 'string' && body.email.trim()) {
          target.email = body.email.trim().slice(0, 120);
        }
        if (typeof body.division === 'string' && body.division.trim()) {
          target.division = body.division.trim();
        }
        if (typeof body.address === 'string' && body.address.trim()) {
          target.address = body.address.trim().slice(0, 260);
        }
        target.updatedAt = nowIso;
      }

      draft.customerCredentials.push({
        customerPhone: phoneCheck.normalized,
        passwordHash,
        updatedAt: nowIso,
      });

      return { ...target, hasPassword: true };
    });

    const sec = store.sql.getAccountSecurity('CUSTOMER', phoneCheck.normalized);
    const token = signSessionToken(
      {
        role: 'CUSTOMER',
        tv: sec.tokenVersion,
        customerId: customer.id,
        customerPhone: phoneCheck.normalized,
        email: customer.email || undefined,
      },
      getSessionTtlSeconds()
    );

    emitStructuredAuditLog({
      actorId: customer.id,
      actorName: customer.name,
      actorRole: 'CUSTOMER',
      action: 'CUSTOMER_REGISTER',
      resource: 'customer_auth',
      resourceId: customer.id,
      outcome: 'SUCCESS',
      ip: req.ip,
      summary: `Customer account registered/verified for ${phoneCheck.normalized}`,
    });

    res.status(201).json({ token, customer });
  }));

  // ---------------------------------------------------------------------------
  // POST /api/v1/auth/customer-login
  // Authenticates a customer using Mobile Number + Password with async scrypt,
  // rate limiting, progressive lockout, and revocable token versioning.
  // ---------------------------------------------------------------------------
  router.post('/auth/customer-login', authRateLimiter, asyncHandler(async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = (req.body || {}) as { phone?: string; password?: string };

    const phoneCheck = normalizePhoneStrict(body.phone);
    if (!phoneCheck.valid) {
      res.status(400).json({
        error: 'Enter a valid 11-digit Bangladesh mobile number (e.g. 017XXXXXXXX).',
      });
      return;
    }

    const password = typeof body.password === 'string' ? body.password : '';
    if (!password) {
      res.status(400).json({ error: 'Password is required.' });
      return;
    }

    const lockKey = `customer:${phoneCheck.normalized}`;
    const lockState = store.sql.isIdentifierLocked(lockKey);
    if (lockState.locked) {
      res.status(429).json({
        error: `Account temporarily locked due to repeated failed attempts. Retry in ${Math.ceil(lockState.retryAfterSec / 60)} minutes.`,
      });
      return;
    }

    const db = store.snapshot();
    const cred = db.customerCredentials.find((c) => c.customerPhone === phoneCheck.normalized);
    const passwordValid = cred ? await verifyPasswordScryptAsync(password, cred.passwordHash) : false;
    if (!cred || !passwordValid) {
      store.sql.recordFailedAuthAttempt(lockKey, 5, 15);
      emitStructuredAuditLog({
        actorName: maskPhoneForAudit(phoneCheck.normalized),
        actorRole: 'CUSTOMER',
        action: 'CUSTOMER_LOGIN',
        resource: 'customer_auth',
        outcome: 'FAILURE',
        ip: req.ip,
        summary: `Failed customer login attempt for ${maskPhoneForAudit(phoneCheck.normalized)}`,
      });
      res.status(401).json({
        error: 'Invalid mobile number or password.',
      });
      return;
    }

    const customer = db.customers.find(
      (c) => c.phone === phoneCheck.normalized || c.customerCode === phoneCheck.normalized
    );
    if (!customer) {
      res.status(401).json({ error: 'Invalid mobile number or password.' });
      return;
    }
    if (customer.status === 'BLOCKED') {
      res.status(403).json({
        error: 'Your account is currently restricted. Please contact customer support.',
      });
      return;
    }

    store.sql.clearAuthLockout(lockKey);
    const sec = store.sql.getAccountSecurity('CUSTOMER', phoneCheck.normalized);
    const token = signSessionToken(
      {
        role: 'CUSTOMER',
        tv: sec.tokenVersion,
        customerId: customer.id,
        customerPhone: phoneCheck.normalized,
        email: customer.email || undefined,
      },
      getSessionTtlSeconds()
    );

    emitStructuredAuditLog({
      actorId: customer.id,
      actorName: customer.name,
      actorRole: 'CUSTOMER',
      action: 'CUSTOMER_LOGIN',
      resource: 'customer_auth',
      resourceId: customer.id,
      outcome: 'SUCCESS',
      ip: req.ip,
      summary: `Customer signed in (${phoneCheck.normalized})`,
    });

    res.json({
      token,
      customer: {
        ...customer,
        customerCode: customer.customerCode || customer.phone,
        hasPassword: true,
      },
    });
  }));

  // ---------------------------------------------------------------------------
  // POST /api/v1/auth/customer-password-reset (C02)
  // Completes OTP-verified self-service password reset and revokes old tokens.
  // ---------------------------------------------------------------------------
  router.post('/auth/customer-password-reset', authRateLimiter, asyncHandler(async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const body = (req.body || {}) as {
      phone?: string;
      otpCode?: string;
      newPassword?: string;
      turnstileToken?: string;
    };

    const turnstile = await verifyTurnstileChallenge(body.turnstileToken, req.ip);
    if (!turnstile.ok) {
      res.status(400).json({ error: turnstile.error || 'Bot verification failed.' });
      return;
    }

    const phoneCheck = normalizePhoneStrict(body.phone);
    if (!phoneCheck.valid) {
      res.status(400).json({
        error: 'Valid 11-digit Bangladesh mobile number is required (e.g. 017XXXXXXXX).',
      });
      return;
    }

    const otpCode = typeof body.otpCode === 'string' ? body.otpCode.trim() : '';
    if (!/^\d{6}$/.test(otpCode)) {
      res.status(400).json({ error: 'A valid 6-digit verification code (OTP) is required.' });
      return;
    }

    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
    const pwPolicy = validatePasswordPolicy(newPassword, 'CUSTOMER');
    if (!pwPolicy.valid) {
      res.status(400).json({ error: pwPolicy.error });
      return;
    }

    const otpResult = store.sql.verifyAndConsumeOtp(
      phoneCheck.normalized,
      'PASSWORD_RESET',
      hashOtpChallengeCode(phoneCheck.normalized, 'PASSWORD_RESET', otpCode),
      sha256Hex(otpCode)
    );
    if (!otpResult.ok) {
      emitStructuredAuditLog({
        actorName: phoneCheck.normalized,
        actorRole: 'CUSTOMER',
        action: 'CUSTOMER_PASSWORD_RESET',
        resource: 'customer_auth',
        outcome: 'FAILURE',
        ip: req.ip,
        summary: `Rejected invalid password-reset OTP for ${phoneCheck.normalized}`,
      });
      res.status(403).json({ error: otpResult.error || 'Invalid or expired verification code.' });
      return;
    }

    const nextHash = await hashPasswordScryptAsync(newPassword);
    const nowIso = new Date().toISOString();
    const updated = store.mutate((draft) => {
      const cust = draft.customers.find(
        (c) => c.phone === phoneCheck.normalized || c.customerCode === phoneCheck.normalized
      );
      if (!cust || cust.status === 'BLOCKED') return false;
      const existingCred = draft.customerCredentials.find(
        (c) => c.customerPhone === phoneCheck.normalized
      );
      if (existingCred) {
        existingCred.passwordHash = nextHash;
        existingCred.updatedAt = nowIso;
      } else {
        draft.customerCredentials.push({
          customerPhone: phoneCheck.normalized,
          passwordHash: nextHash,
          updatedAt: nowIso,
        });
      }
      cust.updatedAt = nowIso;
      return true;
    });

    if (!updated) {
      res.status(400).json({ error: 'Unable to reset password for this account.' });
      return;
    }

    store.sql.bumpTokenVersion('CUSTOMER', phoneCheck.normalized);
    store.sql.clearAuthLockout(`customer:${phoneCheck.normalized}`);
    emitStructuredAuditLog({
      actorName: phoneCheck.normalized,
      actorRole: 'CUSTOMER',
      action: 'CUSTOMER_PASSWORD_RESET',
      resource: 'customer_auth',
      outcome: 'SUCCESS',
      ip: req.ip,
      summary: `Completed OTP-verified password reset for ${phoneCheck.normalized}`,
    });

    res.json({ ok: true, message: 'Password updated successfully. Please sign in with your new password.' });
  }));

  // ---------------------------------------------------------------------------
  // GET /api/v1/customer/me
  // Authenticated Customer Dashboard Overview (strictly scoped to own phone).
  // ---------------------------------------------------------------------------
  router.get('/customer/me', requireRole('CUSTOMER'), (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const authPhone = req.auth?.customerPhone;
    if (!authPhone) {
      res.status(401).json({ error: 'Customer session required' });
      return;
    }

    const db = store.snapshot();
    const customer = db.customers.find(
      (c) => c.phone === authPhone || c.customerCode === authPhone
    );
    if (!customer) {
      res.status(404).json({ error: 'Customer profile not found' });
      return;
    }
    if (customer.status === 'BLOCKED') {
      res.status(403).json({ error: 'Account restricted' });
      return;
    }

    const ownOrders = db.orders
      .filter((o) => o.phone === authPhone)
      .sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));

    let deliveredOrders = 0;
    let activeOrders = 0;
    let totalSpentBdt = 0;
    let totalSavedBdt = 0;
    let digitalDownloadsCount = 0;

    const ordersWithDetails = ownOrders.map((order) => {
      const subOrders = db.subOrders.filter((s) => s.orderId === order.id);
      const dispatches = db.courierDispatches.filter(
        (d) =>
          (d.orderId && d.orderId === order.id) ||
          (d.orderNumber && d.orderNumber === order.orderNumber)
      );
      const activeDispatch =
        dispatches.find((d) => d.status.trim().toLowerCase() !== 'cancelled') ??
        dispatches[0] ??
        null;
      const returnRequests = db.returns.filter(
        (r) => r.orderNumber === order.orderNumber && r.customerPhone === authPhone
      );
      const invoice = buildInvoiceForOrder(order, subOrders, dispatches);

      const isCancelledOrRefunded =
        order.paymentStatus === 'REFUNDED' ||
        (subOrders.length > 0 && subOrders.every((s) => s.status === 'CANCELLED' || s.status === 'REFUNDED'));
      const isDelivered =
        !isCancelledOrRefunded &&
        subOrders.length > 0 &&
        subOrders.every((s) => s.status === 'DELIVERED');

      if (!isCancelledOrRefunded) {
        totalSpentBdt += order.totalPayableBdt;
        totalSavedBdt += order.promoDiscountBdt;
      }
      if (isDelivered) deliveredOrders += 1;
      else if (!isCancelledOrRefunded) activeOrders += 1;

      const unlockedFiles = (order.digitalDeliverables || []).filter((d) => d.unlocked);
      digitalDownloadsCount += unlockedFiles.length;

      return {
        ...order,
        paidAmountBdt: resolveOrderPaidAmountBdt(order),
        subOrders,
        dispatch: activeDispatch,
        returnRequests,
        invoice,
      };
    });

    const activeOffers = db.offers
      .filter((o) => o.active)
      .slice(0, 6)
      .map((o) => ({
        id: o.id,
        code: o.code,
        titleBn: o.titleBn,
        titleEn: o.titleEn,
        descriptionBn: o.descriptionBn,
        descriptionEn: o.descriptionEn,
        minOrderBdt: o.minOrderBdt,
        endsAt: o.endsAt,
      }));

    res.json({
      customer: {
        ...customer,
        customerCode: customer.customerCode || customer.phone,
        hasPassword: true,
      },
      stats: {
        totalOrders: ownOrders.length,
        deliveredOrders,
        activeOrders,
        totalSpentBdt,
        totalSavedBdt,
        digitalDownloadsCount,
      },
      orders: ordersWithDetails,
      invoiceSettings: db.courierInvoiceSettings,
      availableOffers: activeOffers,
    });
  });

  // ---------------------------------------------------------------------------
  // GET /api/v1/customer/privacy/export & POST /api/v1/customer/privacy/erase
  // Self-service DSAR data portability and PII anonymization workflow.
  // ---------------------------------------------------------------------------
  router.get(
    '/customer/privacy/export',
    requireRole('CUSTOMER'),
    (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const authPhone = req.auth?.customerPhone!;
      const db = store.snapshot();
      const customer = db.customers.find((c) => c.phone === authPhone);
      const orders = db.orders.filter((o) => o.phone === authPhone);
      const returns = db.returns.filter((r) => r.customerPhone === authPhone);
      res.json({
        exportedAt: new Date().toISOString(),
        profile: customer ?? null,
        orders,
        returns,
      });
    }
  );

  router.post(
    '/customer/privacy/erase',
    requireRole('CUSTOMER'),
    (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const authPhone = req.auth?.customerPhone!;
      const nowIso = new Date().toISOString();
      store.mutate((draft) => {
        const customer = draft.customers.find((c) => c.phone === authPhone);
        if (customer) {
          customer.name = 'Deleted User';
          customer.email = '';
          customer.address = '[ERASED]';
          customer.bdAddress = undefined;
          customer.status = 'BLOCKED';
          customer.updatedAt = nowIso;
        }
        draft.customerCredentials = draft.customerCredentials.filter(
          (c) => c.customerPhone !== authPhone
        );
      });
      store.sql.bumpTokenVersion('CUSTOMER', authPhone);
      emitStructuredAuditLog({
        actorName: authPhone,
        actorRole: 'CUSTOMER',
        action: 'PRIVACY_ERASURE',
        resource: 'customer',
        resourceId: authPhone,
        outcome: 'SUCCESS',
        ip: req.ip,
        summary: `Customer requested PII erasure and session revocation`,
      });
      res.json({
        erased: true,
        retainedForAccounting: true,
        notice:
          'Personal profile details and login credentials have been erased and sessions revoked. Historical tax/accounting invoice records are retained in accordance with Bangladesh statutory record-keeping rules.',
      });
    }
  );

  // ---------------------------------------------------------------------------
  // PATCH /api/v1/customer/profile
  // ---------------------------------------------------------------------------
  router.patch(
    '/customer/profile',
    requireRole('CUSTOMER'),
    (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const authPhone = req.auth?.customerPhone;
      if (!authPhone) {
        res.status(401).json({ error: 'Customer session required' });
        return;
      }

      const body = (req.body || {}) as {
        name?: string;
        email?: string;
        division?: string;
        address?: string;
        bdAddress?: unknown;
      };

      try {
        const updated = store.mutate((draft) => {
          const target = draft.customers.find(
            (c) => c.phone === authPhone || c.customerCode === authPhone
          );
          if (!target) throw new Error('Customer profile not found');
          if (typeof body.name === 'string') {
            if (body.name.trim().length < 2) {
              throw new Error('Full name must be at least 2 characters.');
            }
            target.name = body.name.trim().slice(0, 80);
          }
          if (typeof body.email === 'string') {
            target.email = body.email.trim().slice(0, 120);
          }
          if (typeof body.division === 'string' && body.division.trim()) {
            target.division = body.division.trim().slice(0, 60);
          }
          if (typeof body.address === 'string') {
            target.address = body.address.trim().slice(0, 280);
          }
          const cleanBdAddr = sanitizeBdAddressSelection(body.bdAddress);
          if (cleanBdAddr) {
            target.bdAddress = cleanBdAddr;
          }
          target.updatedAt = new Date().toISOString();
          return {
            ...target,
            customerCode: target.customerCode || target.phone,
            hasPassword: true,
          };
        });
        res.json({ customer: updated });
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to update profile' });
      }
    }
  );

  // ---------------------------------------------------------------------------
  // POST /api/v1/customer/password
  // ---------------------------------------------------------------------------
  router.post(
    '/customer/password',
    requireRole('CUSTOMER'),
    async (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const authPhone = req.auth?.customerPhone;
      if (!authPhone) {
        res.status(401).json({ error: 'Customer session required' });
        return;
      }

      const body = (req.body || {}) as { currentPassword?: string; newPassword?: string };
      const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
      const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

      const pwPolicy = validatePasswordPolicy(newPassword, 'CUSTOMER');
      if (!pwPolicy.valid) {
        res.status(400).json({ error: pwPolicy.error });
        return;
      }

      const db = store.snapshot();
      const cred = db.customerCredentials.find((c) => c.customerPhone === authPhone);
      const currentValid = cred ? await verifyPasswordScryptAsync(currentPassword, cred.passwordHash) : false;
      if (!cred || !currentValid) {
        res.status(401).json({ error: 'Current password is incorrect.' });
        return;
      }

      const nextHash = await hashPasswordScryptAsync(newPassword);
      store.mutate((draft) => {
        const target = draft.customerCredentials.find((c) => c.customerPhone === authPhone);
        if (target) {
          target.passwordHash = nextHash;
          target.updatedAt = new Date().toISOString();
        }
      });

      const nextTv = store.sql.bumpTokenVersion('CUSTOMER', authPhone);
      const freshToken = signSessionToken(
        {
          role: 'CUSTOMER',
          tv: nextTv,
          customerId: req.auth?.customerId,
          customerPhone: authPhone,
          email: req.auth?.email,
        },
        getSessionTtlSeconds()
      );

      res.json({ ok: true, token: freshToken });
    }
  );

  // ---------------------------------------------------------------------------
  // POST /api/v1/customer/orders/:orderNumber/return
  // Enforces sub.status === 'DELIVERED' before return submission (MED-05).
  // ---------------------------------------------------------------------------
  router.post(
    '/customer/orders/:orderNumber/return',
    requireRole('CUSTOMER'),
    (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const authPhone = req.auth?.customerPhone;
      const orderNumber = (req.params.orderNumber || '').trim().toUpperCase();
      const body = (req.body || {}) as { subOrderId?: string; reason?: string };

      if (!authPhone) {
        res.status(401).json({ error: 'Customer session required' });
        return;
      }
      if (!body.reason || body.reason.trim().length < 5) {
        res.status(400).json({ error: 'Please explain the reason for return (at least 5 characters).' });
        return;
      }

      try {
        const created = store.mutate((draft) => {
          const order = draft.orders.find(
            (o) => o.orderNumber.toUpperCase() === orderNumber && o.phone === authPhone
          );
          if (!order) {
            throw new Error('Order not found in your account');
          }
          const sub = body.subOrderId
            ? draft.subOrders.find((s) => s.id === body.subOrderId && s.orderId === order.id)
            : draft.subOrders.find((s) => s.orderId === order.id);
          if (!sub) {
            throw new Error('Order shipment not found');
          }
          if (sub.status !== 'DELIVERED') {
            throw new Error(
              `Return requests are only permitted for delivered shipments (current status: ${sub.status})`
            );
          }
          const existingPending = draft.returns.find(
            (r) => r.orderNumber === order.orderNumber && r.subOrderId === sub.id && r.status === 'PENDING'
          );
          if (existingPending) {
            throw new Error('A return request for this order is already under review');
          }

          const nowIso = new Date().toISOString();
          const record = {
            id: `ret-${Date.now().toString(36)}`,
            orderNumber: order.orderNumber,
            subOrderId: sub.id,
            sellerId: sub.sellerId,
            customerPhone: authPhone,
            reason: body.reason!.trim().slice(0, 280),
            refundAmountBdt: Math.max(0, sub.subtotalBdt - sub.promoShareBdt),
            status: 'PENDING' as const,
            createdAt: nowIso,
            resolvedAt: null,
          };
          draft.returns.unshift(record);
          sub.status = 'RETURN_REQUESTED';
          sub.updatedAt = nowIso;
          order.timeline.push({
            status: 'RETURN_REQUESTED',
            note: `Customer requested return: ${record.reason}`,
            at: nowIso,
          });
          return record;
        });

        res.status(201).json({ returnRequest: created });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to submit return request';
        const status = message.toLowerCase().includes('not found') ? 404 : 400;
        res.status(status).json({ error: message });
      }
    }
  );

  // ---------------------------------------------------------------------------
  // GET /api/v1/customer/orders/:orderNumber/downloads/:itemId
  // ---------------------------------------------------------------------------
  router.get(
    '/customer/orders/:orderNumber/downloads/:itemId',
    requireRole('CUSTOMER'),
    (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const authPhone = req.auth?.customerPhone;
      const orderNumber = (req.params.orderNumber || '').trim().toUpperCase();
      const itemId = (req.params.itemId || '').trim();

      const db = store.snapshot();
      const order = db.orders.find(
        (o) => o.orderNumber.toUpperCase() === orderNumber && o.phone === authPhone
      );
      if (!order) {
        res.status(404).json({ error: 'Order not found in your account' });
        return;
      }
      if (order.paymentStatus === 'REFUNDED') {
        res.status(403).json({ error: 'Download revoked because this order was fully refunded' });
        return;
      }
      if (order.paymentStatus !== 'PAID' && order.paymentStatus !== 'PARTIAL_PAID') {
        res.status(403).json({ error: 'Payment must be verified before downloading digital items' });
        return;
      }

      const deliverable = (order.digitalDeliverables || []).find(
        (d) => d.itemId === itemId || d.variantId === itemId
      );
      if (!deliverable) {
        res.status(404).json({ error: 'Digital file not found for this order' });
        return;
      }
      const entitlement = store.sql.findDigitalEntitlement(
        order.id,
        deliverable.productId,
        deliverable.variantId
      );
      if (entitlement?.status === 'REVOKED' || !deliverable.unlocked) {
        res.status(403).json({ error: 'Download revoked because this digital item was refunded' });
        return;
      }
      if (entitlement && entitlement.status !== 'ACTIVE') {
        res.status(403).json({ error: 'Digital file is not unlocked for this order' });
        return;
      }

      // D04: Serve real uploaded binary asset when present in SQL digital_assets
      const binaryAsset = store.sql.getDigitalAsset(deliverable.productId, deliverable.variantId);
      if (binaryAsset && deps.storage) {
        const assetPath = deps.storage.resolveSafePath(binaryAsset.storageRelPath);
        if (fs.existsSync(assetPath)) {
          const safeFile = sanitizeDownloadFilename(binaryAsset.originalFilename);
          res.setHeader('Content-Type', binaryAsset.mimeType || 'application/octet-stream');
          res.setHeader('X-Content-Type-Options', 'nosniff');
          res.setHeader('X-Asset-SHA256', entitlement?.assetSha256 || binaryAsset.sha256);
          res.setHeader('X-Asset-Version', entitlement?.assetVersion || binaryAsset.version);
          if (entitlement) {
            res.setHeader('X-Entitlement-Id', entitlement.id);
          }
          res.setHeader('Content-Disposition', `attachment; filename="${safeFile}"`);
          fs.createReadStream(assetPath).pipe(res);
          return;
        }
      }

      if (process.env.NODE_ENV === 'production') {
        res.status(409).json({
          error:
            'Binary digital file is not yet uploaded for this product. Please contact BahariMart support.',
        });
        return;
      }

      const safeFile = sanitizeDownloadFilename(deliverable.fileName || `${deliverable.sku}.txt`);
      const content = [
        '==============================================================',
        'BahariMart Digital Delivery Certificate & Licensed Asset Pack',
        '==============================================================',
        `Order Number   : ${order.orderNumber}`,
        `Customer ID    : ${order.phone}`,
        `Buyer Name     : ${order.customerName}`,
        `Item Title     : ${deliverable.titleEn} (${deliverable.titleBn})`,
        `Edition/Format : ${deliverable.variantLabelEn} · ${deliverable.fileFormat}`,
        `SKU            : ${deliverable.sku}`,
        `Issued At      : ${order.createdAt}`,
        '--------------------------------------------------------------',
        'Licensed for personal / institutional use by the purchasing buyer.',
        '==============================================================',
      ].join('\n');

      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${safeFile}"`);
      res.send(content);
    }
  );

  // ---------------------------------------------------------------------------
  // POST /api/v1/admin/customers/:customerId/password
  // Enforces granular RBAC (commerce.write), NIST password policy, async scrypt,
  // token revocation, and audit logging (CRIT-04, HIGH-01, HIGH-08, LOW-01).
  // ---------------------------------------------------------------------------
  router.post(
    '/admin/customers/:customerId/password',
    requirePermission('commerce.write'),
    async (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const { customerId } = req.params;
      const body = (req.body || {}) as { password?: string };
      const password = typeof body.password === 'string' ? body.password : '';
      const pwPolicy = validatePasswordPolicy(password, 'CUSTOMER');
      if (!pwPolicy.valid) {
        res.status(400).json({ error: pwPolicy.error });
        return;
      }

      try {
        const hash = await hashPasswordScryptAsync(password);
        const result = store.mutate((draft) => {
          const customer = draft.customers.find(
            (c) => c.id === customerId || c.phone === customerId || c.customerCode === customerId
          );
          if (!customer) throw new Error('Customer not found');
          const phone = customer.phone;
          const nowIso = new Date().toISOString();
          const existing = draft.customerCredentials.find((c) => c.customerPhone === phone);
          if (existing) {
            existing.passwordHash = hash;
            existing.updatedAt = nowIso;
          } else {
            draft.customerCredentials.push({
              customerPhone: phone,
              passwordHash: hash,
              updatedAt: nowIso,
            });
          }
          customer.customerCode = phone;
          customer.updatedAt = nowIso;
          return { customerId: customer.id, customerCode: phone };
        });

        store.sql.bumpTokenVersion('CUSTOMER', result.customerCode);
        deps.recordActivity?.(
          req,
          'UPDATE',
          'customer_password',
          `Reset password & revoked sessions for customer ${result.customerId}`,
          result.customerId
        );
        res.json({ ok: true, ...result });
      } catch (err) {
        res.status(404).json({ error: err instanceof Error ? err.message : 'Customer not found' });
      }
    }
  );
}
