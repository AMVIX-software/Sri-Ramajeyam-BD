# Frontend-to-Backend Requirement Mapping

Inspecting `../chit-fund-FD` identified **38 Next.js App Router pages**, Zod schemas in `src/lib/validators/schemas.ts`, domain types in `src/types/domain.ts`, and pure fixed chit rules in `src/server/domain/financial/fixedChit.ts`.

## 1. Frontend Modules & Planned Backend APIs

| Frontend Route(s) (`chit-fund-FD`) | Key UI Forms, Filters & Tables | Planned Backend Endpoints (`chit-fund-BD`) | Target Phase |
| :--- | :--- | :--- | :--- |
| `/`, `/privacy`, `/terms`, `/contact` | Public static pages (no financial data) | `GET /api/v1/health` | Phase 1 |
| `/login`, `/change-password`, `/member/change-password`, `/admin/users`, `/admin/profile`, `/member/profile` | Mobile+password login (`indianMobileSchema`), role management (`ADMIN`, `MEMBER`), password change, dev mock OTP flow | `POST /api/v1/auth/login`, `/request-otp`, `/verify-otp`, `/refresh`, `/logout`, `GET /auth/me`, `GET/PATCH /users` | Phase 2 |
| `/admin/members`, `/admin/members/new`, `/admin/members/[id]` | Search (`name`/`mobile`/`code`), filters (`group`, `status`), sort (`name`/`joining`), pagination, 9-tab member profile, activate/deactivate | `GET/POST /api/v1/members`, `GET /api/v1/members/me`, `GET/PATCH /api/v1/members/:id`, `PATCH /members/:id/status`, `POST /members/:id/enable-login`, `POST /members/:id/disable-login`, `GET /members/:id/enrollments` | Phase 3 (Ready) |
| `/admin/groups`, `/admin/groups/new`, `/admin/groups/[id]`, `/member/groups`, `/member/groups/[id]` | Type (`FIXED_CHIT`, `AMAVASAI_SAVINGS`), status, initial payout, base contribution, monthly interest, duration, start month, due day, capacity, payout schedule, enrollment slots | `POST /groups/preview-schedule`, `GET/POST /api/v1/groups`, `GET/PATCH /api/v1/groups/:id`, `POST /groups/:id/activate`, `GET /groups/:id/schedule`, `GET /groups/:id/enrollments`, `GET/POST/PATCH /enrollments`, `GET /enrollments/me`, `POST /enrollments/:id/cancel` | Phase 3 (Ready) |
| `/admin/collections`, `/member/contributions` | Group + month selector, partial payment progress (`UNPAID`, `PARTIALLY_PAID`, `PAID`), separate overdue status | `GET /api/v1/collections`, `/collections/summary`, `/collections/obligations` | Phase 4 |
| `/admin/payments`, `/admin/payments/record`, `/member/payments` | Method (`CASH`, `UPI`, `BANK_TRANSFER`, `OTHER`), explicit `paymentAllocations`, partial installments, reversals | `GET/POST /api/v1/payments`, `GET /api/v1/payments/:id`, `POST /payments/:id/reverse` | Phase 4 |
| `/admin/audit-logs`, Ledger views | Balanced debit/credit group ledger, audit decisions | `GET /api/v1/ledger`, `GET /api/v1/ledger/groups/:groupId`, `GET /api/v1/groups/:id/fund-balance` | Phase 4 |
| `/admin/payouts`, `/member/payouts`, Maturity | Manual `priorityRank`, pending-dues override approval with reason, cross-month applicable amount confirmation, fund reservations, `AWAITING_FUNDS` shortage indicator, full payout only, maturity review | `POST/GET /payout-requests`, `PATCH /payout-requests/:id/priority`, `POST /approve`, `/confirm-updated-amount`, `/reject`, `/cancel`, `/reserve`, `/adjust-reservation`, `/release-reservation`, `/disburse`, `GET /payout-requests/:id/fund-availability`, `GET /groups/:id/fund-reservations`, `GET /payouts`, `GET/POST /maturity-settlements/*` | Phase 5 (Ready) |
| Future Borrowing & Inter-group UI | External/internal funding sources, `PERCENTAGE` (`bps`) & proportionally reducing `FIXED_AMOUNT`, monthly opening principal, partial receipts, drawdown closure, manual interest allocations, principal repayments, consolidated elimination | `POST/GET/PATCH /funding-sources`, `POST /borrowings/preview`, `POST/GET /borrowings`, `POST /borrowings/:id/approve`, `cancel`, `close-drawdown`, `close`, `GET /borrowings/:id/drawdown-summary`, `statement`, `POST/GET /borrowings/:id/receipts`, `POST /borrowing-interest/preview`, `generate`, `GET /borrowing-interest`, `GET /borrowings/:id/interest-dues`, `interest-payments`, `POST /borrowings/:id/pay-interest`, `GET /borrowings/:id/repayments`, `POST /borrowings/:id/repay-principal`, `POST/GET /inter-group-funding`, `GET /groups/:id/borrowing-summary`, `borrowings`, `GET /reports/borrowings`, `monthly-borrowings`, `interest`, `principal-repayments`, `inter-group-funding`, `financial-liabilities`, `consolidated`, `reconciliation` | Phase 6 (Ready) |
| `/admin/savings`, `/member/savings` | Variable Amavasai deposits, lunar calendar dates, cumulative member principal | `GET/POST /api/v1/savings` *(rules pending Phase 7 approval)* | Phase 7 |
| `/admin/dashboard`, `/admin/receipts`, `/admin/reports`, `/admin/announcements`, `/admin/notifications` | KPIs, charts, receipts, 20 financial/borrowing/consolidated reports, notifications | `GET /dashboard/*`, `/receipts`, `/reports/monthly-collections`, `/payouts`, `/maturity`, `/borrowings`, `/interest`, `/consolidated` | Phase 8 |

## 2. Frontend Alignment & Phase 7 Authentication Integration Plan
- **Frontend UI Inspection (`chit-fund-FD/src/app/(auth)/login/page.tsx`):**
  - The existing frontend login page currently uses **Mobile Number + Password** for both `ADMIN` and `MEMBER` (`loginSchema` in `src/lib/validators/schemas.ts`), with `change-password` handling forced temporary password updates and WhatsApp OTP disabled.
  - **Contract Difference Noted:** Phase 2 backend supports password login (`POST /api/v1/auth/login`) for `ADMIN` and any password-enabled `MEMBER`, **plus** development-only Member OTP endpoints (`POST /api/v1/auth/request-otp`, `/verify-otp`). No frontend UI was redesigned in Phase 2.
- **Mock Services to Replace in Phase 7:**
  - `chit-fund-FD/src/lib/demo-store.tsx` (`loginDemo`, `completeFirstPasswordChange`, `logoutDemo`, `updateUserRole`).
  - Frontend integration will add an Axios/fetch API client pointing to `NEXT_PUBLIC_API_BASE_URL=http://localhost:5001/api/v1` with `credentials: 'include'` (for `sr_refresh_token` cookie), in-memory `accessToken`, and a single-flight `/auth/refresh` lock to serialize concurrent refreshes.

## 3. Phase 3 Frontend Compatibility & Integration Notes (For Phase 9)
No UI files in `chit-fund-FD` were redesigned or API-integrated during Phase 3. When integrating `chit-fund-FD` in Phase 9:
- **Remove Capacity Caps (`maxSlots`):** Update `chit-fund-FD/src/app/(admin)/admin/groups/new/page.tsx` and group detail pages to remove `capacity` / `maxSlots` caps, available-slot warnings, and occupancy percentages so groups accept unlimited enrollments.
- **Separate Metrics & Pagination:** Display `distinctMemberCount` and `totalEnrollments` separately on group cards and paginate unlimited enrollment tables cleanly.
- **Multi-Chit & Late Enrollment UI:** Allow selecting the same member multiple times for new chits even while a group is `ACTIVE`, and surface the `POST /enrollments/preview-late-joining` breakdown (`previousMonthDuesPaise`, `currentMonthDuePaise`, `totalPayableAllChitsPaise`).
- **Future Reducing-Balance Borrowing & Ledger Screens (Phases 4–8):** Reserve views for Monthly Collections, Partial Payment Entry & Allocation Breakdown, Manual Payout Priority, Pending-Dues Override Approval with Reason, Funding Shortage Indication, Maturity Settlement Review, Percentage & Proportionally Reducing Fixed Interest, Monthly Opening Principal, Current Outstanding Principal, Principal & Interest Payment Histories, Group Financial Statements, and Consolidated Reports.
- **Field Name Mapping (`chit-fund-FD` <-> `chit-fund-BD`):**
  - Member: `fullName` <-> `name`, `mobile` <-> `phoneNumber`, `joiningDate` (`YYYY-MM-DD`) <-> `joinedAt` (ISO timestamp), plus optional `nomineeName`, `nomineeRelationship`, `nomineePhoneNumber`.
  - Group: `startDate` (`YYYY-MM-DD`) <-> `startMonth` (`YYYY-MM`), `dueDayOfMonth` <-> `dueDay`, `initialPayoutAmountPaise` <-> `initialPayoutPaise` (`durationMonths` defines term only).
  - Enrollment: `slotNumber` -> `enrollmentNumber` + `joiningMonthNumber`.

## 4. Phase 6 Frontend API Readiness Contracts (For Phase 9 Integration)
- **Money & Rates:** Send/receive all currency figures in **integer paise** (`100 paise = ₹1`) and percentage rates in **integer basis points** (`monthlyInterestRateBps`, e.g., `200` = `2.00%`, `150` = `1.50%`).
- **Idempotency Keys:** Send a fresh UUID/key in the `Idempotency-Key` request header for `POST /borrowings/:id/receipts`, `POST /inter-group-funding/:id/receipts`, `POST /borrowings/:id/pay-interest`, `POST /borrowings/:id/repay-principal`, and optionally `POST /borrowing-interest/generate`.
- **Borrowing Lifecycle UI State:**
  - Creating/Approving a borrowing returns `approvedPrincipalPaise` and `remainingApprovedPrincipalPaise === approvedPrincipalPaise`, `totalReceivedPrincipalPaise === 0`, `outstandingPrincipalPaise === 0`. Do not count approved headroom as group cash.
  - Multiple partial receipts update `drawdownStatus` (`NOT_DRAWN` -> `PARTIAL_RECEIPT` -> `FULLY_DRAWN`), and `POST /borrowings/:id/close-drawdown` moves `PARTIAL_RECEIPT` -> `DRAW_CLOSED` while preserving `cancelledUndrawnPrincipalPaise`.
  - Principal repayments (`repay-principal`) only affect interest starting the **next calendar month** (`effectiveMonth + 1`), never restoring drawdown capacity.
  - Interest payments (`pay-interest`) must submit explicit `allocations: [{ interestObligationId, allocatedAmountPaise }]` matching `paidAmountPaise`.
  - Feature flag handling: `GET /reports/consolidated` and `POST /inter-group-funding/*` enforce `ALLOW_SYNTHETIC_INTER_GROUP_FUNDING` on the backend (`403` when disabled in production).
