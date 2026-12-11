# Reporting Architecture & Common API Envelope

## 1. Module Layout

```text
src/modules/
  dashboard/
    dashboard.module.ts
    dashboard.controller.ts
    dto/dashboard-query.dto.ts
    services/admin-dashboard.service.ts
    services/member-dashboard.service.ts
  reports/
    reporting-foundation.module.ts
    reports.module.ts
    reports.controller.ts
    reports.service.ts (existing Phase 6 preserved)
    dto/common-report-query.dto.ts
    enums/report.enum.ts
    types/report-metadata.types.ts
    utils/reporting.util.ts
    services/reporting-foundation.service.ts
    regular-chit/regular-chit-reports.service.ts
    fund-chit/fund-chit-reports-facade.service.ts
    financial/financial-reports.service.ts
    reconciliation/reconciliation.service.ts
  statements/
    statements.module.ts
    statements.controller.ts
    statements.service.ts
    dto/statement-query.dto.ts
  receipts/
    receipts.controller.ts (+ /:id/pdf, /:id/print)
    receipts.service.ts (existing preserved)
    services/receipt-document.service.ts
    dto/receipt-document-query.dto.ts
  exports/
    exports.module.ts
    exports.controller.ts
    exports.service.ts
    dto/export-query.dto.ts
    pdf/pdf-renderer.service.ts
    pdf/report-pdf.service.ts
    excel/excel-export.service.ts
    csv/csv-export.service.ts
```

## 2. Standard Report Response Envelope

All Phase 8 dashboard, report, statement, and reconciliation endpoints wrap inside the existing global `ResponseInterceptor` (`{ success: true, message, data }`) where `data` has the canonical structure:

```json
{
  "reportType": "FINANCIAL_CASH_BOOK",
  "generatedAt": "2026-12-10T07:18:57.000Z",
  "asOfDate": "2026-12-10",
  "timezone": "Asia/Kolkata",
  "currency": "INR",
  "amountUnit": "PAISE",
  "filters": { "fromDate": "2026-04-01", "toDate": "2026-12-10", "groupId": null },
  "summary": { "openingCashPaise": 0, "actualCashInflowsPaise": 10000000, "actualCashOutflowsPaise": 2000000, "closingCashPaise": 8000000 },
  "data": [],
  "pagination": { "page": 1, "limit": 20, "total": 12, "totalPages": 1 },
  "warnings": []
}
```

## 3. Single Source of Truth for Exports

`ExportsService` delegates directly to `RegularChitReportsService`, `FundChitReportsFacadeService`, `FinancialReportsService`, `ReportsService`, `ReconciliationService`, and `StatementsService` so JSON APIs, PDF, `.xlsx`, and `.csv` always share identical calculations and filter logic.
