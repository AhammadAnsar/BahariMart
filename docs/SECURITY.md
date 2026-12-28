# BahariMart Security Architecture & Threat Controls

## 1. Authentication, OTP & Session Security
- **Password Hashing**: Async Node.js `crypto.scrypt` with unique per-record cryptographic salts and timing-safe comparison (`server/auth/security.ts`). Strong password policy enforced for Customer, Seller, Staff, and Admin accounts.
- **Customer Registration & Claim OTP (`C01`, `C02`)**:
  - `REQUIRE_REGISTRATION_OTP=true` (default in `NODE_ENV=production`) requires a verified 6-digit OTP for **all** customer registrations as well as guest-phone account claims and password resets.
  - All OTPs generated via `/api/v1/auth/customer-otp/request` are stored as server-peppered HMAC-SHA256 digests (`hashOtpChallengeCode(phone, purpose, otpCode)`) with 5-minute TTL and 5-attempt lockout.
  - Honest SMS delivery: if `SMS_OTP_WEBHOOK_URL` fails or is unconfigured in production, the server returns HTTP `503` (`SMS_DISPATCH_FAILED` / `SMS_PROVIDER_UNCONFIGURED`) instead of silently faking delivery.
- **Mandatory Admin & Finance MFA (`C05`)**:
  - TOTP MFA (`RFC 6238`) with encrypted secrets and hashed single-use recovery codes.
  - When `ENFORCE_ADMIN_MFA=true`, `requireSuperAdmin()` and sensitive `requirePermission` mutations (`finance.manage`, `access.manage`, `system.manage`, `integrations.manage`, `marketplace.manage`) reject non-MFA sessions with HTTP `403` (`code: "MFA_REQUIRED"`).
- **Durable Revocable Sessions**:
  - HMAC-SHA256 Bearer tokens carry `jti`, `tv` (token version), and `mfaVerified`.
  - Admin/staff logins persist a row in `user_sessions`; `/api/v1/auth/logout` revokes both `revoked_tokens` and `user_sessions`; password reset or suspension bumps `token_version` to invalidate all active tokens immediately.

## 2. Authorization & Capability Isolation
- **Fail-Closed Granular RBAC (`C04`)**: Every admin endpoint enforces explicit permission keys (`dashboard.view`, `commerce.read`, `commerce.write`, `marketplace.manage`, `finance.manage`, `logistics.manage`, `content.manage`, `marketing.manage`, `seo.manage`, `access.manage`, `system.manage`, `integrations.manage`). Backup export/restore and custom code are Super Admin only.
- **Scoped Capability Tokens (`C03`)**:
  - `ORDER_TRACK` tokens grant read-only tracking access and are **rejected (`HTTP 404`)** on digital download routes.
  - `DIGITAL_DOWNLOAD` tokens authorize downloads ONLY for matching `orderNumber` + active `digital_entitlements`.
  - `RETURN_REQUEST` scope is separated in `server/security/crypto.ts`.
- **Seller KYC & Maker-Checker Settlements (`C06`, `B04`)**:
  - Sellers submit trade license, NID, and bank/MFS payout details via `POST /api/v1/seller/kyc`. Full NID & payout credentials are encrypted at rest with AES-256-GCM; API responses expose only `nidLast4`, `bankAccountLast4`, and masked MFS numbers.
  - Modifying payout details automatically resets `payoutVerified = false` until re-verified by admin.
  - `ENFORCE_SELLER_KYC=true` blocks settlement requests, approvals, and disbursements (`403 SELLER_KYC_REQUIRED`) until both KYC and payout account are verified.
  - `ENFORCE_SETTLEMENT_MAKER_CHECKER=true` requires step-1 approval (`POST /admin/settlements/:id/approve`) and forbids the approving operator from disbursing (`PATCH /admin/settlements/:id` -> `403 MAKER_CHECKER_VIOLATION`).

## 3. Payment, Webhook & Fraud Hardening
- **Authenticated Payment Failure/Cancel Callbacks (`B09`)**: Per-intent `cb_token` hashed in `payment_intents.callback_token_hash`; forged/unauthenticated fail/cancel callbacks are rejected with HTTP `403`.
- **Fraud Policy & Incomplete Checkout Protection (`C12`)**:
  - Server-side risk evaluation blocks high-risk COD orders, enforces `CHECKOUT_RISK` OTP when flagged, and caps 24-hour pending COD velocity.
  - Incomplete checkout saves require matching `checkoutSessionToken` (preventing cross-buyer overwrite), enforce 7-day TTL, and cap active records.
- **Turnstile Fail-Closed (`C07`)**: `REQUIRE_TURNSTILE=true` rejects requests if `TURNSTILE_SECRET_KEY` is missing or verification fails.

## 4. Network, Storage & Cryptographic Controls
- **Connection-Time SSRF Defense (`C08`)**: `safeOutboundFetch` (`server/security/ssrf.ts`) enforces HTTPS-only, resolves DNS via custom `node:http`/`node:https` `lookup` pinned to validated public IPs (blocking loopback, RFC1918, link-local, cloud metadata `169.254.169.254`, IPv6 ULA/mapped), blocks redirects, enforces timeouts, and aborts streamed responses exceeding `maxResponseBytes`.
- **Secrets at Rest (`C09`)**: `DATA_ENCRYPTION_KEY` (AES-256-GCM) protects courier API keys, webhook secrets, MFA secrets, and Seller KYC payout blobs. Production startup fails fast if `SESSION_SECRET` or `DATA_ENCRYPTION_KEY` is missing or <32 chars.
- **Upload & Path Confinement (`C10`)**: Strict image magic-byte validation, SVG XSS rejection, private digital assets stored at mode `0600` outside public webroot, and `storage.resolveSafePath` traversal protection.
- **Dependency & CI Security (`C14`)**: `npm audit --audit-level=high` reports **0 vulnerabilities**; `.github/workflows/security.yml` pins GitHub Actions by SHA, scans for secrets/forbidden dumps, generates CycloneDX SBOM, enforces bundle budget, and runs automated DR & PG preflight checks.
