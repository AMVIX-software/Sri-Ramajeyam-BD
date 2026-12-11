# Phase 6 — Multiple Partial Borrowing Receipts (`borrowing_receipts`)

## 1. Single Shared Posting Architecture
- Every approved borrowing agreement supports multiple partial actual receipts (`POST /api/v1/borrowings/:id/receipts`, or `/api/v1/inter-group-funding/:id/receipts` for `INTERNAL_GROUP` transfers) sharing one transactional core (`BorrowingsService.recordReceipt`).
- **Idempotency & Concurrency:** Requires `Idempotency-Key` header, acquires sorted group lock(s) (`acquireMultipleGroupLocksInSession`) plus `Borrowing.borrowingLockVersion` lock inside a MongoDB ACID transaction, and prevents cumulative receipts from exceeding `approvedPrincipalPaise`.

## 2. First-Month Interest Policy
- Interest begins strictly from the **next calendar month** after each actual receipt (`interestEffectiveFromPeriod = nextCalendarMonth(receivedDate)`).
- Dec 1, Dec 15, and Dec 31 receipts all accrue ₹0 in December and begin accruing from January 1.

## 3. Accounting & Vouchers
- **External Receipt (`EXTERNAL_BORROWING_RECEIPT`):** `DEBIT 1001_CASH_BANK` / `CREDIT 2201_EXTERNAL_BORROWING_LIABILITY`, plus `BORROWING_RECEIPT` voucher in `receipts`.
- **Re-Receipt After Zero Principal:** If `drawdownClosed === false` and `availableDrawdownPaise > 0` after prior principal reached ₹0, additional confirmed receipts transition `agreementStatus` back to `ACTIVE` and `repaymentStatus` to `PARTIALLY_REPAID`.
- **Date & Backdate Validation:** Future-dated receipts, receipts preceding approval date, and backdated receipts into months before an already-generated subsequent `borrowing_interest_dues` period are rejected cleanly.
