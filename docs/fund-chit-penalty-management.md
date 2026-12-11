# Fund Chit — Penalty Management

## Assessment Rules
- Fixed term-configured `penaltyAmountPaise` (e.g. `20000` = ₹200) applies per unpaid obligation per overdue collection cycle (`SAVINGS_INSTALLMENT` and `FUND_INTEREST`).
- Uniqueness enforced at DB level on `{ sourceType: 1, sourceObligationId: 1, assessmentCycleNumber: 1 }`.
- Full configured fixed penalty applies even when only a small balance remains unpaid (e.g. `₹500` unpaid of `₹4,000` still incurs `₹200` penalty).
- Assessments are never created before `penaltyStartDate`, never charged on settled obligations, never charged on advance payments, and never compounded onto existing penalties.
- Late-joining historical obligations and post-maturity savings installments require explicit admin review (`review-late-joining-penalty`, `review-post-maturity-penalty`) before penalty assessment.

## Reductions, Waivers & Payments
- Penalty reductions (`POST /fund-chit/penalties/:penaltyId/reduce`) and waivers (`.../waive`) require mandatory `reason`, preserve the immutable original `FundChitPenalty`, append a `FundChitPenaltyAdjustment`, and post non-cash compensating ledger adjustments (`DR 4103_PENALTY_INCOME, CR 1104_PENALTY_RECEIVABLE`). Waivers cannot exceed `outstandingPenaltyAmountPaise`.
- Penalty payments (`POST /fund-chit/penalty-payments`) require explicit `allocations[]` pointing to specific penalty assessments (`DR Cash/Bank, CR 1104_PENALTY_RECEIVABLE`).

## Future-Only Configuration Updates
`POST /fund-chit/terms/:termId/penalty-configuration` versions future penalty amounts (`effectiveFromCycleNumber` / `effectiveFromDate`) with mandatory `reason` without altering historical penalty assessments.
