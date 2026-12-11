# Phase 5 — End-of-Term Maturity Settlements (`MaturitySettlementsModule`)

## 1. Final-Month Entitlement Rule
- When a `FIXED_CHIT` group's calendar term finishes (`calendarMonthIndex > durationMonths`), all unpaid, non-cancelled enrollments (`confirmedPayoutMonth === null`) become eligible for Maturity Settlement.
- **No Post-Maturity Interest Inflation:** Even if settlement occurs months after maturity, gross entitlement is strictly capped at `durationMonths`:
  `grossEntitlementPaise = initialPayoutPaise + (durationMonths - 1) * monthlyInterestPaise`
  (e.g., Month 25 of ₹50,000 + ₹300/month = **₹57,200**).
- Enrollments that already received a regular payout are automatically excluded (`{ enrollmentId: 1 }` unique index + `confirmedPayoutMonth === null` query).

## 2. Pending Payout Request Transfer & Reservation Reconciliation
When `POST /api/v1/maturity-settlements/generate` runs after group maturity:
- Any active payout request (`PENDING`, `APPROVED`, `AWAITING_FUNDS`, `RESERVED`) for that enrollment transitions cleanly to `TRANSFERRED_TO_MATURITY`, links `maturitySettlementId`, and blocks ordinary disbursement on `/payout-requests/:id/disburse`.
- Any `ACTIVE` `FundReservation` attached to that request is atomically reattached (`reattachReferenceInSession`) to `MATURITY_SETTLEMENT` **without** releasing/recreating or double-deducting `reservedFundsPaise`.
- Admin calls `POST /api/v1/maturity-settlements/:id/reserve` to increment the reservation up to `grossEntitlementPaise` if the request was reserved in an earlier month.

## 3. Dues Review & Full Disbursement
- If `outstandingDuesAtReviewPaise === 0`: `reviewStatus = PENDING` (disbursable once funded).
- If `outstandingDuesAtReviewPaise > 0`: `reviewStatus = REVIEW_REQUIRED`. Disbursement is blocked until Admin explicitly calls `POST /api/v1/maturity-settlements/:id/review` with `APPROVED` (or `ON_HOLD`) and mandatory `reviewReason`.
- **No Automatic Dues Netting:** Maturity payouts always disburse full `grossEntitlementPaise`; unpaid installment dues remain separately collectible.
- Disbursement posts `MATURITY_PAYOUT_DISBURSEMENT` in `financial_ledger`, issues `MATURITY_PAYOUT_RECEIPT`, and marks `Enrollment.payoutStatus = RECEIVED` (`confirmedPayoutMonth = durationMonths`).
