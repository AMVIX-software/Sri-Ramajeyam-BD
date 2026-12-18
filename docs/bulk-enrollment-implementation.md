# Bulk Member Enrollment Implementation

## Overview
Single-member chit enrollment in Regular Chit (`FIXED_CHIT`) groups has been replaced by an atomic, searchable, multi-member bulk enrollment workflow that creates independent enrollment documents per chit while preserving all existing financial and idempotency invariants.

## Backend API (`chit-fund-BD`)
- **Endpoint**: `POST /api/v1/groups/:groupId/enrollments/bulk` (Admin-only, `Roles(UserRole.ADMIN)`).
- **Backward Compatibility**: `POST /api/v1/enrollments` remains preserved.
- **DTO (`BulkCreateEnrollmentDto`)**:
  - `members[]`: `{ memberId: ObjectId, chitCount: int >= 1, joiningMonthNumber: int >= 1, enrolledAt?: ISO8601 }`.
- **Configurable Operational Batch Limits** (NOT group capacity limits; groups remain unlimited):
  - `BULK_ENROLLMENT_MAX_MEMBERS` (default `50`)
  - `BULK_ENROLLMENT_MAX_CHITS_PER_MEMBER` (default `10`)
  - `BULK_ENROLLMENT_MAX_TOTAL_CHITS` (default `200`)
- **Validation & Atomicity (`EnrollmentsService.createBulk`)**:
  1. Requires `Idempotency-Key` header (8–128 chars) and computes canonical SHA-256 request hash over `{ groupId, members }`.
  2. Rejects duplicate `memberId` entries, zero/negative counts, counts exceeding operational batch limits, `ELA_CHIT` groups, non-`DRAFT`/non-`ACTIVE` groups, inactive/missing members, and out-of-range `joiningMonthNumber` (`1..durationMonths`) before any writes.
  3. Executes inside `runInTransaction(connection, ...)`:
     - Checks `PaymentIdempotency` (`BULK_ENROLL:<groupId>:<idempotencyKey>`): replays identical `responseSnapshot` on matching hash, or throws `409 Conflict` on payload mismatch.
     - Atomically reserves contiguous ranges of `ENR-XXXX` codes and per-group `enrollmentNumber` values using `reserveFormattedCodeRange` and `reserveGroupEnrollmentNumberRange` (single `$inc` per counter).
     - Inserts `sum(chitCount)` independent `Enrollment` documents via `insertMany(..., { session, ordered: true })`.
     - For `ACTIVE` `FIXED_CHIT` groups, calls `ObligationsService.generateForEnrollmentsBatchInSession(...)` using a single `OBL-XXXX` range reservation and `insertMany` for all applicable months (`1..joiningMonthNumber`) per chit.
     - Writes one `AuditLog` (`AuditAction.BULK_ENROLLMENT_CREATED`) and stores the `PaymentIdempotency` record inside the same transaction.
     - Emits one post-commit `DomainEvent` (`afterCommit`) triggering member in-app notifications and Socket.IO `enrollment.bulk_created`.

## Frontend (`chit-fund-FD`)
- **Component**: [`BulkEnrollmentModal`](../chit-fund-FD/src/components/groups/BulkEnrollmentModal.tsx) mounted in `/admin/groups/[id]`.
- **Title**: `"Enroll Members / Add Multiple Chits"` (`en.json` & `ta.json`).
- **Three Sections**:
  - **Section A — Member Search**: Debounced (300ms) cursor-paginated server search (`GET /api/v1/members/search`), Load More pagination, clear search, error/retry, checkbox selection, selected badge, and existing group chit count badge. Selections persist across search queries and pages.
  - **Section B — Selected Members**: Memoized rows (`React.memo`) on desktop table / mobile cards with `-` / number input / `+` chit controls, joining month input, resulting total (`existing + new`), and remove action.
  - **Section C — Review & Confirm**: Displays group name, distinct selected members, total new chits, existing chits for selected members, monthly base contribution for newly added chits, late-joining warning with applicable earlier obligation estimate, and stable `Idempotency-Key` preserved across retries of unchanged payloads.
