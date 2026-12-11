# Financial Reports API

All endpoints require `ADMIN` role under `/api/v1/reports/financial/*`.

| Endpoint | Description |
| :--- | :--- |
| `GET /reports/financial/cash-book` | Chronological `1001_CASH_BANK` movements with opening/running/closing cash (excludes non-cash accruals/offsets/waivers) |
| `GET /reports/financial/cash-flow` | Classified cash inflows & outflows with inter-group transfers eliminated in consolidated view |
| `GET /reports/financial/income-expenses` | Accrual income & expense breakdown (`MANAGEMENT_REPORT_PENDING_ACCOUNTANT_REVIEW`) |
| `GET /reports/financial/profit-loss` | Accrual P&L (`ACCRUAL_BASIS`) separating collected cash figures for reference only |
| `GET /reports/financial/financial-position` | Provisional Assets, Liabilities & Net Surplus/Deficit as of cutoff (`PROVISIONAL_MANAGEMENT_FINANCIAL_POSITION`) |
| `GET /reports/financial/receivables` | Categorized receivables owed to business with overdue aging |
| `GET /reports/financial/payables` | Categorized payables owed by business with overdue aging |
| `GET /reports/financial/outstanding-dues` | Combined categorized receivables & payables report (never summed ambiguously; principal without contractual due date marked `NO_CONTRACTUAL_DUE_DATE`) |
| `GET /reports/financial/trial-balance` | Account-level debits, credits, net balances & `totalDebits === totalCredits` check |
| `GET /reports/financial/ledger` | Paginated journal / account / group / term ledger lines |
| `GET /reports/financial/consolidated` | Consolidated financial summary with reciprocal inter-group eliminations |
