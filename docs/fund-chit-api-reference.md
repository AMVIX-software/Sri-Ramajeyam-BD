# Fund Chit — REST API Reference (`/api/v1`)

All endpoints require Bearer JWT (`Authorization: Bearer <token>`) and enforce server-side `ADMIN` / `MEMBER` role & ownership checks. Financial write routes marked **Idempotent** require a unique `Idempotency-Key` header.

## 1. Groups & Terms
| Method | Path | Role | Purpose |
|---|---|---|---|
| `POST` | `/fund-chit/groups` | ADMIN | Create permanent Fund Chit group (syncs canonical `Group`) |
| `GET` | `/fund-chit/groups` | ADMIN, MEMBER | List Fund Chit groups (member-filtered) |
| `GET` | `/fund-chit/groups/:groupId` | ADMIN, MEMBER | Get group details & aggregate counters |
| `PATCH` | `/fund-chit/groups/:groupId` | ADMIN | Update permanent group metadata |
| `POST` | `/fund-chit/groups/:groupId/terms` | ADMIN | Create DRAFT financial term |
| `GET` | `/fund-chit/groups/:groupId/terms` | ADMIN, MEMBER | List terms for group |
| `GET` | `/fund-chit/terms/:termId` | ADMIN, MEMBER | Get term configuration & lifecycle |
| `PATCH` | `/fund-chit/terms/:termId` | ADMIN | Update DRAFT term configuration |
| `POST` | `/fund-chit/terms/:termId/activate` | ADMIN | Activate term & generate cycle calendar if missing |
| `POST` | `/fund-chit/terms/:termId/mature` | ADMIN | Mark term MATURED after final cycle completion |
| `POST` | `/fund-chit/terms/:termId/close` | ADMIN | Financially close term after full reconciliation |
| `POST` | `/fund-chit/terms/:termId/renew` | ADMIN | Start next consecutive term preserving old liabilities |
| `GET` | `/fund-chit/terms/:termId/summary` | ADMIN, MEMBER | Term operational & financial summary |
| `GET` | `/fund-chit/terms/:termId/fund-balance` | ADMIN | Actual posted cash, reservations & effective available funds |

## 2. Collection Calendar
| Method | Path | Role | Purpose |
|---|---|---|---|
| `POST` | `/fund-chit/calendar/preview` | ADMIN | Preview Monthly / Amavasai / Pournami / Manual calendar |
| `POST` | `/fund-chit/terms/:termId/calendar/generate` | ADMIN | Persist proposed cycle calendar for term |
| `GET` | `/fund-chit/terms/:termId/calendar` | ADMIN, MEMBER | Retrieve term cycles (incl. continuation cycles) |
| `POST` | `/fund-chit/cycles/:cycleId/correction-preview` | ADMIN | Preview impact of cycle date correction |
| `POST` | `/fund-chit/cycles/:cycleId/correct` | ADMIN | Apply audited collection date correction |
| `GET` | `/fund-chit/cycles/:cycleId/history` | ADMIN | View date correction audit history |

## 3. Enrollments, Obligations & Savings Collections
| Method | Path | Role | Purpose |
|---|---|---|---|
| `POST` | `/fund-chit/enrollments` | ADMIN | Enroll member (supports multi-enrollment & late joining) |
| `GET` | `/fund-chit/enrollments` | ADMIN | List enrollments |
| `GET` | `/fund-chit/enrollments/me` | MEMBER, ADMIN | List caller's own enrollments |
| `GET` | `/fund-chit/enrollments/:enrollmentId` | ADMIN, MEMBER | Get enrollment (owner-isolated) |
| `GET` | `/fund-chit/enrollments/:enrollmentId/obligations` | ADMIN, MEMBER | List enrollment installment obligations |
| `GET` | `/fund-chit/enrollments/:enrollmentId/summary` | ADMIN, MEMBER | Enrollment financial summary |
| `GET` | `/fund-chit/enrollments/:enrollmentId/statement` | ADMIN, MEMBER | Complete enrollment financial statement |
| `POST` | `/fund-chit/obligations/generate` | ADMIN | Idempotently materialize term/enrollment obligations |
| `GET` | `/fund-chit/obligations` | ADMIN, MEMBER | Filter obligations |
| `GET` | `/fund-chit/obligations/:obligationId` | ADMIN, MEMBER | Get obligation detail |
| `POST` | `/fund-chit/obligations/:obligationId/review-late-payment` | ADMIN | Audited review for late first partial payment |
| `POST` | `/fund-chit/payments/preview` | ADMIN | Preview savings allocation & deadline impact |
| `POST` | `/fund-chit/payments` | ADMIN | **Idempotent** — Record received savings payment & receipt |
| `GET` | `/fund-chit/payments` | ADMIN | List savings payments |
| `GET` | `/fund-chit/payments/me` | MEMBER, ADMIN | List caller's savings payments |
| `GET` | `/fund-chit/payments/:paymentId` | ADMIN, MEMBER | Get savings payment + allocations (owner-isolated) |

## 4. Penalties
| Method | Path | Role | Purpose |
|---|---|---|---|
| `GET` | `/fund-chit/penalties` | ADMIN | List penalty assessments |
| `GET` | `/fund-chit/penalties/me` | MEMBER, ADMIN | List caller's penalties |
| `GET` | `/fund-chit/penalties/:penaltyId` | ADMIN, MEMBER | Get penalty detail + adjustments |
| `POST` | `/fund-chit/penalties/preview` | ADMIN | Preview overdue penalties as of business date |
| `POST` | `/fund-chit/penalties/generate` | ADMIN | Idempotently assess eligible overdue penalties |
| `POST` | `/fund-chit/penalties/:penaltyId/reduce` | ADMIN | **Idempotent** — Reduce penalty with mandatory reason |
| `POST` | `/fund-chit/penalties/:penaltyId/waive` | ADMIN | **Idempotent** — Waive outstanding penalty with reason |
| `POST` | `/fund-chit/penalty-payments` | ADMIN | **Idempotent** — Record explicit penalty payment |
| `GET` | `/fund-chit/terms/:termId/penalty-configuration` | ADMIN, MEMBER | View current & historical penalty configs |
| `POST` | `/fund-chit/terms/:termId/penalty-configuration` | ADMIN | Create future-effective penalty configuration change |
| `POST` | `/fund-chit/enrollments/:enrollmentId/review-late-joining-penalty` | ADMIN | Audited review of late-joining penalty treatment |
| `POST` | `/fund-chit/enrollments/:enrollmentId/review-post-maturity-penalty` | ADMIN | Audited review of post-maturity savings penalties |

## 5. Fund Requests, Agreements & Distributions
| Method | Path | Role | Purpose |
|---|---|---|---|
| `POST` | `/fund-chit/fund-requests` | MEMBER, ADMIN | Create fund request for active enrollment |
| `GET` | `/fund-chit/fund-requests` | ADMIN | List fund requests |
| `GET` | `/fund-chit/fund-requests/me` | MEMBER, ADMIN | List caller's fund requests |
| `GET` | `/fund-chit/fund-requests/:requestId` | ADMIN, MEMBER | Get request details |
| `POST` | `/fund-chit/fund-requests/:requestId/propose` | ADMIN | Propose amount & interest terms (`proposedTermsVersion`) |
| `POST` | `/fund-chit/fund-requests/:requestId/accept` | MEMBER | Member accepts exact `proposedTermsVersion` |
| `POST` | `/fund-chit/fund-requests/:requestId/decline` | MEMBER | Member declines proposed terms |
| `POST` | `/fund-chit/fund-requests/:requestId/approve` | ADMIN | Approve request & issue non-revolving `FundAgreement` |
| `POST` | `/fund-chit/fund-requests/:requestId/reject` | ADMIN | Reject fund request with reason |
| `POST` | `/fund-chit/fund-requests/:requestId/cancel` | MEMBER, ADMIN | Cancel unapproved request |
| `GET` | `/fund-chit/fund-agreements` | ADMIN | List fund agreements |
| `GET` | `/fund-chit/fund-agreements/me` | MEMBER, ADMIN | List caller's fund agreements |
| `GET` | `/fund-chit/fund-agreements/:agreementId` | ADMIN, MEMBER | Get agreement detail |
| `POST` | `/fund-chit/fund-agreements/:agreementId/distribution-preview` | ADMIN | Preview distribution vs available term cash |
| `POST` | `/fund-chit/fund-agreements/:agreementId/distributions` | ADMIN | **Idempotent** — Record full/partial fund distribution |
| `GET` | `/fund-chit/fund-agreements/:agreementId/distributions` | ADMIN, MEMBER | List distributions for agreement |
| `POST` | `/fund-chit/fund-agreements/:agreementId/change-interest` | ADMIN | Future-cycle rate modification + version snapshot |
| `GET` | `/fund-chit/fund-agreements/:agreementId/terms-history` | ADMIN, MEMBER | Inspect agreement terms version history |
| `POST` | `/fund-chit/fund-agreements/:agreementId/request-close-drawdown` | ADMIN | Propose cancelling remaining undistributed amount |
| `POST` | `/fund-chit/fund-agreements/:agreementId/accept-close-drawdown` | MEMBER | Member accepts drawdown cancellation |
| `POST` | `/fund-chit/fund-agreements/:agreementId/close` | ADMIN | Close agreement (zero principal, settled interest/penalties) |

## 6. Fund Interest & Principal Repayments
| Method | Path | Role | Purpose |
|---|---|---|---|
| `POST` | `/fund-chit/fund-interest/preview` | ADMIN | Preview next-cycle reducing-balance interest |
| `POST` | `/fund-chit/fund-interest/generate` | ADMIN | Generate interest dues (creates continuation cycles post-maturity) |
| `GET` | `/fund-chit/fund-interest/dues` | ADMIN | List fund interest dues |
| `GET` | `/fund-chit/fund-interest/dues/me` | MEMBER, ADMIN | List caller's fund interest dues |
| `GET` | `/fund-chit/fund-agreements/:agreementId/interest-dues` | ADMIN, MEMBER | List agreement interest dues |
| `GET` | `/fund-chit/fund-agreements/:agreementId/interest-payments` | ADMIN, MEMBER | List agreement interest payments |
| `POST` | `/fund-chit/fund-interest/payments/preview` | ADMIN | Preview interest payment allocations |
| `POST` | `/fund-chit/fund-interest/payments` | ADMIN | **Idempotent** — Collect fund interest payment |
| `POST` | `/fund-chit/principal-repayments/preview` | ADMIN | Preview principal repayment effect |
| `POST` | `/fund-chit/principal-repayments` | ADMIN | **Idempotent** — Record principal repayment |
| `GET` | `/fund-chit/fund-agreements/:agreementId/repayments` | ADMIN, MEMBER | List principal repayments for agreement |
| `GET` | `/fund-chit/fund-agreements/:agreementId/statement` | ADMIN, MEMBER | Combined agreement statement |

## 7. Savings Interest, Benefits, Settlements & Early Exit
| Method | Path | Role | Purpose |
|---|---|---|---|
| `POST` | `/fund-chit/savings-interest/preview` | ADMIN | Preview installment-weighted savings interest |
| `POST` | `/fund-chit/savings-interest/calculate` | ADMIN | Persist calculation snapshot |
| `GET` | `/fund-chit/savings-interest/calculations` | ADMIN | List calculation snapshots |
| `GET` | `/fund-chit/savings-interest/calculations/:calculationId` | ADMIN, MEMBER | Get calculation breakdown |
| `POST` | `/fund-chit/savings-interest/calculations/:calculationId/review` | ADMIN | Admin review of late/unpaid installment weights |
| `POST` | `/fund-chit/benefits/individual-approval` | ADMIN | Approve individual member benefit |
| `POST` | `/fund-chit/benefits/group-approval-preview` | ADMIN | Preview term-wide percentage benefit & shortfall check |
| `POST` | `/fund-chit/benefits/group-approval` | ADMIN | Approve group-level percentage benefits |
| `POST` | `/fund-chit/benefits/:approvalId/revise` | ADMIN | Revise benefit before settlement starts |
| `GET` | `/fund-chit/benefits/:approvalId` | ADMIN, MEMBER | Get benefit approval record |
| `POST` | `/fund-chit/maturity/preview` | ADMIN | Preview settlement (Method A/B, offsets, recovery) |
| `POST` | `/fund-chit/maturity/generate` | ADMIN | Generate settlement records |
| `GET` | `/fund-chit/settlements` | ADMIN | List settlements |
| `GET` | `/fund-chit/settlements/me` | MEMBER, ADMIN | List caller's settlements |
| `GET` | `/fund-chit/settlements/:settlementId` | ADMIN, MEMBER | Get settlement details |
| `POST` | `/fund-chit/settlements/:settlementId/review` | ADMIN | Update settlement review / pending savings method |
| `POST` | `/fund-chit/settlements/:settlementId/approve` | ADMIN | Approve settlement snapshot (recognizes benefit liability) |
| `POST` | `/fund-chit/settlements/:settlementId/apply-offsets` | ADMIN | **Idempotent** — Post non-cash savings/fund/penalty offsets |
| `POST` | `/fund-chit/settlements/:settlementId/payment-preview` | ADMIN | Preview cash payout vs available cash |
| `POST` | `/fund-chit/settlements/:settlementId/payments` | ADMIN | **Idempotent** — Record full/partial settlement cash payment |
| `POST` | `/fund-chit/settlements/:settlementId/approve-additional-interest` | ADMIN | **Idempotent** — Approve manual additional interest on pending balance |
| `GET` | `/fund-chit/settlements/:settlementId/statement` | ADMIN, MEMBER | Settlement statement |
| `POST` | `/fund-chit/early-exit/requests` | MEMBER, ADMIN | Create early exit request |
| `GET` | `/fund-chit/early-exit/requests` | ADMIN, MEMBER | List early exit requests (owner-isolated for members) |
| `POST` | `/fund-chit/early-exit/:requestId/preview` | ADMIN | Preview completed-period cap & net early exit refund |
| `POST` | `/fund-chit/early-exit/:requestId/approve` | ADMIN | Approve early exit, stop future obligations & create settlement |
| `POST` | `/fund-chit/early-exit/:requestId/reject` | ADMIN | Reject early exit request |

## 8. Expenses, Reports, Reconciliation & Member Self-Service
| Method | Path | Role | Purpose |
|---|---|---|---|
| `POST` | `/fund-chit/expenses` | ADMIN | Create group/term expense draft |
| `GET` | `/fund-chit/expenses` | ADMIN | List expenses |
| `POST` | `/fund-chit/expenses/:expenseId/approve` | ADMIN | Approve expense |
| `POST` | `/fund-chit/expenses/:expenseId/post` | ADMIN | **Idempotent** — Validate cash & post expense to ledger |
| `GET` | `/fund-chit/reports/groups` | ADMIN | Group summary dashboard |
| `GET` | `/fund-chit/reports/terms` | ADMIN | Term dashboard & progress metrics |
| `GET` | `/fund-chit/reports/collections` | ADMIN | Savings collection & allocation breakdown |
| `GET` | `/fund-chit/reports/outstanding-savings` | ADMIN | Unpaid/partially paid savings obligations |
| `GET` | `/fund-chit/reports/penalties` | ADMIN | Penalties assessed, collected, waived & outstanding |
| `GET` | `/fund-chit/reports/fund-distributions` | ADMIN | Approved, distributed & undistributed funds |
| `GET` | `/fund-chit/reports/fund-interest` | ADMIN | Accrued, collected & overdue fund interest |
| `GET` | `/fund-chit/reports/principal-repayments` | ADMIN | Principal repayment ledger report |
| `GET` | `/fund-chit/reports/member-benefits` | ADMIN | Calculated vs approved savings benefits |
| `GET` | `/fund-chit/reports/maturity` | ADMIN | Settlements, offsets, payouts & recovery balances |
| `GET` | `/fund-chit/reports/early-exits` | ADMIN | Early exit log & penalties |
| `GET` | `/fund-chit/reports/renewals` | ADMIN | Term renewal continuity & isolated old liabilities |
| `GET` | `/fund-chit/reports/cash-flow` | ADMIN | Ledger-backed inflows, outflows & available cash |
| `GET` | `/fund-chit/reports/profit-loss` | ADMIN | Profit before benefits, approved benefits & net profit |
| `GET` | `/fund-chit/reports/financial-liabilities` | ADMIN | Savings, benefit, settlement & external borrowing liabilities |
| `GET` | `/fund-chit/reports/reconciliation` | ADMIN | Read-only balance, ledger & cross-term integrity checks |
| `GET` | `/fund-chit/members/me/summary` | MEMBER, ADMIN | Authenticated member's Fund Chit dashboard |
| `GET` | `/fund-chit/members/me/statement` | MEMBER, ADMIN | Filterable authenticated member's Fund Chit statement |
