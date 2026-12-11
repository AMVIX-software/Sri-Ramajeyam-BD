# Phase 4 Implementation Guide — Obligations, Collections, Partial Payments & Ledger

## 1. Architecture Overview
Phase 4 extends `chit-fund-BD` with six modular NestJS features layered cleanly without circular dependencies:

1. **Audit (`AuditModule` -> `audit_logs`):** Append-only trail for obligation generation, payments, reversals, receipts, and ledger postings.
2. **Ledger (`LedgerModule` -> `financial_ledger`):** Balanced double-entry journal (`sum(debits) === sum(credits)`) and group fund balance calculations.
3. **Obligations (`ObligationsModule` -> `monthly_obligations`):** Idempotent per-enrollment monthly installments (`{ enrollmentId, monthNumber }` unique index) supporting late-enrollment catch-up.
4. **Receipts (`ReceiptsModule` -> `receipts`):** Immutable JSON receipt snapshots linked 1:1 with payments.
5. **Payments (`PaymentsModule` -> `payments`, `payment_allocations`, `payment_idempotency`):** Transactional full/partial payment posting, explicit allocations, MongoDB idempotency, and compensating reversals.
6. **Collections (`CollectionsModule`):** Read-only filtered views and period summaries distinguishing received cash vs allocated month obligations.

## 2. Obligation Generation & Late Enrollment Strategy
- **DRAFT groups:** Zero payable obligations generated before activation.
- **ACTIVE late enrollments (`EnrollmentsService.create`):** Generates Months `1..joiningMonthNumber` inside the same MongoDB transaction as the enrollment record so no enrollment can exist in an incomplete state.
- **Catch-up & batch generation (`POST /api/v1/obligations/generate`):** Idempotently creates any missing obligations up to `upToMonthNumber` (or current `Asia/Kolkata` group month) and skips existing `{ enrollmentId, monthNumber }` records.
- **Future installments:** Remain projected schedule items via `GET /groups/:id/schedule` and are never treated as overdue or collected.

## 3. Dry-Run Migration & Reconciliation
Run the read-only reconciliation check before migrating any existing production data:
```bash
npm run reconcile:phase4:dry-run
```
This inspects active groups, enrollments, expected vs existing obligations, duplicates, and flags groups with elapsed months requiring owner-approved opening balances.

## 4. Test Instructions & Known Limitations
- Unit suite: `npm test` (runs pure calculation, validation, ledger, and payment tests).
- Replica-set E2E suite: `npm run test:e2e` (verifies `MongoMemoryReplSet` transactions, partial payments, reversals, concurrency, idempotency, and injected rollback).
- **Phase 4 Limitations (Deferred by Policy):**
  - `CHEQUE` payment clearing workflow is disabled (`CASH`, `UPI`, `BANK_TRANSFER` supported).
  - Excess/advance payments and automatic oldest-due allocation are blocked until confirmed.
  - Cross-group single-payment splitting is blocked (`1` payment per group in Phase 4).
