# Production Readiness Checklist

Legend: ✅ done & verified · 🟡 done, verification deferred · ⛔ open blocker · ⬜ Phase 10B/10C task
**Overall: NOT production-ready.** Ready to begin Phase 10B system testing.

## Security (Phase 10A)
- ✅ Production env validation (secrets, origins, TLS URI, mock OTP, OTP logging, synthetic/real-money flags)
- ✅ OTP provider fail-closed (`OTP_PROVIDER=disabled` → 503, no enumeration)
- ✅ JWT HS256 pinned; access/refresh separation; session-bound tokens; refresh rotation + reuse detection
- ✅ Login timing equalised; change-password rate-limited
- ✅ `TRUST_PROXY` explicit hop count
- ✅ API `Cache-Control: no-store`; HSTS production-only
- ✅ IDOR audit of all MEMBER routes; penalty-configuration gap fixed
- ✅ PDF renderer sandboxed (no JS, no network, timeout)
- ✅ `.gitignore` covers env/credential/dump/log/Playwright-auth files
- 🟡 Frontend CSP & security headers (build passes; browser verification in 10B)
- 🟡 Cross-tab refresh lock (browser verification in 10B)
- ⛔ MongoDB driver advisories → mongoose 9 upgrade + regression (F-02)
- ⬜ bcrypt 6, exceljs, zod 4 / Next 16 upgrade evaluation (F-19–F-21)

## Authentication
- ⛔ Approved production member-authentication channel (WhatsApp Business or owner-approved alternative). Until then member login is unavailable in production.
- ⬜ Production admin account created via a controlled procedure (no seed script, strong unique password)

## Testing (Phase 10B)
- ⛔ Deferred Phase 9 E2E (5 specs; Test 5 patched but unverified) — see `chit-fund-FD/docs/phase-9-pending-e2e-testing.md`
- ⬜ Full system testing per [phase-10b-testing-plan.md](phase-10b-testing-plan.md)
- ⬜ Isolated backup restore test

## Hosting (Phase 10C)
- ⬜ HTTPS for web and API; final origins in `FRONTEND_URL`
- ⬜ Cookie topology decision (same-site recommended) — see security-configuration §3
- ⬜ `TRUST_PROXY` set to actual hop count
- ⬜ Separate production Atlas cluster, least-privilege user, network allowlist (F-22)
- ⬜ Chrome/Chromium available for PDF rendering; API runs as non-root
- ⬜ Readiness probe → `/api/v1/health/ready`
- ⬜ Single API instance (in-memory throttler) or MongoDB throttler store
- ⬜ No scheduler needed (all generation is admin-triggered), confirm with owner
- ⬜ Backup automation + encrypted storage

## Legal, accounting & operations (owner)
- ⛔ Chit fund registration / regulatory applicability (e.g. Chit Funds Act 1982 & state rules), savings collection, fund distribution/lending, external & inter-group borrowing
- ⛔ Accounting policy & tax treatment sign-off (required before `REAL_MONEY_OPERATIONS_ENABLED=true`)
- ⛔ Privacy notice, member consent, data-retention policy (DPDP Act 2023), receipt/statement requirements
- ⬜ WhatsApp Business account eligibility
- ⬜ Decision on early-exit `requestDate` back-dating (audit F-24)

Initial deployment, if any, should be a **synthetic-data demonstration environment** with real-money operations disabled.
