# Fund Chit — Group & Term Management

## Permanent Identity vs Financial Terms
- `FundChitGroup` (`fund_chit_groups`) represents the permanent business entity (e.g., `Sri Ramajeyam Fund Chit 01`) and shares `_id` and `groupCode` with a canonical `Group` (`GroupType.FUND_CHIT`).
- `FundChitTerm` (`fund_chit_terms`) isolates each consecutive financial run (`termNumber` 1, 2, 3...) with its own schedule (`AMAVASAI`, `POURNAMI`, `MONTHLY`), `durationCycles` (default `25`), `savingsInterestRateBps` (default `100` = 1%/cycle), `penaltyAmountPaise`, payment window configuration, and `earlyExitPenaltyType` / `earlyExitPenaltyValue`.

## Term Lifecycle
- `DRAFT`: Editable before activation; calendar may be previewed and manually adjusted.
- `ACTIVE`: Locks savings rate & duration for enrolled savings; supports enrollments, collections, fund requests, distributions, interest, penalties, and early exits.
- `MATURED`: Set once cycles complete; stops new ordinary savings installments while permitting pending savings collection/settlement and post-maturity continuation of fund interest on remaining principal.
- `SETTLEMENT_IN_PROGRESS` / `FINANCIALLY_CLOSED`: Tracks independent financial settlement completion separately from term cycle maturity.

## Capacity & Metrics
No member or enrollment capacity cap (`maxMembers`, slot percentage, etc.) is enforced. Computed operational summaries report `distinctMemberCount`, `totalEnrollments`, `activeEnrollments`, `maturedEnrollments`, `settledEnrollments`, and `outstandingSettlements`.
