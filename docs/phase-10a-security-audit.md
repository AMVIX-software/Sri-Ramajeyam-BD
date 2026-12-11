# Phase 10A — Security Audit & Hardening Report

**Date:** 2026-12-11  **Scope:** `chit-fund-BD` (NestJS/Mongoose) and `chit-fund-FD` (Next.js 15)
**Status:** Phase 10A implementation complete. **Not production-ready** (see §6 Release blockers).
Neither folder is a Git repository yet; nothing was committed, pushed or deployed.

Related: [security-configuration.md](security-configuration.md) · [production-readiness-checklist.md](production-readiness-checklist.md) · [database-backup-recovery.md](database-backup-recovery.md) · [phase-10b-testing-plan.md](phase-10b-testing-plan.md)

---

## 1. Summary

| Severity | Found | Fixed | Unresolved |
|---|---|---|---|
| CRITICAL | 1 | 0 | 1 (dependency: MongoDB driver) |
| HIGH | 4 | 1 | 3 (dependencies) |
| MEDIUM | 6 | 5 | 1 (dev/prod DB separation) |
| LOW | 11 | 11 | 0 |
| INFORMATIONAL | 8 | 1 (doc) | 7 (documented) |

No CRITICAL or HIGH vulnerability was found in **application code**. The unresolved CRITICAL/HIGH items
are third-party dependency advisories whose fixes require major-version upgrades (§4).

## 2. Areas verified as sound (no change needed)

- **Passwords:** bcrypt (10–14 rounds, default 12), 72-byte limit enforced, hashes never returned (`toSafeUser`), seed credentials only from env and only in non-production.
- **OTP:** `crypto.randomInt` 6-digit, HMAC-SHA256 bound to phone + purpose, explicit expiry check, attempts limit, resend cooldown, hourly phone/IP limits, atomic single-use consumption (`findOneAndUpdate` with `consumedAt: null`), only ACTIVE MEMBER users, never creates users, OTP not returned in responses, dev logging only when `NODE_ENV=development` **and** `OTP_DEV_LOG_ENABLED=true`; production rejects `OTP_PROVIDER=mock` / OTP logging.
- **JWT / sessions:** separate access/refresh secrets (enforced distinct), issuer + audience validated, `type` claim prevents access↔refresh confusion, every access token bound to a MongoDB session checked on each request together with user ACTIVE status, role read from DB (not token). Refresh tokens HMAC-hashed at rest, rotated atomically, reuse revokes the session, expiry checked explicitly (TTL index is cleanup only). Deactivation, password change and logout revoke sessions.
- **Cookies:** refresh cookie `HttpOnly`, `Secure` in production, `SameSite=Lax`, `Path=/api/v1/auth`, explicit expiry; cleared with matching attributes.
- **Authorization:** global deny-by-default `JwtAuthGuard` + `RolesGuard`; every non-public route carries `@Roles`. All 77 MEMBER-accessible handlers audited for IDOR — 76 enforce ownership via DB relationships (incl. nested resources, list filters and PDF/print/export downloads); 1 low-severity gap fixed (F-08). All approvals, waivers, payments, disbursements, rate changes are ADMIN-only.
- **Mass assignment / NoSQL injection:** global `ValidationPipe` (`whitelist`, `forbidNonWhitelisted`, `transform`); no DTO spread into updates; search regexes escaped; sort fields allowlisted; no `$where` or client-supplied pipelines; pagination capped at 100.
- **Financial integrity:** all cash postings require `Idempotency-Key` (payload-hash bound, unique index, stored inside the same transaction); all postings run in `runInTransaction` (no non-transactional fallback); group/term lock documents + in-transaction balance checks prevent double-spend; ledger validates balanced, safe-integer, non-negative paise entries; no update/delete paths for posted journals; integer paise throughout. **No financial calculation or business rule was changed in Phase 10A.**
- **Exports:** CSV/Excel formula-injection neutralisation (`sanitizeSpreadsheetCell`), safe filenames, `Cache-Control: private, no-store`, receipt HTML fully escaped, logo embedded as data URI.
- **Frontend:** access token kept in memory only; refresh token never readable by JS; no `dangerouslySetInnerHTML`; receipt preview iframe sandboxed without scripts; query cache cleared on logout/session change; 401 retry only for GET or requests with `Idempotency-Key`; timeouts surface "verify status before retrying".

## 3. Findings

| ID | Sev | Repo | File(s) | Description / impact | Fix | Impl. | Verified |
|---|---|---|---|---|---|---|---|
| F-01 | HIGH | BD | `.gitignore`, `atlas-credentials.env` | Atlas onboarding credentials file was **not** matched by ignore rules; the first `git init && git add .` would commit live DB credentials. | Added `*.env`, `.env.*`, `*credentials*`, key/dump/log patterns to both `.gitignore` files. Recommend moving the file into a password manager and deleting it from the project folder. | Fixed | Pattern check (`find`) |
| F-02 | CRITICAL | BD | `package.json` (mongoose 8.24.13 → mongodb 6.20.0) | GHSA-qmhq-mh7j-xr7c (SRV validation can redirect DB traffic, <7.8.0); GHSA-77w5-j825-v4qm (timeout can expose other users' replies, <6.22.0). Mongoose 8 pins `mongodb ~6.20.0`. | Upgrade to mongoose 9 (major) with full regression in Phase 10B. Not forced (`npm audit fix --force` prohibited; out-of-range override untested). | **Unresolved — release blocker** | `npm audit` |
| F-03 | MEDIUM | BD | `auth.module.ts`, `auth.service.ts`, new `providers/disabled-otp.provider.ts` | `OTP_PROVIDER` was ignored — `MockOtpProvider` always wired. With the only production-legal value (`disabled`), OTP requests for real members threw 500 while unknown numbers got 200 → **account enumeration**; in non-production `disabled` still issued mock OTPs. | Provider chosen by config; `disabled` → `DisabledOtpProvider`; OTP request/verify return uniform **503** before any account lookup. | Fixed | Unit test |
| F-04 | MEDIUM | BD | `main.ts`, `env.validation.ts` | No `trust proxy` setting. Behind a proxy all clients share one IP (per-IP login/OTP limits lock out everyone); naive `true` would make IPs spoofable via `X-Forwarded-For`. | `TRUST_PROXY` = `false` or explicit hop count (1–9); `true` rejected. | Fixed | Unit test |
| F-05 | MEDIUM | BD | `env.validation.ts` | Production accepted 16-char/placeholder secrets, http/wildcard/malformed origins, `tls=false` / invalid-cert URIs, and OTP secret reuse. | Production: secrets ≥32 chars + placeholder rejection; origins must be bare `https://` origins; TLS-disabling URI options rejected. All envs: no wildcard/malformed origins; OTP secret distinct from JWT secrets. | Fixed | Unit tests; local `.env` still valid |
| F-06 | MEDIUM | FD | `src/services/api-client.ts` | Two tabs refreshing simultaneously present the same refresh token; backend replay detection then revokes the session (forced logout). | Refresh serialized across tabs with the Web Locks API (falls back to in-tab single-flight). | Fixed | Typecheck/build only — **browser test deferred** |
| F-07 | MEDIUM | FD | `next.config.ts` | No CSP, frame protection, nosniff, referrer or permissions policy. | Added CSP (self + API origin; `unsafe-inline` required by Next.js without nonces; `unsafe-eval` dev-only), `frame-ancestors 'none'`, `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, HSTS in production builds only. | Fixed | Build only — **browser test deferred** |
| F-08 | LOW | BD | `fund-chit-penalties.controller.ts/.service.ts` | `GET /fund-chit/terms/:termId/penalty-configuration` (MEMBER) had no enrollment check; exposed term penalty history incl. approving admin ID. | Member must hold a non-cancelled enrollment in the term; `approvedBy` hidden from members. | Fixed | Typecheck; test DEFERRED |
| F-09 | LOW | BD | `auth.service.ts` | Login skipped bcrypt when the phone was unknown → timing-based account enumeration. | Constant-cost comparison against a random dummy hash. | Fixed | Unit test |
| F-10 | LOW | BD | `auth.service.ts` | `change-password` allowed unlimited current-password guesses with a stolen access token. | MongoDB-backed limit per user (`LOGIN_MAX_ATTEMPTS` / window). | Fixed | Unit test |
| F-11 | LOW | BD | `jwt.strategy.ts`, `session.service.ts`, `auth.service.ts` | Accepted JWT algorithms not pinned. | Sign and verify with `HS256` only. | Fixed | Existing auth tests pass |
| F-12 | LOW | BD | `main.ts` | JSON API responses (private financial data) had no `Cache-Control`. | Global `Cache-Control: no-store` (downloads keep `private, no-store`). | Fixed | Build |
| F-13 | LOW | BD | `pdf-renderer.service.ts` | Headless Chrome rendered with JavaScript enabled, unrestricted network/file access, no timeout (input already escaped; defence in depth). | JS disabled, only `data:`/`about:blank` requests allowed, 30 s timeout. `--no-sandbox` retained (container compatibility) — documented. | Fixed | Synthetic PDF smoke render (`%PDF`, Tamil text) |
| F-14 | LOW | BD | 7 `*query.dto.ts` | Unbounded `search` strings (regex cost). | `@MaxLength(100)`. | Fixed | Typecheck |
| F-15 | LOW | BD | `exports.controller.ts`, `receipts.controller.ts` | PDF/XLSX/CSV generation only under the global 100 req/min limit. | 20 req/min per client on exports and receipt PDF/print. | Fixed | Build |
| F-16 | LOW | BD | `health.*` | `/health` always 200 even when DB is down; no readiness probe. | Added `GET /health/ready` (503 unless MongoDB connected, no config details). `/health` unchanged (used by FD Settings). | Fixed | Existing health spec passes |
| F-17 | LOW | BD | `auth.controller.ts` | `login` / `verify-otp` lacked the Origin check used by refresh/logout (login CSRF). | Same allowed-origin check applied. | Fixed | Typecheck — E2E DEFERRED |
| F-18 | LOW | BD | `http-exception.filter.ts` | Body-parser errors (malformed/oversized JSON) would surface as 500 if routed to the filter. | Mapped to 400/413 with generic message. | Fixed | Typecheck — runtime DEFERRED |
| F-19 | HIGH | BD | `bcrypt@5.1.1` → `@mapbox/node-pre-gyp` → `tar@6` | Multiple tar path-traversal/DoS advisories. Used only at **install time** to fetch the native binary (not runtime-reachable). | Upgrade to `bcrypt@6` (major; hash format compatible) in Phase 10B. | Unresolved | `npm audit` |
| F-20 | HIGH | BD | `exceljs@4.4.0` → `unzipper`, `archiver`, `uuid` | Zip-slip in `unzipper` (read path); app only **writes** workbooks. | Track exceljs upstream / evaluate alternative; no forced downgrade (`audit fix` proposes exceljs 1.7). | Unresolved (low effective risk) | `npm audit` |
| F-21 | HIGH | FD | `zod@3`, `next@15` → `postcss` | zod memory DoS on oversized constrained collections (client-side form validation only); postcss advisories (build-time). | zod 4 / Next 16 are majors — plan with Phase 10B regression. | Unresolved (low effective risk) | `npm audit` |
| F-22 | MEDIUM | BD | `.env` (local) | Local development `MONGODB_URI` points to a remote Atlas cluster; separation of dev / test / production databases not demonstrated. | Use a separate Atlas project/cluster (or local replica set) for dev/test; production DB and user created only in Phase 10C. | Unresolved (owner action) | Config inspection (no values printed) |
| F-23 | INFO | BD | various services | IDOR-audit hardening notes: `findMine` in penalties/fund-interest passes a synthetic ADMIN actor (safe today because `memberId` is preset); member statement & member dashboard load some penalty-adjustment / advance-allocation documents unscoped and filter in memory (no leak, performance risk); 404-before-403 existence oracle on group/term IDs. | Refactor in a later phase. | Documented | — |
| F-24 | INFO | BD | `fund-chit/early-exit` | Member-supplied `requestDate` may be back-dated (only "not in future" is checked), affecting completed-cycle interest cap; admin review follows. **Business rule — needs owner decision**, not changed. | Owner to confirm whether to clamp to today for members. | Documented | — |
| F-25 | INFO | BD | `app.module.ts` | `@nestjs/throttler` uses in-memory storage (per instance); auth limits use MongoDB. | Acceptable for a single instance; multi-instance needs a MongoDB throttler store (no Redis). | Documented | — |
| F-26 | INFO | BD | — | No scheduled jobs exist: obligations, interest, penalties and maturity generation are admin-triggered and idempotent (unique constraints). No always-on scheduler is required. | Document in Phase 10C hosting decision. | Documented | — |
| F-27 | INFO | BD | `app.module.ts` | Mongoose `autoIndex` is on: indexes are built at startup (non-destructive; never drops). | Preflight index review before first production start (see backup doc). | Documented | — |
| F-28 | INFO | FD | `ReceiptWorkspace.tsx` | `window.open(..., "noopener")` returns `null` in modern browsers, so receipt "Print" likely always shows the pop-up-blocked toast (functional, not security). | Verify in Phase 10B. | Documented | — |
| F-29 | INFO | FD | `docs/SECURITY.md` | Described access tokens in cookies (outdated). | Corrected + linked here. | Fixed | — |
| F-30 | INFO | root | `Chit-Fund-App/.next` | Stray Next.js build cache at the workspace root (outside both repos). | Safe to delete manually. | Documented | — |

## 4. Dependency audit (`npm audit`, 2026-12-11, registry reachable)

| Repo | Scope | Critical | High | Moderate | Notes |
|---|---|---|---|---|---|
| BD | `--omit=dev` | 3 | 4 | 6 | mongodb/mongoose (F-02), tar via bcrypt (F-19), exceljs chain (F-20) |
| BD | all | 3 | 4 | 26 | + jest / @nestjs/cli tooling (dev-only) |
| FD | `--omit=dev` | 0 | 2 | 1 | zod, next→postcss (F-21) |
| FD | all | 0 | 2 | 19 | + jest tooling (dev-only) |

All available fixes are semver-major; `npm audit fix --force` was **not** run and lockfiles are unchanged.

## 5. Verification results

| Command | Repo | Result |
|---|---|---|
| `npx tsc --noEmit` | BD | PASSED |
| `npm run lint` | BD | PASSED |
| `npm run build` | BD | PASSED |
| `npx jest src/config/env.validation.spec.ts src/modules/auth src/modules/health src/common/utils/auth-utils.spec.ts src/modules/reports/utils/reporting.util.spec.ts` | BD | PASSED (5 suites, 37 tests) |
| `npx jest src/modules/exports` | BD | PASSED (2 tests) |
| Synthetic PDF render via compiled `PdfRendererService` | BD | PASSED (`%PDF`, 25 KB) |
| `validateEnv` against local `.env` (values not printed) | BD | PASSED |
| `npm run lint` / `npx tsc --noEmit` / `npm run build` | FD | PASSED / PASSED / PASSED |
| `npm audit --omit=dev`, `npm audit` | BD, FD | Ran — findings above |
| Full backend unit suite, `test:e2e` (backend), Playwright E2E, browser checks | both | **NOT RUN — deferred to Phase 10B** |

## 6. Production release blockers

1. **Member authentication:** no approved OTP delivery channel. Production must run `OTP_PROVIDER=disabled` (member login returns 503). WhatsApp Business integration / alternative requires owner approval.
2. **F-02** MongoDB driver advisories → mongoose 9 upgrade + regression.
3. **Deferred Phase 9 E2E** (Test 5 failing → patched, unverified) and full **Phase 10B** system testing, incl. browser verification of CSP and cross-tab refresh.
4. **Hosting topology** (Phase 10C): HTTPS origins, cookie SameSite strategy, `TRUST_PROXY`, Atlas network access, separate production DB/user (F-22).
5. **Backup/restore** not yet tested (see backup doc).
6. **Legal, regulatory, accounting and privacy approvals** — technical hardening does not establish compliance; `REAL_MONEY_OPERATIONS_ENABLED` stays `false`; initial deployment, if any, should be a synthetic-data demonstration.

## 7. Changed files

**Backend (`chit-fund-BD`)**
- Modified: `src/config/env.validation.ts`, `src/config/app.config.ts`, `src/main.ts`, `src/app.module.ts`, `src/common/filters/http-exception.filter.ts`, `src/modules/auth/{auth.controller,auth.service,auth.module}.ts`, `src/modules/auth/services/session.service.ts`, `src/modules/auth/strategies/jwt.strategy.ts`, `src/modules/fund-chit/penalties/fund-chit-penalties.{controller,service}.ts`, `src/modules/exports/pdf/pdf-renderer.service.ts`, `src/modules/exports/exports.controller.ts`, `src/modules/receipts/receipts.controller.ts`, `src/modules/health/health.{controller,service}.ts`, `src/modules/{receipts,payments,groups,users,members,collections}/dto/*-query.dto.ts`, `src/modules/reports/dto/common-report-query.dto.ts`, `.gitignore`, `.env.example`
- Created: `src/modules/auth/providers/disabled-otp.provider.ts`, `src/config/env.validation.spec.ts`, docs listed above

**Frontend (`chit-fund-FD`)**
- Modified: `next.config.ts`, `src/services/api-client.ts`, `.gitignore`, `docs/SECURITY.md`
- Workspace root: `CLAUDE.md` (created)
