# Phase 6 — Reducing Balance Interest (`PERCENTAGE` & `FIXED_AMOUNT`)

## 1. Confirmed Calendar Rules (`BORROWING_POLICIES`)
- `interestCalculationMethod`: `REDUCING_BALANCE`
- `firstMonthInterestPolicy`: `NEXT_CALENDAR_MONTH_AFTER_RECEIPT`
- `interestPeriodType`: `CALENDAR_MONTH` (`YYYY-MM`, Asia/Kolkata)
- `interestDueDay`: `5` (`YYYY-MM-05`, **CURRENT_MONTH** due date convention)
- `principalRepaymentEffect`: `NEXT_CALENDAR_MONTH`
- `interestCompoundingAllowed`: `false`

## 2. Historical Opening Principal Determination
For period `P` (`periodStart = "${P}-01"`):
```text
openingPrincipalPaise =
  sum(confirmed borrowing_receipts with receivedDate < periodStart)
  - sum(confirmed principal_repayments with repaymentDate < periodStart)
```
Transactions recorded during period `P` do not modify `P`'s interest; they take effect in `P + 1`.

## 3. Interest Formulas
### Percentage Reducing Interest (`PERCENTAGE`)
```text
rawInterestPaise = openingPrincipalPaise * monthlyInterestRateBps / 10000
```
Calculated using exact BigInt arithmetic and rounded upward to nearest whole rupee.

### Fixed Amount Proportional Reducing Interest (`FIXED_AMOUNT`)
```text
rawInterestPaise = originalMonthlyInterestPaise * openingPrincipalPaise / fixedInterestReferencePrincipalPaise
```
Where `fixedInterestReferencePrincipalPaise === approvedPrincipalPaise` and remains immutable throughout the agreement lifetime.
- Example: ₹1,000 fixed monthly interest on ₹1,00,000 approved principal:
  - Opening principal ₹50,000 -> **₹500**
  - Opening principal ₹25,000 -> **₹250**
  - Opening principal ₹0 -> **₹0**

## 4. Non-Cash Accrual & Closure Gate
- Monthly interest obligations (`borrowing_interest_dues`, unique `{ borrowingId: 1, interestPeriod: 1 }`) accrue `FINANCING_EXPENSE` / `INTEREST_PAYABLE` (or reciprocal inter-group interest accounts) without decreasing `1001_CASH_BANK`.
- Unpaid interest never compounds onto principal.
- Agreement closure (`POST /borrowings/:id/close`) verifies every historical/current period with `openingPrincipalPaise > 0` has been generated and settled (`interestOutstandingPaise === 0`).
