# Borrowing & Inter-Group Funding Reports API

Preserves all Phase 6 endpoints (`/reports/borrowings`, `/reports/monthly-borrowings`, `/reports/interest`, `/reports/principal-repayments`, `/reports/inter-group-funding`) and adds Phase 8 aliases and funding source summaries:

| Endpoint | Description |
| :--- | :--- |
| `GET /reports/borrowings` | Borrowing portfolio (approved, actual received, undrawn, repaid, outstanding) |
| `GET /reports/borrowings/monthly` | Opening principal, receipts, repayments, closing principal, interest accrued/paid/overdue |
| `GET /reports/borrowings/interest` | Calendar-month reducing-balance interest dues (whole-rupee ceiling, due 5th of month) & allocations |
| `GET /reports/borrowings/principal-repayments` | Principal repayments & next-month interest reduction tracking |
| `GET /reports/borrowings/funding-sources` | External lender summary (principal & interest kept separate) |
| `GET /reports/inter-group-funding` | Lending vs borrowing groups, transferred/repaid/outstanding internal principal |
