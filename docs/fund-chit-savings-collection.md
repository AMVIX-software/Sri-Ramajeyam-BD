# Fund Chit — Savings Enrollments, Obligations & Collections

## Multi-Enrollment & Late Joining
- Members (`Member` collection reused directly) may hold multiple concurrent enrollments within the same group/term (e.g., `FC-001` at `₹1,000` and `FC-003` at `₹3,000`) with concurrency-safe `enrollmentNumber`.
- `savingsAmountPaise` is strictly positive and immutable during an active term.
- Late joining generates prior cycle obligations (`1..joiningCycleNumber - 1`) for the same fixed rate/amount; historical late-joining penalties remain gated behind `PENDING_ADMIN_REVIEW`.

## Obligations & Advance Collections
- Unique index `{ enrollmentId: 1, cycleNumber: 1 }` prevents duplicate installments.
- Statuses: `UNPAID`, `PARTIALLY_PAID`, `PAID`, `SETTLED_BY_ADJUSTMENT`. Overdue status is derived dynamically from `effectivePaymentDeadline` and business date.
- Ordinary installments never exceed `durationCycles`.

## Allocation Rules & Payment Methods
- Methods: `CASH`, `UPI`, `BANK_TRANSFER`, and `CHEQUE` (with `isChequeCleared: true` required).
- Allocation modes:
  - `MANUAL`: Explicit per-obligation `allocations[]`.
  - `OLDEST_FIRST`: Outstanding past/due obligations chronologically.
  - `OLDEST_THEN_ADVANCE`: Outstanding obligations followed by upcoming cycles for advance payments (no extra early interest; no advance penalty).
- Allocation total must strictly equal `receivedAmountPaise`, cannot overpay obligations, cannot cross unrelated enrollments, and never creates an unallocated wallet.
- Every collection posts atomically with `Idempotency-Key`, balanced double-entry ledger journal (`DR Cash/Bank, CR 2002_MEMBER_SAVINGS_LIABILITY`), receipt voucher, and audit log.
