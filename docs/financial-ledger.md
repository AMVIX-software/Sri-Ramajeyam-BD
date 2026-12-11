# Financial Ledger & Fund Balance Design (`LedgerModule`)

## 1. Operational Cash-Clearing & Borrowing Accounting Model
Phases 4, 5, and 6 use an **Operational Cash-Clearing Model** for synthetic development and testing (pending formal review by a qualified accountant prior to live money operations):
- Unpaid monthly obligations and accrued borrowing interest dues are tracked operationally in `monthly_obligations` and `borrowing_interest_dues`; `financial_ledger` posts confirmed cash movements and accrual interest settlements cleanly as balanced double-entry journals.
- **On Confirmed Member Collection (`MEMBER_PAYMENT_COLLECTION`):**
  - **DEBIT** `1001_CASH_BANK` (Group Cash increases)
  - **CREDIT** `2001_MEMBER_CONTRIBUTION_LIABILITY` (Group member pool liability/clearing increases — never revenue)
- **On Payment Reversal (`MEMBER_PAYMENT_REVERSAL`):**
  - **DEBIT** `2001_MEMBER_CONTRIBUTION_LIABILITY`
  - **CREDIT** `1001_CASH_BANK` (Allowed only while `availableFundsPaise >= receivedAmountPaise`)
- **On Regular / Maturity Payout (`MEMBER_PAYOUT_DISBURSEMENT` / `MATURITY_PAYOUT_DISBURSEMENT`):**
  - **DEBIT** `2001_MEMBER_CONTRIBUTION_LIABILITY`
  - **CREDIT** `1001_CASH_BANK` (Group Cash decreases by full disbursed payout)
- **On External Borrowing Receipt (`EXTERNAL_BORROWING_RECEIPT`):**
  - **DEBIT** `1001_CASH_BANK` (Borrower Group Cash increases)
  - **CREDIT** `2201_EXTERNAL_BORROWING_LIABILITY` (Borrower external liability increases)
- **On External Principal Repayment (`EXTERNAL_PRINCIPAL_REPAYMENT`):**
  - **DEBIT** `2201_EXTERNAL_BORROWING_LIABILITY`
  - **CREDIT** `1001_CASH_BANK`
- **On External Interest Payment (`EXTERNAL_INTEREST_PAYMENT`):**
  - **DEBIT** `5101_FINANCING_EXPENSE`
  - **CREDIT** `1001_CASH_BANK`
- **On Reciprocal Inter-Group Funding Transfer (`INTER_GROUP_BORROWING_OUTFLOW` & `INTER_GROUP_BORROWING_INFLOW`):**
  - **Lender Group:** **DEBIT** `1201_INTER_GROUP_RECEIVABLE`, **CREDIT** `1001_CASH_BANK`
  - **Borrower Group:** **DEBIT** `1001_CASH_BANK`, **CREDIT** `2202_INTER_GROUP_PAYABLE`
- **On Reciprocal Inter-Group Principal Repayment (`INTER_GROUP_PRINCIPAL_REPAYMENT_OUTFLOW` & `INTER_GROUP_PRINCIPAL_REPAYMENT_INFLOW`):**
  - **Borrower Group:** **DEBIT** `2202_INTER_GROUP_PAYABLE`, **CREDIT** `1001_CASH_BANK`
  - **Lender Group:** **DEBIT** `1001_CASH_BANK`, **CREDIT** `1201_INTER_GROUP_RECEIVABLE`
- **On Reciprocal Inter-Group Interest Payment (`INTER_GROUP_INTEREST_OUTFLOW` & `INTER_GROUP_INTEREST_INFLOW`):**
  - **Borrower Group:** **DEBIT** `5102_INTER_GROUP_FINANCING_EXPENSE`, **CREDIT** `1001_CASH_BANK`
  - **Lender Group:** **DEBIT** `1001_CASH_BANK`, **CREDIT** `4101_INTER_GROUP_INTEREST_INCOME`
- *Fund Reservations* (`fund_reservations`) reserve cash logically until `CONSUMED` or `RELEASED` without posting journal entries.

## 2. Chart of Accounts (`AccountCode`)
- `1001_CASH_BANK` — Confirmed Cash / Bank & UPI Receipts and Outflows
- `1101_MEMBER_CONTRIBUTION_RECEIVABLE` — Reserved for accrual receivable adjustments
- `1201_INTER_GROUP_RECEIVABLE` — Principal lent to another internal chit group
- `1202_INTER_GROUP_INTEREST_RECEIVABLE` — Accrued unpaid inter-group interest receivable
- `2001_MEMBER_CONTRIBUTION_LIABILITY` — Member Contribution Pool Liability / Clearing
- `2101_MEMBER_PAYOUT_OBLIGATION` — Available for payable accrual classification
- `2201_EXTERNAL_BORROWING_LIABILITY` — Outstanding external borrowing principal
- `2202_INTER_GROUP_PAYABLE` — Outstanding principal owed to lending internal chit group
- `2301_INTEREST_PAYABLE` — Accrued external interest payable tracking
- `2302_INTER_GROUP_INTEREST_PAYABLE` — Accrued inter-group interest payable tracking
- `3901_APPROVED_ADJUSTMENT` — Approved Opening Balance / Adjustments
- `4101_INTER_GROUP_INTEREST_INCOME` — Interest earned by lending group (eliminated on consolidation)
- `5101_FINANCING_EXPENSE` — External borrowing interest expense
- `5102_INTER_GROUP_FINANCING_EXPENSE` — Inter-group interest expense (eliminated on consolidation)

## 3. Journal Balance Invariants
`validateBalancedJournalEntries` rejects:
- Fewer than 2 entry lines
- Negative, float, `NaN`, or unsafe integer amounts
- Any entry with both `debitPaise > 0` and `creditPaise > 0`, or both `0`
- Any transaction where `sum(debitPaise) !== sum(creditPaise)` or total `<= 0`

## 4. Group Fund Balance (`GET /api/v1/groups/:id/fund-balance`)
- `actualCashBalancePaise` = `sum(1001_CASH_BANK debits) - sum(1001_CASH_BANK credits)`
- `reservedFundsPaise` = `sum(fund_reservations.reservedAmountPaise where status = 'ACTIVE')`
- `availableFundsPaise = actualCashBalancePaise - reservedFundsPaise`
- `externalBorrowingOutstandingPaise` = `sum(2201_EXTERNAL_BORROWING_LIABILITY credits - debits)`
- `interGroupBorrowingPayablePaise` = `sum(2202_INTER_GROUP_PAYABLE credits - debits)`
- `interGroupLendingReceivablePaise` = `sum(1201_INTER_GROUP_RECEIVABLE debits - credits)`
- `totalExternalInterestPaidPaise` = `sum(5101_FINANCING_EXPENSE debits - credits)`
- `totalInterGroupInterestPaidPaise` = `sum(5102_INTER_GROUP_FINANCING_EXPENSE debits - credits)`
- `totalInterGroupInterestEarnedPaise` = `sum(4101_INTER_GROUP_INTEREST_INCOME credits - debits)`
- `outstandingMemberInstallmentsPaise` = tracked separately from `monthly_obligations` and NEVER included in `actualCashBalancePaise`.

## Phase 7 Fund Chit Ledger Extension

- Added optional `termId?: Types.ObjectId | null` on `FinancialLedger` (`financial_ledgers`) and `FundReservation` (`fund_reservations`) to isolate cash balances and P&L strictly per term inside a permanent Fund Chit group.
- Added `LedgerService.getTermFundBalance(groupId, termId, session)` to verify term-level `actualTermCashBalancePaise` minus active reservations (`effectiveAvailableFundsPaise`).
- Extended `AccountCode` with Phase 7 Fund Chit accounts (`1102_MEMBER_FUND_PRINCIPAL_RECEIVABLE`, `1103_FUND_INTEREST_RECEIVABLE`, `1104_PENALTY_RECEIVABLE`, `2002_MEMBER_SAVINGS_LIABILITY`, `2102_APPROVED_SAVINGS_BENEFIT_LIABILITY`, `2103_MEMBER_MATURITY_SETTLEMENT_PAYABLE`, `4102_FUND_INTEREST_INCOME`, `4103_PENALTY_INCOME`, `5201_MEMBER_BENEFIT_EXPENSE`, `5301_GROUP_OPERATING_EXPENSE`).
- For complete double-entry event mappings, see [fund-chit-financial-ledger.md](./fund-chit-financial-ledger.md).
