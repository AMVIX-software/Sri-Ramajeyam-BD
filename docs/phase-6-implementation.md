# Phase 6 Implementation Guide — Borrowing, Reducing Interest, Repayments & Reporting

## 1. Architecture & Modules
- **`FundingSourcesModule` (`src/modules/funding-sources/`):** External lender registry (`INDIVIDUAL` | `ORGANIZATION`), unique `FDS-XXXX` codes, inactive-source new-borrowing guard.
- **`BorrowingsModule` (`src/modules/borrowings/`):** External & internal borrowing agreements, non-DB schedule preview (`POST /borrowings/preview`), approval (`POST /borrowings/:id/approve`), cancellation (only before posted receipts), shared atomic partial receipt core (`POST /borrowings/:id/receipts`), drawdown closure (`POST /borrowings/:id/close-drawdown`), final agreement closure (`POST /borrowings/:id/close`), drawdown summary, statement, and pure BigInt interest utilities.
- **`BorrowingInterestModule` (`src/modules/borrowing-interest/`):** Period interest preview, idempotent catch-up/monthly obligation generation (`POST /borrowing-interest/generate`), and manual non-FIFO partial/full interest payments (`POST /borrowings/:id/pay-interest`).
- **`BorrowingRepaymentsModule` (`src/modules/borrowing-repayments/`):** Partial/full principal repayments (`POST /borrowings/:id/repay-principal`) affecting cash immediately and reducing monthly interest from the following calendar month.
- **`InterGroupFundingModule` (`src/modules/inter-group-funding/`):** Shared inter-group funding endpoints guarded by `ALLOW_SYNTHETIC_INTER_GROUP_FUNDING` compliance flag and delegating to `BorrowingsService`.
- **`ReportsModule` (`src/modules/reports/`):** 8 admin financial & consolidated elimination endpoints + `reconcile:phase6:dry-run` CLI script.

## 2. Unconfirmed Technical Defaults Documented (Pending Owner Policy)
- **Non-Revolving Agreements:** Principal repayments reduce `outstandingPrincipalPaise` and do not restore `availableDrawdownPaise`.
- **Unsupported Payments:** Unallocated, advance, and excess interest payments are rejected.
- **Immutability & Amendments:** Active borrowing interest terms and posted borrowing receipts/interest payments/principal repayments cannot be edited, backdated before generated subsequent interest periods, deleted, or reversed.
- **Compliance & Legal Disclaimer:** All Phase 6 operations use synthetic development/test data only. Real-money borrowing, UPI/bank API transfers, and production inter-group transfers remain disabled pending applicable legal and qualified accountant approval.

## 3. Manual Swagger Testing Instructions (`http://localhost:5001/docs`)
1. Authenticate Admin via `POST /api/v1/auth/login` -> click **Authorize** and paste `accessToken`.
2. Create an external funding source (`POST /api/v1/funding-sources`).
3. Create & approve a borrowing agreement (`POST /api/v1/borrowings` then `POST /api/v1/borrowings/{id}/approve`) -> verify `GET /api/v1/groups/{groupId}/fund-balance` still shows `₹0` cash & `₹0` liability.
4. Record partial receipt (`POST /api/v1/borrowings/{id}/receipts` with `Idempotency-Key`) -> verify group cash & external liability increase cleanly and a `BORROWING_RECEIPT` voucher appears in `GET /api/v1/receipts`.
5. Generate monthly interest for the **following** month (`POST /api/v1/borrowing-interest/generate`) -> confirm `dueDate` = `YYYY-MM-05` of that month and whole-rupee ceiling rounding.
6. Record partial/manual interest payment (`POST /api/v1/borrowings/{id}/pay-interest`) and partial/full principal repayment (`POST /api/v1/borrowings/{id}/repay-principal`) with `Idempotency-Key`.
7. Test drawdown closure (`POST /api/v1/borrowings/{id}/close-drawdown`), final agreement closure (`POST /api/v1/borrowings/{id}/close`), consolidated elimination (`GET /api/v1/reports/consolidated`), and reconciliation (`GET /api/v1/reports/reconciliation`).

## 4. Safe Migration & Index Notes
- Phase 6 introduces six new collections (`funding_sources`, `borrowings`, `borrowing_receipts`, `borrowing_interest_dues`, `interest_payments`, `interest_payment_allocations`, `principal_repayments`) and extends `receipts` with partial unique `{ borrowingTransactionId: 1, groupId: 1 }` (`$type: 'objectId'`). Existing Phase 1–5 documents require zero destructive edits or resets.
