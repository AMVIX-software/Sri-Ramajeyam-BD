# Database Security, Backup & Recovery Plan

**Status:** Proposed procedures. Nothing in this document has been executed or tested yet. Restore testing is scheduled for Phase 10B in an **isolated** environment.

## 1. Access policy (production, to be created in Phase 10C)

- Separate Atlas projects/clusters (or at minimum databases + users) for **development**, **test**, and **production**. Current local `.env` points at a remote Atlas cluster: confirm it is not the future production cluster (audit F-22).
- Dedicated application user with `readWrite` on the application database only — no `atlasAdmin`, no cluster-wide roles. Separate, rarely-used admin user for index/maintenance work.
- Network access: restrict to the hosting provider's egress IPs. If the host has no static egress IPs, `0.0.0.0/0` is a **documented risk** (credentials + TLS become the only barrier); evaluate private endpoints/peering or a host with static IPs in Phase 10C.
- TLS always on (Atlas default; invalid certificates are rejected by config/validation).
- Rotate the DB password on any suspected exposure and at least when staff with access change. The `atlas-credentials.env` onboarding file should be moved into a password manager and deleted from the project folder.
- Transactions require a replica set (Atlas clusters, including the free tier, are replica sets).

## 2. Indexes

Existing schemas define unique/compound indexes for phone numbers, entity codes, idempotency keys (`operationKey` unique), obligations, payouts, interest/penalty records, and TTL indexes **only** for temporary security records (`sessions`, `otprequests`, `ratelimits` — `expiresAt`). No TTL exists on financial history; validity is always checked explicitly in queries.

Mongoose `autoIndex` builds missing indexes at startup; it never drops indexes. **Preflight before first production start / any upgrade:**
1. Compare `db.<collection>.getIndexes()` with schema definitions on a restored copy.
2. Check for duplicates that would make a new unique index fail (`$group` by key, `count > 1`).
3. Never run `syncIndexes()` / `dropIndexes()` against a populated database without review.

## 3. Backup options

| Option | Availability | Notes |
|---|---|---|
| Atlas Cloud Backup (snapshots + point-in-time) | Dedicated (M10+) clusters only — paid | Best RPO; out of scope while "no paid services" applies |
| Atlas Flex/Shared snapshots | Tier-dependent; verify current Atlas plan docs before relying on it | Do **not** assume the free M0 tier provides automated backups |
| `mongodump --uri ... --gzip --archive` (logical) | Any tier, run from an operator machine/CI | Uses read access; dump is consistent per collection only — run during a quiet window, or with `--oplog` on self-hosted replica sets |

Proposed (no-cost) procedure:
1. Daily `mongodump --gzip --archive=<date>.archive` using a **read-only backup user**.
2. Encrypt immediately (`age`/`gpg`) with a key held by the owner; never store unencrypted dumps; never commit them (ignored by `.gitignore`).
3. Store in two locations with restricted access (e.g. owner-controlled encrypted cloud drive + offline disk).
4. Retention: 7 daily, 4 weekly, 12 monthly (adjust to legal record-retention advice).
5. Backups contain personal and financial data — creating one from real data requires owner authorization.

**Targets (proposed):** RPO ≤ 24 h (logical dumps), RTO ≤ 4 h. Paid point-in-time backup would reduce RPO to minutes.

## 4. Restore procedure (never into the live database)

1. Provision an isolated restore cluster/database.
2. `mongorestore --gzip --archive=<file> --nsFrom 'prod.*' --nsTo 'restore_check.*'`.
3. Start a backend instance pointed at the restore DB (`NODE_ENV=test`, mock OTP, no real users notified).
4. Verify: document counts per collection; index presence; run read-only reconciliation (`npm run reconcile:phase4:dry-run`, `reconcile:phase6:dry-run`, reports reconciliation endpoint); ledger debit = credit per group; spot-check receipts and statements.
5. Record timings (RTO) and the dump timestamp (RPO) in the Phase 10B report; destroy the restore environment.

## 5. Interrupted operations

All financial postings run inside MongoDB transactions with idempotency records written in the same transaction. A crash or shutdown mid-request aborts the transaction (no partial posting); the client may safely retry with the **same** `Idempotency-Key`. Operators should confirm status in the UI before re-submitting with a new key.

## 6. Staging backup & restore (Phase 10C)

Applies to the synthetic-data Atlas **staging** project only. **Not performed** — the restore drill remains **PENDING** until separately authorised.

- **Atlas M0 snapshots:** documented as private preview (daily, last 4 kept, no on-demand). Do not rely on them; treat logical dumps as the backup of record.
- **Logical backup** (owner machine, MongoDB Database Tools installed):
  `mongodump --uri "<STAGING_URI_WITH_BACKUP_USER>" --db sri_ramajeyam_staging --gzip --archive=sr-staging-$(date +%F).archive`
  using the read-only `sr_staging_backup` user. Type the URI in the shell (or use `--config` with a file outside the repo, permission 600); never commit it.
- **Storage:** encrypted disk or encrypted archive in owner-controlled storage; keep ≥ 7 dated archives; never in Git, never in a public bucket.
- **Restore (isolated only):** to a *different* database name, e.g.
  `mongorestore --uri "<RESTORE_TARGET_URI>" --gzip --archive=<file> --nsFrom 'sri_ramajeyam_staging.*' --nsTo 'sr_restore_check.*'`
  Never restore over the live staging or any production database.
- **Verification checklist:** collection counts match the dump log; indexes present (`getIndexes()` vs schemas, incl. new `notifications`, `announcements`, `organization_settings`, `user_preferences`); start a local backend against `sr_restore_check` (`NODE_ENV=development`, mock OTP); trial balance debits = credits; reconciliation report clean; spot-check 3 receipts; record dump time (RPO) and restore duration (RTO); drop `sr_restore_check` afterwards.
- **Credentials:** backup user is read-only; rotate its password after any suspected exposure.
