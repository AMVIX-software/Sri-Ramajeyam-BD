# Admin Dashboard API Reference

All endpoints require `Authorization: Bearer <admin_jwt>` (`Roles: ADMIN`) under prefix `/api/v1/dashboard/admin`.

| Endpoint | Purpose | Key Filters |
| :--- | :--- | :--- |
| `GET /dashboard/admin/summary` | Operational counts (distinct members, enrollments, groups, terms, pending items) | `groupType`, `groupId` |
| `GET /dashboard/admin/financial-summary` | Cash balances, opening/closing cash, inflows, outflows, receivables/liabilities, P&L | `groupType`, `groupId`, `termId`, `datePreset`, `fromDate`, `toDate`, `asOfDate`, `financialYear` |
| `GET /dashboard/admin/collection-trends` | Chart-ready expected vs actual vs outstanding collections | `granularity` (`DAILY\|WEEKLY\|MONTHLY\|YEARLY\|CYCLE`), `groupId`, `termId`, `fromDate`, `toDate` |
| `GET /dashboard/admin/cash-flow-trends` | Chart-ready opening, inflows, outflows, closing cash series | `granularity`, `groupId`, `termId`, `fromDate`, `toDate` |
| `GET /dashboard/admin/income-expense-trends` | Chart-ready interest/penalty income, expenses, member benefits, net P&L | `granularity`, `groupId`, `termId`, `fromDate`, `toDate` |
| `GET /dashboard/admin/group-performance` | Regular Chit & Fund Chit group-by-group performance | `groupType`, `groupId` |
| `GET /dashboard/admin/borrowing-summary` | External borrowing received, repaid, outstanding, undrawn, accrued/paid interest | `groupId`, `asOfDate` |
| `GET /dashboard/admin/action-items` | Read-only counts & top actionable items across 17 operational categories | `groupId` |
| `GET /dashboard/admin/recent-transactions` | Chronological recent posted ledger transactions | `groupId`, `termId`, `limit`, `fromDate`, `toDate` |
