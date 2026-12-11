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
| 55 | EN/TA localization | all | A/M | Switch language | Page bodies partly English (known) | Known | P3 |
| 56 | Responsive | all | A/M | 360/390/768/1024/1440 px | Sidebar, tables, dialogs, charts | — | P3 |
| 57 | Member data isolation | `/member/*` | M | Try other member IDs in URLs | 403/404 | — | P1 |
| 58 | Duplicate prevention | payment/payout forms | A | Double-click submit, retry | One posting per Idempotency-Key | — | P1 |
| 59 | Error & empty states | all | A/M | Stop backend, reload | Error states, never ₹0 / "no records" | — | P2 |
| 60 | Security regression | — | — | `phase-10b-testing-plan.md` §2–3 (S1–S12) | — | — | P1 |
