# BahariMart — Enterprise Security Audit Report

**Audit Date:** December 21, 2026  
**Target Application:** BahariMart Multi-Vendor Headless Commerce Platform (React 19 + Vite 8 + Express 4 + TypeScript)  
**Assessment Methodology:** Static source code inspection, architecture & trust-boundary review, configuration/deployment review, safe read-only dependency scanning (`bun audit`), and empirical repository data-exposure inspection.  
**Modification Policy:** Strictly read-only audit. Zero modifications were made to application source code, database files, UI, or configurations.  
**Applicable Standards & Frameworks:**
- OWASP Top 10 (2021) & OWASP ASVS (v4.0.3 / v5.0 alignment)
- OWASP API Security Top 10 (2023)
- PCI DSS v4.0.1 (e-commerce payment scoping & SAQ-A applicability)
- NIST SP 800-63B (Digital Identity) & NIST Cybersecurity Framework (CSF 2.0)
- CIS Critical Security Controls v8
- ISO/IEC 27001:2022 (Annex A Technical & Organizational Controls)

---

## 1. Executive Summary & Production Readiness Verdict

### Final Production Readiness Verdict: **`NO-GO`**

BahariMart demonstrates several positive engineering practices—including server-side price/cart calculation, scrypt password hashing with per-user salts, timing-safe comparison helpers, in-memory frontend Bearer token storage (avoiding `localStorage` token persistence), zero raw HTML injection sinks (`dangerouslySetInnerHTML`/`innerHTML`) across React components, path-confinement checks on local disk storage, and `0` known CVEs across 264 resolved packages in `bun.lock`.

However, **the application is NOT safe for production deployment in its current state.** The audit identified **5 Critical**, **11 High**, **12 Medium**, and **5 Low/Informational** verified security defects—including complete online payment bypass (unconditional auto-approval of bKash/Nagad/SSLCommerz orders), unauthenticated customer account takeover via passwordless phone claim, unauthenticated bulk customer PII harvesting, systemic Admin RBAC bypass across core administrative endpoints, stored XSS via unrestricted same-origin SVG uploads, plaintext leaks of password hashes in admin backup exports, publicly exposed WordPress XML exports containing user emails and IP addresses, and severe single-process JSON database durability/DoS flaws.

### Severity Breakdown (Verified Findings Only)

| Severity | Count | Key Risk Themes |
| :--- | :---: | :--- |
| **CRITICAL** | **5** | Complete online payment bypass; unauthenticated customer account takeover; unauthenticated PII harvesting; systemic Admin RBAC bypass; same-origin Stored XSS via SVG upload |
| **HIGH** | **11** | First-run unauthenticated admin takeover; seller payout fraud & order state-machine bypass; customer credential hash leak/overwrite in backup export/restore; public WordPress XML PII/IP exposure; unignored live DB file in workspace & Docker image; webhook signing key fallback & SSRF gaps; missing authentication rate limiting & synchronous `scryptSync` event-loop DoS; seller PII disclosure on public catalog; stateless non-revocable tokens & suspended-account access; guest-checkout profile overwrite; JSON store corruption/silent data wipe & synchronous write-amplification DoS |
| **MEDIUM** | **12** | Duplicate cart item stock-check bypass; payment method/zone/limit enforcement bypass; plaintext courier API keys at rest; incomplete `sanitizeCustomCss` exfiltration risk; unauthenticated return abuse & order-tracking oracle; missing security headers (CSP/HSTS/Permissions-Policy) & `X-Powered-By`; oversized 10MB global JSON body limit; unauthenticated `/health` & `/docs` disclosure; non-functional/cosmetic `systemSettings.security` toggles & mass assignment; Host header cache poisoning on XML/SEO feeds; unverified AI prompt/cost controls; container/Dockerfile & broken MySQL backup/migration gap |
| **LOW / INFO** | **5** | Audit log argument bug, missing audit trails & 250-entry cap; orphaned media files on delete; newsletter email enumeration; duplicate webhook dispatch & non-atomic job locks; Courier webhook replay/inventory desync & absent PWA controls |

### Mandatory GO-Gate Exit Criteria
Before reconsidering a `GO` decision, **all P0 Release Blockers** in Section 8 must be remediated and re-verified, including:
1. Real payment gateway verification (server-to-server callback/IPN validation + cryptographic signature verification) before marking any online order paid or unlocking digital goods.
2. Removal or strict authentication/OTP gating of passwordless phone-claim registration and unauthenticated customer PII lookup.
3. Enforcement of granular `requirePermission(...)` (fail-closed) across 100% of admin routes, plus active-account status checks and token revocation.
4. Blocking/stripping SVG uploads or serving user media strictly from an isolated origin / with `Content-Disposition: attachment` + `Content-Security-Policy: sandbox` and magic-byte validation.
5. Removal of `public/assets/aistudio/*.xml` (and non-storefront artifacts) from public web roots, redaction of `customerCredentials` from backups, and migration off flat synchronous JSON storage to a transactional relational database (MySQL/MariaDB or PostgreSQL).

---

## 2. Status Legend & Category-Wise Verified Security Coverage

### Verification Status Definitions
- **`PASS`**: Control is implemented in code, verified effective against relevant threat scenarios, and meets baseline standards.
- **`PARTIAL`**: Control exists in some paths or partially mitigates risk, but has verified bypasses, gaps, or incomplete coverage.
- **`FAIL`**: Control is missing, broken, cosmetic-only, or directly exploitable based on verified code/artifact evidence.
- **`UNVERIFIED`**: Control lives outside the repository (hosting provider, cloud IAM, TLS edge, DNS, WAF, operational drills) and requires external verification.
- **`N/A`**: Not applicable to the current architecture (e.g., Service Worker/PWA cache security when no PWA exists).

### Category-Wise Verified Security Coverage Matrix

| # | Security Domain | Status | Verified Coverage & Key Evidence |
| :---: | :--- | :---: | :--- |
| 1 | **Authentication & Identity** | **FAIL** | Scrypt hashing (`server/auth/security.ts:11-26`) is sound, but unauthenticated phone-claim takeover (`customerRoutes.ts:110-223`), first-run admin takeover (`api.ts:1025-1067`), 6-char min passwords, zero MFA, zero brute-force/lockout, and non-revocable 12h tokens fail NIST 800-63B & ASVS §2/§3. |
| 2 | **Authorization, RBAC & Admin Panel** | **FAIL** | Granular `requirePermission` exists in newer routes (`financeAndLogisticsRoutes.ts`, `systemAndAccessRoutes.ts`), but ~70% of admin routes (`api.ts`, `adminCrud.ts`, `productCatalogCrud.ts`, `courierRoutes.ts`, `courierDashboardRoutes.ts`) check only `requireRole('ADMIN')`. Fail-open `claims.permissions ?? ['*']` (`security.ts:128`) and staff self-elevation to `role-super-admin` (`systemAndAccessRoutes.ts:68,104`). |
| 3 | **Vendor / Multi-Tenant Isolation** | **PARTIAL** | Seller mutations verify `sub.sellerId === req.auth.sellerId` (`api.ts:1320, 1468`), preventing cross-vendor edits. However, self-registered vendors auto-activate (`ACTIVE`), suspended sellers retain API access for up to 12h (status never re-checked), and sellers can jump order statuses directly to `DELIVERED` and claim payouts on unpaid `PENDING` COD orders. |
| 4 | **Payment Security & PCI DSS** | **FAIL** | `BdPaymentGatewayProvider.initiatePayment` (`defaults.ts:159-183`) unconditionally returns `PAID_SANDBOX` for `BKASH`, `NAGAD`, and `SSLCOMMERZ` without contacting any gateway or verifying payment. No cardholder data (PAN/CVV) is collected (good for PCI scope reduction), but fake payment approval breaks financial integrity completely. |
| 5 | **Checkout & Business Logic** | **FAIL** | Server recomputes pricing from catalog (`commerce.ts:520-863`), which is good. However, duplicate `(productId, variantId)` lines bypass stock checks (`commerce.ts:539-562`), `POST /orders` ignores `quote.allowedPaymentMethods` & gateway min/max limits, guest checkout overwrites existing customer profiles (`api.ts:622-653`), and unauthenticated returns accept invalid order states. |
| 6 | **API Security (OWASP API Top 10)** | **FAIL** | Fails API1 (BOLA/unauthenticated account takeover), API2 (broken auth), API3 (excessive data exposure on `/catalog/products/:slug` & `/checkout/customer-lookup`), API4 (unrestricted resource consumption / no rate limiting), API5 (BFLA across admin routes), API6 (unrestricted sensitive business flows), API7 (SSRF bypass gaps), API8 (missing headers, global 10MB body limit), API10 (unsafe third-party consumption). |
| 7 | **Frontend & Client-Side Security** | **PARTIAL** | Strong React hygiene: zero `dangerouslySetInnerHTML`/`innerHTML`/`eval`, auth tokens kept strictly in JS memory (`src/lib/api.ts:116-146`), safe `rel="noopener noreferrer"` on external links, strict YouTube nocookie embed validation (`productLanding.ts:41-73`). Gaps: missing CSP/HSTS, `sanitizeCustomCss` allows `@import`/`url()` data exfiltration, inline `<script>` in `index.html:6-41`. |
| 8 | **File Uploads & Media Handling** | **FAIL** | Courier invoice logo upload rejects SVG (`courierRoutes.ts:1007`, verified by test) and storage enforces `resolveSafePath` (`defaults.ts:150-156`). However, `POST /admin/media` (`studioAndContentRoutes.ts:143-181`) allows raw SVG uploads, performs zero magic-byte verification, serves SVGs inline on the same origin (`res.sendFile`), and never deletes files from disk on `DELETE`. |
| 9 | **Database & Persistence Integrity** | **FAIL** | Runtime uses a single flat JSON file (`0/baharimart-db.json`) despite `prisma/schema.prisma` existing in repo. In-place mutation without rollback (`store.ts:2404-2408`), silent wipe-and-reseed on JSON parse error (`store.ts:2381-2387`), no file locking, fixed `.tmp` path, synchronous disk rewrites on every public telemetry/redirect hit. |
| 10 | **Secrets & Cryptography** | **FAIL** | `scrypt` password hashing and `timingSafeEqual` are solid (`security.ts`). However, `SESSION_SECRET` silently falls back to ephemeral random bytes in production (`security.ts:4-8`), courier API/secret keys are stored plaintext in JSON (`courierRoutes.ts:365-371`), outbound webhooks fall back to signing with `wh.secretPreview` (`webhooks.ts:65`), and `customerCredentials` hashes leak in backup exports. |
| 11 | **Data Privacy & PII Protection** | **FAIL** | Unauthenticated `/checkout/customer-lookup` leaks customer names, emails, and full addresses by phone; `public/assets/aistudio/baharimart.WordPress.2026-12-06_577d6a8d.xml` exposes 74 emails and 56 commenter IPs publicly; `/catalog/products/:slug` leaks vendor contact PII & commission rate; no data-retention, consent, or erasure workflow. |
| 12 | **Fraud Prevention** | **FAIL** | No velocity checks on COD orders, no phone/OTP verification, no duplicate-order/address risk scoring, no seller payout escrow/delivery-confirmation hold, and unrestricted self-registration of sellers and reviews. |
| 13 | **Bot Protection & DDoS Resilience** | **FAIL** | Zero CAPTCHA/Turnstile, zero WAF integration in code, zero global or auth rate limiting (only an unbounded in-memory IP Map on one endpoint), synchronous `scryptSync` + synchronous full-DB JSON writes on `POST /public/telemetry` and `GET` redirects create trivial CPU and disk I/O amplification DoS vectors. |
| 14 | **Dependencies & Supply Chain** | **PARTIAL** | `bun audit` verified **0 known vulnerabilities across 264 packages**. However, `package-lock.json` is absent while `Dockerfile` & deployment docs run `npm ci`, `scripts/migrate.sh` invokes unpinned `npx prisma` dynamically, no CI security gates/SBOM exist, and dependencies use caret (`^`) ranges. |
| 15 | **Logging, Monitoring & Audit Trail** | **FAIL** | `recordActivity` has a 4-argument call bug (`api.ts:1991`), caps logs at 250 in-memory/JSON records (`api.ts:111`), omits critical destructive admin actions (`DELETE /orders`, `DELETE /customers`, `PATCH /settlements`), logs no failed login attempts, and lacks structured SIEM/centralized logging or alerting. |
| 16 | **Backups & Disaster Recovery** | **FAIL** | `scripts/backup-db.sh:8-12` only prints an `echo` message instead of running `mysqldump`; JSON backups are unencrypted plaintext containing hashes/secrets with no retention, integrity verification, or offsite replication; API backup export leaks `customerCredentials` and restore accepts untrusted `customerCredentials` and unvalidated arbitrary fields. |
| 17 | **Container, Deployment & Infrastructure** | **FAIL** | `Dockerfile` runs as `root`, lacks `.dockerignore` (baking `0/baharimart-db.json` and `public/assets/aistudio/*.xml` into the image), calls `npm ci` without `package-lock.json`, ships `devDependencies` and `src/`, runs `tsx` in prod, and omits `HEALTHCHECK`. `.gitignore` omits `0/`. |
| 18 | **Mobile & PWA Security** | **N/A / PARTIAL** | Verified no Web App Manifest (`manifest.json`/`manifest.webmanifest`) and no Service Worker exist — PWA cache/offline controls are `N/A`. Responsive mobile web inherits API/auth findings plus missing HSTS/CSP headers. |
| 19 | **AI / LLM Integration Security** | **PARTIAL** | `GEMINI_API_KEY` is kept strictly server-side (`marketingAndSeoRoutes.ts:415`, `PASS`). Gaps: unbounded `customTopic` prompt interpolation (prompt injection & token-cost abuse), no per-user rate limit on billable Gemini calls, raw SDK error exposure (`err.message`), and unverified model alias (`gemini-4-hydrogen`). |
| 20 | **Cloud / Hosting / Edge Controls** | **UNVERIFIED** | TLS 1.2+/1.3 cipher configuration, HSTS at reverse proxy, Cloudflare/WAF rules, Hostinger hPanel IAM/SSH/SFTP isolation, OS patching, network firewalling, and backup restore drills cannot be verified from source code (see Section 7). |

---

## 3. Detailed Vulnerability Findings Register

> **Note:** All findings below are strictly evidence-based from verified source files and read-only inspections. Technical evidence is descriptive and defensive only.

---

### CRITICAL SEVERITY FINDINGS

#### [CRIT-01] Complete Online Payment Bypass — Unconditional Auto-Approval Without Gateway Verification
- **Status:** `FAIL`
- **CWE / Standards:** CWE-840 (Business Logic Errors), CWE-345 (Insufficient Verification of Data Authenticity) | OWASP A04:2021, ASVS 11.1.4, API6:2023, PCI DSS v4.0.1 Req. 6.2
- **Affected Files & Lines:**
  - `server/providers/defaults.ts:159-183` (`BdPaymentGatewayProvider.initiatePayment`)
  - `server/routes/api.ts:569-600, 679-696, 712-735` (`POST /api/v1/orders`)
- **Technical Evidence:**
  - `BdPaymentGatewayProvider.initiatePayment()` never makes any HTTP call to bKash, Nagad, or SSLCommerz. For any non-COD payment method (`BKASH`, `NAGAD`, `SSLCOMMERZ`), it generates a random 6-character alphanumeric string via `Math.random()` and unconditionally returns `status: 'PAID_SANDBOX'`. Toggling `sandboxMode: false` in Finance settings only changes the string `"sandbox gateway"` to `"live merchant gateway"` (line 176).
  - In `POST /api/v1/orders`, when `paymentInit.status === 'PAID_SANDBOX'`, the server immediately sets `paidAmountBdt = quote.totalPayableBdt` (line 694), records a `CLEARED` financial transaction (lines 714-725), marks digital sub-orders `DELIVERED` (line 600), unlocks all `digitalDeliverables` (`unlocked: true`, line 696), and issues `ACTIVE` digital license keys (lines 736-749).
  - No payment intent pending state, server-side gateway IPN/webhook listener, or transaction query verification API exists.
- **Impact:** Any unauthenticated user can purchase unlimited physical goods, books, and instant digital downloads/license keys for ৳0 simply by selecting `BKASH`, `NAGAD`, or `SSLCOMMERZ` at checkout.
- **Recommended Solution (Zero-Cost / Open-Source):**
  - Implement a two-phase payment state machine: create orders in `PAYMENT_PENDING` (with `paidAmountBdt = 0`, `unlocked = false`, license keys unissued), redirect to the real merchant checkout URL (SSLCommerz / bKash Tokenized Checkout / Nagad Checkout), and transition to `PAID` **only** after receiving and verifying a server-to-server validation response (SSLCommerz Order Validation API + MD5/HMAC hash check; bKash Execute + Query Payment API; Nagad Payment Verification API) matching both exact `amountBdt` and `currency === 'BDT'`.
  - Until real gateway verification is implemented, fail-closed and disable non-COD payment methods in production (`NODE_ENV === 'production'`).

---

#### [CRIT-02] Unauthenticated Customer Account Takeover via Passwordless Phone Claim
- **Status:** `FAIL`
- **CWE / Standards:** CWE-287 (Improper Authentication), CWE-640 (Weak Password Recovery / Claim Mechanism) | OWASP A07:2021, API2:2023, ASVS 2.1/2.5, NIST SP 800-63B §5.1.1
- **Affected Files & Lines:**
  - `server/routes/customerRoutes.ts:110-223` (`POST /api/v1/auth/customer-register`)
- **Technical Evidence:**
  - When a shopper places a guest order (`POST /api/v1/orders`), a `CustomerRecord` is created with `phone` and no password (`customerCredentials` has no entry for that `customerId`).
  - `POST /api/v1/auth/customer-register` accepts `{ phone, password }` from any unauthenticated caller, looks up an existing `CustomerRecord` by `phone` (line 169), checks only whether a password is already set (`existingCred`, lines 173-180), and if none exists, sets the attacker's chosen password (lines 185-190) and immediately issues a signed `CUSTOMER` Bearer token (lines 207-213) — with zero SMS OTP, email confirmation, or prior-order verification.
  - That token grants immediate access to `GET /api/v1/customer/me` (`customerRoutes.ts:300-377`), exposing the victim's full order history, shipping addresses, invoices, and unlocked digital downloads, and allows submitting return requests or modifying the profile.
- **Impact:** Complete account takeover and full order/PII/digital-asset compromise of every guest checkout customer whose 11-digit Bangladeshi mobile number is known or enumerated.
- **Recommended Solution (Zero-Cost / Open-Source):**
  - Require verified out-of-band ownership before claiming an existing phone record: send a short-lived (5-minute, 6-digit cryptographically random via `crypto.randomInt`) OTP via SMS gateway (or verified email magic link/OTP via SMTP/Nodemailer), store only its SHA-256 hash with max 3–5 verification attempts and per-phone/per-IP rate limits.
  - Never expose whether a phone number already has a guest record during registration (prevent account enumeration).

---

#### [CRIT-03] Unauthenticated Bulk Customer PII Harvesting Endpoint
- **Status:** `FAIL`
- **CWE / Standards:** CWE-306 (Missing Authentication for Critical Function), CWE-359 (Exposure of Private Personal Information) | OWASP A01:2021, API1:2023, API3:2023, ISO 27001 A.8.11, CIS Control 3.11
- **Affected Files & Lines:**
  - `server/routes/customerRoutes.ts:18-103` (`GET /api/v1/checkout/customer-lookup`)
  - `server/routes/customerAutofillHelper.ts:170-190` (`buildCheckoutCustomerAutofillProfile`)
- **Technical Evidence:**
  - `GET /api/v1/checkout/customer-lookup?phone=01XXXXXXXXX` requires no authentication and queries the entire `customers` and `orders` store by phone number.
  - For any matching Bangladeshi mobile number (even from a single historical guest order), it returns `{ found: true, profile: { firstName, lastName, fullName, email, division, address, bdAddress } }` — exposing full residential street addresses, emails, and full names of customers to anonymous internet callers.
  - Its only throttle is an in-memory per-IP `Map` (`LOOKUP_RATE_MAX = 20` per 60s, lines 19-20) that never evicts expired keys (unbounded memory leak DoS) and is trivially bypassed across distributed IPs or forged `X-Forwarded-For` headers when deployed without a single strict reverse proxy.
- **Impact:** Mass harvesting of the entire BahariMart customer directory (names, emails, full home addresses) by querying sequential Bangladeshi mobile prefixes (`017`, `018`, `019`, `016`, `015`, `013`, `014`), creating severe privacy/regulatory liability and targeted social engineering/phishing risks.
- **Recommended Solution (Zero-Cost / Open-Source):**
  - Remove unauthenticated PII autofill entirely. Restrict saved-address autofill exclusively to authenticated `CUSTOMER` sessions (`GET /api/v1/customer/me` with `requireRole('CUSTOMER')`).
  - If guest convenience is desired, cache only the user's own previous checkout form strictly in their own browser after explicit opt-in—never query server-side PII of other shoppers by phone number.

---

#### [CRIT-04] Systemic Admin RBAC Bypass & Fail-Open Permission Default
- **Status:** `FAIL`
- **CWE / Standards:** CWE-863 (Incorrect Authorization), CWE-636 (Not Failing Securely) | OWASP A01:2021, API5:2023 (Broken Function Level Authorization), ASVS 4.1.3 / 4.2.1, ISO 27001 A.5.15
- **Affected Files & Lines:**
  - `server/auth/security.ts:91-136` (`requireRole`, `requirePermission`)
  - `server/routes/api.ts:1065, 1078-1107, 1814-2253`
  - `server/routes/adminCrud.ts:125-1298` (all 21 endpoints)
  - `server/routes/productCatalogCrud.ts:91-774` (all admin catalog/review/wishlist endpoints)
  - `server/routes/courierRoutes.ts:289-1106` (all courier management & credential routes)
  - `server/routes/courierDashboardRoutes.ts:67-1188` (all parcel/return/payment/pickup routes)
  - `server/routes/systemAndAccessRoutes.ts:47-112` (`POST/PATCH /admin/staff`)
- **Technical Evidence:**
  - `POST /api/v1/auth/admin-login` (lines 1078-1107) authenticates lower-privileged staff (e.g., Content Editor or Support Staff with restricted permissions like `['dashboard.view']`) and issues a token with `role: 'ADMIN'` plus `permissions: role.permissions`.
  - However, **all** routes in `api.ts` (admin section), `adminCrud.ts`, `productCatalogCrud.ts`, `courierRoutes.ts`, and `courierDashboardRoutes.ts` enforce only `requireRole('ADMIN')`—never `requirePermission(...)`. Consequently, a read-only or content-only staff member can call `GET /api/v1/admin/overview` (dumping all orders, customers, sellers, transactions, webhooks), `POST /admin/sellers/:id/password` and `POST /admin/customers/:id/password` (hijacking any vendor or customer account), `PATCH /admin/settlements/:id` (marking payouts paid), `DELETE /admin/orders/:id`, `DELETE /admin/customers/:id`, and `PATCH /admin/couriers/:id` (altering courier credentials).
  - Additionally, `requirePermission` (`server/auth/security.ts:128`) uses a **fail-open** fallback: `const perms = claims.permissions ?? ['*'];`. Any `ADMIN` token missing the `permissions` property (including tokens from `POST /admin/claim` at `api.ts:1065`) silently receives wildcard super-admin privileges.
  - In `systemAndAccessRoutes.ts:68,104`, any staff user with `access.manage` can assign themselves or a newly created account `roleId: 'role-super-admin'` (escalating to `['*']`), bypassing the lock on `PATCH /admin/roles/role-super-admin`.
- **Impact:** Complete horizontal and vertical privilege escalation across the entire admin backoffice; least-privilege RBAC is effectively unenforced for most administrative operations.
- **Recommended Solution (Zero-Cost / Open-Source):**
  - Replace every `requireRole('ADMIN')` on admin routes with explicit `requirePermission('<domain>.<action>')` middleware, including scoped read permissions (split `GET /admin/overview` into domain-scoped endpoints so non-finance/non-access staff never receive customer/transaction/webhook/staff tables).
  - Change `security.ts:128` to **fail-closed**: `const perms = Array.isArray(claims.permissions) ? claims.permissions : [];` and explicitly assign `permissions: ['*']` only to verified Super Admin logins.
  - Prevent non-Super-Admin users from assigning or modifying `role-super-admin` or granting permissions they do not themselves hold.

---

#### [CRIT-05] Same-Origin Stored Cross-Site Scripting (XSS) via Unrestricted SVG Upload
- **Status:** `FAIL`
- **CWE / Standards:** CWE-434 (Unrestricted Upload of File with Dangerous Type), CWE-79 (Stored XSS) | OWASP A03:2021, A04:2021, ASVS 12.1.1 / 12.2.1 / 12.5.1
- **Affected Files & Lines:**
  - `server/routes/studioAndContentRoutes.ts:129-181` (`GET /api/v1/media/library/:filename`, `POST /api/v1/admin/media`)
- **Technical Evidence:**
  - `POST /api/v1/admin/media` explicitly permits SVG uploads (`mimeType.includes('svg') ? 'svg' : 'png'`, lines 173-174) and writes the raw base64-decoded buffer directly to disk (line 180) without any XML/SVG sanitization or magic-byte file signature validation. (By contrast, `courierRoutes.ts:1007` explicitly rejects SVG for invoice logos.)
  - `GET /api/v1/media/library/:filename` serves uploaded files via `res.sendFile(target)` (line 140) from the **same web origin** (`https://baharimart.com/api/v1/media/library/<file>.svg`) with `Content-Type: image/svg+xml`, no `Content-Security-Policy: sandbox`, and no `Content-Disposition: attachment`.
  - Because `POST /admin/media` trusts the client-declared `data:mime;base64,` header without checking magic bytes, arbitrary non-image payloads can also be stored as `.png`/`.jpg`/`.webp`.
- **Impact:** Any user with `content.manage` (or any staff member due to CRIT-04) can upload an SVG containing embedded scripts that execute in the BahariMart origin whenever an Admin, Seller, or Customer opens the media URL—enabling full session hijacking, unauthorized admin API calls, and storefront defacement.
- **Recommended Solution (Zero-Cost / Open-Source):**
  - Disallow `image/svg+xml` uploads entirely; restrict media uploads strictly to raster formats (`image/png`, `image/jpeg`, `image/webp`) verified by binary magic bytes (`file-type` npm package or direct byte-header checks) and re-encoded via `sharp` (strips embedded metadata/polyglots).
  - On `GET /api/v1/media/library/:filename`, always send `Content-Security-Policy: default-src 'none'; sandbox`, `X-Content-Type-Options: nosniff`, and ideally serve user-uploaded media from a separate cookie-less static domain/object bucket (e.g., Cloudflare R2 free tier or isolated subdomain).

---

### HIGH SEVERITY FINDINGS

#### [HIGH-01] Unauthenticated First-Run Admin Takeover & Weak Passcode Policy
- **Status:** `FAIL`
- **CWE / Standards:** CWE-288 (Authentication Bypass Using an Alternate Path), CWE-521 (Weak Password Requirements) | OWASP A07:2021, ASVS 2.1.1, NIST SP 800-63B §5.1.1.2
- **Affected Files & Lines:**
  - `server/routes/api.ts:1025-1067` (`GET /api/v1/auth/admin-status`, `POST /api/v1/auth/admin-claim`)
  - `server/routes/systemAndAccessRoutes.ts:56`, `server/routes/api.ts:1174, 1859, 2002`, `server/routes/customerRoutes.ts:132`
- **Technical Evidence:**
  - `GET /api/v1/auth/admin-status` publicly discloses `{ configured, envOverride }`. Observed live store `0/baharimart-db.json` currently has `adminPasswordHash: null` (`DB_HAS_ADMIN_HASH: false`).
  - Whenever `ADMIN_PASSCODE` is unset and `adminPasswordHash` is null (e.g., fresh deploy or DB reset), **any unauthenticated internet visitor** can call `POST /api/v1/auth/admin-claim` first and permanently claim Super Admin control.
  - Passcode/password minimums across Admin (`api.ts:1047`), Staff (`systemAndAccessRoutes.ts:56`), Seller (`api.ts:1174,1859`), and Customer (`customerRoutes.ts:132, api.ts:2002`) are only **6 characters**, violating NIST SP 800-63B (minimum 8, recommended 12+ for admins) and OWASP ASVS 2.1.1, with zero breached-password checks or maximum length protection against DoS.
- **Impact:** Immediate full platform takeover on misconfigured deployments or DB resets; increased susceptibility to password guessing.
- **Recommended Solution (Zero-Cost / Open-Source):**
  - Remove public `/auth/admin-claim` in production (`NODE_ENV === 'production'`); require initial Super Admin provisioning via CLI script or mandatory `ADMIN_PASSCODE` / pre-hashed env var at startup (fail fast if missing).
  - Enforce minimum 12 characters for Admin/Staff accounts and minimum 8 characters (up to 128) for Seller/Customer accounts; check against a lightweight local top-10k breached-password list.

---

#### [HIGH-02] Seller Payout Fraud, Auto-Activation & Order State-Machine Bypass
- **Status:** `FAIL`
- **CWE / Standards:** CWE-840 (Business Logic Errors), CWE-841 (Improper Enforcement of Behavioral Workflow) | OWASP A04:2021, API6:2023, ASVS 11.1.1
- **Affected Files & Lines:**
  - `server/routes/api.ts:1160-1235` (`POST /api/v1/auth/seller-register`)
  - `server/routes/api.ts:1306-1364` (`PATCH /api/v1/seller/orders/:subOrderId/status`)
  - `server/routes/api.ts:1759-1809` (`POST /api/v1/seller/settlements/request`)
- **Technical Evidence:**
  - `POST /api/v1/auth/seller-register` unconditionally creates new sellers as `status: 'ACTIVE'` (line 1212) with zero admin vetting, KYC, email/phone verification, or rate limiting.
  - `POST /api/v1/seller/settlements/request` (lines 1775-1790) calculates `earned` payout balance by summing `netSellerPayoutBdt` across all sub-orders where `s.status !== 'REFUNDED' && s.status !== 'CANCELLED'` — **including `PENDING`, `CONFIRMED`, `PACKED`, `SHIPPED`, and unpaid COD orders that have never been delivered or collected!**
  - `PATCH /api/v1/seller/orders/:subOrderId/status` (lines 1314-1330) validates only that `status` is in `['PENDING','CONFIRMED','PACKED','SHIPPED','DELIVERED','CANCELLED']` with no state-transition graph — a seller can jump directly from `PENDING` (or even `REFUNDED`/`CANCELLED`!) to `DELIVERED`.
- **Impact:** A malicious actor can self-register as an active vendor, list a high-value item, place fake unpaid COD orders against their own store (or fake online orders via CRIT-01), immediately mark them `DELIVERED` or leave them `PENDING`, and submit fraudulent settlement payout requests.
- **Recommended Solution (Zero-Cost / Open-Source):**
  - Default new vendor registrations to `status: 'PENDING'` requiring Admin KYC approval (`vendors.manage`) before listing products or receiving orders.
  - Restrict withdrawable `earned` balance strictly to sub-orders where `status === 'DELIVERED'` **and** parent order `paymentStatus === 'PAID'` (or COD courier settlement verified `cleared`) **and** return window (e.g., 7 days) has elapsed.
  - Enforce a strict server-side order state machine (`PENDING -> CONFIRMED -> PACKED -> SHIPPED -> DELIVERED`, restricting `DELIVERED` updates to verified courier webhook/admin only, and disallowing transitions out of terminal `REFUNDED`/`CANCELLED` states).

---

#### [HIGH-03] Customer Password Hashes Leaked in Backup Export & Overwritable via Backup Restore
- **Status:** `FAIL`
- **CWE / Standards:** CWE-200 (Exposure of Sensitive Information), CWE-915 (Improperly Controlled Modification of Dynamically-Determined Object Attributes) | OWASP A01:2021, A02:2021, ASVS 9.2 / 6.2
- **Affected Files & Lines:**
  - `server/routes/systemAndAccessRoutes.ts:380-427` (`GET /admin/backup/export`, `POST /admin/backup/restore`)
  - `server/db/store.ts:2410-2462` (`replaceSnapshot`)
  - `src/shared/contentAndSystem.ts:398-425` (`validateBackupSnapshot`)
- **Technical Evidence:**
  - `GET /api/v1/admin/backup/export` (lines 384-399) explicitly redacts `adminPasswordHash`, `sellerCredentials`, `staffCredentials`, and courier credentials, **but omits `customerCredentials`**. Every customer's scrypt `salt:hash` credential record is exported inside the downloaded JSON file.
  - `POST /api/v1/admin/backup/restore` (lines 418-421) deletes `payload.adminPasswordHash`, `payload.sellerCredentials`, and `payload.staffCredentials`, **but forgets `delete payload.customerCredentials`**. Combined with `store.replaceSnapshot` (`store.ts:2453-2456`), supplying a non-empty `customerCredentials` array in a restore payload overwrites all customer passwords.
  - Furthermore, `validateBackupSnapshot` checks only whether `products`, `sellers`, and `orders` are arrays; `replaceSnapshot` then shallow-spreads `...nextRaw` directly into the live `DatabaseState`, allowing arbitrary injection or corruption of `roles`, `staffUsers`, `redirections`, `customCode`, `webhooks`, or `paymentGateways`.
- **Impact:** Offline credential-cracking exposure for all registered customers if any backup file leaks; full customer account compromise or arbitrary system-state tampering via backup restore.
- **Recommended Solution (Zero-Cost / Open-Source):**
  - Redact `customerCredentials: []` in `/admin/backup/export` and `delete payload.customerCredentials` in `/admin/backup/restore`.
  - Validate backup restore payloads against a strict Zod schema allowlisting exact collections and rejecting `__proto__`/`constructor`/`prototype` keys; restrict backup export/restore strictly to Super Admin with re-authentication and full audit logging.

---

#### [HIGH-04] Publicly Served WordPress XML Export Exposing User Emails, Logins, and Commenter IP Addresses
- **Status:** `FAIL`
- **CWE / Standards:** CWE-538 (Insertion of Sensitive Information into Externally-Accessible File or Directory), CWE-359 | OWASP A05:2021, ISO 27001 A.8.11, CIS Control 3.11
- **Affected Files & Lines:**
  - `public/assets/aistudio/baharimart.WordPress.2026-12-06_577d6a8d.xml` (3,379,752 bytes)
  - `public/assets/aistudio/Paste_December_10__2026_-_9_37PM_17d441e9` (77,860 bytes)
  - `public/assets/aistudio/Screen-Shot-2026-06-04-at-10.47.44-2048x1899_8dbb89c8.png`, `ecd7f87ca9aa7cde4065f41c976bfc89_9111c9ef.mp4` (18.8 MB)
  - `server.ts:126-148` (Vite / Express static serving of `public/` -> `dist/`)
- **Technical Evidence:**
  - Read-only inspection of `public/assets/aistudio/baharimart.WordPress.2026-12-06_577d6a8d.xml` confirmed that this 3.38 MB WordPress WXR dump sits directly inside `public/`, which Vite copies verbatim into `dist/` and Express serves publicly without authentication at `/assets/aistudio/baharimart.WordPress.2026-12-06_577d6a8d.xml`.
  - Verified sensitive data counts inside this publicly downloadable file: **2 WordPress author/admin records** (`<wp:author_login>`, `<wp:author_email>`), **56 comment records containing 56 `<wp:comment_author_IP>` IP addresses**, and **74 email address matches**.
  - Additionally, `Paste_December_10__2026_-_9_37PM_17d441e9` (internal development prompt artifact) and an 18.8 MB video are exposed in the public web root.
- **Impact:** Direct public PII leakage (emails, WordPress admin usernames, visitor IP addresses), reconnaissance of legacy WordPress structure/URLs, and unnecessary 22+ MB bloat in production builds.
- **Recommended Solution (Zero-Cost / Open-Source):**
  - Immediately remove all `.xml` exports, developer prompt notes, and unused screenshots from `public/`. Move any required seed/migration XML strictly outside `public/` (e.g., a private non-web-accessible directory stripped of `<wp:author_email>`, `<wp:author_login>`, and `<wp:comment>` blocks, or delete after one-time migration).

---

#### [HIGH-05] Unignored Live Database File (`0/baharimart-db.json`) Exposed in Workspace & Baked Into Docker Images
- **Status:** `FAIL`
- **CWE / Standards:** CWE-312 (Cleartext Storage of Sensitive Information), CWE-538 | OWASP A05:2021, CIS Control 3, ISO 27001 A.8.12
- **Affected Files & Lines:**
  - `0/baharimart-db.json` (266,355 bytes)
  - `.gitignore:1-14` (ignores `storage/` and `backups/`, NOT `0/`)
  - `Dockerfile:7` (`COPY . .` with no `.dockerignore` file present in repository)
- **Technical Evidence:**
  - Live JSON database file `0/baharimart-db.json` exists in the project root containing 5 customer records, 8 orders, 1 seller scrypt credential hash, and 1 customer scrypt credential hash (and would contain plaintext courier API keys once configured).
  - `.gitignore` excludes `storage/` and `backups/` but does **not** exclude `0/` or `*.db.json`.
  - No `.dockerignore` exists, so `Dockerfile`'s `COPY . .` bakes `0/baharimart-db.json`, `.env` (if present locally), and `public/assets/aistudio/*.xml` directly into every built container image layer.
- **Impact:** Accidental Git commits or Docker image pushes expose customer PII, order records, password hashes, and plaintext third-party API secrets to anyone with repo or registry read access.
- **Recommended Solution (Zero-Cost / Open-Source):**
  - Add `0/`, `*.db.json`, `storage/`, `backups/`, and `.env*` (except `.env.example`) to both `.gitignore` and a new `.dockerignore`.
  - Mount runtime storage strictly via external persistent volumes or migrate entirely to a managed relational database (MariaDB/PostgreSQL).

---

#### [HIGH-06] Missing Brute-Force Rate Limiting & Synchronous `scryptSync` Event-Loop DoS
- **Status:** `FAIL`
- **CWE / Standards:** CWE-307 (Improper Restriction of Excessive Authentication Attempts), CWE-400 (Uncontrolled Resource Consumption) | OWASP A07:2021, API4:2023, ASVS 2.2.1, NIST SP 800-63B §5.2.2
- **Affected Files & Lines:**
  - `server/auth/security.ts:11-26` (`crypto.scryptSync`)
  - `server/routes/api.ts:815-1265` (`/auth/admin-login`, `/auth/seller-login`, `/auth/seller-register`, `/orders`, `/orders/track`, `/orders/:orderNumber/downloads/:itemId`, `/orders/:orderNumber/return`)
  - `server/routes/customerRoutes.ts:110-285` (`/auth/customer-register`, `/auth/customer-login`)
  - `server/routes/productCatalogCrud.ts:662-726, 776-820` (`/reviews`, `/wishlists/sync`)
  - `server/routes/studioAndContentRoutes.ts:254-288, 515-547` (`/public/comments`, `/public/forms/:slug/submit`)
  - `server/routes/marketingAndSeoRoutes.ts:196-227, 480-530` (`/public/newsletter/subscribe`, `/public/telemetry`)
- **Technical Evidence:**
  - Zero rate limiting, progressive backoff, account lockout, or CAPTCHA is applied to any login, registration, checkout, order-tracking, download, review, comment, form, or newsletter endpoint (verified via `grep` for `rate-limit`/`rateLimit` across `server/`).
  - Password verification calls **synchronous** `crypto.scryptSync(password, salt, 64)` (`security.ts:13, 23`), blocking Node.js's single-threaded event loop during every password verification. Combined with zero rate limiting, a low-rate burst of login requests freezes the entire server for all users.
  - Furthermore, unbounded public write endpoints (`POST /reviews`, `/wishlists/sync`, `/public/comments`, `/public/forms/:slug/submit`, `/public/newsletter/subscribe`) allow unlimited unauthenticated growth of the JSON database file.
- **Impact:** Unlimited credential stuffing and brute-force attacks against Admin, Staff, Seller, and Customer accounts; trivial single-client CPU and disk exhaustion DoS.
- **Recommended Solution (Zero-Cost / Open-Source):**
  - Replace `crypto.scryptSync` with asynchronous `crypto.scrypt` (promisified) so hashing runs on libuv's worker thread pool without blocking the event loop, and cap password input length at 128 bytes.
  - Add `express-rate-limit` (open-source, MIT) with strict per-IP and per-identifier windows (e.g., 5 attempts / 15 min on `/auth/*`, 10 req/min on `/orders`, 60 req/min on general API) plus progressive account lockout and Cloudflare Turnstile (free tier) on public registration/checkout/forms.

---

#### [HIGH-07] Outbound Webhook Signing Key Fallback to Masked Preview & SSRF Bypass Gaps
- **Status:** `FAIL`
- **CWE / Standards:** CWE-321 (Use of Hard-coded/Weak Cryptographic Key), CWE-918 (SSRF) | OWASP A02:2021, A10:2021, API7:2023, ASVS 13.2.4
- **Affected Files & Lines:**
  - `server/routes/systemAndAccessRoutes.ts:23-39, 213-301` (`isSafeWebhookUrl`, `POST /admin/webhooks`, `POST /admin/webhooks/:id/test`)
  - `server/providers/webhooks.ts:41-77` (`dispatchEventWebhooks`)
  - `server/routes/courierRoutes.ts:624-636, 851-861` and `src/shared/courierIntegrations.ts:387-458` (`validateOutboundCourierUrl`)
- **Technical Evidence:**
  - When a webhook is created (`systemAndAccessRoutes.ts:229-249`), `rawSecret` is returned once and discarded; only `secretPreview` (`••••••••<last6hex>`) is stored. `webhooks.ts:65` then computes HMAC-SHA256 using `process.env.WEBHOOK_SIGNING_SECRET?.trim() || wh.secretPreview`. When `WEBHOOK_SIGNING_SECRET` is unset, outbound webhooks are signed with the visible masked preview string (only 24 bits of entropy, exposed in `/admin/overview`) instead of the real secret—breaking webhook signature verification for receivers and allowing signature forgery.
  - `isSafeWebhookUrl` (`systemAndAccessRoutes.ts:23-39`) and `isPrivateOrLocalHostname` (`courierIntegrations.ts:387-410` for `custom` couriers) check only hostname string regexes **without DNS resolution** and without blocking HTTP redirects (`redirect: 'manual'` is absent on all `fetch()` calls in `webhooks.ts`, `systemAndAccessRoutes.ts:272`, `courierRoutes.ts`, and `courierDashboardRoutes.ts`). An attacker-controlled domain resolving to `169.254.169.254` or `127.0.0.1`—or returning an HTTP `302` redirect to an internal metadata endpoint—bypasses the hostname filter. `PRIVATE_HOST_REGEX` in `systemAndAccessRoutes.ts:24` also misses IPv6-mapped IPv4 (`[::ffff:127.0.0.1]`), `fe80::`, `fc00::/7`, and `0.x.x.x` addresses.
  - `POST /admin/webhooks/:id/test` (line 272) sends unsigned payloads without `X-BahariMart-Signature`.
- **Impact:** Forged webhook deliveries if `WEBHOOK_SIGNING_SECRET` is absent; server-side request forgery (SSRF) against cloud instance metadata (`169.254.169.254`) or localhost internal services via DNS rebinding or HTTP 302 redirects by any user able to configure webhooks or custom couriers.
- **Recommended Solution (Zero-Cost / Open-Source):**
  - Encrypt and store the real per-webhook signing secret at rest (AES-256-GCM using a server KEK) and sign all deliveries (including `/test`) with it; never fall back to `secretPreview`.
  - Enforce DNS-resolved egress filtering (`ssrfcheck` / `request-filtering-agent` or Node `dns.lookup` validating all resolved IPv4/IPv6 addresses against private/loopback/link-local/CGNAT CIDRs before connecting) and pass `redirect: 'error'` (or `redirect: 'manual'`) to every outbound `fetch()`.

---

#### [HIGH-08] Stateless Non-Revocable Tokens, Missing Suspended-Account Checks & Silent Ephemeral `SESSION_SECRET`
- **Status:** `FAIL`
- **CWE / Standards:** CWE-613 (Insufficient Session Expiration), CWE-330 (Insufficiently Random / Unmanaged Key Lifecycle) | OWASP A07:2021, ASVS 3.3.1 / 3.3.2 / 3.5.3, NIST SP 800-63B §7.1
- **Affected Files & Lines:**
  - `server/auth/security.ts:4-9, 43-136` (`SESSION_SECRET`, `signAuthToken`, `verifyAuthToken`, `requireRole`, `requirePermission`)
  - `server/routes/api.ts:1268-1810` (Seller routes), `server/routes/systemAndAccessRoutes.ts:95-130` (Staff suspend/delete)
- **Technical Evidence:**
  - Auth tokens are stateless HMAC-signed payloads valid for 12 hours (`TTL_SECONDS = 60 * 60 * 12`) with no server-side session table, token version (`tokenVersion`), or revocation list. There is no server-side logout endpoint.
  - When an Admin suspends or deletes a Staff user (`PATCH/DELETE /admin/staff/:id`), suspends a Seller (`PATCH /admin/sellers/:id`), blocks a Customer (`PATCH /admin/customers/:id`), or resets any account's password, **existing Bearer tokens remain 100% valid for up to 12 hours**.
  - Verified in `api.ts:1268-1809` and `security.ts:91-136`: authenticated Seller endpoints (`/seller/overview`, `/seller/orders/:id/status`, `/seller/products`, `/seller/settlements/request`) and Admin endpoints **never re-verify** that `seller.status === 'ACTIVE'` or `staff.status === 'ACTIVE'` in the store after token verification.
  - `security.ts:4-8`: if `SESSION_SECRET` is unset, the server logs a warning and silently generates an ephemeral random secret—even when `NODE_ENV === 'production'`—invalidating all sessions on restart and breaking multi-worker consistency.
- **Impact:** Compromised, terminated, or suspended staff/sellers/customers retain uninterrupted API access for up to 12 hours after revocation or password reset.
- **Recommended Solution (Zero-Cost / Open-Source):**
  - Add a `tokenVersion` integer on Admin, Staff, Seller, and Customer records; embed `tv` in signed tokens and verify both `tv === user.tokenVersion` and `user.status === 'ACTIVE'` on every authenticated request (or store opaque session IDs in DB/Redis with explicit `/auth/logout` revocation). Increment `tokenVersion` on logout, password reset, role change, or suspension.
  - Fail fast at server startup (`process.exit(1)`) in `NODE_ENV === 'production'` if `SESSION_SECRET` is missing or shorter than 32 bytes.

---

#### [HIGH-09] Public Disclosure of Seller PII & Private Commercial Terms on Catalog Product Endpoint
- **Status:** `FAIL`
- **CWE / Standards:** CWE-200 (Exposure of Sensitive Information), CWE-213 | OWASP A01:2021, API3:2023 (Broken Object Property Level Authorization), ASVS 14.3
- **Affected Files & Lines:**
  - `server/routes/api.ts:314-334` (`GET /api/v1/catalog/products/:slug`)
- **Technical Evidence:**
  - Line 330 finds the full `SellerRecord` (`const seller = db.sellers.find(...)`) and line 331 returns `{ product, seller }` unredacted to unauthenticated visitors with `Cache-Control: public, max-age=30`.
  - `SellerRecord` (`src/shared/commerce.ts:214-228`) contains private vendor attributes including `email` (also used as the vendor's login username!), `phone`, `ownerName`, `commissionRatePct` (confidential commercial contract rate), and internal `status`.
- **Impact:** Leaks every active vendor's login email, personal mobile number, owner name, and private platform commission percentage to competitors and attackers (directly aiding credential stuffing against `/auth/seller-login`).
- **Recommended Solution (Zero-Cost / Open-Source):**
  - Return only a strict public projection (`{ id, slug, storeName, storeNameBn, city, verified, logoUrl }`) matching the sanitized summary pattern used in `GET /api/v1/catalog/sellers`.

---

#### [HIGH-10] Unauthenticated Customer Profile Overwrite via Guest Checkout
- **Status:** `FAIL`
- **CWE / Standards:** CWE-639 (Authorization Bypass Through User-Controlled Key), CWE-862 | OWASP A01:2021, API1:2023
- **Affected Files & Lines:**
  - `server/routes/api.ts:622-653` (`POST /api/v1/orders`)
- **Technical Evidence:**
  - When any unauthenticated caller places an order with another customer's 11-digit phone number, `POST /api/v1/orders` locates the existing `CustomerRecord` by phone (line 623) and unconditionally overwrites `existingCustomer.name`, `email`, `division`, `address`, and `bdAddress` (lines 625-631) without verifying session ownership or OTP.
- **Impact:** Any anonymous caller can overwrite a registered customer's stored profile name, email, and default shipping address simply by submitting a checkout request with their phone number—potentially poisoning subsequent autofill/CRM records or intercepting notifications.
- **Recommended Solution (Zero-Cost / Open-Source):**
  - Store shipping/contact details on the `OrderRecord` snapshot only; update a registered `CustomerRecord` (especially one with `hasPassword === true`) **only** when the caller presents a valid `CUSTOMER` Bearer token matching that `customerId`.

---

#### [HIGH-11] Flat JSON Database Durability Failures, Silent Data Wipe & Synchronous Write-Amplification DoS
- **Status:** `FAIL`
- **CWE / Standards:** CWE-362 (Race Condition), CWE-400 (Resource Exhaustion), CWE-755 (Improper Exception Handling) | OWASP A04:2021, CIS Control 11, ISO 27001 A.8.13 / A.8.14
- **Affected Files & Lines:**
  - `server/db/store.ts:2370-2408` (`loadOrSeed`, `persist`, `mutate`)
  - `server/routes/marketingAndSeoRoutes.ts:480-530` (`POST /api/v1/public/telemetry`)
  - `server.ts:103-122` (Public 301/302 redirect hit counter)
- **Technical Evidence:**
  - **Silent Data Wipe on Parse Error (`store.ts:2381-2387`):** If `baharimart-db.json` encounters any JSON parse error or partial read, `catch {}` silently discards the file and overwrites it with `buildInitialSeedState()`, destroying all production orders, customers, and credentials without backup or alert.
  - **Non-Transactional In-Place Mutation (`store.ts:2404-2408`):** `mutate(fn)` mutates `this.state` directly in memory before persisting. If an exception is thrown partway through `fn` (e.g., after partial inventory updates), memory remains permanently corrupted until restart.
  - **Synchronous Full-DB Rewrite on Public Traffic (`store.ts:2396-2397`):** `persist()` calls `fs.writeFileSync` + `fs.renameSync` on the **entire** JSON database using a fixed `.tmp` filename. Both `POST /api/v1/public/telemetry` (fired on **every** page view, product view, search, and add-to-cart — `src/App.tsx:300-305`) and public `GET` redirects (`server.ts:117`) call `store.mutate(...)`, triggering a blocking full-database serialization and disk write on every single visitor page view.
  - **Prisma Architecture Mismatch:** `prisma/schema.prisma` exists for MySQL/MariaDB, yet `@prisma/client` is not installed (`package.json`) and zero server code uses Prisma.
- **Impact:** Severe availability degradation under modest traffic or a trivial request flood; race conditions and data corruption under concurrent writes or multi-process hosting; catastrophic silent data loss on crash/disk-full.
- **Recommended Solution (Zero-Cost / Open-Source):**
  - Migrate transactional persistence to MySQL/MariaDB or PostgreSQL via Prisma or Drizzle ORM (free/open-source, included on Hostinger and standard cloud tiers) with ACID transactions (`SELECT ... FOR UPDATE` on stock decrements).
  - Buffer telemetry/redirect counters in memory and flush periodically (e.g., every 60s) rather than synchronously writing per request.
  - Never auto-overwrite a corrupted database file; fail closed with an explicit error and preserve the corrupted file for forensic recovery.

---

### MEDIUM SEVERITY FINDINGS

#### [MED-01] Duplicate Cart Line Items Bypass Stock Availability Validation
- **Status:** `FAIL`
- **CWE / Standards:** CWE-840 (Business Logic Errors) | OWASP A04:2021, API6:2023
- **Affected Files & Lines:**
  - `src/shared/commerce.ts:539-562` (`splitCartIntoVendorOrders`)
  - `server/routes/api.ts:660-671` (stock deduction loop)
- **Technical Evidence:**
  - `splitCartIntoVendorOrders` iterates over raw `cartItems` and checks `available < item.quantity` per individual array entry **without aggregating quantities for duplicate `(productId, variantId)` entries**. Submitting two entries for the same SKU each requesting the full available stock passes validation, after which `api.ts:667` clamps `variant.stock = Math.max(0, variant.stock - item.quantity)`, enabling overselling and inflated seller payouts.
  - Additionally, `splitCartIntoVendorOrders` never checks `seller.status === 'ACTIVE'` (products from `SUSPENDED` vendors remain purchasable if `product.active` is still true) and imposes no upper bound on `item.quantity`.
- **Recommended Solution:** Aggregate duplicate `(productId, variantId)` quantities before stock checks, enforce a sensible per-line quantity ceiling (e.g., `<= 100`), verify `seller.status === 'ACTIVE'`, and perform atomic conditional stock decrements in SQL (`UPDATE variants SET stock = stock - ? WHERE id = ? AND stock >= ?`).

---

#### [MED-02] Checkout Ignores Configured Payment Method Restrictions, Zone COD Rules & Gateway Bounds
- **Status:** `FAIL`
- **CWE / Standards:** CWE-840, CWE-20 (Improper Input Validation) | OWASP A04:2021, ASVS 11.1.4
- **Affected Files & Lines:**
  - `src/shared/commerce.ts:827-839, 909-918` (`validateCheckoutInput`)
  - `server/routes/api.ts:515-568` (`POST /api/v1/orders`)
  - `server/routes/financeAndLogisticsRoutes.ts:39-50` (`minOrderBdt`, `maxOrderBdt`, `surchargePct`)
- **Technical Evidence:**
  - Although `splitCartIntoVendorOrders` calculates `quote.allowedPaymentMethods` (factoring in shipping zone `codAllowed` and admin-enabled gateways), `validateCheckoutInput` validates `paymentMethod` against a hardcoded array `['COD', 'BKASH', 'NAGAD', 'SSLCOMMERZ']` and `POST /api/v1/orders` never verifies that `paymentMethod` is inside `quote.allowedPaymentMethods`, nor enforces `gw.minOrderBdt`, `gw.maxOrderBdt`, or `gw.surchargePct`.
- **Recommended Solution:** Enforce `quote.allowedPaymentMethods.includes(paymentMethod)` and check the selected gateway's `enabled`, `minOrderBdt`, and `maxOrderBdt` server-side inside `POST /api/v1/orders`.

---

#### [MED-03] Plaintext Storage of Third-Party Courier API Keys & Secrets at Rest
- **Status:** `FAIL`
- **CWE / Standards:** CWE-312 (Cleartext Storage of Sensitive Information) | OWASP A02:2021, ASVS 6.1.1 / 6.2.1, ISO 27001 A.8.24, CIS Control 3.11
- **Affected Files & Lines:**
  - `server/routes/courierRoutes.ts:365-371, 495-512`
  - `src/shared/courierIntegrations.ts:225` (UI helper text falsely states `"Stored encrypted/masked on server only."`)
- **Technical Evidence:**
  - Courier `apiKey`, `secretKey`, `webhookSecretToken`, and `extraSecrets` (such as Pathao merchant passwords) are stored directly in plaintext JSON inside `baharimart-db.json` (while UI text at `courierIntegrations.ts:225` claims they are stored encrypted).
- **Recommended Solution:** Prefer environment variables (`STEADFAST_API_KEY`, etc.) over DB storage; for any secrets stored in the database, encrypt with Node's native `crypto` AES-256-GCM (random 12-byte IV + auth tag per record) keyed by a 32-byte server `DATA_ENCRYPTION_KEY` env var.

---

#### [MED-04] Incomplete Custom CSS Sanitization Enabling CSS Data Exfiltration & UI Redressing
- **Status:** `PARTIAL`
- **CWE / Standards:** CWE-79 / CSS Injection | OWASP A03:2021, ASVS 5.2
- **Affected Files & Lines:**
  - `src/shared/seoAndMarketing.ts:465-472` (`sanitizeCustomCss`)
  - `server/routes/systemAndAccessRoutes.ts:319-341` (`PUT /admin/custom-code`)
  - `src/App.tsx:197-209` (injects `customCss` into `<style id="baharimart-custom-css">` via `textContent`)
- **Technical Evidence:**
  - `sanitizeCustomCss` strips `<style>`, `<script>`, `expression(`, and `javascript:`, and `App.tsx:206` safely assigns via `styleEl.textContent` (preventing HTML tag breakout).
  - However, `sanitizeCustomCss` does **not** block `@import`, `url(https://...)`, or attribute selectors, allowing an attacker with `integrations.manage` (or any staff via CRIT-04) to load external stylesheets, exfiltrate DOM attribute values via CSS selector side-channels, or overlay deceptive phishing UI on login/checkout forms.
- **Recommended Solution:** Block `@import`, `url(`, `-moz-binding`, and `behavior:` in `sanitizeCustomCss` (or parse CSS via an AST allowlist like PostCSS/CSSOM permitting only safe design properties), and restrict `customCode` updates to Super Admin with CSP `style-src` enforcement.

---

#### [MED-05] Unauthenticated Return Request Abuse & Sequential Order-Tracking Enumeration Oracle
- **Status:** `FAIL`
- **CWE / Standards:** CWE-204 (Observable Response Discrepancy), CWE-840 | OWASP A04:2021, API6:2023
- **Affected Files & Lines:**
  - `server/routes/api.ts:815-1003` (`GET /orders/track`, `POST /orders/:orderNumber/return`)
  - `server/routes/customerRoutes.ts:510-580` (`POST /customer/orders/:orderNumber/return`)
- **Technical Evidence:**
  - `GET /api/v1/orders/track` returns `404 Order not found` when an order number does not exist, versus `403 Phone number does not match` when it exists (`api.ts:825-835`). Because order numbers are sequential (`BMDN-2612001`, `BMDN-2612002`, ...) and unthrottled, attackers can enumerate valid order numbers and brute-force phone matches.
  - Both public and authenticated return endpoints allow filing return requests—and immediately mutating `sub.status = 'RETURN_REQUESTED'`—on **unpaid `PENDING` COD orders**, `CANCELLED` orders, or already `REFUNDED` orders without verifying `sub.status === 'DELIVERED'` or return-window eligibility.
- **Recommended Solution:** Return a uniform `404` error message for both missing order numbers and mismatched phone numbers; use unpredictable order lookup tokens (or require authenticated customer session); enforce `sub.status === 'DELIVERED'` and prevent duplicate/ineligible return requests.

---

#### [MED-06] Missing Security Headers (CSP, HSTS, Permissions-Policy) & Express Fingerprinting
- **Status:** `PARTIAL`
- **CWE / Standards:** CWE-693 (Protection Mechanism Failure), CWE-200 | OWASP A05:2021, ASVS 14.4.1–14.4.7, CIS Control 4
- **Affected Files & Lines:**
  - `server.ts:28-39`
  - `index.html:6-41` (inline `<script>` impacting strict CSP adoption)
- **Technical Evidence:**
  - `server.ts:35-39` sets only `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin`.
  - Missing headers: `Content-Security-Policy`, `Strict-Transport-Security` (HSTS), `X-Frame-Options` / `frame-ancestors`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, and `Cross-Origin-Resource-Policy`.
  - `app.disable('x-powered-by')` is not called, exposing `X-Powered-By: Express`.
- **Recommended Solution:** Add `helmet` (open-source, MIT) with `app.disable('x-powered-by')`, HSTS (`max-age=31536000; includeSubDomains`), `Permissions-Policy` (disabling camera/mic/geolocation/payment), and a strict CSP (move the inline script in `index.html:6-41` into a bundled external JS file or allowlist its exact SHA-256 hash so `'unsafe-inline'` is not needed in `script-src`).

---

#### [MED-07] Oversized Global 10 MB JSON Body Limit Enabling Memory-Exhaustion DoS
- **Status:** `FAIL`
- **CWE / Standards:** CWE-400, CWE-770 | OWASP API4:2023, ASVS 13.1
- **Affected Files & Lines:**
  - `server.ts:33` (`app.use(express.json({ limit: '10mb' }))`)
- **Technical Evidence:**
  - A 10 MB JSON body limit is applied globally to every public and unauthenticated endpoint (including `/auth/*`, `/public/telemetry`, `/public/comments`, `/checkout/quote`, `/orders`). Concurrent 10 MB requests rapidly exhaust Node.js heap memory on shared hosting.
- **Recommended Solution:** Set the default global limit to `100kb` (`express.json({ limit: '100kb' })`) and apply larger limits (`5mb`–`10mb`) **only** on authenticated admin import/media/backup routes.

---

#### [MED-08] Unauthenticated Disclosure of Operational Metrics & Internal Architecture on `/health` and `/docs`
- **Status:** `PARTIAL`
- **CWE / Standards:** CWE-200 (Information Exposure) | OWASP A05:2021, API9:2023
- **Affected Files & Lines:**
  - `server/routes/api.ts:120-168` (`GET /api/v1/health`, `GET /api/v1/docs`)
- **Technical Evidence:**
  - `GET /api/v1/health` publicly exposes live business intelligence counts (`products`, `sellers`, `orders`, `pendingJobs`), cache hit/miss metrics, and internal provider driver identifiers.
  - `GET /api/v1/docs` publicly enumerates all internal endpoints including `/api/v1/cron/process-jobs`, `/api/v1/auth/admin-claim`, and `/api/v1/admin/*` routes.
- **Recommended Solution:** Restrict `/api/v1/health` to `{ status: 'ok' }` for unauthenticated probes, moving detailed metrics/counts behind `requirePermission('system.manage')`. Disable or admin-gate `/api/v1/docs` in `NODE_ENV === 'production'`.

---

#### [MED-09] Non-Functional Security Toggles (`systemSettings.security`) & Unvalidated Mass Assignment
- **Status:** `FAIL`
- **CWE / Standards:** CWE-915 (Mass Assignment), CWE-636 | OWASP A04:2021, API3:2023
- **Affected Files & Lines:**
  - `src/shared/contentAndSystem.ts:138-143, 238-243`
  - `server/routes/systemAndAccessRoutes.ts:346-371` (`PUT /admin/system-settings`)
  - `server/routes/productCatalogCrud.ts:662-726` (`POST /catalog/products/:productId/reviews`)
- **Technical Evidence:**
  - Admin UI exposes `systemSettings.security` toggles (`sessionTtlHours`, `enforceStrongStaffPasswords`, `requireReviewModeration`, `allowGuestCheckout`), giving administrators a false assurance of active controls.
  - Verified in backend code: `sessionTtlHours` is never read by `security.ts`; `enforceStrongStaffPasswords` is never checked in `POST /admin/staff`; `allowGuestCheckout` is never checked in `POST /api/v1/orders`; and `requireReviewModeration` is checked in `/public/comments` (`studioAndContentRoutes.ts:280`) but **ignored** in `POST /catalog/products/:productId/reviews`, which auto-publishes product reviews immediately.
  - `PUT /admin/system-settings` spreads raw client objects (`{ ...draft.systemSettings.security, ...body.security }`) without schema validation.
- **Recommended Solution:** Enforce every exposed security setting on the backend (or remove non-enforced toggles) and validate `PUT /admin/system-settings` with a strict Zod allowlist schema.

---

#### [MED-10] Host Header Injection & Public Cache Poisoning on XML / SEO Feeds
- **Status:** `PARTIAL`
- **CWE / Standards:** CWE-644 (Improper Neutralization of HTTP Headers), CWE-444 | OWASP A05:2021, ASVS 14.5
- **Affected Files & Lines:**
  - `server/routes/marketingAndSeoRoutes.ts:278-285` (`GET /api/v1/public/merchant-feed.xml`)
  - `server.ts:77-100` (`/sitemap.xml`, `/robots.txt`, `/llms.txt`)
- **Technical Evidence:**
  - When `db.seoConfig.canonicalBaseUrl` is empty, `baseUrl` falls back to `${req.protocol}://${req.get('host')}`, and `/merchant-feed.xml` sets `Cache-Control: public, max-age=600`. If a reverse proxy or CDN caches by path without strict `Host` validation, a forged `Host` header poisons cached feed URLs.
- **Recommended Solution:** Read the canonical origin strictly from a trusted server environment variable (`APP_URL` / `CANONICAL_BASE_URL`) or validated `seoConfig.canonicalBaseUrl`, never from unvalidated `req.get('host')`.

---

#### [MED-11] AI SEO Endpoint Lacks Input Bounds, Per-User Rate Limiting & Error Sanitization
- **Status:** `PARTIAL`
- **CWE / Standards:** CWE-400, CWE-209 | OWASP LLM01 (Prompt Injection), LLM10 (Unbounded Consumption), API4:2023
- **Affected Files & Lines:**
  - `server/routes/marketingAndSeoRoutes.ts:413-475` (`POST /api/v1/admin/seo/ai-assist`)
- **Technical Evidence:**
  - Positive: `GEMINI_API_KEY` is read strictly server-side from `process.env` (never exposed to browser).
  - Gaps: `customTopic` has no maximum character limit (allowing massive prompts / cost inflation) and is interpolated directly into the prompt template without delimiters; no rate limit or daily token quota protects the paid Gemini API key; raw `err.message` from the Gemini SDK is returned to the client (line 472); and `model: 'gemini-4-hydrogen'` (line 458) is an unverified model string that may fail in production environments.
- **Recommended Solution:** Clamp `customTopic` to `<= 400` characters, wrap untrusted text in structured delimiters, apply a strict per-user rate limit (e.g., 10 calls/hour), log full SDK errors server-side while returning a generic 502 message to clients, and use a verified production Gemini model alias configured via env var.

---

#### [MED-12] Container Hardening Deficits, Broken Build Lockfile Parity & Non-Functional MySQL Backup Script
- **Status:** `FAIL`
- **CWE / Standards:** CWE-250 (Execution with Unnecessary Privileges), CIS Docker Benchmark §4, ISO 27001 A.8.13
- **Affected Files & Lines:**
  - `Dockerfile:1-17`
  - `scripts/backup-db.sh:1-18`
  - `scripts/migrate.sh:5-7`
  - `HOSTINGER_DEPLOYMENT.md:11, 35-42`
  - `package.json:1-42`
- **Technical Evidence:**
  - `Dockerfile` runs as `root` (no `USER node`), lacks `.dockerignore`, executes `npm ci` despite only `bun.lock` existing (no `package-lock.json` in repo), keeps `devDependencies` and TypeScript source in the runtime image, runs `tsx` instead of compiled JS in production, and defines no `HEALTHCHECK`.
  - `scripts/backup-db.sh:8-12` never executes `mysqldump`—it only prints an `echo` instructional string. Its JSON copy (`line 15`) stores unencrypted backups locally in `./backups` with default permissions and no retention or checksum verification.
  - `scripts/migrate.sh:6` runs `npx prisma migrate deploy` even though `prisma` is not in `package.json`, causing unpinned runtime package downloads from the npm registry during deployments.
- **Recommended Solution:** Convert `Dockerfile` to a multi-stage build running as non-root `USER node`, add `.dockerignore`, align lockfile/package manager (`bun install --frozen-lockfile` or commit `package-lock.json`), compile server TypeScript (`tsc`) for prod, add `HEALTHCHECK`, install `prisma` as a pinned dependency if using MySQL, and implement encrypted automated `mysqldump` backups (`gpg`/`age` + offsite S3/R2/Backblaze B2 free tier + periodic restore tests).

---

### LOW & INFORMATIONAL FINDINGS

#### [LOW-01] Corrupted Audit Log Call, Missing Audit Trails & 250-Record Cap
- **Status:** `FAIL`
- **Affected Files & Lines:** `server/routes/api.ts:95-118, 1991`; `server/routes/adminCrud.ts`; `server/routes/productCatalogCrud.ts`
- **Technical Evidence:**
  - `api.ts:1991` invokes `recordActivity(req, 'UPDATE', 'order', updated.id, ...)` with argument positions swapped/shifted relative to the signature `(req, action, resource, summary, resourceId?)` (line 95), putting the order ID in `summary` and truncating details.
  - Destructive endpoints (`DELETE /admin/orders/:id`, `DELETE /admin/customers/:id`, `DELETE /admin/products/:id`, `PATCH /admin/settlements/:id`, `PATCH /admin/returns/:id`, and all `adminCrud.ts` / `productCatalogCrud.ts` mutations) do not call `recordActivity`.
  - `recordActivity` caps `draft.activityLogs` at 250 entries (`api.ts:111`), allowing trivial log rotation/evasion via noise, and does not log failed authentication attempts or IP addresses.
- **Recommended Solution:** Fix the `api.ts:1991` argument order, emit immutable structured JSON audit logs (`pino`, open-source) to stdout/append-only log sink for all auth events (success/failure), RBAC changes, financial mutations, and destructive actions, with >= 90–365 day retention.

#### [LOW-02] Orphaned Media Files on Disk After Admin Deletion
- **Status:** `PARTIAL`
- **Affected Files & Lines:** `server/routes/studioAndContentRoutes.ts:212-226` (`DELETE /admin/media/:id`)
- **Technical Evidence:** Removes the `mediaLibrary` JSON metadata entry without calling `fs.unlinkSync` on the underlying file in `storage/media-library/`, leaving deleted files publicly accessible by direct URL indefinitely and leaking disk space.
- **Recommended Solution:** Delete the corresponding disk file inside `storage.resolveSafePath(path.join('media-library', path.basename(removed.filename)))` upon record removal.

#### [LOW-03] Newsletter Subscription Endpoint Allows Email Enumeration & Returns Existing Subscriber Metadata
- **Status:** `PARTIAL`
- **Affected Files & Lines:** `server/routes/marketingAndSeoRoutes.ts:196-227` (`POST /api/v1/public/newsletter/subscribe`)
- **Technical Evidence:** Submitting an already-subscribed email returns the existing `NewsletterSubscriberRecord` (including stored `name`, `source`, `subscribedAt`), disclosing whether an email is registered and its associated name.
- **Recommended Solution:** Return a generic `{ ok: true, message: 'Subscribed' }` response without echoing existing database records, and add double opt-in confirmation.

#### [LOW-04] Duplicate Webhook Delivery & Non-Atomic Background Job Locking
- **Status:** `PARTIAL`
- **Affected Files & Lines:** `server/routes/api.ts:791-807, 1344-1358, 2115-2127`; `server/providers/defaults.ts:239-279`
- **Technical Evidence:** Order creation and status updates both enqueue a `DISPATCH_WEBHOOK` background job **and** immediately invoke `void dispatchEventWebhooks(...)`, causing every webhook event to be delivered twice when cron processes the queue. Additionally, `PersistentJobQueueProvider.processBatch` sets `job.status = 'PROCESSING'` in memory without persisting the lock before awaiting `executeJob`, allowing concurrent cron runs to double-execute jobs or leave jobs stuck in `PROCESSING` after a crash.
- **Recommended Solution:** Choose either synchronous dispatch or queue-only dispatch (not both), persist job lock state atomically in SQL (`SELECT ... FOR UPDATE SKIP LOCKED`) with a stale-lock timeout (e.g., 5 minutes).

#### [LOW-05] Courier Webhook Replay Gap, Inventory Desync & Incomplete Payment Reconciliation
- **Status:** `PARTIAL`
- **Affected Files & Lines:** `server/routes/courierRoutes.ts:127-247` (`createCourierWebhookHandler`)
- **Technical Evidence:**
  - Positive: Uses `timingSafeTokenMatch` (`crypto.timingSafeEqual`) to verify the webhook Bearer token (`PASS`).
  - Gaps: No timestamp/nonce replay protection or delivery idempotency key; on `CANCELLED` courier webhook, it mutates `sub.status` without calling `applySubOrderInventoryTransition` (causing inventory desync); on `DELIVERED` COD webhook, it flips `order.paymentStatus = 'PAID_SANDBOX'` without updating `order.paidAmountBdt` or clearing the financial ledger transaction.
- **Recommended Solution:** Store processed webhook event IDs (`consignment_id + status + updated_at`) for idempotency, invoke `applySubOrderInventoryTransition` on cancellation/return webhooks, and reconcile `paidAmountBdt` + ledger transactions when COD delivery is confirmed.

---

## 4. Missing or Incomplete Security Controls

| Control Area | Current State | Risk / Compliance Gap | Open-Source / Zero-Cost Option |
| :--- | :--- | :--- | :--- |
| **Multi-Factor Authentication (MFA)** | Absent for Admin, Staff, Sellers | Fails NIST 800-63B AAL2, PCI DSS v4.0.1 Req. 8.4, ISO 27001 A.8.5 | TOTP RFC 6238 (`otplib` / `otpauth`) + QR code + hashed recovery codes |
| **CSRF Defense-in-Depth & Origin Validation** | Relies on `Authorization: Bearer` header (safe from cookie-CSRF), but no `Origin`/`Referer` check or explicit CORS policy | Misconfigured proxies or future cookie auth would expose CSRF; cross-origin API access policy unstated | `cors` middleware with explicit origin allowlist (`APP_URL`) |
| **Global & Per-Route Rate Limiting** | Absent (except 1 leaky Map on `/checkout/customer-lookup`) | Fails OWASP API4:2023, ASVS 2.2.1 | `express-rate-limit` (+ Redis store when scaling) + Cloudflare Free WAF rules |
| **Bot & Fraud Protection** | Absent (no CAPTCHA, no COD velocity/risk checks) | Fake COD order flooding, review/comment/form spam | Cloudflare Turnstile (free tier) + per-phone/IP COD velocity limits + SMS OTP for new COD buyers |
| **Schema-Based Request Validation** | Ad-hoc manual `typeof` checks; mass assignment in settings/backup | Type confusion, unexpected property injection, DoS | `zod` schema validation middleware across all API routes |
| **Secrets Management & Encryption at Rest** | Plaintext courier keys in JSON; ephemeral `SESSION_SECRET` fallback | Compromised backup/disk exposes all third-party merchant API keys | AES-256-GCM envelope encryption via Node `crypto` + env-injected KEK / secret manager |
| **Centralized Structured Logging & Alerting** | `console.warn` + 250-item JSON array; no failed-login logging | Zero visibility into brute-force, privilege abuse, or fraud | `pino` JSON logger + Grafana Loki / Better Stack / Cloudflare Logs (free tiers) |
| **CI/CD Security Pipeline** | No `.github/workflows` or automated security checks in repo | Regressions ship without SAST, secret scanning, or dependency audits | GitHub Actions (free for public / 2,000 min private) with `bun audit`, `gitleaks`, `semgrep` OSS, and `trivy` |
| **Data Privacy Governance** | No privacy/consent tracking, DSAR export/delete workflow, or PII retention policy | Regulatory/GDPR/Bangladesh Digital Security & data-protection exposure | Add customer self-service data export/erasure (anonymizing PII while retaining tax-required financial totals) |

---

## 5. Standards Alignment & Compliance Verification Matrix

| Standard / Framework | Control Domain | Status | Evidence Summary |
| :--- | :--- | :---: | :--- |
| **OWASP Top 10 (2021)** | A01 Broken Access Control | **FAIL** | CRIT-03, CRIT-04, HIGH-09, HIGH-10 |
| **OWASP Top 10 (2021)** | A02 Cryptographic Failures | **FAIL** | HIGH-03, HIGH-07, HIGH-08, MED-03 (`scrypt` & `timingSafeEqual` are `PASS`) |
| **OWASP Top 10 (2021)** | A03 Injection / XSS | **FAIL** | CRIT-05 (SVG Stored XSS), MED-04 (CSS injection); React JSX escaping & zero `dangerouslySetInnerHTML` are `PASS` |
| **OWASP Top 10 (2021)** | A04 Insecure Design | **FAIL** | CRIT-01 (payment bypass), HIGH-02 (seller payout fraud), MED-01, MED-02, MED-05 |
| **OWASP Top 10 (2021)** | A05 Security Misconfiguration | **FAIL** | HIGH-04 (public XML PII), HIGH-05 (`0/baharimart-db.json`), MED-06, MED-07, MED-08, MED-12 |
| **OWASP Top 10 (2021)** | A06 Vulnerable & Outdated Components | **PARTIAL** | `bun audit`: 0 vulnerabilities across 264 pkgs (`PASS`); missing `package-lock.json` & unpinned `npx prisma` (`FAIL`) |
| **OWASP Top 10 (2021)** | A07 Identification & Authentication Failures | **FAIL** | CRIT-02, HIGH-01, HIGH-06, HIGH-08, missing MFA |
| **OWASP Top 10 (2021)** | A08 Software & Data Integrity Failures | **FAIL** | HIGH-03 (unvalidated backup restore), HIGH-11 (silent DB wipe), MED-12 |
| **OWASP Top 10 (2021)** | A09 Security Logging & Monitoring Failures | **FAIL** | LOW-01 (audit bug, missing logs, 250 cap, no failed-auth telemetry) |
| **OWASP Top 10 (2021)** | A10 Server-Side Request Forgery (SSRF) | **PARTIAL** | Built-in courier host allowlists (`PASS`); custom courier & webhook DNS rebinding / 302 redirect bypasses (`FAIL`, HIGH-07) |
| **OWASP API Security (2023)** | API1–API10 Overall | **FAIL** | Fails API1, API2, API3, API4, API5, API6, API7, API8, API9, API10 |
| **OWASP ASVS (v4.0.3 / v5.0)** | Level 1 / Level 2 Readiness | **FAIL** | Does not meet ASVS L1 baseline due to CRIT-01..05 and HIGH-01..11 |
| **PCI DSS v4.0.1** | E-Commerce SAQ-A Eligibility | **FAIL** | No PAN/CVV stored/processed (`PASS` for scoping), but fails Req. 6.2/6.4 (XSS/SVG/CSP/payment verification), Req. 8.3/8.4 (MFA/password policy), Req. 10 (audit logging), Req. 11 (scanning/monitoring) |
| **NIST SP 800-63B** | Digital Identity (AAL1/AAL2) | **FAIL** | Fails §5.1.1 (6-char passwords, passwordless claim), §5.2.2 (no rate limit), §7.1 (no session revocation), AAL2 (no admin MFA) |
| **NIST CSF 2.0 / CIS v8 / ISO 27001:2022** | Protect / Detect / Recover | **FAIL / UNVERIFIED** | Technical `Protect`/`Detect`/`Recover` controls fail in code; organizational & hosting controls (`UNVERIFIED` — see Section 7) |

---

## 6. Verified Positive Security Controls (`PASS`)

To ensure balanced, evidence-based reporting, the following controls were verified as properly implemented:
1. **Password Hashing & Constant-Time Comparison (`server/auth/security.ts:11-34`):** Uses Node `crypto.scrypt` with unique 16-byte random salts (`crypto.randomBytes(16)`) and `crypto.timingSafeEqual` for password/passcode/webhook token comparisons (note: switch `scryptSync` to async `scrypt` per HIGH-06).
2. **In-Memory Frontend Session Token Storage (`src/lib/api.ts:116-146`):** Admin, Seller, and Customer Bearer tokens are stored strictly in JS module variables—never in `localStorage` or `sessionStorage`—reducing persistence impact if XSS were ever introduced.
3. **Zero Raw HTML Injection Sinks (`src/`):** Repository-wide verification confirmed zero uses of `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `document.write`, `eval`, or `new Function` in React frontend code; JSON-LD is serialized safely via `textContent` (`src/App.tsx:292`).
4. **Local Storage Path Traversal Confinement (`server/providers/defaults.ts:150-156`):** `LocalDiskStorageProvider.resolveSafePath` canonicalizes paths with `path.resolve` and enforces `resolvedPath.startsWith(this.baseDir + path.sep)`.
5. **Courier Invoice Logo SVG Rejection (`server/routes/courierRoutes.ts:1007`):** Explicitly rejects SVG uploads for invoice logos (verified by automated test `courierRoutes.test.ts:195`).
6. **Built-In Courier API Host Allowlisting (`src/shared/courierIntegrations.ts:375-458`):** Built-in Bangladesh couriers restrict outbound requests to exact HTTPS port-443 provider domains with no embedded credentials.
7. **Safe External Links & Video Embeds (`src/` & `src/shared/productLanding.ts:41-73`):** All `target="_blank"` anchors set `rel="noreferrer"` or `rel="noopener noreferrer"`, and landing page videos restrict iframes strictly to regex-validated `https://www.youtube-nocookie.com/embed/<id>`.
8. **Zero Known Dependency CVEs (`bun audit`):** Verified `0` vulnerabilities across 264 locked packages as of December 21, 2026.
9. **Server-Side Gemini API Key Isolation (`server/routes/marketingAndSeoRoutes.ts:415`):** `GEMINI_API_KEY` is never bundled into Vite client code or sent to the browser.
10. **Strict `Cache-Control: no-store` on Private API Routes:** Authenticated Admin, Seller, Customer, Checkout, and Auth responses consistently set `Cache-Control: no-store`.

---

## 7. External Infrastructure, Cloud & Hosting Verification Requirements (`UNVERIFIED`)

The following controls operate outside the application source repository and **must be independently verified** in the target production environment (Hostinger hPanel / VPS / Cloud Run / Cloudflare) prior to launch:

1. **TLS/HTTPS & Transport Security:**
   - Verify TLS 1.2+ / TLS 1.3 only (disable SSLv3, TLS 1.0, TLS 1.1, weak CBC/RC4 ciphers) on `baharimart.com` and `www.baharimart.com` (test via SSL Labs / `testssl.sh`).
   - Verify HTTP-to-HTTPS 301 permanent redirection and HSTS preload readiness at edge/reverse proxy.
2. **Reverse Proxy & `trust proxy` Alignment (`server.ts:32`):**
   - `app.set('trust proxy', 1)` trusts the rightmost `X-Forwarded-For` hop. Verify that the production Node.js process is **never** directly reachable on port 3000 from the public internet (firewall closed except localhost/proxy) and sits behind **exactly one** trusted proxy (or adjust `trust proxy` hop count if behind Cloudflare + Nginx/Hostinger proxy).
3. **WAF, DDoS Mitigation & Bot Management:**
   - Verify Cloudflare (Free or Pro) or equivalent edge WAF is proxying DNS (orange cloud), hiding the origin server IP, enforcing OWASP Core Rule Set, blocking direct origin bypass, and applying edge rate-limiting rules on `/api/v1/auth/*` and `/api/v1/orders`.
4. **Database & Storage Network Isolation:**
   - Verify production MySQL/MariaDB or PostgreSQL binds strictly to `127.0.0.1` or private VPC subnet, enforces TLS in transit, uses a least-privilege DB user (no `SUPER`/`DROP`/`FILE` grants), and has automated daily encrypted backups with offsite copies.
5. **Secrets & Environment Isolation:**
   - Verify `SESSION_SECRET` (32+ random bytes), `CRON_SECRET`, `DATA_ENCRYPTION_KEY`, `DATABASE_URL`, payment gateway secrets, and `GEMINI_API_KEY` are injected exclusively via hosting secret store / restricted `0600` env config—never committed to Git or exposed in build logs.
6. **Cron Job Authentication & Execution:**
   - Verify Hostinger/system cron calls `POST /api/v1/cron/process-jobs` over HTTPS with a strong `CRON_SECRET` in `x-cron-secret` (never passed in query strings or logged in shell history).
7. **Host OS, Container Runtime & Access Governance:**
   - Verify SSH key-only access (root password login disabled), MFA enabled on Hostinger hPanel / GitHub / Cloudflare / domain registrar / bKash / SSLCommerz / SteadFast merchant portals, automatic OS security patching, and DNSSEC + SPF/DKIM/DMARC records for `baharimart.com`.
8. **Disaster Recovery & Incident Response:**
   - Execute and document a live backup restore drill on a staging environment verifying RPO/RTO and data integrity, plus a written incident response runbook (key rotation, DB failover, customer breach notification).

---

## 8. Prioritized Remediation Checklist

### Phase 0 — Mandatory Release Blockers (`P0` — Must Complete Before Going Live)
- [ ] **P0.1 (`CRIT-01`)**: Replace simulated `BdPaymentGatewayProvider` auto-approval with real server-verified payment gateway integration (bKash / Nagad / SSLCommerz) using a `PAYMENT_PENDING` -> verified `PAID` state machine; fail-closed in production if gateway credentials/verification are unconfigured.
- [ ] **P0.2 (`CRIT-02`)**: Require SMS/Email OTP verification before claiming any existing guest phone number in `POST /api/v1/auth/customer-register`.
- [ ] **P0.3 (`CRIT-03`)**: Remove unauthenticated `GET /api/v1/checkout/customer-lookup` PII autofill; allow autofill only for authenticated `CUSTOMER` sessions.
- [ ] **P0.4 (`CRIT-04`)**: Enforce explicit `requirePermission(...)` on 100% of admin routes (`api.ts`, `adminCrud.ts`, `productCatalogCrud.ts`, `courierRoutes.ts`, `courierDashboardRoutes.ts`), make `requirePermission` fail-closed (`claims.permissions ?? []`), scope `/admin/overview` by permission, and block non-Super-Admin assignment of `role-super-admin`.
- [ ] **P0.5 (`CRIT-05`)**: Block SVG uploads in `POST /api/v1/admin/media`, enforce binary magic-byte validation + image re-encoding (`sharp`), and add `Content-Security-Policy: default-src 'none'; sandbox` + `X-Content-Type-Options: nosniff` on `/api/v1/media/library/:filename`.
- [ ] **P0.6 (`HIGH-04`, `HIGH-05`)**: Delete `public/assets/aistudio/*.xml` and non-storefront files from `public/`; add `0/` and `*.db.json` to `.gitignore` and create `.dockerignore`.
- [ ] **P0.7 (`HIGH-01`)**: Disable unauthenticated `/auth/admin-claim` in production; require pre-configured `ADMIN_PASSCODE` / CLI bootstrap and enforce 12+ char Admin/Staff and 8+ char Customer/Seller passwords.
- [ ] **P0.8 (`HIGH-02`)**: Set new vendor registrations to `PENDING` approval, restrict seller payouts strictly to delivered & payment-cleared sub-orders past return window, and enforce a strict order status transition state machine.
- [ ] **P0.9 (`HIGH-03`)**: Redact `customerCredentials` in `/admin/backup/export`, strip `customerCredentials` in `/admin/backup/restore`, and validate restore payloads with a strict Zod schema.
- [ ] **P0.10 (`HIGH-06`, `HIGH-11`)**: Switch `scryptSync` to async `crypto.scrypt`, add `express-rate-limit` on all auth/order/public write endpoints, remove per-request synchronous disk writes on telemetry/redirects, and migrate transactional storage from flat JSON to MySQL/MariaDB or PostgreSQL with ACID transactions.

### Phase 1 — High-Priority Security Fixes (`P1` — Complete Before or Immediately at Launch)
- [ ] **P1.1 (`HIGH-07`)**: Encrypt and store real webhook signing secrets (remove `wh.secretPreview` fallback), sign `/webhooks/:id/test`, enforce DNS-resolved IP filtering + `redirect: 'error'` on all outbound webhook and custom-courier fetches.
- [ ] **P1.2 (`HIGH-08`)**: Implement `tokenVersion` + active account status (`status === 'ACTIVE'`) verification on every authenticated request, add `/auth/logout` revocation, and fail-fast on missing `SESSION_SECRET` in production.
- [ ] **P1.3 (`HIGH-09`)**: Strip private seller fields (`email`, `phone`, `ownerName`, `commissionRatePct`) from `GET /api/v1/catalog/products/:slug`.
- [ ] **P1.4 (`HIGH-10`)**: Prevent guest checkout from mutating registered `CustomerRecord` profiles.
- [ ] **P1.5 (`MED-01`, `MED-02`)**: Aggregate duplicate cart line items before stock checks, check `seller.status === 'ACTIVE'`, and enforce `quote.allowedPaymentMethods` plus gateway min/max limits in `POST /api/v1/orders`.
- [ ] **P1.6 (`MED-03`)**: Encrypt database-stored courier API keys/secrets with AES-256-GCM (or move exclusively to server environment variables).

### Phase 2 — Defense-in-Depth Hardening (`P2` — Within 30 Days)
- [ ] **P2.1 (`MED-04`, `MED-06`, `MED-07`)**: Add `helmet` (CSP, HSTS, Permissions-Policy, `X-Frame-Options`, disable `X-Powered-By`), eliminate inline script in `index.html` (or hash-allowlist in CSP), strengthen `sanitizeCustomCss` (block `@import`/`url()`), and lower global `express.json` limit to `100kb`.
- [ ] **P2.2 (`MED-05`, `MED-08`, `MED-09`, `MED-10`)**: Normalize `/orders/track` error responses, gate return requests to `DELIVERED` sub-orders, lock down `/health` & `/docs`, enforce all `systemSettings.security` toggles with Zod validation, and eliminate `req.get('host')` fallback on XML/SEO feeds.
- [ ] **P2.3 (`MED-11`, `MED-12`)**: Harden `/admin/seo/ai-assist` (prompt bounds, rate limits, sanitized errors, verified model), harden `Dockerfile` (multi-stage, non-root `USER node`, lockfile parity, `HEALTHCHECK`), and replace placeholder `scripts/backup-db.sh` with real encrypted `mysqldump` + offsite sync.
- [ ] **P2.4 (MFA & Bot Protection)**: Add TOTP MFA for Admin/Staff/Seller accounts and Cloudflare Turnstile on public registration, checkout, reviews, and forms.

### Phase 3 — Operational Hygiene & Continuous Assurance (`P3` — Ongoing)
- [ ] **P3.1 (`LOW-01`–`LOW-05`)**: Fix `recordActivity` argument bug (`api.ts:1991`), deploy structured centralized audit logging (`pino`), unlink deleted media files from disk, remove duplicate webhook dispatch, add SQL job locking, and add courier webhook idempotency + inventory/ledger reconciliation.
- [ ] **P3.2 (CI/CD & Testing)**: Add automated GitHub Actions running `bun audit`, `gitleaks`, `semgrep`, and authorization/business-logic regression tests (`node:test`) covering every finding in this report.
- [ ] **P3.3 (External Infrastructure Audit)**: Complete and sign off on all Section 7 hosting, TLS, WAF, IAM, and backup-restore verification items before switching verdict to **`GO`**.
