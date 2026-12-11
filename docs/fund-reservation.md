# Fund Reservation & Available Balance Management (`FundReservationsModule`)

## 1. Balance Model
For every chit group:
```text
actualCashBalancePaise  = sum(1001_CASH_BANK debits) - sum(1001_CASH_BANK credits)
reservedFundsPaise      = sum(fund_reservations.reservedAmountPaise where status = 'ACTIVE')
availableFundsPaise     = actualCashBalancePaise - reservedFundsPaise
```
For an individual payout request or maturity settlement:
```text
usableFundsForRequestPaise = availableFundsPaise + ownActiveReservationPaise
fundingShortfallPaise      = max(0, currentApplicablePayoutPaise - usableFundsForRequestPaise)
```

## 2. Why Reservations Do Not Touch `1001_CASH_BANK`
- Creating a `FundReservation` only earmarks existing cash for an approved chit payout or maturity settlement. No money leaves the bank or cash box until disbursement.
- Therefore:
  - Reserving decreases `availableFundsPaise`, **not** `actualCashBalancePaise`.
  - Disbursement consumes the `ACTIVE` reservation (`status = 'CONSUMED'`) and posts the real cash outflow (`CREDIT 1001_CASH_BANK`), cleanly keeping `actualCashBalancePaise - reservedFundsPaise` accurate with zero double-deduction.
  - Releasing a reservation (`POST /release-reservation`) restores `availableFundsPaise` with a mandatory audit reason (`RELEASED`).
  - Cross-month increments are handled atomically via `POST /adjust-reservation` (only allocating the positive incremental difference against unreserved `availableFundsPaise`).
  - Reversing a prior collection payment (`POST /payments/:id/reverse`) acquires the group lock and verifies `availableFundsPaise >= payment.receivedAmountPaise` so reserved payout funds can never be undermined.
