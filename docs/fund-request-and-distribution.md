# Fund Chit — Fund Requests, Agreements & Distributions

## Workflow & Mandatory Member Acceptance
1. **Request (`POST /fund-chit/fund-requests`):** Any active enrolled member can submit a fund request starting from cycle 1; multiple requests and multiple simultaneous agreements per enrollment are permitted; request amount is not capped by lifetime savings. External non-members and matured enrollments are blocked.
2. **Admin Review & Proposal (`POST /fund-chit/fund-requests/:id/propose`):** Admin inspects enrollment dues (`pendingSavingsAtReviewPaise`, requiring `duesOverrideReason` if overdue savings exist during approval) and proposes amount + interest type (`PERCENTAGE` bps or `FIXED_AMOUNT`), incrementing `proposedTermsVersion`.
3. **Mandatory Member Acceptance (`POST /fund-chit/fund-requests/:id/accept`):** Member must explicitly accept the exact `proposedTermsVersion` before approval or distribution. Attempting to distribute prior to acceptance/approval is rejected.
4. **Admin Approval (`POST /fund-chit/fund-requests/:id/approve`):** Creates a non-revolving `FundAgreement` (`undistributedPrincipal = approvedPrincipal - totalDistributedPrincipal`).

## Full & Partial Distributions
- `POST /fund-chit/fund-agreements/:id/distributions` supports multiple partial drawdowns up to `undistributedPrincipalPaise`.
- Validations inside transaction:
  - Term lock acquired, active/eligible enrollment (never matured), valid member acceptance.
  - `effectiveAvailableFundsPaise` (posted cash minus active reservations) >= `distributedAmountPaise` — no negative cash or overspending.
- Approved-but-undistributed principal does **not** reduce cash, create principal receivables, or accrue interest.
- Principal repayments do NOT restore drawable limit (`non-revolving`). Remaining undistributed commitments require `request-close-drawdown` + member `accept-close-drawdown`.
- Ledger entry on distribution: `DR 1102_MEMBER_FUND_PRINCIPAL_RECEIVABLE, CR Cash/Bank`, plus distribution voucher receipt.
