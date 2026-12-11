# Phase 6 — Drawdown Closure & Agreement Closure Lifecycle

## 1. Close Remaining Drawdown (`POST /api/v1/borrowings/:id/close-drawdown`)
- Proposed administrative lifecycle action requiring Admin role and mandatory `reason`.
- Preserves original `approvedPrincipalPaise`, `totalReceivedPrincipalPaise`, `outstandingPrincipalPaise`, and historical `undrawnApprovedPrincipalPaise`.
- Sets `drawdownClosed = true`, `receiptStatus = DRAWDOWN_CLOSED`, and drops `availableDrawdownPaise` to `0` (`409 Conflict` on subsequent receipt attempts).
- Produces zero cash or liability journal transactions.

## 2. Borrowing Agreement Closure (`POST /api/v1/borrowings/:id/close`)
Allowed only when ALL conditions hold simultaneously:
1. `outstandingPrincipalPaise === 0`
2. `undrawnApprovedPrincipalPaise === 0 || drawdownClosed === true`
3. Every historical/current calendar period (from `firstReceiptPeriod + 1` to `currentIstPeriod`) with positive `openingPrincipalPaise > 0` already has its generated `borrowing_interest_dues` record.
4. `totalInterestOutstandingPaise === 0` (full repayment of principal never waives unpaid interest).

All financial records, vouchers, statements, and audit trails remain immutable after closure.
