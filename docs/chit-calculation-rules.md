# Chit & Financial Calculation Rules

All posted and calculated monetary amounts operate in integer **paise** (`100 paise = ₹1 INR`).

---

## 1. Fixed Chit Applicable Payout Schedule (Phase 3 Implemented)
The monthly schedule lists **applicable full payout amounts** per month. A group may execute zero, one, or multiple full payouts in any calendar month depending on actual available funds:
```ts
payoutAmountPaise = initialPayoutPaise + (monthNumber - 1) * monthlyInterestPaise
```
For ₹50,000 initial payout and ₹300 monthly interest over 25 months:
- Month 1: ₹50,000 (`5000000`)
- Month 2: ₹50,300 (`5030000`)
- Month 8: ₹52,100 (`5210000`)
- Month 25 (Maturity / Final Payout): ₹57,200 (`5720000`)

## 2. Independent Enrollment Monthly Contribution (Phase 3 Implemented)
```ts
const hasReceivedPriorPayout =
  confirmedPayoutMonth !== null && contributionMonth > confirmedPayoutMonth;

monthlyContributionPaise =
  baseContributionPaise + (hasReceivedPriorPayout ? monthlyInterestPaise : 0);
```
- Contribution increases strictly from the month **following** actual confirmed disbursement.
- Chit monthly interest is distinct from borrowing interest.

## 3. Late Enrollment Dues Preview (Phase 3 Implemented)
```ts
previousMonthDuesPaise = (joiningMonthNumber - 1) * baseContributionPaise;
currentMonthDuePaise = baseContributionPaise;
totalJoiningMonthPayablePaise = previousMonthDuesPaise + currentMonthDuePaise;
```
Example (`baseContributionPaise = 210000`, `joiningMonthNumber = 5`):
- Previous 4 months: ₹8,400 (`840000`)
- Month 5 current due: ₹2,100 (`210000`)
- Total per chit: ₹10,500 (`1050000`) | 3 chits: ₹31,500 (`3150000`)

---

## 4. Confirmed Borrowing Reducing-Balance Interest Architecture (Phase 6 Plan)
Borrowings use `interestCalculationMethod = 'REDUCING_BALANCE'`, `interestPeriodType = 'CALENDAR_MONTH'` (`Asia/Kolkata`), and `principalRepaymentEffect = 'NEXT_CALENDAR_MONTH'`.

### A. Percentage-Based Reducing Interest (`PERCENTAGE`)
```ts
monthlyInterestPaise = (openingPrincipalPaise * monthlyInterestRateBps) / 10000;
```
- Opening ₹1,00,000 at 1% (`100 bps`) -> ₹1,000.
- If ₹40,000 principal is repaid during January -> January interest remains ₹1,000; remaining principal becomes ₹60,000 immediately; February opening principal is ₹60,000 -> February interest becomes ₹600.

### B. Proportionally Reducing Fixed Rupee Amount Interest (`FIXED_AMOUNT` — Explicitly Confirmed)
```ts
monthlyInterestPaise =
  (originalMonthlyInterestPaise * openingPrincipalPaise) / originalPrincipalPaise;
```
- Original ₹1,00,000 principal with ₹1,000 original monthly interest:
  - Opening ₹80,000 -> ₹800 | Opening ₹60,000 -> ₹600 | Opening ₹50,000 -> ₹500 | Opening ₹20,000 -> ₹200 | Zero opening principal -> ₹0.
- Constant fixed interest and simultaneous percentage + fixed modes are prohibited.
- Remaining policy confirmations needed before Phase 6 execution: mid-month disbursement first period, due-date convention, and fractional paise rounding.
