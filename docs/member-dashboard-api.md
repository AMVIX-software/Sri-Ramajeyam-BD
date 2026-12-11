# Member Dashboard API Reference

All endpoints under `/api/v1/dashboard/member` derive the member identity strictly from the authenticated JWT (`actor.userId`). Client-supplied `memberId` query parameters are never trusted or accepted.

| Endpoint | Purpose | Key Guarantees |
| :--- | :--- | :--- |
| `GET /dashboard/member/summary` | Member profile, enrollment counts, paid vs outstanding, fund principal/interest, estimated vs approved benefits, recent receipts | Separates `estimatedEligibleSavingsInterestPaise` (marked `ESTIMATED_NOT_GUARANTEED`) from `approvedMaturityBenefitPaise` |
| `GET /dashboard/member/enrollments` | Independent financial summary per Regular Chit & Fund Chit enrollment | Never merges unrelated enrollment liabilities |
| `GET /dashboard/member/upcoming-payments` | Chronological upcoming & overdue contributions, savings, fund interest & penalties | Scoped to authenticated member only |
| `GET /dashboard/member/recent-transactions` | Member's payments, payouts, fund disbursements, interest/principal repayments, settlements | Includes receipt numbers where issued |
| `GET /dashboard/member/financial-summary` | Financial summary view for authenticated member | Same strict isolation & paise units |
