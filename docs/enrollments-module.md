# Enrollments Module (`EnrollmentsModule`)

## Overview
`EnrollmentsModule` records each independent chit commitment (`enrollments` collection).

- **Unlimited Enrollments:** Sequential `enrollmentNumber` (`1, 2, 3, ...`) is atomically generated per group and may freely exceed `group.durationMonths`.
- **Multiple Chits Per Member:** Same member can hold multiple independent chits in the same group (`{ memberId, groupId }` index is non-unique) and across different groups.
- **Active Late Enrollment:** Enrollment is permitted in `DRAFT` and `ACTIVE` groups during the configured `durationMonths` term (`joiningMonthNumber` between `1` and `durationMonths`). Enrollment after the group term ends is rejected unless an approved extension policy exists.
- **No Unapproved Side Effects:** `confirmedPayoutMonth` stays `null` during Phase 3 (managed in Phase 5 Payout Execution). Persistent monthly obligations are deferred to Phase 4; Phase 3 provides the late-joining installment calculation preview.

## Endpoints (`/api/v1/enrollments`)

| Method | Path | Role | Purpose |
|---|---|---|---|
| `POST` | `/api/v1/enrollments/preview-late-joining` | `ADMIN` | Preview previous month dues + joining month due for single or multiple chits (pure calculation). |
| `POST` | `/api/v1/enrollments` | `ADMIN` | Create an unlimited enrollment inside a MongoDB transaction (`DRAFT` or `ACTIVE` group within term). |
| `GET` | `/api/v1/enrollments` | `ADMIN` | Paginated enrollment list with `groupId`, `memberId`, `status` filters. |
| `GET` | `/api/v1/enrollments/me` | `MEMBER` | Authenticated member's own chits across all groups. |
| `GET` | `/api/v1/enrollments/:id` | `ADMIN`, `MEMBER` | Enrollment details + late-joining preview (`MEMBER` strictly restricted to own enrollments). |
| `PATCH` | `/api/v1/enrollments/:id` | `ADMIN` | Update `joiningMonthNumber` or `enrolledAt` while group is `DRAFT`. |
| `POST` | `/api/v1/enrollments/:id/cancel` | `ADMIN` | Cancel a `DRAFT` group enrollment (history preserved; active settlement awaits Phase 4/5 rules). |
