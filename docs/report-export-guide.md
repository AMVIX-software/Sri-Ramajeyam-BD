# Report & Statement Export Guide (PDF, Excel, CSV)

## 1. Endpoints

- `GET /api/v1/reports/:reportType/export?format=pdf|xlsx|csv` (Admin only, strict allowlist)
- `GET /api/v1/reports/reconciliation/export?format=pdf|xlsx|csv` (Admin only)
- `GET /api/v1/statements/me/export?format=pdf|xlsx|csv` (Member / Admin)
- `GET /api/v1/statements/members/:memberId/export?format=pdf|xlsx|csv` (Admin only)
- `GET /api/v1/statements/enrollments/:enrollmentId/export?format=pdf|xlsx|csv` (Admin or owning Member)
- `GET /api/v1/statements/groups/:groupId/export?format=pdf|xlsx|csv` (Admin only)
- `GET /api/v1/statements/terms/:termId/export?format=pdf|xlsx|csv` (Admin only)

## 2. Security & Formatting Guarantees

- **Strict Report Allowlist:** Only pre-approved `ALLOWED_EXPORT_REPORT_TYPES` are accepted (no dynamic collection names or raw pipelines).
- **Formula Injection Protection:** Any string cell starting with `=`, `+`, `-`, `@`, `\t`, or `\r` is prefixed with `'` in both `.xlsx` and `.csv`.
- **ExcelJS Styling:** Separate `Summary` and `Transactions & Details` (plus breakdown sheets where applicable), frozen header rows, auto-filters, `₹#,##0.00` numeric formatting (paise divided by 100 at export layer only), and exact totals row.
- **UTF-8 CSV:** Includes UTF-8 BOM (`\uFEFF`) for clean Tamil and `₹` rendering in spreadsheet applications.
- **Bounded Row Limit:** Enforces `REPORT_EXPORT_MAX_ROWS` (default `5000`), returning `400 Bad Request` with a prompt to narrow filters if exceeded.
