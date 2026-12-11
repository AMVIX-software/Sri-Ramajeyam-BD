# Fund Chit — Early Exit

## Eligibility & Formula
Members or admins submit an early exit request (`POST /fund-chit/early-exit/requests`). Admin previews (`POST /fund-chit/early-exit/:requestId/preview`) and approves (`POST /fund-chit/early-exit/:requestId/approve`) inside a locked MongoDB transaction:

```text
netRefund =
    actualPaidSavings
  + approvedEarlyExitInterest      (admin-approved <= completed-period cap)
  - earlyExitPenalty               (FIXED_AMOUNT or PERCENTAGE_OF_PAID_SAVINGS)
  - actualOutstandingFundPrincipal
  - actualOutstandingFundInterest
  - actualOutstandingPenalties
```

- Unpaid **future** savings installments are never deducted from `actualPaidSavings`.
- Approving early exit cancels remaining future ordinary savings obligations (`SETTLED_BY_ADJUSTMENT` / exit marker), preserves historical obligations/payments, blocks new fund distributions, preserves any unpaid fund principal for post-exit interest continuation, and creates a `FundChitSettlement` (`EARLY_EXIT`) that reuses the standard offset & cash settlement workflow.
