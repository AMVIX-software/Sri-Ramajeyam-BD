# Dashboard Aggregation Architecture

## Consolidated Overview Endpoints
- **Admin Dashboard**: `GET /api/v1/dashboard/admin/overview` (`Roles(UserRole.ADMIN)`)
- **Member Dashboard**: `GET /api/v1/dashboard/member/overview` (`Roles(UserRole.MEMBER, UserRole.ADMIN)`)
- Legacy section endpoints (`/dashboard/admin/summary`, `/financial-summary`, `/collection-trends`, etc., and `/dashboard/member/*`) remain intact for backward compatibility and share the optimized aggregation helpers.

## Request Reduction
- **Admin Dashboard**: Consolidated from **8 initial REST requests** (1 `/groups?limit=100` + 7 `/dashboard/admin/*` calls) to **1 initial REST request** (`GET /api/v1/dashboard/admin/overview`).
- **Member Dashboard**: Consolidated from **3 initial REST requests** (`/summary`, `/upcoming-payments`, `/recent-transactions`) to **1 initial REST request** (`GET /api/v1/dashboard/member/overview`).

## Snapshot Consistency & Versioning
- `DashboardSnapshotService` maintains a monotonic `DASHBOARD_SNAPSHOT` sequence counter in MongoDB `counters`.
- Every committed business event increments the snapshot version post-commit; `/overview` returns `{ version, generatedAt, asOfDate, ... }` so all cards and charts render from a consistent cutoff and Socket.IO clients can reconcile missed updates on reconnect.

## Server-Side MongoDB Aggregations
- Replaced full-collection `.find().exec()` + in-memory `.reduce()` loops in `AdminDashboardService` with MongoDB `$group` and `$facet` pipelines:
  - `getOperationalSummary`: `$group` on `members`, `groups`, `fund_chit_terms`, `maturity_settlements`, `fund_chit_settlements`; `$facet` (`counts` + distinct `memberId`s) on `enrollments` and `fund_chit_enrollments`.
  - `getFinancialSummary`: server-side `$sum` aggregations via `aggregateSum()` across `payments`, `fund_chit_payments`, `fund_interest_payments`, `fund_chit_penalty_payments`, `monthly_obligations`, `fund_chit_obligations`, `fund_chit_penalties`, `fund_agreements`, `borrowings`, `borrowing_interest_dues`, `maturity_settlements`, `fund_chit_settlements`, and active `fund_reservations`.
  - `getCollectionTrends`, `getCashFlowTrends`, `getIncomeExpenseTrends`: MongoDB date/account `$group` pipelines returning per-day/per-cycle buckets instead of hydrating full transaction documents.
  - `MemberDashboardService`: single member lookup per `/overview` request, `.lean()` + projection on `upcomingPayments` and `recentTransactions`, and MongoDB `$sum` aggregations for payment/payout/advance totals.
- Added compound indexes on `monthly_obligations` (`{ groupId: 1, dueDate: 1, paymentStatus: 1 }`, `{ memberId: 1, paymentStatus: 1, dueDate: 1 }`) and `payments` (`{ groupId: 1, status: 1, paymentDate: -1 }`).

## Frontend Hooks
- [`useAdminDashboardOverview`](../chit-fund-FD/src/hooks/useDashboardOverview.ts)
- [`useMemberDashboardOverview`](../chit-fund-FD/src/hooks/useDashboardOverview.ts)
- Error states render explicit `<ErrorState onRetry={...} />` rather than false zero balances.
