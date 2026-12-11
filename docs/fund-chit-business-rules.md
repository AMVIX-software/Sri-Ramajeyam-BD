# Fund Chit — Business Rules Reference

## 1. Product & Identity Rules
- **Single Product Type:** `GroupType.FUND_CHIT`. Collection cadence is governed by `CollectionSchedule` (`AMAVASAI`, `POURNAMI`, `MONTHLY`).
- **Permanent Group vs Consecutive Terms:** A group (`FC-01`) runs sequential numbered terms (`Term 1`, `Term 2`, ...) without overwriting prior terms.
- **No Capacity Limits:** No max member limit, no max enrollment limit, no capacity percentages or available-slot caps.
- **Multiple Enrollments:** A single member can hold multiple independent enrollments in the same term/group and across multiple groups.
- **Fixed Enrollment Savings:** `savingsAmountPaise` (> 0) and `savingsInterestRateBps` (default 100 bps = 1%/cycle) cannot change during an active term.

## 2. Precision, Currency & Clock
- Currency: `INR` stored strictly in integer **paise**.
- Interest rates: integer **basis points** (`100` bps = 1%).
- Timezone: `Asia/Kolkata` (`IST`), business dates stored as ISO `YYYY-MM-DD` strings.
- No binary floating-point arithmetic is used in financial calculations (`BigInt` rational intermediate math).

## 3. Payment Window Rules (Savings & Fund Interest)
- `normalDueDate = collectionDate + 5 calendar days` (configurable via term `normalPaymentWindowDays`).
- `noPaymentExtendedDueDate = normalDueDate + 10 calendar days` (`extendedPaymentWindowDays`).
- `partialPaymentExtendedDueDate = firstPartialPaymentDate + 9 calendar days` (partial payment day counts as Day 1).
- `effectivePaymentDeadline = max(noPaymentExtendedDueDate, partialPaymentExtendedDueDate)`.
- `penaltyStartDate = effectivePaymentDeadline + 1 calendar day`.
- Subsequent partial payments never reset `firstPartialPaymentDate` or the deadline.
- First partial payment received after `effectivePaymentDeadline` enters `REVIEW_REQUIRED` for audited admin action rather than auto-extending.

## 4. Recurring Penalty Rules
- Fixed term-level penalty (`penaltyAmountPaise`) applied identically to `SAVINGS_INSTALLMENT` and `FUND_INTEREST` obligations.
- Assessed at most once per overdue cycle starting on `penaltyStartDate`.
- Full configured fixed penalty applies even on a small remaining unpaid balance.
- Never assessed before `penaltyStartDate`, never charged on settled obligations, never charged on advance installments, never compounded onto another penalty.
- Late joining historical penalties and post-maturity savings penalties require explicit admin review before assessment.
- Configuration changes affect future assessment dates/cycles only (`version` preserved); reductions/waivers create adjustment + reversal entries without deleting original penalty records.

## 5. Fund Request, Agreement, Distribution & Interest Rules
- Eligibility: Active Fund Chit enrollment in the term; member can apply from cycle 1; pending savings require an explicit `duesOverrideReason` if approved; matured enrollments cannot receive distributions.
- Negotiation & Acceptance: Admin proposal (`proposedTermsVersion`) **must** be accepted by the member before approval/distribution.
- Non-revolving Agreement: Principal repayments do NOT restore drawable limit; remaining undistributed commitment closes only with member acceptance.
- Fund Interest (`FundInterestType.PERCENTAGE` or `FIXED_AMOUNT`):
  - Reducing balance using actual eligible opening principal for each cycle (`prior-cycle distributions - prior-cycle repayments`).
  - Zero interest on approved-but-undistributed principal.
  - First interest starts in the **next cycle** after distribution; principal repayments affect interest starting the **next cycle**.
  - Fixed interest scales proportionally against `approvedPrincipalPaise` (`fixedInterestReferencePrincipalPaise`).
  - Rounded to **nearest whole rupee (half-up)**. Never compounded. Continues post-maturity while principal > 0 on original schedule.
  - Future-only rate modifications allowed with admin approval and mandatory reason (preserving version snapshots).

## 6. Savings Interest, Benefit Approval, Maturity, Early Exit & Renewal
- Savings Interest: Installment-wise simple interest weighted `(N - cycleNumber + 1)` summed across installments, rounded **up (ceiling) to next whole rupee** after aggregation.
- Benefits: Individual or group-percentage approval capped at `maximumCalculatedInterestPaise`. Exceeding distributable profit requires `confirmProfitShortfall: true` + `fundingPlan`. Locked once settlement starts.
- Maturity Settlement:
  - `DEDUCT_UNPAID_SAVINGS` (Method A): `net = paidSavings + approvedBenefit - actualPrincipal - actualInterest - actualPenalties` (never deducts unpaid savings twice; never deducts imaginary liabilities).
  - `COLLECT_PENDING_SAVINGS_FIRST` (Method B): Requires all pending savings collected before final settlement.
  - Offset priority: **1. Fund Principal -> 2. Fund Interest -> 3. Penalties** via non-cash ledger offsets.
  - Negative net produces zero cash payout and a recovery statement (`RECOVERY_PENDING`).
  - Partial cash settlements allowed; additional settlement interest is manual & admin-approved only.
- Early Exit: Admin manually approves conservative completed-period savings interest; fixed or percentage-of-paid-savings penalty; stops future savings obligations while preserving existing fund liabilities.
- Renewal: Group starts `Term N+1` independently even when members have pending settlements in `Term N`; pending liabilities stay strictly isolated in `Term N`. Individual members with unsettled previous-term obligations are blocked from silent balance carry-forward.
