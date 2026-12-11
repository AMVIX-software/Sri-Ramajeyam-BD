# Fund Chit Reports API (Phase 8 Facade & Existing Phase 7 Endpoints)

All endpoints require `ADMIN` role. Existing `/api/v1/fund-chit/reports/*` endpoints remain preserved; Phase 8 adds `/api/v1/reports/fund-chit/*` using the unified `ReportEnvelope` and cycle-wise lunar/monthly reporting.

| Endpoint | Description |
| :--- | :--- |
| `GET /reports/fund-chit/groups` | Permanent group & current/previous term summaries |
| `GET /reports/fund-chit/terms` | Independent term-level reporting preserving renewed/prior terms |
| `GET /reports/fund-chit/collections` | Cycle-wise collection report using actual stored `FundChitCycle.collectionDate` (supports Amavasai, Pournami, Monthly, and 2 cycles in 1 English month) |
| `GET /reports/fund-chit/outstanding-savings` | Outstanding savings obligations with overdue aging |
| `GET /reports/fund-chit/fund-distributions` | Individual partial/full disbursements & agreement-level summaries |
| `GET /reports/fund-chit/fund-interest` | Stored historical reducing-balance interest snapshots, deadlines & overdue penalties |
| `GET /reports/fund-chit/principal-repayments` | Principal repayments with next-cycle interest reduction effect |
| `GET /reports/fund-chit/penalties` | Assessed, paid, reduced/waived & outstanding penalties with approval history |
| `GET /reports/fund-chit/member-benefits` | Calculated maximum savings interest vs admin-approved benefits (kept separate) |
| `GET /reports/fund-chit/maturity` | Gross scheduled maturity, actual deductions (never double-deducting savings), net payable, paid, pending & recovery |
| `GET /reports/fund-chit/early-exits` | Early exit requests, interest caps, penalties, offsets & refunds |
| `GET /reports/fund-chit/renewals` | Term renewals & isolated prior-term pending settlement liabilities |
