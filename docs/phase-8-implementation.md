# Phase 8 — Dashboard, Financial Reports, Receipts and Statements Implementation

> **Read-Only Reporting & Accounting Notice:** Phase 8 is strictly read-only on financial data. Generating dashboards, reports, statements, PDF receipts, Excel workbooks, CSV exports, or reconciliation diagnostics never creates, modifies, or repairs financial transactions. All monetary amounts are stored and calculated in integer **paise** (`100` paise = `₹1 INR`) and converted to rupees only at the presentation/export layer.

## 1. Implementation Summary

Phase 8 extends `chit-fund-BD` across five coordinated modules:

1. **Shared Reporting Foundation (`ReportingFoundationModule`)**:
   - Unified date-range & Indian Financial Year (`April 1 – March 31`) resolution in `Asia/Kolkata`.
   - Historical ledger balance reconstruction (`aggregateLedgerAsOf`) using posted `financial_ledger` journals (`effectiveDate <= asOfDate`).
   - Exact safe-integer paise arithmetic, overdue aging buckets, Indian numbering amount-in-words (`amountInWordsInr`), formula-injection neutralization, and standardized `ReportEnvelope` metadata.
2. **Dashboards (`DashboardModule`)**:
   - 9 Admin dashboard endpoints (`/dashboard/admin/*`) covering operational counts, financial cash/inflow/outflow/P&L summary, chart-ready trend series (`DAILY`, `WEEKLY`, `MONTHLY`, `YEARLY`, `CYCLE`), group performance, borrowing overview, read-only action items, and recent transactions.
   - 5 Member-only dashboard endpoints (`/dashboard/member/*`) strictly scoped to the authenticated member (`actor.userId`), separating estimated savings interest (`ESTIMATED_NOT_GUARANTEED`) from approved maturity benefits.
3. **Business, Financial & Reconciliation Reports (`ReportsModule`)**:
   - Preserves all existing Phase 6 `/reports/*` and Phase 7 `/fund-chit/reports/*` endpoints cleanly.
   - Adds Regular Chit reports (`/reports/regular-chit/*`), Fund Chit report facades with cycle-wise Amavasai/Pournami/Monthly reporting (`/reports/fund-chit/*`), Borrowing aliases (`/reports/borrowings/*`), Financial reports (`/reports/financial/*`), and Read-only Cross-Module Reconciliation (`/reports/reconciliation/*`).
4. **Statements (`StatementsModule`)**:
   - Member consolidated statements (`/statements/members/:memberId`, `/statements/me`), Individual enrollment statements (`/statements/enrollments/:enrollmentId`, `/statements/me/enrollments/:enrollmentId`), Group & Term statements (`/statements/groups/:groupId`, `/statements/terms/:termId`), and Funding source statements (`/statements/funding-sources/:fundingSourceId`).
5. **Receipt PDFs & Exports (`ReceiptsModule` + `ExportsModule`)**:
   - Extends `ReceiptsService` & `ReceiptsController` with `GET /receipts/:id/pdf` and `GET /receipts/:id/print` supporting `en|ta` (Tamil + English), `A5|A4`, and `color|monochrome` via headless Chromium + `puppeteer-core` (`pipe: true` transport) without creating duplicate receipt or ledger records.
   - Implements `GET /reports/:reportType/export`, `GET /reports/reconciliation/export`, and `/statements/*/export` for `pdf`, `xlsx` (`ExcelJS`), and UTF-8 BOM `csv` using the exact same report/statement services as JSON endpoints.

## 2. Environment Configuration

Optional Phase 8 variables (defaults work out of the box):

- `BUSINESS_DISPLAY_NAME`: `"Sri Ramajeyam Chit & Savings Management System"`
- `BUSINESS_TAMIL_NAME`: `"ஶ்ரீ ராமஜெயம் சிறுசேமிப்பு சீட்டு"`
- `BUSINESS_LOGO_PATH`: Optional local path to logo image
- `PDF_CHROME_EXECUTABLE_PATH`: Optional path to Chrome/Chromium (auto-detects macOS Google Chrome / Linux Chromium)
- `REPORT_EXPORT_MAX_ROWS`: Default `5000` (configurable row limit per export)

## 3. Known Limitations & Accounting Assumptions

1. **Combined Cash & Bank Account (`1001_CASH_BANK`)**: The existing Chart of Accounts uses a single `1001_CASH_BANK` ledger account. Separate Cash-in-Hand vs Bank account balances are not tracked in the ledger and are intentionally not guessed from `paymentMethod` labels.
2. **Provisional Chart of Accounts**: P&L (`ACCRUAL_BASIS`) and Financial Position (`PROVISIONAL_MANAGEMENT_FINANCIAL_POSITION`) are management reports pending formal statutory accountant sign-off.
3. **Historical Reservation Adjustments**: For past `asOfDate` queries, `fund_reservations` tracks `reservedAt`, `releasedAt`, `consumedAt`, and `lastAdjustedAt` without an adjustment history log; reports explicitly warn when historical reservations had adjustments.
