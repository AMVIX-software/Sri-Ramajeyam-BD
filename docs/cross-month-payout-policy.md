# Cross-Month Payout Policy & Dynamic Calculation

## 1. Confirmed Policy
- **No Automatic Expiry:** A payout request submitted in any calendar month remains active across calendar months (`PENDING`, `APPROVED`, `AWAITING_FUNDS`, `RESERVED`) without automatically expiring or closing at month-end.
- **Immutable Original Quote vs Live Applicable Payout:**
  - `requestedGroupMonth` and `originalQuotedAmountPaise` preserve the historical quote captured at submission.
  - Whenever evaluated (`GET /payout-requests/:id`, `/fund-availability`, `/reserve`, `/disburse`), the backend computes:
    - `currentApplicableGroupMonth = min(durationMonths, calendarMonthIndex)` (IST)
    - `currentApplicablePayoutPaise = initialPayoutPaise + (currentApplicableGroupMonth - 1) * monthlyInterestPaise`
  - Client-supplied payout amounts are never authoritative.
- **Explicit Updated-Amount Confirmation (`POST /payout-requests/:id/confirm-updated-amount`):**
  - If an approved or reserved request advances into a new calendar month where `currentApplicablePayoutPaise !== lastConfirmedAmount`, disbursement requires explicit admin confirmation of the incremented amount via `confirmUpdatedAmount` (and adjusting any active reservation).
- **Contribution Adjustment Trigger:**
  - Additional monthly interest begins strictly from the calendar month **following actual `actualDisbursementGroupMonth`** (`monthNumber > confirmedPayoutMonth`), leaving the payout month and all prior months at base contribution.
- **End-of-Term Transfer (`TRANSFERRED_TO_MATURITY`):**
  - When a group completes its term without the request having disbursed, `POST /maturity-settlements/generate` transitions the active request to `TRANSFERRED_TO_MATURITY`, links `maturitySettlementId`, blocks ordinary disbursement on `/payout-requests/:id/disburse`, and reconciles any active reservation without double-deducting funds.
