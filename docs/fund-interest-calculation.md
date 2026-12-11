# Fund Chit — Reducing-Balance Fund Interest Calculation

## Policies
- **Period:** Collection cycle (Amavasai / Pournami / Monthly).
- **Commencement:** Interest starts in the **next cycle** after actual distribution (`distributionCycleNumber + 1`). Multiple distributions inside Cycle 1 become eligible together for Cycle 2.
- **Repayment Effect:** Principal repayments reduce eligible opening principal starting from the **next cycle** (`repaymentCycleNumber + 1`).
- **Rounding Policy:** Single **nearest whole rupee (half-up)** rounding (`roundToNearestWholeRupee`, e.g., `₹333.33 -> ₹333`, `₹333.50 -> ₹334`) via `BigInt` rational math — distinct from Phase 6 ceiling rounding and Phase 7 savings interest ceiling rounding.
- **No Compounding:** Calculated only on eligible reducing opening principal; zero interest accrued when opening principal is zero.
- **Post-Maturity Continuation:** Outstanding principal after term maturity continues accruing interest on generated continuation cycles using the term's original `CollectionSchedule` (no new savings installments generated).

## Formulas
- **Percentage (`FundInterestType.PERCENTAGE`):**
  `raw = eligibleOpeningPrincipalPaise * rateBps / 10000` -> round half-up to nearest whole rupee.
- **Fixed Proportional (`FundInterestType.FIXED_AMOUNT`):**
  `raw = eligibleOpeningPrincipalPaise * agreedFixedInterestPaise / approvedReferencePrincipalPaise` -> round half-up to nearest whole rupee. Reference principal remains the original approved principal even after partial drawdowns or repayments.

## Worked Verification (₹1,00,000 @ 1%/cycle)
Cycle 1 dist ₹50k (`₹0` int) -> Cycle 2 opening ₹50k (`₹500` int) + dist ₹30k -> Cycle 3 opening ₹80k (`₹800` int) + dist ₹20k -> Cycle 4 opening ₹1,00k (`₹1,000` int) - repay ₹25k -> Cycle 5 opening ₹75k (`₹750` int) - repay ₹25k -> Cycle 6 opening ₹50k (`₹500` int) - repay ₹20k -> Cycle 7 opening ₹30k (`₹300` int) - repay ₹30k -> Cycle 8 opening ₹0 (`₹0` int). **Total: ₹3,850**.

## Future Rate Changes & Collections
- `POST /fund-chit/fund-agreements/:id/change-interest` records a new `FundAgreementVersion` effective from a future cycle without mutating historical dues.
- Interest collection (`POST /fund-chit/fund-interest/payments`) supports manual or oldest-first allocation with explicit `Idempotency-Key`, never auto-pays principal, and preserves unpaid interest even after principal reaches zero.
