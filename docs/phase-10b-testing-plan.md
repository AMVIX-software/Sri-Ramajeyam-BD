# Phase 10B — Complete System Testing Plan

Use **synthetic data only**, in isolated databases (`MongoMemoryReplSet` via `chit-fund-FD/tests/e2e/run-e2e-with-backend.mjs`, or a dedicated test Atlas database). Never point tests at a database holding real records. Record each item as PASSED / FAILED / BLOCKED / NOT RUN; never mark unexecuted tests as passed.

## 0. Preconditions
- Rebuild both apps (`chit-fund-BD`: `npm run build`; `chit-fund-FD`: `npm run build`).
- Preserve existing artifacts: `chit-fund-FD/test-results/`, `tests/e2e/.screenshots/`.
- Decide whether the mongoose 9 upgrade (audit F-02) lands **before** 10B so regression covers it (recommended).

## 1. Deferred Phase 9 E2E (carry-over)
From `chit-fund-FD/docs/phase-9-pending-e2e-testing.md`:
1. Full green run of all 5 specs in `tests/e2e/phase9-integration.spec.ts` (Test 5: member OTP → dashboard revisit → logout → post-logout 401).
2. `pageerror` assertion empty on all visited routes.
3. Secondary admin flows: payment reversal (reason + Idempotency-Key); payout request → approval → reservation → disbursement → contribution increment; borrowing drawdown → interest → principal repayment; Fund Chit penalty waiver/reduction, savings-interest review, maturity settlement, early exit.
4. Responsive checks (360/390/768/1024/1440 px) on the routes listed there.

## 2. Phase 10A verification (new)
| # | Test | Type | Status |
|---|---|---|---|
| S1 | CSP: no console CSP violations on login, dashboards, charts (Recharts), receipts preview (srcDoc iframe), print, PDF/XLSX/CSV downloads | Browser | NOT RUN |
| S2 | Two tabs open → expire access token → both refresh → user stays logged in (Web Locks) | Browser | NOT RUN |
| S3 | Login/refresh/logout from a foreign `Origin` → 403 | API | NOT RUN |
| S4 | `OTP_PROVIDER=disabled` → request/verify OTP return 503 for known and unknown numbers | API | Unit PASSED; API NOT RUN |
| S5 | Production-mode startup with unsafe env values is refused (each guard) | Unit | PASSED (env.validation.spec) |
| S6 | `TRUST_PROXY=1` behind a test proxy: per-IP limits use client IP; spoofed `X-Forwarded-For` without proxy ignored | API | NOT RUN |
| S7 | `/health/ready` → 503 with DB stopped, 200 when connected | API | NOT RUN |
| S8 | Malformed JSON → 400, >100 kB body → 413 (generic message) | API | NOT RUN |
| S9 | Member requests penalty-configuration of a term without enrollment → 403; admin `approvedBy` hidden for members | API | NOT RUN |
| S10 | PDF receipts/statements in English & Tamil render identically after hardening | Browser/API | Smoke PASSED; visual NOT RUN |
| S11 | Exports throttle: 21st export within 60 s → 429 | API | NOT RUN |
| S12 | Change-password: 6th wrong current password → 429 | Unit/API | Unit PASSED; API NOT RUN |

## 3. Security regression suite (prepare as backend e2e specs under `chit-fund-BD/test/`)
Unauthorized access (no/invalid/expired token, revoked session, inactive user) · role escalation (member → admin routes, member-supplied `role`/`status` fields rejected by whitelist) · IDOR on every MEMBER route incl. receipt PDF/print and statement exports · OTP replay, wrong-OTP lockout, resend cooldown · NoSQL injection (`{"$gt":""}` in body/query → 400) · mass assignment of protected fields · duplicate financial posting with same Idempotency-Key (same payload → same result; different payload → 409) · concurrent payout disbursement / fund distribution against limited cash (exactly one succeeds) · CSV formula injection (`=`, `+`, `-`, `@` names) · rate limits (login, OTP, exports).

## 4. Functional & financial regression
Run the full backend unit suite and existing backend e2e (`npm run test:e2e`, MongoMemoryReplSet) once; verify confirmed business rules (Regular Chit payout by actual month, borrowing calendar-month interest and ceiling rounding, Fund Chit schedules/interest/maturity) via the existing phase specs and `docs/fund-chit-testing-guide.md`, `docs/phase-8-testing-guide.md`.

## 5. Read-only reconciliation & restore test
Restore a synthetic backup into an isolated DB and run reconciliation dry-runs (see `database-backup-recovery.md` §4).

## 6. Out of scope
Load testing and penetration testing against live services (only with written authorization and a dedicated environment), deployment (Phase 10C).
