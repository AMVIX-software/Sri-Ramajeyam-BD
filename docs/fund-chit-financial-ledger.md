# Fund Chit — Financial Ledger Integration

Reuses Phase 4–6 `LedgerService`, `FinancialLedger`, `FundReservationsModule`, `BorrowingsModule`, `ReceiptsModule`, and `AuditService` with optional `termId` scoping.

## Fund Chit Chart of Accounts (`AccountCode`)
- **Assets (`1xxx`):**
  - `1001_CASH_IN_HAND` / `1002_BANK_ACCOUNT` (reused)
  - `1102_MEMBER_FUND_PRINCIPAL_RECEIVABLE`
  - `1103_FUND_INTEREST_RECEIVABLE`
  - `1104_PENALTY_RECEIVABLE`
- **Liabilities (`2xxx`):**
  - `2002_MEMBER_SAVINGS_LIABILITY`
  - `2102_APPROVED_SAVINGS_BENEFIT_LIABILITY`
  - `2103_MEMBER_MATURITY_SETTLEMENT_PAYABLE`
- **Income (`4xxx`):**
  - `4102_FUND_INTEREST_INCOME`
  - `4103_PENALTY_INCOME`
- **Expenses (`5xxx`):**
  - `5201_MEMBER_BENEFIT_EXPENSE`
  - `5301_GROUP_OPERATING_EXPENSE`

## Provisional Double-Entry Mappings (Pending Accountant Review)
| Event | Debit | Credit |
|---|---|---|
| Savings collection | `1001` / `1002` Cash/Bank | `2002_MEMBER_SAVINGS_LIABILITY` |
| Fund distribution | `1102_MEMBER_FUND_PRINCIPAL_RECEIVABLE` | `1001` / `1002` Cash/Bank |
| Principal repayment | `1001` / `1002` Cash/Bank | `1102_MEMBER_FUND_PRINCIPAL_RECEIVABLE` |
| Fund interest accrual | `1103_FUND_INTEREST_RECEIVABLE` | `4102_FUND_INTEREST_INCOME` |
| Fund interest collection | `1001` / `1002` Cash/Bank | `1103_FUND_INTEREST_RECEIVABLE` |
| Penalty accrual | `1104_PENALTY_RECEIVABLE` | `4103_PENALTY_INCOME` |
| Penalty reduction / waiver | `4103_PENALTY_INCOME` | `1104_PENALTY_RECEIVABLE` |
| Penalty collection | `1001` / `1002` Cash/Bank | `1104_PENALTY_RECEIVABLE` |
| Benefit / settlement approval | `5201_MEMBER_BENEFIT_EXPENSE` | `2102_APPROVED_SAVINGS_BENEFIT_LIABILITY` |
| Settlement payable transfer | `2002` Savings + `2102` Benefit | `2103_MEMBER_MATURITY_SETTLEMENT_PAYABLE` |
| Non-cash liability offsets | `2103_MEMBER_MATURITY_SETTLEMENT_PAYABLE` | `1102` Principal / `1103` Interest / `1104` Penalty |
| Maturity / early-exit cash payout | `2103_MEMBER_MATURITY_SETTLEMENT_PAYABLE` | `1001` / `1002` Cash/Bank |
| Approved group expense | `5301_GROUP_OPERATING_EXPENSE` | `1001` / `1002` Cash/Bank |

Every transaction balances `totalDebitPaise === totalCreditPaise`. `getTermFundBalance` enforces term-level available cash isolation (`actualPostedCash - activeReservations`).
