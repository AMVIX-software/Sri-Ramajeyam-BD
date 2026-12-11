# Phase 6 — Borrowing Interest Payments & Manual Month Allocation

## 1. Partial Interest Payments & Manual Selection
- Endpoint: `POST /api/v1/borrowings/:id/pay-interest` *(mandatory `Idempotency-Key`)*
- Partial payments are supported across multiple installments (`UNPAID` -> `PARTIALLY_PAID` -> `PAID`).
- Administrators manually specify `allocations: [{ interestObligationId, allocatedAmountPaise }]` to select exact interest periods.
- **No Automatic Oldest-First Allocation:** Paying e.g. January `₹300` and March `₹700` while skipping February (`₹800`) is fully permitted.
- **Validation Rules:**
  - `sum(allocations.allocatedAmountPaise) === paidAmountPaise` (unallocated, excess, and advance payments rejected).
  - Duplicate `interestObligationId` lines rejected.
  - Allocations cannot exceed `interestOutstandingPaise` or cross into another borrowing.
  - Group usable `availableFundsPaise >= paidAmountPaise` (reserved member payout funds protected).
  - Principal balance (`outstandingPrincipalPaise`) remains completely unchanged.

## 2. Ledger & Vouchers
- **External Interest Payment:** `DEBIT 2301_INTEREST_PAYABLE`, `CREDIT 1001_CASH_BANK` + `INTEREST_PAYMENT_VOUCHER`.
- **Inter-Group Interest Payment:** Borrower `DEBIT 2302_INTER_GROUP_INTEREST_PAYABLE`, `CREDIT 1001_CASH_BANK`; Lender `DEBIT 1001_CASH_BANK`, `CREDIT 1202_INTER_GROUP_INTEREST_RECEIVABLE` + reciprocal vouchers.
