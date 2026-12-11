# Phase 8 Testing & Verification Guide

## 1. Automated Commands

```bash
npm run lint
npm run typecheck
npm run build
npm test
npm run test:e2e
```

## 2. Unit Tests

- `src/modules/reports/utils/reporting.util.spec.ts`: Indian FY (April 1 – March 31), IST date presets, trend bucket enumeration, exact integer paise math, overdue aging buckets, Indian amount-in-words, filename sanitization, and CSV/Excel formula injection guards.
- `src/modules/exports/exports.service.spec.ts`: UTF-8 BOM CSV with Tamil + INR conversion + formula escaping, and ExcelJS workbook generation & cell formatting.

## 3. Master E2E Suite (`test/phase8-master.e2e-spec.ts`)

Runs against an isolated `MongoMemoryReplSet` covering all 15 mandatory scenarios:
- Regular Chit payouts, reservations, pending requests, multi-enrollment distinct counts, payment reversals
- Fund Chit maturity (`₹1,07,000`), distributions/repayments, non-cash maturity offsets (`₹70,000` cash + `₹30,000` offset), P&L, term renewal isolation
- External borrowing undrawn vs received, inter-group eliminations, historical `asOfDate` principal reconstruction (`Jan 31` vs `Feb 28`), trial balance
- Receipt PDF consistency (English/Tamil, A5/A4, color/monochrome, reversed status, zero duplicate postings)
- Member data isolation (`403 Forbidden` on cross-member/admin endpoints)
- Export consistency (JSON, XLSX, CSV, PDF) & read-only reconciliation discrepancy detection without auto-repair.
