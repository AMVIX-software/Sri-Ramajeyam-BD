# Phase 10B — Final System Verification (Implementation Report)

**Date:** 2026-12-11 · **Scope:** source-level verification, genuine defect fixes, static checks, manual-testing preparation.
**Not done in this phase (by instruction):** Playwright/E2E, browser automation, full Jest regression, runtime financial scenarios. Nothing here means "tested".

Related: [final-module-verification-matrix.md](./final-module-verification-matrix.md) · [manual-testing-inventory.md](./manual-testing-inventory.md) · [phase-10c-readiness.md](./phase-10c-readiness.md) · [phase-10b-testing-plan.md](./phase-10b-testing-plan.md) (full automated plan, still pending) · FD `docs/phase-9-pending-e2e-testing.md` (preserved).

## 1. What was verified (source inspection)

| Area | Result |
|---|---|
| Auth lifecycle (FD `auth-provider.tsx`) | Single-flight refresh, `queryClient.clear()` on login / OTP verify / logout / session-expiry, route-group `AuthGate` before any page query runs. No cache leakage between admin → member sessions found. |
| User ↔ member link (BD) | `members.userId` ObjectId (partial-unique), `provisionOrLinkMemberUser` refuses admin numbers and double links; member resolution everywhere via `findOne({ userId })`. Enrollment `memberId`/`groupId` are ObjectIds → queries type-consistent. |
| "No Active Group" report | Original text no longer exists. Member `/dashboard/member/enrollments` returns all Regular + Fund Chit enrollments regardless of status. Remaining root cause found: Fund Chit cards linked to the Regular-Chit detail page (see D-1). If a member still sees no enrollments, the likely cause is **data**: the login user is not linked to the member profile that holds the enrollments (`/members/:id/enable-login` or member create with login). Added to manual inventory (#8). |
| Regular Chit formulas | `chit-calculator.util.ts`: payout = initial + (month−1)×increment; contribution = base until and including payout month, base+increment after. Reference values reproduce (M25 ₹57,200; M8 lifetime ₹57,600). No capacity limits remain (only unused legacy FD mock types). |
| Payout deductions | Outstanding dues are snapshotted / re-confirmed at approval & disbursement, **not** deducted. |
| Borrowing interest | `borrowing-interest-calculator.util.ts`: BigInt, ceiling to whole rupee, fixed = agreed × opening ÷ approved (₹1,000 × 50k/100k = ₹500). Unique `(borrowingId, interestPeriod)`. |
| Payment window | Defaults 5 / 10 / 9 (+9 = inclusive 10 days). Jan 5 → normal Jan 10, no-payment Jan 20, partial Jan 8 → Jan 17, effective = later (Jan 20). Late first partial → admin review flag. |
| Penalties | Unique `(sourceType, sourceObligationId, assessmentCycleNumber)` prevents duplicate assessment. |
| Fund Chit savings amount | No PATCH route on FC enrollments → savings amount immutable for the term. |
| Savings interest | Cycle-weighted, BigInt rational sum, single ceiling on total; approved weight bounded by original weight. |
| Maturity | `calculateMaturityPreview`: DEDUCT_UNPAID_SAVINGS → gross − outstanding = paid + benefit (₹1,00,000 + ₹11,000 − ₹4,000 = ₹1,07,000); fund deductions only actual outstanding, order principal → interest → penalty; surplus shown as remaining recovery. |
| Duplicate prevention | Compound unique indexes on obligations, FC obligations, fund-interest dues, borrowing-interest dues, penalties. Cash-moving POSTs carry `Idempotency-Key`; config/approval routes (no cash) do not. |
| API contract | Scripted comparison: all 193 FD `apiClient` calls match a backend method + path (329 routes). Payload-shape conformance is runtime → manual test. |
| Navigation | Scripted check: all `href`/`router.push` targets resolve to existing pages. |
| Localization | `en.json` / `ta.json` key parity 100 %, no missing keys used by `t()`, no empty Tamil strings. |
| TODO/FIXME/mock | None in app source. `src/data/mock/seed.ts` is unreferenced legacy fixture (kept). |
| Scheduling | No cron/`@nestjs/schedule`. Obligation, interest-due and penalty generation are admin-triggered idempotent POSTs → no hosting scheduler needed for 10C. |

## 2. Defects fixed

| ID | Severity | File (FD) | Defect | Fix |
|---|---|---|---|---|
| D-1 | High (member UX / wrong data) | `app/(member)/member/groups/page.tsx` | Fund Chit enrollment cards linked to `/member/groups/{fundChitGroupId}`, which calls Regular-Chit `GET /groups/:id` (collection `groups`) → 404, and `/obligations/me` → empty → page showed an empty schedule. | Fund Chit cards link to `/member/savings` (Fund Chit member page). |
| D-2 | Medium (financial display) | `app/(member)/member/dashboard/page.tsx` | Upcoming-payments API failure rendered "No pending installments — all current dues are settled". | Error state with retry. |
| D-3 | Medium | `app/(member)/member/payments/page.tsx` | Fund Chit payments failure hidden; when both failed, error **and** "No recorded payments" shown. | Error per query; empty state suppressed on error. |
| D-4 | Medium | `app/(member)/member/savings/page.tsx` | Failures of fund requests / agreements / interest dues / penalties / settlements silently shown as empty sections. | Single error banner with retry. |
| D-5 | Medium | `app/(admin)/admin/members/[id]/page.tsx` | Statement/sub-query failure rendered ₹0 balances on overview. | Error banner ("figures may be incomplete") with retry. |
| D-6 | Low (prod config) | `app/(auth)/login/page.tsx` | "Development OTP Mode" notice shown in production builds. | Shown only when `NODE_ENV !== "production"`. |
| D-7 | Low (navigation) | `app/(admin)/admin/page.tsx`, `app/(member)/member/page.tsx` (new) | Bare `/admin`, `/member` returned 404. | Server redirect to the respective dashboard. |

Backend: **no changes** (no backend defect confirmed by inspection). Phase 10A protections untouched.

## 3. Remaining gaps / documented (not fixed)

- **Hard-coded English** in many page bodies (empty-state titles, card labels); navigation/headings use `t()`. Full Tamil coverage of page bodies is a content task, not a defect fix — owner decision.
- **Member dashboard query efficiency:** `member-dashboard.service.ts` loads all Regular groups / FC groups / terms / cycles and all advance allocations, then filters in memory. Correct output, no data exposure; performance risk as data grows. Candidate for 10C/post-launch optimisation.
- Announcements backend module absent (honest placeholder, FD `known-integration-limitations.md`).
- Dependency majors still open: mongoose 9 (F-02, release blocker), bcrypt 6 (F-19), exceljs (F-20), zod 4 / Next 16 (F-21).

## 4. Static verification (2026-12-11, once each)

| Repo | Command | Result |
|---|---|---|
| chit-fund-FD | `npm run lint` | PASSED |
| chit-fund-FD | `npx tsc --noEmit` | PASSED |
| chit-fund-FD | `npm run build` | PASSED (41 static pages) |
| chit-fund-BD | `npm run lint` | PASSED |
| chit-fund-BD | `npx tsc --noEmit` | PASSED |
| chit-fund-BD | `npm run build` | PASSED |

## 5. Testing status

Playwright E2E: **DEFERRED** · Automated browser testing: **NOT RUN** · Full regression (Jest/backend e2e): **DEFERRED** · Manual testing: **PENDING** · Responsive visual: **PENDING** · Financial workflow runtime verification: **PENDING**.
