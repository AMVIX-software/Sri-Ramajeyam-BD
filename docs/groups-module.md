# Groups Module (`GroupsModule`)

## Overview
`GroupsModule` manages independent Chit and Savings groups (`FIXED_CHIT` and `AMAVASAI_SAVINGS`) with integer **paise** monetary precision (`100 paise = ₹1 INR`).

## Confirmed Rules & Invariants
1. **Duration Defines Term Only (No Capacity Cap):** `durationMonths` (`1..120`) determines the chit schedule length (`startMonth` through `endMonth`). Groups support unlimited members and unlimited chit enrollments (`maxSlots` removed).
2. **Separate Metrics:** Group summaries report `distinctMemberCount` and `totalEnrollments` independently.
3. **Approved Fixed Chit Model:** Configured `monthlyInterestPaise` serves identically as both `monthlyPayoutIncrementPaise` and `postPayoutAdditionalPaise`.
4. **Lifecycle (`DRAFT` -> `ACTIVE` -> `COMPLETED` / `CANCELLED`):**
   - `DRAFT` groups can be activated once valid; **provisionally requires `>= 1` active enrollment** until empty-group activation policy is explicitly approved.
   - Once `ACTIVE`, new members and additional chits can still enroll freely during the group term, while financial configuration and `durationMonths` remain immutable.
5. **Amavasai Separation:** `AMAVASAI_SAVINGS` groups do not run `FIXED_CHIT` payout/interest calculations.

## Endpoints (`/api/v1/groups`)

| Method | Path | Role | Purpose |
|---|---|---|---|
| `POST` | `/api/v1/groups/preview-schedule` | `ADMIN` | Pure fixed-chit monthly applicable payout schedule preview (no DB writes). |
| `POST` | `/api/v1/groups` | `ADMIN` | Create a `DRAFT` group (`GRP-XXXX` auto-generated if `groupCode` omitted). |
| `GET` | `/api/v1/groups` | `ADMIN`, `MEMBER` | Paginated group list with `distinctMemberCount` and `totalEnrollments`. Members see only groups they participate in. |
| `GET` | `/api/v1/groups/:id` | `ADMIN`, `MEMBER` | Group details, metrics, and monthly applicable payout schedule (`FIXED_CHIT`). |
| `PATCH` | `/api/v1/groups/:id` | `ADMIN` | Edit `DRAFT` group fields (financial config & duration blocked after `ACTIVE`). |
| `POST` | `/api/v1/groups/:id/activate` | `ADMIN` | Transition `DRAFT` -> `ACTIVE` inside a MongoDB transaction (requires >= 1 enrollment provisionally). |
| `GET` | `/api/v1/groups/:id/schedule` | `ADMIN`, `MEMBER` | Monthly applicable payout schedule (`FIXED_CHIT`). |
| `GET` | `/api/v1/groups/:id/enrollments` | `ADMIN` | All chit enrollments in the group ordered by sequential `enrollmentNumber`. |
