# Fund Chit — Payment Window Policy

Both savings installment obligations and fund interest obligations share `payment-window.util.ts`.

## Formula
- `normalDueDate = collectionDate + 5 calendar days`
- `noPaymentExtendedDueDate = normalDueDate + 10 calendar days` (15 calendar days after collection date)
- `partialPaymentExtendedDueDate = firstPartialPaymentDate + 9 calendar days` (first partial payment day counts as Day 1)
- `effectivePaymentDeadline = max(noPaymentExtendedDueDate, partialPaymentExtendedDueDate)`
- `penaltyStartDate = effectivePaymentDeadline + 1 calendar day`

## Worked Examples
1. **No payment (Jan 5 collection):** Normal due `Jan 10`; Extended window `Jan 11..Jan 20`; Penalty starts `Jan 21`.
2. **Early partial payment (Jan 8):** `Jan 8 + 9 = Jan 17` vs `Jan 20` -> `effectivePaymentDeadline = Jan 20`; Penalty starts `Jan 21`.
3. **Multiple partial payments (Jan 8, then Jan 12):** `firstPartialPaymentDate` remains `Jan 8`; second payment does NOT reset the deadline.
4. **Late partial payment near end of window (Jan 18):** `Jan 18 + 9 = Jan 27` -> extends deadline to `Jan 27`; Penalty starts `Jan 28`.
5. **First partial payment after existing deadline (e.g., Jan 25 — 20 days after Jan 5):** Enters `REVIEW_REQUIRED` (`POST /fund-chit/obligations/:obligationId/review-late-payment`). Admin explicitly chooses to retain deadline, approve a revised deadline, or keep existing penalties intact.
