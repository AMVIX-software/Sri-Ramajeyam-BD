# Frontend Integration Contracts (Phase 9 Preparation)

> **Scope Notice:** Frontend implementation (`chit-fund-FD`) is Phase 9 and is NOT started in Phase 8. This document defines exact API contracts for Phase 9 integration.

## 1. Global Envelope & Monetary Rules

- All REST endpoints are prefixed with `/api/v1`.
- Standard JSON responses follow `{ success: true, message: string, data: ReportEnvelope }`.
- Every monetary field ending in `Paise` is an exact integer in paise (`100` paise = `₹1`). Convert to display currency in the frontend only (`paise / 100`).
- Chart datasets (`collection-trends`, `cash-flow-trends`, `income-expense-trends`) return chronologically sorted arrays with `{ periodKey, label, ...numericPaiseFields }`. Empty periods are zero-filled; no chart colors or library configs are hardcoded in the backend.

## 2. Admin & Member Role Routing

- **Admin views**: `/dashboard/admin/*`, `/reports/*`, `/statements/members/:memberId`, `/statements/groups/:groupId`, `/statements/terms/:termId`, `/statements/funding-sources/:id`, `/reports/:reportType/export`.
- **Member views**: `/dashboard/member/*`, `/statements/me`, `/statements/me/enrollments/:enrollmentId`, `/statements/me/export`, `/receipts/me`, `/receipts/:id`, `/receipts/:id/pdf`, `/receipts/:id/print`.
- Attempting to access Admin endpoints or another member's enrollment/receipt returns `403 Forbidden`.

## 3. Binary Download Headers

- PDF (`?format=pdf` or `/receipts/:id/pdf`): `Content-Type: application/pdf`, `Content-Disposition: attachment; filename="..."`, `Cache-Control: private, no-store`.
- Excel (`?format=xlsx`): `Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`.
- CSV (`?format=csv`): `Content-Type: text/csv; charset=utf-8` (UTF-8 BOM included).
- Print HTML (`/receipts/:id/print`): `Content-Type: text/html; charset=utf-8`.
