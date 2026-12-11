# Fund Chit — Savings Interest Benefit Calculation

## Installment Cycle-Weighted Formula
- Savings interest rate (`savingsInterestRateBps`, default `100` = 1%/cycle) is locked per term and uses **collection cycle count** (not English calendar months) uniformly for `AMAVASAI`, `POURNAMI`, and `MONTHLY`.
- Weight for installment cycle `c` in a term of `N` cycles: `weight = N - c + 1` (sum for 25 cycles = `25 × 26 / 2 = 325`).
- `installmentRawInterest = eligibleSavingsPaise * savingsInterestRateBps * weight / 10000`.
- Sum exact rational numerators/denominators across all installments first (no intermediate whole-rupee rounding), then round final aggregate **up (ceiling) to the next whole rupee** (`ceilToWholeRupee`, e.g., `₹3,250.01 -> ₹3,251`, `₹3,250.00 -> ₹3,250`).

## Confirmed 25-Cycle Examples at 1%/Cycle
| Savings / Cycle | Total Savings | Weight Sum | Max Interest | Max Gross Maturity |
|---|---:|---:|---:|---:|
| ₹500 | ₹12,500 | 325 | ₹1,625 | ₹14,125 |
| ₹1,000 | ₹25,000 | 325 | ₹3,250 | ₹28,250 |
| ₹2,000 | ₹50,000 | 325 | ₹6,500 | ₹56,500 |
| ₹3,000 | ₹75,000 | 325 | ₹9,750 | ₹84,750 |
| ₹4,000 | ₹1,00,000 | 325 | ₹13,000 | ₹1,13,000 |
| ₹5,000 | ₹1,25,000 | 325 | ₹16,250 | ₹1,41,250 |
| ₹10,000 | ₹2,50,000 | 325 | ₹32,500 | ₹2,82,500 |

## Eligibility Edge Cases
- **On-time & Partial Payments:** Paid amounts receive full original installment weight (`N - c + 1`).
- **Advance Payments:** Use original installment cycle weight (`c`), never higher weight for early payment.
- **Late Joining:** Prior installments retain original cycle weight at the term's fixed rate.
- **Fully Late / Unpaid at Maturity:** Flagged for explicit admin review (`POST /fund-chit/savings-interest/calculations/:calculationId/review`) with non-negative `approvedEligibilityWeight <= originalEligibilityWeight` and mandatory reason.
