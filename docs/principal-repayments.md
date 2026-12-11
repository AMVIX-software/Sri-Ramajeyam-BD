# Phase 6 — Principal Repayments (`BorrowingRepaymentsModule`)

## 1. Principal Repayment Workflow
- Endpoint: `POST /api/v1/borrowings/:id/repay-principal` *(mandatory `Idempotency-Key`)*
- Partial and full principal repayments are allowed anytime positive `outstandingPrincipalPaise > 0` exists — full drawdown receipt is not required before repaying received funds.
- **Immediate Balance Impact:** `outstandingPrincipalPaise` reduces immediately upon repayment; when it reaches `₹0`, `repaymentStatus = FULLY_REPAID` and `agreementStatus = PRINCIPAL_REPAID` (preserving unpaid interest).
- **Following-Month Interest Impact:** Repayments made during month `M` never recalculate `M`'s already-applicable interest; opening principal lowers starting month `M + 1` (`interestEffectFromPeriod`).
- **Non-Revolving Policy:** Principal repayments do not restore `undrawnApprovedPrincipalPaise` or `availableDrawdownPaise`.
- **Reserved Fund Protection & Ledger:** Enforces `availableFundsPaise >= repaymentAmountPaise`, debits `2201_EXTERNAL_BORROWING_LIABILITY` (or `2202_INTER_GROUP_PAYABLE`), credits `1001_CASH_BANK` (and updates lender cash + receivable for inter-group), and issues `PRINCIPAL_REPAYMENT_VOUCHER`.
