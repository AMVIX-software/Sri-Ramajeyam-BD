# Fund Chit — Testing Guide

## 1. Unit Tests
Pure deterministic financial, deadline, calendar, interest, penalty, maturity, early-exit, and available-cash calculations are covered in:
- `src/modules/fund-chit/common/utils/fund-chit-calculators.spec.ts`

Run all unit tests (or only Fund Chit utilities):
```bash
npm --prefix chit-fund-BD test
npm --prefix chit-fund-BD test -- src/modules/fund-chit/common/utils/fund-chit-calculators.spec.ts
```

## 2. End-to-End Integration Tests (`MongoMemoryReplSet`)
All 14 confirmed scenarios from Section 80 execute against a real multi-document MongoDB replica set (`MongoMemoryReplSet`) with full JWT authentication, ValidationPipe, Transaction locks, Ledger double-entry assertions, and Audit verification in:
- `test/phase7-master.e2e-spec.ts`

Run Phase 7 E2E or the full Phase 1–7 suite:
```bash
npm --prefix chit-fund-BD run test:e2e -- test/phase7-master.e2e-spec.ts
npm --prefix chit-fund-BD run test:e2e
```

## 3. Scenario Coverage Summary (`test/phase7-master.e2e-spec.ts`)
- **Scenario 1:** Complete savings-only maturity (`₹4,000 × 25 = ₹1,00,000`, max interest `₹13,000`, approved `₹11,000`, settled `₹1,11,000`, receipts & balanced ledger).
- **Scenario 2 & 3:** Pending final installment (`₹96,000` paid, `₹4,000` unpaid): Method A settles `₹1,07,000` (zero imaginary deductions); Method B requires collecting `₹4,000` first and settles `₹1,11,000`.
- **Scenario 4 & 5:** Recurring overdue penalties (`₹12,000` savings + `₹1,200` penalty across 3 missed cycles) & partial payment deadline (`Jan 5 -> Jan 8 -> Jan 12 -> effective Jan 20`, no penalty before `Jan 21`).
- **Scenario 6, 7 & 8:** Negotiated fund request (blocks distribution before member acceptance of `termsVersion`), `₹1,00,000` reducing-balance schedule (`₹3,850` total interest across cycles 1–8), and fixed proportional interest (`₹500 -> ₹250`).
- **Scenario 9:** Actual fund liability deductions at maturity (`₹96,000 + ₹11,000 - ₹20,000 - ₹1,500 - ₹500 = ₹85,000`) verified with non-cash receivable reductions.
- **Scenario 10 & 11:** Partial maturity settlement (`₹60,000` paid / `₹40,000` pending) + explicit additional interest approval + Term 2 renewal preserving Term 1 liabilities without carry-forward.
- **Scenario 12, 13 & 14:** Concurrent cash protection (`Promise.all` overspend rejection), cross-member isolation checks (`403 Forbidden`), Early Exit settlement, and read-only reconciliation (`isClean = true`).

## 4. Build, Lint & Typecheck Gates
```bash
npm --prefix chit-fund-BD run format
npm --prefix chit-fund-BD run lint
npm --prefix chit-fund-BD run build
npm --prefix chit-fund-BD run typecheck
```
