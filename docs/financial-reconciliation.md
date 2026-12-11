# Financial Reconciliation Guide (Read-Only)

## 1. Endpoints

- `GET /api/v1/reports/reconciliation/summary` (Admin only)
- `GET /api/v1/reports/reconciliation/details` (Admin only)
- `GET /api/v1/reports/reconciliation/groups/:groupId` (Admin only)
- `GET /api/v1/reports/reconciliation/terms/:termId` (Admin only)
- `GET /api/v1/reports/reconciliation/export?format=pdf|xlsx|csv` (Admin only)
- Legacy Phase 6 `GET /api/v1/reports/reconciliation` and Phase 7 `GET /api/v1/fund-chit/reports/reconciliation` remain intact.

## 2. Executed Checks

`ReconciliationService` executes read-only cross-module checks (never mutating or auto-repairing data):

1. Regular Chit payment vs allocation sum, ledger `CASH_BANK` debit, and receipt existence.
2. Regular Chit obligation `paidAmountPaise` vs active `payment_allocations` & non-negative balance checks.
3. Regular Chit payouts vs ledger `CASH_BANK` credit & receipt existence.
4. Fund Chit savings payments vs allocations, obligation balance invariants (`paid + adjustment + outstanding === scheduled`), and receipts.
5. Fund distributions & principal repayments vs `FundAgreement` totals & outstanding principal.
6. Fund interest payments vs allocations & `FundInterestDue` balance equation.
7. Penalty balance invariants & penalty adjustment ledger references.
8. Settlement payments total & maturity offset allocations vs deducted principal/interest/penalty.
9. Borrowing receipts, principal repayments, outstanding principal & borrowing interest allocations.
10. Double-entry `financial_ledger` `debit === credit > 0` check & consolidated reciprocal inter-group eliminations (`INTER_GROUP_RECEIVABLE === INTER_GROUP_PAYABLE`, interest, income/expense, and net transfer cash = 0).
11. Duplicate `receiptNumber` detection.
