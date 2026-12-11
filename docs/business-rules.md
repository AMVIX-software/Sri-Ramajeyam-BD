# Confirmed Business Rules & Financial Policies

All monetary values are stored strictly as integer **paise** (`100 paise = ₹1 INR`), using `Asia/Kolkata` calendar month rules.

## 1. Groups, Members & Unlimited Enrollments (Phase 3 — Active)
- **Unlimited Members & Chits:** Group `durationMonths` configures only the chit term; there is no maximum slot limit (`100`, `500+` enrollments allowed in a 25-month group).
- **Multiple Independent Chits:** One `Member` profile (linked to at most one optional `User`) can hold multiple independent chits in the same group and across multiple groups.
- **Active Group Late Enrollment:** New members and additional enrollments can join `ACTIVE` groups during the running term (`1 <= joiningMonthNumber <= durationMonths`), inheriting all previous months' base contributions without modifying the group maturity date.
- **Fixed Chit Formulas:**
  - `payoutAmountPaise = initialPayoutPaise + (monthNumber - 1) * monthlyInterestPaise` (e.g. ₹50,000 + 24 × ₹300 = ₹57,200 at Month 25).
  - `contributionPaise = baseContributionPaise + (confirmedPayoutMonth !== null && monthNumber > confirmedPayoutMonth ? monthlyInterestPaise : 0)`.
- **Amavasai Savings (`AMAVASAI_SAVINGS`):** Isolated from Fixed Chit formulas until separately approved rules are implemented in Phase 7.

## 2. Monthly Obligations & Partial Payments (Phase 4 — Confirmed, Not Yet Implemented)
- Independent `monthly_obligations` per enrollment (`UNPAID`, `PARTIALLY_PAID`, `PAID`) with unique `{ enrollmentId, monthNumber }`.
- Partial installment payments are permitted; `outstandingAmountPaise = totalDuePaise - validAllocatedPaymentsPaise`.
- Overdue status is evaluated independently from payment status using `dueDate` and `outstandingAmountPaise`.
- Separate `payments` and `payment_allocations` collections; over-allocation and silent excess allocation to future installments are prohibited.
- Balanced immutable `financial_ledger` journal (`total debits === total credits`) for every financial transaction.

## 3. Payouts & Maturity Settlements (Phase 5 — Confirmed, Not Yet Implemented)
- **Zero or Multiple Full Payouts Per Month:** Based strictly on actual available group funds and existing commitments (no partial member payouts, no automatic borrowing).
- **Manual Priority & Pending-Dues Override:** Admins manually set `priorityRank` (audited). Pending dues do not block payouts if an admin explicitly approves with a required reason; pending dues stay outstanding (not auto-deducted or waived).
- **Maturity Settlement:** Enrollments without prior payouts receive the final month payout (`₹57,200` in default config). Enrollments with pending dues require mandatory admin review (`REVIEW_REQUIRED` -> `APPROVED` / `ON_HOLD`) without automatic deduction or waiver.

## 4. Borrowings & Reducing Balance Interest (Phase 6 — Confirmed, Not Yet Implemented)
- **External & Inter-Group Funding:** Covers funding shortages using `REDUCING_BALANCE` interest over `CALENDAR_MONTH` periods in `Asia/Kolkata`.
- **Two Mutually Exclusive Interest Modes:**
  1. `PERCENTAGE`: `openingPrincipalPaise * monthlyInterestRateBps / 10000`.
  2. `FIXED_AMOUNT` (**Proportionally Reducing**): `originalMonthlyInterestPaise * openingPrincipalPaise / originalPrincipalPaise` (e.g. ₹1,00,000 principal with ₹1,000 original interest reduces to ₹500 when next month opening principal is ₹50,000).
- **Next-Month Reduction Effect:** Principal repayments (partial or full) reduce `outstandingPrincipalPaise` immediately and reduce interest from the **following calendar month**. Historical `borrowing_interest_dues` are never modified retroactively.
- **Separation:** Interest payments never reduce principal; principal repayments never settle interest. Both `borrowings` and inter-group reciprocal ledger transfers require regulatory & accounting review before production enablement.

## 5. Remaining Unconfirmed Edge Cases (Do Not Implement Until Approved)
1. First-month interest calculation when borrowing is disbursed mid-month.
2. Borrowing interest payment due-date convention.
3. Fractional paise rounding policy.
4. Advance installment payments.
5. Excess installment payment handling.
6. Automatic payment allocation priority order.
7. Payout quotation when request and disbursement occur in different months.
8. Maturity deduction or waiver authorization rules.
9. Empty group activation (`0` enrollments — currently provisionally blocked in Phase 3).
10. Amavasai savings maturity calculations.
