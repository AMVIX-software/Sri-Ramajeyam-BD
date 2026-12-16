# Manual Testing Inventory (input for the detailed test-case workbook)

All items: **MANUAL_TEST_PENDING**. Priority P1 = money/security, P2 = core workflow, P3 = presentation.
Roles: A = admin, M = member. Business rules: see `business-rules.md`, `fund-chit-business-rules.md`, `interest-rounding-policy.md`.

## Environment (prepare manually — nothing is seeded automatically)
- BD `npm run start:dev` (port 5001) against a **dedicated synthetic test database** (never the shared dev/Atlas data); FD `npm run dev` (port 3000).
- `OTP_PROVIDER=mock` (dev only). One test admin; ≥ 2 synthetic members with login enabled + 1 member without login.
- 1 Regular Chit group (e.g. ₹50,000 / ₹2,100 / +₹300 / 25 months); Fund Chit groups with AMAVASAI, POURNAMI and MONTHLY terms.
- Controlled business dates only where supported by backend clock/override; otherwise choose group start months to create due/overdue states.
- Credentials are kept outside documentation.

## Inventory

| # | Module | Route | Role | Main workflow | Critical rules / expected verification | Known issues | Pri |
|---|---|---|---|---|---|---|---|
| 1 | Admin auth | `/login` | A | Mobile + password, wrong password, lockout | Rate limit; role redirect to `/admin/dashboard` | — | P1 |
| 2 | Member OTP auth | `/login` | M | Request, resend (cooldown), verify, wrong OTP | Mock only; no universal OTP | Prod blocked | P1 |
| 3 | Session & logout | all | A/M | Reload, idle expiry, logout, back button | No stale data after logout; 2-tab refresh | S2 unverified | P1 |
| 4 | Users | `/admin/users` | A | Create/update/status | Inactive user cannot log in | — | P2 |
| 5 | Members | `/admin/members`, `/new`, `/[id]` | A | Create with/without login, edit, status | Member exists without login; tabs show error (not ₹0) on API failure | — | P2 |
| 6 | Member login access | `/admin/members/[id]` | A | Enable/disable, link existing member user | No duplicate users; admin numbers rejected | — | P1 |
| 7 | RC groups | `/admin/groups`, `/new`, `/[id]` | A | Draft, preview schedule, activate | No capacity limit; payout table M1 ₹50,000, M4 ₹50,900, M8 ₹52,100, M25 ₹57,200 | — | P1 |
| 8 | RC enrollment & member visibility | `/admin/groups/[id]` → `/member/dashboard`, `/member/groups` | A→M | Create+activate group, enroll member (twice), logout, member OTP login | Member sees both enrollments (former "No Active Group" bug); FC cards open `/member/savings` | Verify link userId↔member | P1 |
| 9 | RC collections | `/admin/collections`, `/member/contributions` | A/M | Generate obligations, view dues | Late joiner owes previous months | — | P1 |
| 10 | Partial payments | `/admin/payments/record` | A | Partial then full | Allocation = amount; ≤ outstanding; status reflects postings | — | P1 |
| 11 | Payment reversal | `/admin/payments` | A | Reverse with reason | Reversal entries, no deletion, balances restored | — | P1 |
| 12 | Payout request | `/member/payouts`, `/admin/payouts` | M/A | Request, priority | Pending until funds available | — | P1 |
| 13 | Payout approval | `/admin/payouts` | A | Approve/reject/cancel, dues override | Approval ≠ cash; dues not deducted | — | P1 |
| 14 | Fund reservation | `/admin/payouts` | A | Reserve/adjust/release | Expected collections & undrawn borrowing not counted as cash | — | P1 |
| 15 | Payout disbursement | `/admin/payouts` | A | Disburse in month 8 | Amount by actual month; later installments ₹2,400; lifetime ₹57,600 | — | P1 |
| 16 | RC maturity | `/admin/payouts` | A | Final month | Capped at final payout amount | — | P1 |
| 17 | Funding sources | `/admin/borrowings` | A | Create/status | — | — | P2 |
| 18 | External borrowing | `/admin/borrowings` | A | Agreement, approve | Approved vs received shown separately | — | P1 |
| 19 | Partial borrowing receipt | `/admin/borrowings` | A | 2 receipts, close drawdown | Only received funds hit cash | — | P1 |
| 20 | Borrowing interest | `/admin/borrowings` | A | Generate, pay partial/full | Next calendar month; due 5th; ceiling; fixed ₹1,000 × 50k/100k = ₹500 | — | P1 |
| 21 | Principal repayment | `/admin/borrowings` | A | Partial/full | Effect from next month; unpaid interest not waived | — | P1 |
| 22 | Inter-group funding | `/admin/borrowings` | A | Transfer, interest, repay | Consolidated cash unchanged; eliminations | — | P1 |
| 23 | FC group & term | `/admin/savings` (Terms) | A | Group, term, activate, new term | Previous term preserved | — | P2 |
| 24 | Amavasai schedule | `/admin/savings` | A | Generate calendar, correct a date | Real lunar dates; audit on correction | — | P2 |
| 25 | Pournami schedule | `/admin/savings` | A | As above | Two events in a month = 2 cycles | — | P2 |
| 26 | Monthly schedule | `/admin/savings` | A | As above | — | — | P2 |
| 27 | FC enrollment | `/admin/savings` (Collections) | A | ₹1,000 and ₹4,000 enrollments, late join | Amount fixed for term | — | P1 |
| 28 | Savings collection | `/admin/savings` | A | Full payment, receipt | — | — | P1 |
| 29 | Advance savings | `/admin/savings` | A | Pay future cycles | No extra interest for early payment | — | P1 |
| 30 | Partial savings | `/admin/savings` | A | Partial, then rest | — | — | P1 |
| 31 | Payment window | `/admin/savings` | A | Collection Jan 5 | Normal Jan 10; no-pay Jan 20; partial Jan 8 → Jan 17; effective later | — | P1 |
| 32 | Penalty assessment | `/admin/savings` | A | Assess twice same cycle | Same fixed amount; no duplicate; none after obligation paid; none on penalties | — | P1 |
| 33 | Penalty waiver/payment | `/admin/savings` | A | Reduce/waive with reason, pay | Reason mandatory | — | P1 |
| 34 | Fund request | `/member/savings`, `/admin/savings` | M/A | Request, admin on behalf | Enrolled members only | — | P1 |
| 35 | Negotiated approval | `/admin/savings` | A | Lower amount | Requires member acceptance | — | P1 |
| 36 | Member acceptance | `/member/savings` | M | Accept/decline | — | — | P1 |
| 37 | Partial distribution | `/admin/savings` | A | 2 distributions, cancel remainder | Only distributed = principal | — | P1 |
| 38 | Fund interest | `/admin/savings` | A | Generate next cycle | Next cycle; reducing; fixed proportional; nearest-rupee | — | P1 |
| 39 | Fund principal repayment | `/admin/savings` | A | Partial/full, multiple agreements | Separate transaction category | — | P1 |
| 40 | Savings interest calc | `/admin/savings` (Maturity) | A | Preview 25-cycle ₹4,000 @1 % | Weights 25…1 (325); max ₹13,000 | — | P1 |
| 41 | Benefit approval | `/admin/savings` | A | Group %, individual override | ≤ calculated max; reason required; may be 0 | — | P1 |
| 42 | Maturity settlement | `/admin/savings` | A | Ref. scenario | Paid ₹96,000 + benefit ₹11,000 → net ₹1,07,000; no invented deductions | — | P1 |
| 43 | Partial maturity settlement | `/admin/savings` | A | Pay in parts | Remaining payable; recovery not negative cash | — | P1 |
| 44 | Early exit | `/member/savings`, `/admin/savings` | M/A | Request, preview, approve | Paid savings + approved interest − penalty − liabilities | — | P1 |
| 45 | Renewal | `/admin/savings` | A | New term, re-enroll | No balance carry-over | Policy per `fund-chit-renewal.md` | P2 |
| 46 | Group expenses | `/admin/savings` | A | Record expense | Affects P&L, not member balances | — | P2 |
| 47 | Admin dashboard | `/admin/dashboard` | A | Review after above | Values match reports; error ≠ zero | — | P2 |
| 48 | Member dashboard | `/member/dashboard` | M | Review | Upcoming error shows error, not "settled" | — | P2 |
| 49 | Financial reports | `/admin/reports` | A | Each report + filters | As-of vs current | — | P1 |
| 50 | Statements | `/admin/members/[id]`, `/member/groups/[id]` | A/M | Download PDF | Member only own | — | P1 |
| 51 | Ledger / trial balance | `/admin/reports` | A | Review | Debits = credits | — | P1 |
| 52 | Reconciliation | `/admin/reports` | A | Run | No differences on clean data | — | P1 |
| 53 | PDF receipts | `/admin/receipts`, `/member/receipts` | A/M | Preview/print/download EN+TA | Reversed receipts marked | — | P2 |
| 54 | Excel/CSV exports | `/admin/reports` | A | Export | Safe filenames; formula-injection safe | — | P2 |
| 55 | EN/TA localization (completed in 10C) | all | A/M | Switch language on every page; check Tamil wrapping in tables/dialogs | Headings, labels, buttons, table headers, states, confirmations in Tamil; enum values, names, notes, codes, backend messages and zod validation messages remain English (documented) | Tamil terms pending owner review (`phase-10c-implementation.md` §6) | P2 |
| 56 | Responsive | all | A/M | 360/390/768/1024/1440 px | Sidebar, tables, dialogs, charts | — | P3 |
| 57 | Member data isolation | `/member/*` | M | Try other member IDs in URLs | 403/404 | — | P1 |
| 58 | Duplicate prevention | payment/payout forms | A | Double-click submit, retry | One posting per Idempotency-Key | — | P1 |
| 59 | Error & empty states | all | A/M | Stop backend, reload | Error states, never ₹0 / "no records" | — | P2 |
| 60 | Security regression | — | — | `phase-10b-testing-plan.md` §2–3 (S1–S12) | — | — | P1 |
| 61 | Notifications (in-app) | bell (both shells), `/admin/notifications`, `/member/notifications` | A/M | Trigger each event (enrollment, group activation, payment recorded/reversed, payout request/approve/reject/disburse, fund request/acceptance/approval, distribution, interest due, penalty assessed/waived, maturity approved/paid, announcement published); open bell; mark read / mark all; paginate; Unread filter; click → target page | One notification per event per recipient, created only after commit; unread count updates within ~60 s; member never sees another user's notifications (try PATCH `/notifications/<other id>/read` → 404); EN/TA titles | — | P1 |
| 62 | Payment reminders (manual) | Admin → Notifications → Generate reminders | A | Run twice same day; change `daysAhead` | One reminder per member per IST day; no SMS/WhatsApp; members with reminders disabled skipped | — | P2 |
| 63 | Settings — organization | `/admin/settings` | A | Edit names EN/TA, contact, email, address, default language, receipt header/footer; save; view a receipt | Saved + audited (`ORGANIZATION_SETTINGS_UPDATED`); receipt shows new branding; timezone Asia/Kolkata & INR read-only; no financial value changes; member PATCH → 403 | Logo upload not supported (env path only) | P2 |
| 64 | Settings — account & preferences | `/admin/settings`, `/member/profile` | A/M | Update email (member) / name+email (admin); set language & notification preferences; change password; logout | Profile audited; member name not editable; preference language applied on next load; notification opt-outs respected | — | P2 |
| 65 | Announcements | `/admin/announcements`, `/member/announcements` | A/M | Create draft (ALL_MEMBERS and SELECTED_GROUPS), edit, publish, archive; try editing published; member views list/detail; member of non-target group opens `?id=` | Draft-only edit; publish notifies target members; archive hides from members; non-target member → 404; HTML/script entered in text shown literally (no XSS); no delete | — | P1 |
| 66 | Member dashboard (optimized queries) | `/member/dashboard`, `/member/groups` | M | Compare totals against admin views/ledger for a member with Regular + Fund Chit enrollments, advances, payouts | Same figures as before 10C (paid, outstanding, advances, payouts, pending requests, cycles completed); no other member's data | Compare with a pre-10C local run if available | P1 |
| 67 | Staging auth (admin-only) | staging `/login` | A/M | Admin login, refresh page, logout; member OTP request | Admin works; member OTP → 503 "not available" (no OTP returned); mock OTP rejected at startup | Member/Fund Chit/PDF testing stays local | P1 |
| 68 | Cross-origin session via proxy & caching | staging | A | Login → reload → new tab → logout; inspect cookie & response headers | `sr_refresh_token` first-party on frontend host, HttpOnly, Secure, SameSite=Lax, path `/api/v1/auth`; `Cache-Control: no-store` on API; logout clears cookie; no private data after logout via back button | Test in Chrome, Safari, Firefox | P1 |
| 69 | Rate limiting behind proxies | staging | A | Repeated failed logins | Throttling applies per client, not one shared limit for all users (check `TRUST_PROXY`) | May need tuning | P2 |
| 70 | Deployment configuration | Render/Netlify | — | Follow `deployment-guide.md`; health `/api/v1/health`, `/health/ready` | Service refuses unsafe env (mock OTP, Swagger, real money); cold start ~1 min tolerated; no financial records created on startup | — | P1 |
| 71 | Staging limitations | staging | A | Fund Chit posting, inter-group funding, PDF download | Clear disabled / unavailable errors, no partial postings | By design | P2 |
| 72 | Group card alignment & filtering | `/admin/groups` | A | Inspect DRAFT (3 buttons), ACTIVE (1 button), ELA_CHIT DRAFT (2 buttons) across 360/768/1440 px; filter by Regular/Fund/Ela & status | No awkward 3rd-button wrap on desktop, clean 2-col mobile grid, no horizontal overflow | — | P3 |
| 73 | Unified chit creation (Regular Chit) | `/admin/groups/new` → `/admin/groups` | A | Select Regular Chit, preview schedule, save DRAFT, activate from list | Redirects to `/admin/groups` with `DRAFT` status; M1 ₹50,000 → M25 ₹57,200; no stale fields when switching types | — | P1 |
| 74 | Unified chit creation (Fund Chit 403 in prod) | `/admin/groups/new` | A | Select Fund Chit, run read-only calendar preview, submit create against production-flagged BE | Calendar preview works; create returns 403, preserves form values, no retry storm, no false toast | By design | P1 |
| 75 | Ela Chit draft creation & templates | `/admin/groups/new`, `/admin/groups/[id]` | A | Load Plan A–E, test custom cycle count, edit draft row, paste/CSV import, preview & save DRAFT | Exact poster values preserved; negative/duplicate/missing/mismatched rows rejected; activation & enrollment remain blocked | Auction/cash blocked pending approval | P2 |
| 76 | Ela Chit member isolation | `/member/groups`, `/member/payouts` | M | Verify unpublished ELA_CHIT drafts never appear for members | Zero fictional obligations, zero payout requests, zero Regular Chit math applied | — | P1 |

### Previously deferred automated scenarios (run manually)

The Phase 9 Playwright scenarios listed in `chit-fund-FD/docs/phase-9-pending-e2e-testing.md` remain **DEFERRED** as automation; cover their flows manually via items 1–60 above (Test 5 patch still unverified).
