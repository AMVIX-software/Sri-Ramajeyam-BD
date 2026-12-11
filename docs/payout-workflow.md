# Phase 5 — Chit Payout Workflow (`PayoutRequestsModule` & `PayoutsModule`)

## 1. End-to-End Lifecycle

```text
Member / Admin: POST /api/v1/payout-requests
        │  (status: PENDING; server quotes current applicable month amount)
        ▼
Admin Priority (optional): PATCH /api/v1/payout-requests/:id/priority
        │  (manual priorityRank + mandatory priorityReason -> audit_logs)
        ▼
Admin Approval: POST /api/v1/payout-requests/:id/approve
        │  - Checks outstanding dues; requires duesOverrideApproved + duesOverrideReason if dues > 0
        │  - Evaluates group usable funds: availableFundsPaise
        │  - Transitions to APPROVED (if funded) or AWAITING_FUNDS (if shortfall)
        ▼
Cross-Month Transition (optional if calendar month advances):
        │  - Request stays active without expiring
        │  - GET view recomputes currentApplicableGroupMonth & currentApplicablePayoutPaise
        │  - POST /api/v1/payout-requests/:id/confirm-updated-amount confirms updated amount
        ▼
Optional Fund Reservation: POST /api/v1/payout-requests/:id/reserve (Idempotency-Key)
        │  - Locks ACTIVE FundReservation without altering 1001_CASH_BANK ledger cash
        │  - If calendar month advances, POST /adjust-reservation covers incremental interest
        ▼
Admin Full Disbursement: POST /api/v1/payout-requests/:id/disburse (Idempotency-Key)
        │  Inside a single MongoDB ACID transaction (with Group lock):
        │  1. Validates full payout, server-calculated amount, date <= today IST
        │  2. Consumes active reservation (if any) & verifies usable cash >= payoutAmountPaise
        │  3. Creates immutable Payout (PAYOUT_COMPLETED / DISBURSED)
        │  4. Posts balanced ledger entry: DEBIT 2001_MEMBER_CONTRIBUTION_LIABILITY / CREDIT 1001_CASH_BANK
        │  5. Locks Enrollment.payoutStatus = RECEIVED, confirmedPayoutMonth = applicableGroupMonth
        │  6. Adjusts unpaid future obligations (> confirmedPayoutMonth) to base + monthlyInterestPaise
        │  7. Issues PAYOUT_RECEIPT in receipts
        └─ 8. Records PAYOUT_DISBURSED audit entry
```

## 2. Concurrency & Integrity Guarantees
- **Multiple Payouts & Multi-Chit Support:** Zero unique constraint on `(groupId, payoutMonth)` — zero, one, or multiple full payouts can execute in the same calendar month, including multiple payouts to different enrollments of the same member.
- **One Completed Payout per Enrollment:** Enforced by partial unique index `{ enrollmentId: 1 }` (`status === 'COMPLETED'`) on `payouts` and `{ enrollmentId: 1 }` (`status IN ['PENDING','APPROVED','AWAITING_FUNDS','RESERVED']`) on `payout_requests`.
- **Full Payouts Only:** Client-supplied amounts act strictly as confirmation checksums; partial disbursement amounts are rejected cleanly.
- **Pending Dues Independence:** Payouts never net or deduct unpaid installments automatically. Dues remain separately collectible in `monthly_obligations`.
