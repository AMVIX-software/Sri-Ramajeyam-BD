# Phase 7 — Fund Chit Management System Implementation

> **Synthetic-Data Development System Notice:** All Fund Chit financial posting endpoints remain fail-closed unless `ALLOW_SYNTHETIC_FUND_CHIT_OPERATIONS=true` is explicitly configured in a non-production environment. Real-money operations remain disabled pending legal and accounting sign-off.

## 1. Architecture Overview

Phase 7 implements the **Fund Chit** module (`src/modules/fund-chit/`) inside `chit-fund-BD` following the existing modular NestJS + Mongoose architecture:

- **Canonical Group Compatibility:** Each `FundChitGroup` (`fund_chit_groups`) shares `_id` and `groupCode` with a canonical `Group` (`groups`, `type = GroupType.FUND_CHIT`). This keeps Phase 4–6 ledger, fund reservation, borrowing (`termId` attribution), receipt, and audit infrastructure seamlessly compatible.
- **Permanent Group vs Financial Terms:** `FundChitGroup` holds permanent identity (`FC-01`), while `FundChitTerm` (`fund_chit_terms`) holds term-specific lifecycle (`DRAFT -> ACTIVE -> MATURED -> SETTLEMENT_IN_PROGRESS -> FINANCIALLY_CLOSED | CANCELLED`), schedule (`AMAVASAI`, `POURNAMI`, `MONTHLY`), rates, windows, and penalty configuration.
- **Concurrency & Transaction Safety:** All financial mutations execute inside MongoDB multi-document transactions (`runInTransaction`), acquire deterministic `group -> term` locks (`acquireGroupAndTermLocksInSession`), require `Idempotency-Key` with SHA-256 payload hash conflict checking (`FundChitIdempotency`), update balances conditionally, and post balanced double-entry journals via `LedgerService`.
- **Precision & Rounding Separation:** Monetary values are stored in integer **paise** (`100` = ₹1), rates in **basis points** (`100` = 1%), and intermediate ratios computed with `BigInt` rational arithmetic:
  - **Savings interest & approved benefit:** Aggregate raw rational interest, then **ceiling to next whole rupee** (`ceilToWholeRupee`).
  - **Member fund interest:** **Nearest whole rupee (half-up)** (`roundToNearestWholeRupee`).
  - **Phase 6 external borrowing interest:** Existing Phase 6 ceiling policy preserved untouched.

## 2. Core Workflow Diagrams

### 2.1 Overall Fund Chit Lifecycle

```mermaid
flowchart TD
  G["Create Permanent Fund Chit Group"] --> T["Create Term 1 (DRAFT)"]
  T --> C["Generate / Preview Collection Calendar"]
  C --> A["Activate Term (ACTIVE)"]
  A --> E["Enroll Members (Multi-enrollment, Late Joining)"]
  A --> S["Collect Savings (Full / Partial / Advance / Multiple)"]
  A --> P["Assess Recurring Penalties (Post-Deadline)"]
  A --> FR["Fund Request -> Propose -> Member Accept -> Approve -> Distribute"]
  FR --> FI["Reducing-Balance Fund Interest & Principal Repayments"]
  A --> M["Mature Term (MATURED)"]
  M --> SI["Calculate Savings Interest & Admin Review"]
  SI --> BA["Approve Member Benefits (Individual / Group %)"]
  BA --> MS["Maturity Settlement (Method A / Method B / Actual Offsets / Partial)"]
  MS --> CL["Financial Closure (FINANCIALLY_CLOSED)"]
  M --> R["Renew Group for Term 2 (Independent Term & Isolations)"]
```

### 2.2 Group, Term, and Enrollment Structure

```mermaid
flowchart LR
  CG["groups (_id, groupCode, FUND_CHIT)"] --- FCG["fund_chit_groups (permanent identity, currentTermId)"]
  FCG --> T1["Term 1 (Nov 2026 - Nov 2028)"]
  FCG --> T2["Term 2 (Dec 2028 - Dec 2030)"]
  T1 --> C1["Cycles 1..25 (termId + cycleNumber)"]
  T1 --> E1["Enrollment FC-001 (Mangal, ₹1,000)"]
  T1 --> E2["Enrollment FC-002 (Ajey, ₹4,000)"]
  T1 --> E3["Enrollment FC-003 (Mangal, ₹3,000)"]
  E1 --> O1["25 Savings Obligations (enrollmentId + cycleNumber)"]
```

### 2.3 Savings Collection & Payment Window Policy

```mermaid
sequenceDiagram
  participant Admin
  participant Collections as CollectionsService
  participant Window as PaymentWindowUtil
  participant Ledger as LedgerService
  Admin->>Collections: POST /fund-chit/payments (Idempotency-Key)
  Collections->>Collections: Validate positive amount, no overpayment, manual or oldest-first allocations
  Collections->>Window: Compute effectivePaymentDeadline = max(collection+5+10, firstPartial+9)
  alt First partial payment after existing deadline
    Collections->>Collections: Flag latePaymentReviewStatus = REVIEW_REQUIRED (preserve deadline)
  end
  Collections->>Ledger: Post balanced journal (DR Cash / Bank, CR Member Savings Liability 2002)
  Collections->>Admin: Return Payment + Receipt + Updated Obligations
```

### 2.4 Penalty Lifecycle

```mermaid
flowchart TD
  O["Unpaid / Partially Paid Obligation"] --> D{"businessDate >= penaltyStartDate?"}
  D -- "No" --> NP["No Penalty Assessed"]
  D -- "Yes (and not Advance/Pending Late-Join Review)" --> PA["Assess Fixed Penalty Once Per Overdue Cycle (sourceType + sourceObligationId + cycle)"]
  PA --> W{"Admin Adjustment?"}
  W -- "Reduce / Waive" --> ADJ["Create PenaltyAdjustment + Non-Cash Ledger Reversal (Original Preserved)"]
  PA --> PAY["Member Pays Penalty -> Allocate to Specific PenaltyAssessment"]
```

### 2.5 Fund Request, Mandatory Acceptance, Distribution & Reducing-Balance Interest

```mermaid
sequenceDiagram
  participant Member
  participant Admin
  participant System
  Member->>System: POST /fund-chit/fund-requests (Request ₹50,000)
  Admin->>System: POST /fund-chit/fund-requests/:id/propose (₹30,000 @ rate)
  Note over System: Distribution blocked until Member explicitly accepts termsVersion
  Member->>System: POST /fund-chit/fund-requests/:id/accept (termsVersion)
  Admin->>System: POST /fund-chit/fund-requests/:id/approve (Creates FundAgreement)
  Admin->>System: POST /fund-chit/fund-agreements/:id/distributions (Check Cash - Reservations)
  System->>System: Effective for interest starting NEXT collection cycle
```

### 2.6 Maturity Settlement, Early Exit & Term Renewal

```mermaid
flowchart TD
  M["Matured Enrollment"] --> SI["Calculate Savings Interest (Weights N..1)"]
  SI --> BA["Approve Benefit (Capped <= Max Interest; Profit Shortfall Check)"]
  BA --> MA["Method A: Deduct Unpaid Savings (e.g. ₹96k + ₹11k = ₹1,07,000)"]
  BA --> MB["Method B: Collect Pending Savings First (₹1,00,000 + ₹11k = ₹1,11,000)"]
  MA --> OFF["Non-Cash Offsets (Priority: 1. Principal -> 2. Interest -> 3. Penalty)"]
  MB --> OFF
  OFF --> PAY{"Entitlement >= Liabilities?"}
  PAY -- "Yes" --> CASH["Full or Partial Cash Settlement + Optional Explicit Additional Interest"]
  PAY -- "No" --> REC["Zero Cash + Recovery Balance Preserved + Interest Continues"]
```

## 3. Feature Modules Implemented (`src/modules/fund-chit/`)

1. `common/` (`enums/`, `utils/`, `fund-chit-common.service.ts`)
2. `groups/` (`fund_chit_groups` + canonical `groups` sync)
3. `calendar/` (`fund_chit_cycles` — Monthly clamp, Meeus IST lunar syzygy + manual + audited date correction + post-maturity continuation cycles)
4. `terms/` (`fund_chit_terms` — DRAFT/ACTIVE/MATURED/SETTLEMENT_IN_PROGRESS/FINANCIALLY_CLOSED + independent renewal)
5. `enrollments/` (`fund_chit_enrollments` — unlimited multi-enrollment, late joining catch-up obligations, individual renewal isolation)
6. `obligations/` (`fund_chit_obligations` — idempotent generation, late partial payment admin review)
7. `collections/` (`fund_chit_payments` & `fund_chit_payment_allocations`)
8. `penalties/` (`fund_chit_penalties`, `fund_chit_penalty_adjustments`, `fund_chit_penalty_configurations`, `fund_chit_penalty_payments`)
9. `fund-requests/` (`fund_requests`)
10. `fund-agreements/` (`fund_agreements`, `fund_agreement_versions`)
11. `fund-distributions/` (`fund_disbursements` — full & partial drawdowns with cash & reservation guard)
12. `fund-interest/` (`fund_interest_dues`, `fund_interest_payments`, `fund_interest_payment_allocations` — reducing balance + post-maturity continuation)
13. `principal-repayments/` (`fund_principal_repayments`)
14. `savings-interest/` (`fund_chit_maturity_calculations`)
15. `benefit-approvals/` (`fund_chit_benefit_approvals` — individual, group %, profit review, pre-settlement revisions)
16. `settlements/` (`fund_chit_settlements`, `fund_chit_settlement_payments` — Method A/B, offsets, recovery, partial payments, additional interest)
17. `early-exit/` (`fund_chit_early_exit_requests` — admin completed-period interest, fixed/percentage penalty, future obligation stop)
18. `expenses/` (`fund_chit_expenses` — create, approve, post)
19. `reports/` (16 admin financial/reconciliation reports + 2 member statement/summary endpoints)

## 4. Database & Index Notes

All 23 Phase 7 collections plus `fund_chit_idempotency` and `fund_chit_early_exit_requests` use strict unique composite indexes:
- `fund_chit_cycles`: unique `{ termId: 1, cycleNumber: 1 }`
- `fund_chit_obligations`: unique `{ enrollmentId: 1, cycleNumber: 1 }`
- `fund_chit_penalties`: unique `{ sourceType: 1, sourceObligationId: 1, assessmentCycleNumber: 1 }`
- `fund_interest_dues`: unique `{ fundAgreementId: 1, interestCycleNumber: 1 }`
- `fund_chit_benefit_approvals`: unique `{ enrollmentId: 1 }`
- `fund_chit_settlements`: unique `{ enrollmentId: 1 }`
- `fund_chit_idempotency`: unique `{ operationKey: 1 }`
- `receipts`: extended partial unique index for `fundChitTransactionId`

## 5. Swagger Testing

Start the backend (`npm run start:dev` in `chit-fund-BD`) and open `/api/docs`. Authenticate via `POST /api/v1/auth/login` or `POST /api/v1/auth/verify-otp`, click **Authorize**, and test endpoints under the `Fund Chit - ...` Swagger tags (providing unique `Idempotency-Key` headers on financial POST routes).
