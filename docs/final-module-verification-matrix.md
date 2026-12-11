# Final Module Verification Matrix (Phase 10B)

Statuses: IMPLEMENTED · PARTIALLY_IMPLEMENTED · MISSING · STATICALLY_VERIFIED (source inspected + lint/tsc/build pass) · MANUAL_TEST_PENDING · BLOCKED · NOT_APPLICABLE.
"STATICALLY_VERIFIED" never means functionally tested. Every row is **MANUAL_TEST_PENDING**.

| Module | FD route | BD controller(s) | Impl. | Static | Known defects / notes | Prod blocker |
|---|---|---|---|---|---|---|
| Admin login (mobile + password) | `/login` | `auth` | IMPLEMENTED | STATICALLY_VERIFIED | — | No |
| Member OTP login | `/login` (OTP tab) | `auth` | IMPLEMENTED (mock provider) | STATICALLY_VERIFIED | Dev-only; prod `OTP_PROVIDER=disabled` → 503 | **BLOCKED** (no approved channel) |
| Session restore / refresh / logout | all | `auth` | IMPLEMENTED | STATICALLY_VERIFIED | Cross-tab refresh (S2) unverified | No |
| Users | `/admin/users` | `users` | IMPLEMENTED | STATICALLY_VERIFIED | — | No |
| Members + login access | `/admin/members`, `/new`, `/[id]` | `members` | IMPLEMENTED | STATICALLY_VERIFIED | D-5 fixed (₹0 on error) | No |
| Regular Chit groups | `/admin/groups`, `/new`, `/[id]` | `groups` | IMPLEMENTED | STATICALLY_VERIFIED | No capacity limits | No |
| Regular Chit enrollment | `/admin/groups/[id]`, `/admin/members/[id]` | `enrollments` | IMPLEMENTED | STATICALLY_VERIFIED | Late-joining preview present | No |
| Member groups view | `/member/groups`, `/member/groups/[id]` | `dashboard`, `groups`, `obligations` | IMPLEMENTED | STATICALLY_VERIFIED | D-1 fixed (FC link) | No |
| Obligations / collections | `/admin/collections`, `/member/contributions` | `obligations`, `collections` | IMPLEMENTED | STATICALLY_VERIFIED | Admin-triggered generation | No |
| Payments, partial, reversal | `/admin/payments`, `/record`, `/member/payments` | `payments` | IMPLEMENTED | STATICALLY_VERIFIED | D-3 fixed | No |
| Payout request → approval → reservation → disbursement | `/admin/payouts`, `/member/payouts` | `payout-requests`, `payouts`, `fund-reservations` | IMPLEMENTED | STATICALLY_VERIFIED | Dues not deducted (by rule) | No |
| Regular Chit maturity | `/admin/payouts` | `maturity-settlements` | IMPLEMENTED | STATICALLY_VERIFIED | — | No |
| Funding sources / borrowing / receipts / interest / repayment | `/admin/borrowings` | `funding-sources`, `borrowings`, `borrowing-interest`, `borrowing-repayments` | IMPLEMENTED | STATICALLY_VERIFIED | Formula matches ₹500 reference | No |
| Inter-group funding | `/admin/borrowings` | `inter-group-funding` | IMPLEMENTED | STATICALLY_VERIFIED | Consolidation elimination = runtime check | No |
| Fund Chit groups, terms, calendar (Amavasai/Pournami/Monthly) | `/admin/savings` (Terms tab) | `fund-chit/groups`, `terms`, `calendar` | IMPLEMENTED | STATICALLY_VERIFIED | Lunar dates astronomical (not 30-day) | No |
| FC enrollment, savings, advance, partial | `/admin/savings` (Collections tab), `/member/savings` | `fund-chit/enrollments`, `collections`, `obligations` | IMPLEMENTED | STATICALLY_VERIFIED | Savings amount immutable; D-4 fixed | No |
| Payment window & penalties | `/admin/savings` | `fund-chit/penalties`, `obligations` | IMPLEMENTED | STATICALLY_VERIFIED | Unique per obligation+cycle | No |
| Fund request → negotiation → acceptance → distribution | `/admin/savings` (Financing), `/member/savings` | `fund-requests`, `fund-agreements`, `fund-distributions` | IMPLEMENTED | STATICALLY_VERIFIED | — | No |
| Fund interest & principal repayment | `/admin/savings` (Financing) | `fund-interest`, `principal-repayments` | IMPLEMENTED | STATICALLY_VERIFIED | — | No |
| Savings interest / benefit approval | `/admin/savings` (Maturity) | `savings-interest`, `benefit-approvals` | IMPLEMENTED | STATICALLY_VERIFIED | Ceiling rounding on total | No |
| FC maturity settlement (full/partial) | `/admin/savings` (Maturity) | `fund-chit/settlements` | IMPLEMENTED | STATICALLY_VERIFIED | ₹1,07,000 reference reproduces | No |
| Early exit / renewal | `/admin/savings`, `/member/savings` | `early-exit`, `terms` | IMPLEMENTED | STATICALLY_VERIFIED | Renewal policy per `fund-chit-renewal.md` | No |
| Group expenses | `/admin/savings` (Maturity) | `fund-chit/expenses` | IMPLEMENTED | STATICALLY_VERIFIED | — | No |
| Admin dashboard | `/admin/dashboard` | `dashboard` | IMPLEMENTED | STATICALLY_VERIFIED | Error banner present | No |
| Member dashboard | `/member/dashboard` | `dashboard` | IMPLEMENTED | STATICALLY_VERIFIED | D-2 fixed; in-memory filtering (perf) | No |
| Reports / statements / ledger / trial balance / P&L / reconciliation | `/admin/reports`, `/admin/members/[id]` | `reports`, `statements`, `ledger` | IMPLEMENTED | STATICALLY_VERIFIED | Accounting classification needs sign-off | Legal/accounting |
| Receipts (PDF, print, EN/TA) | `/admin/receipts`, `/member/receipts` | `receipts` | IMPLEMENTED | STATICALLY_VERIFIED | Visual quality manual | No |
| Exports (XLSX/CSV) | `/admin/reports` | `exports` | IMPLEMENTED | STATICALLY_VERIFIED | exceljs advisory F-20 | No |
| Audit logs | `/admin/audit-logs` | `audit` | IMPLEMENTED | STATICALLY_VERIFIED | — | No |
| Notifications | `/admin/notifications`, `/member/notifications`, bell | `notifications` | IMPLEMENTED (10C, in-app only) | STATICALLY_VERIFIED | Reminders manual (no scheduler); no WhatsApp/SMS | No |
| Announcements | `/admin/announcements`, `/member/announcements` | `announcements` | IMPLEMENTED (10C) | STATICALLY_VERIFIED | Plain text only | No |
| Settings | `/admin/settings`, `/member/profile` | `settings` | IMPLEMENTED (10C) | STATICALLY_VERIFIED | Logo via env path only; financial config stays in group/term workflows | No |
| Localization EN/TA | all | — | IMPLEMENTED (10C) | STATICALLY_VERIFIED (key parity 1654) | Tamil terminology owner review pending | No |
| Responsive layout | all | — | IMPLEMENTED | NOT_APPLICABLE (visual) | — | No |
| Dependencies | — | — | — | — | mongoose 9 (F-02) | **BLOCKED** |
