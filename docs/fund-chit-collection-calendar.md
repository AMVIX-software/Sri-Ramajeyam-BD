# Fund Chit — Collection Calendar & Date Correction

## Supported Schedules
- **`MONTHLY`**: One cycle per calendar month on `monthlyCollectionDay`, clamped safely to month-end (`CLAMP_TO_MONTH_END`, e.g., Jan 31 -> Feb 29 in leap years / Feb 28 in non-leap years -> Mar 31).
- **`AMAVASAI` & `POURNAMI`**: Calculated via astronomical syzygy search (`Meeus Chapter 49`, IST `Asia/Kolkata`, `ASTRONOMICAL_MEEUS_SYZYGY_IST`). Variable synodic lengths (~29–30 days) naturally support two lunar events within one English calendar month as separate cycles.
  - Because exact Tamil Panchangam sunrise-tithi conventions can differ locally from exact instant syzygy times, astronomical cycles carry `requiresAdminReview = true`, and admins may supply `manualCalendarDates` or inspect/correct dates before activation.

## Audited Date Correction Workflow
1. Preview impact (`POST /fund-chit/cycles/:cycleId/correction-preview`) checking existing obligations, penalties, and fund interest records.
2. Commit correction (`POST /fund-chit/cycles/:cycleId/correct`) with mandatory `reason`:
   - **No financial records posted:** Updates date while enforcing strict chronological ordering across surrounding cycles, preserving `originalCollectionDate` and appending to `correctionHistory`, and recalculating deadlines.
   - **Existing financial records posted:** Requires explicit `confirmReconciliationImpact: true`; preserves historical ledger/receipt snapshots without silently rewriting posted records.
3. All collection dates are stored as date-only `YYYY-MM-DD` strings in `Asia/Kolkata`.
