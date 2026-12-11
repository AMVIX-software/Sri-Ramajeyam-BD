# Phase 6 — External Borrowing Agreements (`BorrowingsModule` & `FundingSourcesModule`)

## 1. Funding Sources (`funding_sources`)
- Registered by Admin (`INDIVIDUAL` or `ORGANIZATION`) with auto-generated unique codes (`FDS-0001`).
- Tracks `activeBorrowingCount`, `outstandingPrincipalPaise`, and `outstandingInterestPaise`.
- Inactive funding sources (`INACTIVE`) cannot originate new agreements; historical agreements remain intact without hard deletion.

## 2. Agreement Lifecycle & Balance Invariants
Each agreement tracks three orthogonal statuses cleanly:
- **`agreementStatus`:** `PENDING` -> `APPROVED` -> `ACTIVE` -> `PRINCIPAL_REPAID` -> `CLOSED` (or `CANCELLED` only while 0 financial receipts exist).
- **`receiptStatus`:** `NOT_RECEIVED` -> `PARTIALLY_RECEIVED` -> `FULLY_RECEIVED` (or `DRAWDOWN_CLOSED`).
- **`repaymentStatus`:** `NOT_APPLICABLE` -> `NOT_REPAID` -> `PARTIALLY_REPAID` -> `FULLY_REPAID`.

Authoritative balances:
```text
undrawnApprovedPrincipalPaise = approvedPrincipalPaise - totalReceivedPrincipalPaise
availableDrawdownPaise        = drawdownClosed ? 0 : undrawnApprovedPrincipalPaise
outstandingPrincipalPaise     = totalReceivedPrincipalPaise - totalPrincipalRepaidPaise
```

## 3. Non-Cash Agreement Creation & Approval
- `POST /api/v1/borrowings` creates a `PENDING` ceiling (`approvedPrincipalPaise`) with `totalReceivedPrincipalPaise = 0`, `outstandingPrincipalPaise = 0`, zero cash effect, and zero ledger entries.
- `POST /api/v1/borrowings/:id/approve` transitions `PENDING` -> `APPROVED` and locks `fixedInterestReferencePrincipalPaise = approvedPrincipalPaise` for `FIXED_AMOUNT` agreements. Cash and actual borrowing liabilities remain `₹0` until an actual confirmed receipt is posted.
- Agreements follow a non-revolving technical policy for Phase 6: principal repayments reduce `outstandingPrincipalPaise` without restoring `availableDrawdownPaise`.
