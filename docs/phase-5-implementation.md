# Phase 5 Implementation Summary — Payouts, Cross-Month Requests, Fund Reservations & Maturity

## 1. Architecture & Modules
Phase 5 extends `chit-fund-BD` with four domain modules plus shared business-clock support:
- **`BusinessClockService` (`src/common/services/business-clock.service.ts`):** Central Asia/Kolkata IST calendar resolution (`resolveGroupTermState`, `getTodayIstIsoDate`) with override support for deterministic time-progression testing without mutating OS clocks.
- **`FundReservationsModule` (`src/modules/fund-reservations/`):** Manages `fund_reservations` (`ACTIVE`, `RELEASED`, `CONSUMED`) for payout requests and maturity settlements inside MongoDB transactions.
- **`PayoutsModule` (`src/modules/payouts/`):** Shared full-payout execution engine (`PayoutsService.executeDisbursementInSession`) used by both regular payout requests (`REGULAR`) and maturity settlements (`MATURITY`), enforcing single-payout-per-enrollment, ledger balance, receipt issuance, and future obligation increment.
- **`PayoutRequestsModule` (`src/modules/payout-requests/`):** Complete member/admin payout request lifecycle including cross-month recalculation, manual `priorityRank` management, pending-dues override approval, updated-amount confirmation, fund reservations, and disbursement.
- **`MaturitySettlementsModule` (`src/modules/maturity-settlements/`):** Post-maturity entitlement generation (`grossEntitlementPaise` capped at `durationMonths`), active request transfer (`TRANSFERRED_TO_MATURITY`), reservation reattachment without double-deduction, pending-dues review (`REVIEW_REQUIRED` -> `APPROVED` | `ON_HOLD`), and full maturity disbursement.

## 2. API Endpoints (26 Phase 5 Routes)
### Group Reservations (`GroupsController`)
- `GET /api/v1/groups/:id/fund-reservations` — Admin listing of active/historical reservations.

### Payout Requests (`PayoutRequestsController`)
- `POST /api/v1/payout-requests` — Admin or owning Member (`PENDING`).
- `GET /api/v1/payout-requests` — Admin list sorted by `priorityRank`, `requestedAt` with live applicability.
- `GET /api/v1/payout-requests/me` — Member own requests (`actualGroupCashPaise: null`).
- `GET /api/v1/payout-requests/:id` — Admin or owning Member.
- `PATCH /api/v1/payout-requests/:id/priority` — Admin manual priority rank & reason (audited).
- `POST /api/v1/payout-requests/:id/approve` — Admin approval (`duesOverrideApproved` + reason if dues > 0; transitions to `APPROVED` or `AWAITING_FUNDS`).
- `POST /api/v1/payout-requests/:id/confirm-updated-amount` — Admin confirmation when cross-month payout increased.
- `POST /api/v1/payout-requests/:id/reject` — Admin rejection (releases any active reservation).
- `POST /api/v1/payout-requests/:id/cancel` — Owning Member (`PENDING` only) or Admin (releases active reservation).
- `GET /api/v1/payout-requests/:id/fund-availability` — Admin live usable funds & shortfall check.
- `POST /api/v1/payout-requests/:id/reserve` *(Idempotency-Key)* — Admin reserve full applicable amount.
- `POST /api/v1/payout-requests/:id/adjust-reservation` *(Idempotency-Key)* — Admin increment reservation for cross-month increase.
- `POST /api/v1/payout-requests/:id/release-reservation` *(Idempotency-Key)* — Admin release reservation with reason.
- `POST /api/v1/payout-requests/:id/disburse` *(Idempotency-Key)* — Admin transactional full disbursement.

### Completed Payouts (`PayoutsController`)
- `GET /api/v1/payouts`, `GET /api/v1/payouts/me`, `GET /api/v1/payouts/enrollment/:enrollmentId`, `GET /api/v1/payouts/:id`.

### Maturity Settlements (`MaturitySettlementsController`)
- `POST /api/v1/maturity-settlements/generate` *(optional Idempotency-Key)* — Generate final-month settlements post-term.
- `GET /api/v1/maturity-settlements`, `GET /api/v1/maturity-settlements/me`, `GET /api/v1/maturity-settlements/:id`.
- `POST /api/v1/maturity-settlements/:id/review` — Admin decision (`APPROVED` | `ON_HOLD`) + reason.
- `POST /api/v1/maturity-settlements/:id/reserve` *(Idempotency-Key)* — Reserve/top-up maturity entitlement.
- `POST /api/v1/maturity-settlements/:id/release-reservation` *(Idempotency-Key)*.
- `POST /api/v1/maturity-settlements/:id/disburse` *(Idempotency-Key)* — Full maturity disbursement.

---

## 3. Step-by-Step Manual Swagger Testing Guide (`http://localhost:5001/docs`)
1. **Authenticate Admin:** `POST /api/v1/auth/login` -> click **Authorize** -> paste `accessToken`.
2. **Prepare Group & Funds:** Create/activate a `FIXED_CHIT` group (`startMonth` matching current or earlier IST month), create enrollments, generate obligations (`POST /api/v1/obligations/generate`), and record verified collections (`POST /api/v1/payments` with unique `Idempotency-Key`) so `GET /api/v1/groups/{id}/fund-balance` shows positive `actualCashBalancePaise`.
3. **Create Payout Request:** `POST /api/v1/payout-requests` with `{ "enrollmentId": "<id>" }`. Confirm server sets `requestedGroupMonth` and `originalQuotedAmountPaise`.
4. **Update Priority:** `PATCH /api/v1/payout-requests/{id}/priority` with `{ "priorityRank": 1, "priorityReason": "Manual verification" }`. Verify audit log in `GET /api/v1/audit`.
5. **Test Dues Override:** For an enrollment with unpaid installments, verify `POST /api/v1/payout-requests/{id}/approve` with `{}` rejects with `400`, then send `{ "duesOverrideApproved": true, "duesOverrideReason": "Verified" }` -> transitions to `APPROVED` (or `AWAITING_FUNDS` if shortfall exists).
6. **Reserve & Check Fund Balance:** `POST /api/v1/payout-requests/{id}/reserve` (`Idempotency-Key: res-manual-001`) with `{ "expectedApplicableAmountPaise": 5000000 }`. Inspect `GET /api/v1/groups/{id}/fund-balance` (`actualCashBalancePaise` unchanged; `reservedFundsPaise` increased; `availableFundsPaise` decreased).
7. **Disburse & Inspect Accounting:** `POST /api/v1/payout-requests/{id}/disburse` (`Idempotency-Key: disb-manual-001`) with `disbursementDate <= today IST`, `paymentMethod`, and `confirmedApplicableAmountPaise`. Inspect `GET /api/v1/payouts`, `GET /api/v1/ledger`, `GET /api/v1/receipts`, and re-generate obligations next month to confirm `base + monthlyInterestPaise` starts from month following disbursement.
8. **Maturity Settlements:** For a group whose `calendarMonthIndex > durationMonths`, execute `POST /api/v1/maturity-settlements/generate`, review any `REVIEW_REQUIRED` rows via `POST /api/v1/maturity-settlements/{id}/review`, reserve, and disburse via `POST /api/v1/maturity-settlements/{id}/disburse`.
