# Phase 6 — Whole-Rupee Upward Interest Rounding Policy

## 1. Confirmed Policy
- Calculated monthly interest is rounded **upward to the nearest whole rupee** (`CEIL_TO_WHOLE_RUPEE`), implemented in pure BigInt utilities ([borrowing-interest-calculator.util.ts](file:///Users/mangaleswaranmn/Projects/Chit-Fund-App/chit-fund-BD/src/modules/borrowings/utils/borrowing-interest-calculator.util.ts)).
- Exact whole-rupee results remain unchanged (zero extra ₹1 added).
- Receipts and repayments are aggregated per borrowing agreement for the calendar month **before** rounding, never rounded tranche-by-tranche or per payment allocation.

## 2. Examples & Exact BigInt Formula
```typescript
ceilDivBigInt(openingPrincipalPaise * monthlyInterestRateBps, 10000n * 100n) * 100n
```
| Opening Principal | Rate | Raw Interest | Posted Rounded Interest |
|---:|---:|---:|---:|
| ₹33,333.30 | 1% (`100 bps`) | ₹333.333 | **₹334** (`33400` paise) |
| ₹33,301.00 | 1% (`100 bps`) | ₹333.01 | **₹334** (`33400` paise) |
| ₹33,300.00 | 1% (`100 bps`) | ₹333.00 | **₹333** (`33300` paise) |
| ₹50,025.00 | 1% (`100 bps`) | ₹500.25 | **₹501** (`50100` paise) |
| ₹1.00 | 1% (`100 bps`) | ₹0.01 | **₹1** (`100` paise) |
| ₹0.00 | Any | ₹0.00 | **₹0** (`0` paise) |
