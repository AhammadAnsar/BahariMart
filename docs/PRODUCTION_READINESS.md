# BahariMart Production Readiness Assessment

**Assessment Date**: 2026-12-28  
**Audited Baseline**: Follow-Up Independent Audit (`BahariMart-Followup-Audit-2026-12-28.md`) against commit `470c548fe43ea3d557cd9321cf3450934cc9eff7`  
**Final Verdict**: **`READY FOR STAGING ONLY`**

> **No Overclaiming Policy**: BahariMart has passed all automated security, financial integrity, regression, backup/restore, build, dependency, and live browser QA checks in this repository. However, it is **NOT yet ready for live commercial Bangladesh production traffic** until the external infrastructure, merchant gateway, messaging, repository governance, and legal prerequisites listed in Section 3 are completed and signed off by the business owner.

---

## 1. Verified Engineering Scorecard

| Audit Scope | Result | Evidence |
|---|---:|---|
| **3 Critical Regressions** (`REG-A` Atomic Checkout, `REG-B` Partial Refund Digital Entitlements, `REG-C` Full Backup/Restore/Reconciliation) | **3 / 3 `VERIFIED`** | `server/security/auditFollowupRegressions.test.ts` Tests 1–3 |
| **3 Missing Core Controls** (`C01` Registration OTP, `C05` Admin MFA Enforcement, `C06` Seller KYC & Payout Verification) | **3 / 3 `VERIFIED`** | `server/security/auditFollowupRegressions.test.ts` Test 4 |
| **Original 70 Audit Findings (`A01–F08`)** | **57 `VERIFIED`**, **11 `PARTIAL`**, **0 `OPEN`**, **2 `BLOCKED_EXTERNAL`** | `docs/BAHARIMART_REMEDIATION_REGISTER.md` |
| **Automated Test Suite (`npm test`)** | **137 / 137 PASS (0 failures)** | 131 baseline + 6 follow-up regression & 10k-SKU benchmark suites |
| **Production Build & Typecheck** | **PASS (1.56s)** | Entry JS `75.19 kB` gzip (CI gate `<= 220 kB`), `npm run lint` clean |
| **Dependency Vulnerability Audit** | **0 High/Critical Vulnerabilities** | `npm audit --audit-level=high` |
| **Encrypted Backup & Restore Drill** | **PASS** | `scripts/backup-db.sh` + `scripts/restore-db.sh` full roundtrip + DB-to-file SHA-256 reconciliation |
| **PostgreSQL Migration Preflight** | **PASS** | `scripts/migrate-sqlite-to-postgres.ts --dry-run` (Schema v4, 0 FK/journal/stock violations) |
| **Live Browser QA (Desktop 1440×900 & Mobile 390×844)** | **PASS** | Real Chromium render + live SSR `<main data-ssr="true">` + 0 console/page errors |

---

## 2. What Is Ready Right Now (Staging Deployment)

The repository is fully ready to deploy to a **Staging / UAT environment** for internal QA, seller onboarding trials, and payment/courier sandbox integration testing:
- **Financial & Inventory Integrity**: Atomic checkout transactions (`mutateWithSqlHook`), DB triggers preventing `reserved_stock > stock`, integer poisha double-entry ledger (`DEBIT === CREDIT`), dual-stage COD collection vs. courier bank remittance reconciliation, 7-day holdback, Seller KYC payout gating, and dual-operator Maker-Checker settlement controls.
- **Security Hardening**: Peppered OTP hashing, mandatory registration OTP (`REQUIRE_REGISTRATION_OTP`), Admin MFA enforcement (`ENFORCE_ADMIN_MFA`), durable revocable `user_sessions`, fail-closed Turnstile (`REQUIRE_TURNSTILE`), connection-time IP-pinned SSRF protection with redirect blocking and streamed size caps, strict `DIGITAL_DOWNLOAD` capability scope isolation, AES-256-GCM secrets encryption, and hard-blocked `SEED_DEMO_DATA` in production.
- **Operations & SEO**: Complete encrypted backup/restore with DB-to-file reconciliation, transactional outbox worker with lease locking and dead-letter handling, honest 502/503 error reporting on failed SMS/email webhooks, real semantic SSR HTML bodies + JSON-LD + true HTTP 404s, and CI security/DR/budget gates.

---

## 3. External Prerequisites Blocking Live Commercial Launch (Go / No-Go Gate)

Before flipping from **Staging** to **Live Commercial Production**, the business owner / DevOps team must complete every item below:

### A. Live Bangladesh Third-Party Merchant & Provider Credentials (Owner Action)
1. **Payment Gateways (`B05` — `BLOCKED_EXTERNAL`)**: Obtain live merchant credentials and complete end-to-end UAT (payment, cancel, fail, IPN replay, partial refund) for **SSLCommerz**, **bKash Tokenized Checkout**, and/or **Nagad**.
2. **Bangladesh SMS OTP Gateway (`C01`/`C02`)**: Provision a production SMS provider (e.g., SSL Wireless, BulkSMSBD, or Twilio) and wire `SMS_OTP_WEBHOOK_URL` + `SMS_OTP_API_KEY`. Verify live delivery to Grameenphone, Robi, Banglalink, and Teletalk numbers.
3. **Transactional & Marketing Email (`D08`)**: Configure verified SPF/DKIM/DMARC domain and `EMAIL_WEBHOOK_URL` + `EMAIL_WEBHOOK_TOKEN` (AWS SES / Resend / Postmark).
4. **Bangladesh Courier Live Credentials (`D05`)**: Provision live API tokens & webhook signing secrets for **SteadFast**, **Pathao**, and/or **RedX** and validate live webhook signatures.
5. **Cloudflare Turnstile (`C07`)**: Provision site key + secret key and enable `REQUIRE_TURNSTILE=true`.

### B. Production Infrastructure & Observability (`A01`, `A03`, `C11`, `F03`, `F06`)
6. **Managed PostgreSQL 16 + Redis + Object Storage** *(required for multi-instance / high-concurrency production)*: Provision managed PostgreSQL 16, run `scripts/migrate-sqlite-to-postgres.ts`, complete runtime PG repository driver cutover, attach Redis for distributed rate limiting/caching, and move media/digital assets to S3/Cloudflare R2. *(Single-node staging/soft-launch may run on SQLite WAL on a dedicated SSD volume with daily off-site encrypted backups.)*
7. **Off-Site Encrypted Backup Replication & Alerting (`F01`/`F02`/`F03`)**: Schedule daily `scripts/backup-db.sh` synced to off-site encrypted bucket with object versioning, connect structured Pino JSON logs to Cloud Logging / Datadog / Loki, and configure uptime + error-rate alerts.
8. **Production Cron Triggers (`B13`, `D07`)**: Schedule external cron calls to `POST /api/v1/cron/process-jobs` (every 5 min) and `POST /api/v1/admin/outbox/process` (every 1 min).

### C. Governance & Legal Compliance (`F07`, `B15`)
9. **GitHub Branch Protection (`F07` — `BLOCKED_EXTERNAL`)**: Enable branch protection on `main` requiring `.github/workflows/security.yml` to pass, mandatory PR review, and signed/linear commits.
10. **Bangladesh Legal, E-Commerce & NBR Tax Sign-Off (`B15`)**: Obtain local legal & tax counsel sign-off on **Digital Commerce Operation Guidelines 2021** (escrow/refund timelines, seller KYC retention, privacy policy) and **NBR VAT / Mushak-6.3** invoicing obligations before accepting commercial transactions.

---

## 4. Recommended Phased Launch Sequence

1. **Phase 1 — Staging UAT (Ready Now)**: Deploy to single-node staging with TLS, persistent SSD volume, cron jobs, and daily encrypted backups. Complete Admin MFA enrollment and run internal order, COD remittance, KYC, Maker-Checker payout, and partial refund drills.
2. **Phase 2 — Controlled Pilot (Post-Credentials & Legal Sign-Off)**: Complete Section 3A (live SMS/Email/Payment/Courier UAT), Section 3C (branch protection & legal/tax sign-off), and launch invite-only Bangladesh pilot with strict daily backup verification and real-time log monitoring.
3. **Phase 3 — Full Multi-Vendor Scale**: Execute PostgreSQL 16 runtime cutover (`server/db/postgresSchema.sql`), Redis rate-limiting/cache, S3/R2 asset storage, and PostgreSQL `pg_trgm` / FTS search before running major national campaigns (Eid / Pohela Boishakh).
