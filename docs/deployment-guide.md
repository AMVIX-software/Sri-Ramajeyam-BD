# Deployment Guide — Staging (synthetic data only)

Status: **STAGING_CONFIGURATION_READY · not deployed · PRODUCTION_BLOCKED.** Every step below is an owner action. Nothing in the repositories deploys, creates accounts or changes cloud settings automatically. Stop and confirm before each external step.

Related: [hosting-provider-comparison.md](./hosting-provider-comparison.md) · [deployment-environment-variables.md](./deployment-environment-variables.md) · [final-release-readiness.md](./final-release-readiness.md) · [database-backup-recovery.md](./database-backup-recovery.md)

## What staging can and cannot do (by design, not a bug)

| Works on staging | Not available on staging (test locally instead) |
|---|---|
| Admin password login, users, members, Regular Chit groups/enrollments/obligations/payments/payouts/maturity, reports, receipts (HTML/print), Excel/CSV, announcements, notifications, settings, EN/TA | **Member OTP login** (`OTP_PROVIDER=disabled` → 503; mock OTP is refused in production) |
| | **Fund Chit financial postings and inter-group funding** (compliance gate: disabled whenever `NODE_ENV=production` until legal/accounting sign-off) |
| | **Server-side PDF** (no Chromium on Render's native Node runtime) |

Member, Fund Chit and PDF manual testing therefore continues on the **local** environment with `OTP_PROVIDER=mock` against a dedicated synthetic database. Enabling them on hosted staging would require either a new, explicitly approved "staging" mode in code or a paid host — both are owner decisions; neither is implemented.

## Architecture

```
Browser ──HTTPS──> https://<FRONTEND_HOST>  (Netlify, Next.js)
                     └─ /api/v1/*  ── Next.js rewrite (server-side proxy) ──HTTPS──> https://<BACKEND_HOST>/api/v1/*  (Render, NestJS)
                                                                                         └─ TLS ──> MongoDB Atlas (staging cluster)
```

- The browser only talks to the frontend origin. The refresh token cookie (`sr_refresh_token`, HttpOnly, Secure, SameSite=Lax, path `/api/v1/auth`) is therefore first-party; it would **not** be sent cross-site between `*.netlify.app` and `*.onrender.com` (different registrable domains), and third-party cookies are increasingly blocked anyway.
- The proxy only forwards; the backend still enforces JWT auth, roles, member ownership, the `Origin` allow-list on login/refresh (`FRONTEND_URL`), rate limiting and idempotency.
- Direct cross-origin mode (absolute `NEXT_PUBLIC_API_BASE_URL`) remains the local-development default and is unchanged.
- Responses carry `Cache-Control: no-store`; protected pages are client-rendered behind the auth gate, so no private data is cached at the CDN. Verify in the browser (inventory #65).

## Step-by-step

1. **Review changes.** Read `phase-10c-implementation.md` and the diffs in both repos.
2. **Initialise Git (both folders are not yet repositories)** and check ignored files before the first commit: `git status --ignored` must list `.env`, `.env.local`, `atlas-credentials.env`, `node_modules/`, `dist/`, `coverage/`, `.next/`, `test-results/`, `playwright-report/`. Never commit them.
3. **Secret scan before pushing:** `git grep -nE "mongodb(\+srv)?://[^<]|JWT_(ACCESS|REFRESH)_SECRET=.+|OTP_HASH_SECRET=.+|BEGIN (RSA|OPENSSH) PRIVATE KEY"` must return nothing. If anything real was ever committed, rotate that credential (Atlas user password, JWT/OTP secrets) — do not rely on history rewriting.
4. **Create two private GitHub repositories** (`chit-fund-FD`, `chit-fund-BD`); commit and push **only after owner approval**.
5. **Atlas staging database** — new Atlas *project* (separate from development and future production), one M0 cluster, database name `sri_ramajeyam_staging`.
6. **Database user:** dedicated user `sr_staging_app`, role `readWrite` on `sri_ramajeyam_staging` only (no `atlasAdmin`, no access to other DBs); generated password. Separate read-only user `sr_staging_backup` (`read` on the same DB) for `mongodump`.
7. **Network access:** Render free has no fixed egress IP. Options: (a) owner accepts `0.0.0.0/0` for this synthetic-only cluster (TLS + strong credentials remain), or (b) keep staging local. Never apply (a) to a cluster holding real data. Do not change Atlas network settings without explicit approval.
8. **Backend (Render):** New → Blueprint → select `chit-fund-BD` (uses `render.yaml`: Singapore, free plan, `autoDeploy: false`, build `npm ci --include=dev && npm run build`, start `npm run start:prod` → `node dist/main`, health `/api/v1/health/ready`). Enter the `sync: false` secrets (`MONGODB_URI`, `FRONTEND_URL`, three fresh secrets). Leave `FRONTEND_URL` as a placeholder until step 11, then update it.
9. **Indexes:** Mongoose builds the schema indexes on first start against the empty staging DB. Do not run `syncIndexes`; never point this service at an existing database.
10. **First admin:** the seed script refuses `NODE_ENV=production`. From the owner's machine only: `NODE_ENV=development MONGODB_URI=<staging URI> ADMIN_SEED_NAME=… ADMIN_SEED_PHONE=… ADMIN_SEED_PASSWORD=… npm run seed:admin` (values from a password manager, typed into the shell, not saved to files). Use a synthetic phone number.
11. **Frontend (Netlify):** import `chit-fund-FD` (uses `netlify.toml`, Node 22). Environment: `NEXT_PUBLIC_APP_URL=https://<FRONTEND_HOST>`, `NEXT_PUBLIC_API_BASE_URL=/api/v1`, `BACKEND_PROXY_ORIGIN=https://<BACKEND_HOST>`. Disable auto-publishing for branch deploys to conserve credits.
12. **Allowed origins:** set backend `FRONTEND_URL=https://<FRONTEND_HOST>` exactly (no trailing slash) and redeploy the backend.
13. **Release gate check:** confirm `OTP_PROVIDER=disabled`, `SWAGGER_ENABLED=false`, `REAL_MONEY_OPERATIONS_ENABLED=false`, `WHATSAPP_ENABLED=false`, distinct secrets — the service refuses to start otherwise.
14. **Deploy** (manual deploy buttons) only when gates pass.
15. **Minimal health verification:** `GET https://<BACKEND_HOST>/api/v1/health` → 200; `/health/ready` → 200 with DB up; open `https://<FRONTEND_HOST>/login`, admin login, reload page (refresh cookie works through proxy), logout.
16. **Record URLs** in the owner's private notes (not in the repo).
17. **Begin owner-led manual testing** with `manual-testing-inventory.md` (synthetic data only).

## Scheduled financial processing (unchanged: no scheduler)

There are no cron jobs, and none were added. Startup and cold starts never generate financial records.

| Action (admin, idempotent) | Period | Duplicate protection | Catch-up |
|---|---|---|---|
| Generate Regular Chit obligations | each month after the due date window opens | unique obligation per enrollment+month | re-run; existing months skipped |
| Generate Fund Chit obligations / calendar | per term activation and cycle | unique per enrollment+cycle | re-run |
| Generate borrowing interest dues | per interest period | unique `(borrowingId, interestPeriod)` | re-run per missed period |
| Generate fund interest dues | per cycle | unique per agreement+cycle | re-run |
| Assess penalties | after effective payment deadlines | unique `(sourceType, sourceObligationId, assessmentCycleNumber)` | re-run |
| **New:** in-app payment reminders (`POST /notifications/reminders/generate`, Admin → Notifications) | daily or as needed | one reminder per member per IST day (`dedupeKey`) | re-run safely; no SMS/WhatsApp |

Automating these later needs an approved scheduler calling the same endpoints with an admin service identity — owner decision.

## Files, PDFs and exports on free hosting

- All exports (PDF, Excel, CSV) are generated in memory and streamed with `Content-Disposition`; nothing is written to persistent disk, so ephemeral filesystems are fine. Receipt/export endpoints keep their authorization and member-ownership checks.
- Tamil text in PDFs relies on system fonts inside the Chromium environment → only relevant where Chromium exists (local/paid Docker).
- `REPORT_EXPORT_MAX_ROWS` bounds memory on 512 MB instances; very large exports may still hit request timeouts during cold start.
- No paid object storage was introduced; the logo comes from `BUSINESS_LOGO_PATH` (leave empty on staging).
