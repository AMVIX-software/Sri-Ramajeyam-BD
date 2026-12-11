# Testing Guide & Master Test Coverage

## Test Commands
- `npm run typecheck` — Strict TypeScript check (`tsc --noEmit`)
- `npm run lint` — ESLint + Prettier validation
- `npm test` — Jest unit tests (`src/**/*.spec.ts`)
- `npm run test:e2e` — Supertest HTTP E2E tests (`test/*.e2e-spec.ts` with `MongoMemoryReplSet` & `MongoMemoryServer`)
- `npm run build` — Production NestJS build (`nest build`)

- `npm run reconcile:phase6:dry-run` — Read-only Atlas/MongoDB financial reconciliation check (verifies balanced journals, principal totals, unpaid interest totals, and inter-group elimination)

## Implemented Verification (Phases 1–6)
- **Phase 1 (`health.controller.spec.ts`, `test/health.e2e-spec.ts`):** `GET /api/v1/health` and standardized 404 error envelope.
- **Phase 2 (`auth-utils.spec.ts`, `users.service.spec.ts`, `auth.service.spec.ts`, `test/auth-users.e2e-spec.ts`):** Admin password login, dev Member OTP with replay prevention, refresh token rotation, MongoDB rate limiting, session revocation.
- **Phase 3 (`chit-calculator.util.spec.ts`, `members.service.spec.ts`, `groups.service.spec.ts`, `enrollments.service.spec.ts`, `test/phase3-master.e2e-spec.ts`):** Unlimited enrollments (`>25`), multi-chit same member, active late enrollment (`₹10,500` / `₹31,500`), Month 1–25 schedule (`₹50,000` -> `₹57,200`), empty-activation guard, concurrency, and `403` isolation.
- **Phase 4 (`obligations.service.spec.ts`, `payments.service.spec.ts`, `ledger.service.spec.ts`, `test/phase4-master.e2e-spec.ts`):** Partial installments (`₹1,000 + ₹500 + ₹600`), duplicate prevention, over-allocation rejection, balanced cash-clearing ledger, payment reversals, receipts, and ACID rollback.
- **Phase 5 (`fund-reservations.service.spec.ts`, `payouts.service.spec.ts`, `payout-requests.service.spec.ts`, `maturity-settlements.service.spec.ts`, `test/phase5-master.e2e-spec.ts`):** Scenarios A–J covering normal payout (`₹50,000` & next-month `₹2,400`), multiple payouts in same month for same/different members, pending-dues override + no automatic netting, `AWAITING_FUNDS` shortage protection, cross-month payout (`Month 1 -> Month 4 = ₹50,900`), cross-month reservation adjustment (`₹50,000 -> ₹50,300`), concurrency/idempotency/ACID rollback, maturity settlement (`₹57,200` capped, dues review), `TRANSFERRED_TO_MATURITY` reservation reconciliation (`₹55,700 -> ₹57,200`), and `403` member isolation.
- **Phase 6 (`borrowing-interest-calculator.util.spec.ts`, `borrowings.service.spec.ts`, `borrowing-interest.service.spec.ts`, `test/phase6-master.e2e-spec.ts`):** Scenarios A–J covering partial receipts & percentage reducing interest (`Dec–Jun`), proportional `FIXED_AMOUNT` reducing interest, whole-rupee upward rounding (`₹333.333 -> ₹334`), partial interest payments (`₹500 + ₹300 + ₹200`), manual non-FIFO interest allocation, repayment before full drawdown & `close-drawdown`, payout shortage integration without auto-payout, inter-group funding with reserved-cash protection & consolidated elimination, concurrency/idempotency/backdating/ACID rollback, and `403` MEMBER authorization isolation.

## Planned Test Cases (Future Phases)
- **Phase 7:** Amavasai savings variable contributions, lunar calendar dates, and cumulative member balances.
