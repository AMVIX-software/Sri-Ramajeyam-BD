# Fund Chit — Member Benefit Approval

## Approval Rules
- `maximumCalculatedInterestPaise` is the upper cap; approved benefits must satisfy `0 <= approvedBenefitPaise <= maximumCalculatedInterestPaise`.
- Supports two audited workflows:
  1. **Individual Approval (`POST /fund-chit/benefits/individual-approval`):** Admin sets exact benefit amount (e.g., `₹11,000` vs `₹13,000` max).
  2. **Group Percentage Approval (`POST /fund-chit/benefits/group-approval-preview` & `group-approval`):** Applies common percentage `distributionPercentageBps` (e.g. `8500` = 85% -> `₹11,050` on `₹13,000`) across eligible matured snapshots, with audited per-enrollment revisions (`POST /fund-chit/benefits/:approvalId/revise`) allowed before settlement starts.
- Once settlement starts (`settlementStartedAt`), direct benefit modification is blocked.

## Financial Performance & Shortfall Protection
Before approval, `getTermFinancialPerformanceReview` computes actual term cash, available cash, accrued/collected fund interest, penalty income, external borrowing interest expense, group expenses, existing approved benefits, and distributable profit.
If approved benefits exceed `availableDistributableProfitPaise`, approval fails unless `confirmProfitShortfall: true` and an explicit `fundingPlan` are recorded. Approval recognizes entitlement metadata without creating cash.
