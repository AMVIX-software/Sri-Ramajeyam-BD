# Dashboard & Search Performance Results (Synthetic Test Environment)

Measured against an isolated in-memory MongoDB replica set (`MongoMemoryReplSet`, single node) running the NestJS API locally over HTTP (`test/bulk-enrollment-realtime.e2e-spec.ts`) with **2,004 synthetic members**, active & draft Regular Chit groups, multi-chit bulk enrollments, generated monthly obligations, and posted/reversed payments.

## 1. Initial HTTP Request Count (Dashboard Load)

| Dashboard | Before (Initial Stat/Data Requests) | After (Initial Overview Request) | Reduction |
|---|---:|---:|---:|
| Admin Dashboard (`/admin/dashboard`) | 8 requests (`/groups?limit=100` + 7 `/dashboard/admin/*` endpoints) | **1 request** (`GET /api/v1/dashboard/admin/overview`) | **-87.5%** (8 → 1) |
| Member Dashboard (`/member/dashboard`) | 3 requests (`/summary`, `/upcoming-payments`, `/recent-transactions`) | **1 request** (`GET /api/v1/dashboard/member/overview`) | **-66.7%** (3 → 1) |

*(Authentication/bootstrap calls such as `/auth/refresh`, `/auth/me`, and `/members/me` are excluded from dashboard-stat counts.)*

## 2. Measured Response Times (Synthetic `MongoMemoryReplSet`)

| Operation | Measured Latency | Notes |
|---|---:|---|
| `GET /api/v1/dashboard/admin/overview` (1 request) | **19.8 ms** | Single HTTP round-trip; resolves groups once, executes MongoDB `$group`/`$facet` aggregations in parallel |
| Legacy 8 Admin calls in parallel (`Promise.all`) | **24.6 ms** (local loopback) | Over public internet/Render free tier, 8 round-trips also multiply TLS/cold-start/CORS overhead and render staggered cards |
| `GET /api/v1/dashboard/member/overview` (1 request) | **6.4 ms** | Single member lookup + parallel `$sum` aggregations and `.lean()` projections |
| Legacy 3 Member calls in parallel (`Promise.all`) | **9.9 ms** (local loopback) | Eliminates 2 redundant `resolveMemberForActor` DB queries and 2 extra HTTP round-trips |
| `GET /api/v1/members/search?q=Synthetic&limit=20` (over 2,004 members) | **23 ms** (full multi-query test) | Indexed prefix scan on `{ status: 1, searchPrefixes: 1 }` + keyset cursor `{ name: 1, _id: 1 }` |
| `POST /api/v1/groups/:id/enrollments/bulk` (3 members, 6 chits, 12 obligations) | **47 ms** (incl. idempotency replay & conflict check) | Single transaction, 2 atomic `$inc` counter reservations, `insertMany` for enrollments & obligations |

## 3. MongoDB Query & Memory Improvements
- Eliminated unbounded `.find().exec()` full-collection hydration in `AdminDashboardService.getOperationalSummary`, `getFinancialSummary`, `getCollectionTrends`, `getCashFlowTrends`, and `getIncomeExpenseTrends` in favor of server-side `$group` and `$facet` pipelines.
- Eliminated 7 duplicate `resolveMatchingGroupIds` queries on Admin Dashboard load and 2 duplicate `resolveMemberForActor` queries on Member Dashboard load.
- Replaced full `members` collection fetch (`limit=100` client dropdown) in the Enroll modal with cursor-paginated `limit=20` index-backed `/members/search`.
- Real-time Socket.IO events push compact invalidation payloads (`~150 bytes`) with `350ms` frontend coalescing instead of triggering per-card polling intervals.

## 4. Limitations of Local Synthetic Benchmark
- Local loopback (`127.0.0.1`) latency (`~0.5–1ms` RTT) understates real-world network savings vs hosted Netlify → Render + MongoDB Atlas M0 (`~40–120ms` RTT per request, where reducing 8 calls to 1 saves 7× network RTTs).
- Production/staging Atlas M0 dataset timings should be re-verified after deployment.
