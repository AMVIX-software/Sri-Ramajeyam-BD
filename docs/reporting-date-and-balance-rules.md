# Reporting Date Semantics, Indian Financial Year & Historical Balance Rules

## 1. Asia/Kolkata & Indian Financial Year

- All business dates (`YYYY-MM-DD`) and cutoffs use `Asia/Kolkata` via `BusinessClockService`.
- Indian Financial Year runs **April 1 to March 31**:
  - `2026-03-31` -> `FY 2025-26` (`2025-04-01` .. `2026-03-31`)
  - `2026-04-01` -> `FY 2026-27` (`2026-04-01` .. `2027-03-31`)
- Supported `datePreset` values:
  - `TODAY`, `CURRENT_CALENDAR_MONTH`, `PREVIOUS_CALENDAR_MONTH`, `CURRENT_FINANCIAL_YEAR`, `PREVIOUS_FINANCIAL_YEAR`, `CUSTOM`, `ALL_TIME`.

## 2. Three Strictly Separated Date Semantics

1. **Period Activity (`fromDate` .. `toDate`)**: Transactions occurring strictly inside `[fromDate, toDate]`.
2. **As-Of Balance (`asOfDate`)**: Financial positions reconstructed from posted `financial_ledger` entries (`effectiveDate <= asOfDate`) and dated transaction records (`receivedDate <= asOfDate`, `repaymentDate <= asOfDate`, etc.).
   - Example: A ₹1,00,000 borrowing received on `2026-01-10` with a ₹30,000 repayment on `2026-02-10` reports `10000000` paise for `?asOfDate=2026-01-31` and `7000000` paise for `?asOfDate=2026-02-28`.
3. **Current Operational Status**: Live status fields on agreements, enrollments, payout requests, and settlements.

## 3. Cash Basis vs Accrual Basis Separation

- **Cash Flow & Cash Book** include ONLY actual `1001_CASH_BANK` movements (reversing entries reduce inflows/outflows; non-cash interest accruals, penalty accruals, waivers, and maturity offsets are excluded).
- **Profit & Loss** uses `ACCRUAL_BASIS` from recognized income (`4102_FUND_INTEREST_INCOME`, `4103_PENALTY_INCOME`) and recognized expenses (`5101_FINANCING_EXPENSE`, `5301_GROUP_OPERATING_EXPENSE`, `5201_MEMBER_BENEFIT_EXPENSE`), while displaying collected cash figures in a separate `cashBasisReferenceOnly` block.
- **Inter-Group Eliminations**: Consolidated cash flow, P&L, and financial position eliminate reciprocal inter-group transfers (`INTER_GROUP_BORROWING_TRANSFER`, `INTER_GROUP_PRINCIPAL_REPAYMENT`, `INTER_GROUP_INTEREST_PAYMENT`) and reciprocal internal receivables/payables/interest.
