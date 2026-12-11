# Payment, Allocation, Receipt & Reversal Workflow (`PaymentsModule`)

## 1. End-to-End Transactional Payment Flow (`POST /api/v1/payments`)
Requires `ADMIN` JWT bearer token and a unique `Idempotency-Key` header (`4–128` chars):
1. **Input Validation:** Verifies positive safe integer paise (`receivedAmountPaise` and allocations), rejects `CHEQUE` (unsupported uncleared flow), rejects duplicate `obligationId` entries, and requires `sum(allocations) === receivedAmountPaise`.
2. **MongoDB Idempotency Check (`payment_idempotency`):**
   - Same `Idempotency-Key` + identical SHA-256 request fingerprint -> returns original `PaymentTransactionResult` without double posting.
   - Same `Idempotency-Key` + altered payload -> `409 ConflictException`.
3. **Conditional Atomic Obligation Update:** Uses `findOneAndUpdate` with `$expr` (`totalDuePaise - paidAmountPaise >= allocatedAmountPaise`) inside `session` so concurrent requests cannot over-allocate.
4. **Ledger, Payment, Allocations, Receipt & Audit:**
   - Posts balanced `MEMBER_PAYMENT_COLLECTION` journal entry.
   - Persists immutable `Payment` (`PAY-XXXX`) and `PaymentAllocation` rows.
   - Generates `Receipt` snapshot (`RCP-XXXX`).
   - Appends `AuditLog` entries for ledger, receipt, and payment.

## 2. Partial Payment Example
Monthly Obligation `OBL-0001`: ₹2,100 (`210000` paise)
- Payment 1 (`₹1,000` = `100000`): `paidAmountPaise = 100000`, `outstanding = 110000`, status = `PARTIALLY_PAID`
- Payment 2 (`₹500` = `50000`): `paidAmountPaise = 150000`, `outstanding = 60000`, status = `PARTIALLY_PAID`
- Payment 3 (`₹600` = `60000`): `paidAmountPaise = 210000`, `outstanding = 0`, status = `PAID`

## 3. Reversal Flow (`POST /api/v1/payments/:id/reverse`)
Requires `ADMIN`, `Idempotency-Key`, and mandatory `reason`:
1. Verifies payment is `CONFIRMED` (`409` if already `REVERSED`).
2. Verifies reversing `receivedAmountPaise` will not cause negative group cash (`422` otherwise).
3. Marks active `PaymentAllocation` rows `isReversed: true`, reduces each obligation's `paidAmountPaise`, and recalculates `UNPAID` / `PARTIALLY_PAID`.
4. Posts compensating balanced `MEMBER_PAYMENT_REVERSAL` ledger transaction referencing original `ledgerTransactionId`.
5. Preserves original `Payment` (`status = REVERSED`) and `Receipt` (`status = REVERSED`) + logs audit trail.
