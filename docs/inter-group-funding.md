# Phase 6 — Inter-Group Funding & Reciprocal Accounting (`InterGroupFundingModule`)

## 1. Purpose & Compliance Gate
- Supports synthetic funding between two eligible `ACTIVE` chit groups via a single shared `Borrowing` agreement (`sourceType = INTERNAL_GROUP`, `lendingGroupId !== borrowingGroupId`).
- Controlled by `ALLOW_SYNTHETIC_INTER_GROUP_FUNDING` (`true` default in development/test; strictly forbidden in production without regulatory sign-off via `env.validation.ts`).
- Fake external funding sources are never created for internal group transfers.

## 2. Atomic Dual-Group Concurrency & Accounting
Every transfer (`POST /api/v1/inter-group-funding/:id/receipts`), accrual (`POST /api/v1/borrowing-interest/generate`), interest payment (`POST /api/v1/borrowings/:id/pay-interest`), and principal repayment (`POST /api/v1/borrowings/:id/repay-principal`) acquires locks on BOTH groups in deterministic sorted ObjectId order (`acquireMultipleGroupLocksInSession`) inside a single MongoDB ACID transaction:

- **Transfer Receipt:**
  - Lender: `DEBIT 1201_INTER_GROUP_RECEIVABLE`, `CREDIT 1001_CASH_BANK` (protects lending group reserved payout funds!)
  - Borrower: `DEBIT 1001_CASH_BANK`, `CREDIT 2202_INTER_GROUP_PAYABLE`
  - Combined cash across all groups remains completely unchanged.
- **Interest Accrual (no cash movement):**
  - Lender: `DEBIT 1202_INTER_GROUP_INTEREST_RECEIVABLE`, `CREDIT 4101_INTER_GROUP_INTEREST_INCOME`
  - Borrower: `DEBIT 5102_INTER_GROUP_FINANCING_EXPENSE`, `CREDIT 2302_INTER_GROUP_INTEREST_PAYABLE`
- **Interest Payment:**
  - Borrower: `DEBIT 2302_INTER_GROUP_INTEREST_PAYABLE`, `CREDIT 1001_CASH_BANK`
  - Lender: `DEBIT 1001_CASH_BANK`, `CREDIT 1202_INTER_GROUP_INTEREST_RECEIVABLE`
- **Principal Repayment:**
  - Borrower: `DEBIT 2202_INTER_GROUP_PAYABLE`, `CREDIT 1001_CASH_BANK`
  - Lender: `DEBIT 1001_CASH_BANK`, `CREDIT 1201_INTER_GROUP_RECEIVABLE`
