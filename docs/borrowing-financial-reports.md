# Phase 6 — Borrowing Financial Reports & Consolidated Elimination (`ReportsModule`)

## 1. Endpoints (Admin Only)
- `GET /api/v1/groups/:id/borrowing-summary` — Approved principal, external vs inter-group borrowings, drawdown left, principal repaid, receivables, accrued/paid/outstanding/overdue interest, actual/reserved/available cash.
- `GET /api/v1/reports/borrowings` — Portfolio balances across agreements & sources.
- `GET /api/v1/reports/monthly-borrowings` — Group-level monthly opening/closing principal, external/internal inflows, repayments, interest accrued vs paid, internal recoveries, and funding source breakdown.
- `GET /api/v1/reports/interest` — Monthly/historical interest obligations, rounding snapshots, overdue tracking, and manual allocation history.
- `GET /api/v1/reports/principal-repayments` — Principal repayment history with `principalBeforePaise`, `principalAfterPaise`, `interestEffectFromPeriod`, ledger, and voucher links.
- `GET /api/v1/reports/inter-group-funding` — Shared internal agreements and transfer totals.
- `GET /api/v1/reports/financial-liabilities` — Group cash vs external liabilities, internal payables/receivables, and interest payable/receivable.
- `GET /api/v1/reports/consolidated` — Aggregates cash and external borrowing liabilities across all groups while eliminating reciprocal internal balances (`1201`/`2202`, `1202`/`2302`, `4101`/`5102`, internal cash transfers) and flagging any variance in `reconciliationErrors`.
- `GET /api/v1/reports/reconciliation` — Dry-run invariant check across agreements, receipts, repayments, interest allocations, double-entry journals, consolidated elimination, and vouchers.
