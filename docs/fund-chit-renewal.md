# Fund Chit — Term Renewal

## Group Renewal vs Member Renewal Isolation
- **Group Renewal (`POST /fund-chit/terms/:termId/renew`):** Once `Term N` reaches `MATURED` (or `SETTLEMENT_IN_PROGRESS` / `FINANCIALLY_CLOSED`), admin creates `Term N+1` on the same permanent `FundChitGroup` with fresh configuration (`collectionSchedule`, `durationCycles`, `savingsInterestRateBps`, `penaltyAmountPaise`, `earlyExitPenaltyType/Value`) and a brand-new cycle calendar.
- Group renewal succeeds **even if one or more members in `Term N` have pending maturity settlements or unpaid fund principal/interest** (e.g., 99 settled, 1 pending `₹40,000`).
- **Strict Term Isolation:**
  - `Term N` pending settlements, fund principal, and fund interest stay bound strictly to `termId = Term N`.
  - Cash ledger balances and Profit & Loss are strictly attributed per `termId`; `Term N+1` cash collections cannot silently pay `Term N` settlements.
- **Individual Member Renewal Guard:** A member with unsettled pending savings or unsettled settlement balances in a prior term of the same group cannot silently carry an unpaid maturity balance into a new savings enrollment; prior settlement must be resolved cleanly or handled via audited ledger settlement first.
