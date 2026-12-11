# Regular Chit Reports API

All endpoints require `ADMIN` role under `/api/v1/reports/regular-chit/*`.

| Endpoint | Description |
| :--- | :--- |
| `GET /reports/regular-chit/groups` | Group configuration, current month, distinct members vs enrollments, expected/actual/outstanding collections, payouts, external funding, cash, available funds, reservations, and enrollment-level breakdown |
| `GET /reports/regular-chit/collections` | Month-by-month expected base & post-payout contributions, allocated payments, paid/partial/unpaid/overdue counts, and separate period cash received |
| `GET /reports/regular-chit/outstanding` | Unpaid/partially paid obligations with overdue aging buckets (`NOT_YET_DUE`, `DAYS_1_30`, `DAYS_31_60`, `DAYS_61_90`, `DAYS_90_PLUS`) |
| `GET /reports/regular-chit/payouts` | Pending, approved, awaiting funds, reserved, completed, rejected, cancelled, and maturity payouts (actual disbursed total includes completed payouts only) |
| `GET /reports/regular-chit/maturity` | Regular Chit maturity settlements and disbursement statuses |
| `GET /reports/regular-chit/group-performance` | Group performance summary |
