# Fund Chit — Principal Repayments

## Rules
- Members can repay principal partially or in full on any calendar date (`POST /fund-chit/principal-repayments`, idempotent).
- Supports explicit per-agreement allocations or oldest-outstanding-first allocation within a single enrollment (never crosses unrelated enrollments).
- Updates `outstandingPrincipalPaise` and `totalPrincipalRepaidPaise` immediately, increases actual group cash (`DR Cash/Bank, CR 1102_MEMBER_FUND_PRINCIPAL_RECEIVABLE`), and affects interest starting the next collection cycle (`repaymentCycleNumber + 1`).
- Principal repayment is NOT profit/income and never erases unpaid interest dues or penalties.
- Agreement closure (`POST /fund-chit/fund-agreements/:agreementId/close`) requires zero outstanding principal, all applicable interest generated and settled, all related penalties resolved, and undistributed drawdown distributed or cancelled with member acceptance.
