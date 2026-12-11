# Fund Chit — Maturity Settlement

## Components & Zero-Imaginary-Liability Guarantee
All deductions derive strictly from persisted records on the target `enrollmentId`:
- Savings-only members with no funds or penalties have **zero** principal, interest, or penalty deductions.
- Unrelated enrollment or group liabilities are never deducted.

## Pending Savings Settlement Methods
1. **Method A (`DEDUCT_UNPAID_SAVINGS`):**
   - `grossScheduled = totalScheduledSavings + approvedBenefit`
   - `netPayable = paidSavings + approvedBenefit - actualPrincipal - actualInterest - actualPenalties`
   - Confirmed primary example: `₹1,00,000` scheduled, `₹96,000` paid, `₹4,000` unpaid, `₹11,000` benefit, zero liabilities -> **`₹1,07,000` net payable** (`₹4,000` cleared via non-cash `SETTLED_BY_ADJUSTMENT`).
2. **Method B (`COLLECT_PENDING_SAVINGS_FIRST`):**
   - Requires collecting actual unpaid savings (`₹4,000`) first via `POST /fund-chit/payments`, recalculating/reviewing interest, and settling **`₹1,11,000`**.

## Actual Fund Liability Offsets & Recovery
- When actual liabilities exist (e.g., `₹96,000 + ₹11,000 - ₹20,000 - ₹1,500 - ₹500 = ₹85,000`), `POST /fund-chit/settlements/:settlementId/apply-offsets` posts non-cash ledger transfers strictly in priority order: **1. Fund Principal -> 2. Fund Interest -> 3. Penalties**.
- If liabilities exceed entitlement (`entitlement < liabilities`), net cash payout is **₹0** (`RECOVERY_PENDING`), remaining principal/interest/penalty balances are preserved, and fund interest continues post-maturity.

## Partial Settlement & Additional Settlement Interest
- When available cash is below `netMaturityPayablePaise` (e.g., `₹60,000` vs `₹1,00,000`), multiple partial cash settlements (`POST /fund-chit/settlements/:settlementId/payments`) track `pendingSettlementPaise`.
- Additional interest on delayed settlement is never auto-calculated; admin must explicitly approve (`POST /fund-chit/settlements/:settlementId/approve-additional-interest`) with mandatory reason and ledger recognition.
