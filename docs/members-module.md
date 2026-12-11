# Members Module (`MembersModule`)

## Overview
`MembersModule` separates **Member financial profiles** (`members` collection) from **User login credentials** (`users` collection).

- **One User Account -> One Member Profile -> Multiple Enrollments** (across multiple groups or multiple slots within the same group).
- Codes are auto-generated sequentially using MongoDB atomic `counters` (`MEM-0001`, `MEM-0002`, ...).
- Mobile numbers are normalized to E.164 `+91XXXXXXXXXX`.
- Sensitive identity fields (Aadhaar, PAN, passport, bank credentials) are intentionally omitted.

## Endpoints (`/api/v1/members`)

| Method | Path | Role | Purpose |
|---|---|---|---|
| `POST` | `/api/v1/members` | `ADMIN` | Create member profile; optionally provision/link a `MEMBER` `User` atomically in a transaction (`enableLogin: true`). |
| `GET` | `/api/v1/members` | `ADMIN` | Paginated search (`name`, `phoneNumber`, `memberCode`), filters (`status`, `groupId`), sorting. |
| `GET` | `/api/v1/members/me` | `MEMBER` | Authenticated member's own profile and grouped enrollments. |
| `GET` | `/api/v1/members/:id` | `ADMIN` | Full member details including `distinctGroupCount`, `totalEnrollments`, and enrollments grouped per group. |
| `PATCH` | `/api/v1/members/:id` | `ADMIN` | Update profile fields (`name`, `phoneNumber`, `email`, `address`, `nominee*`, `joinedAt`, `notes`); syncs linked `User` contact fields atomically. |
| `PATCH` | `/api/v1/members/:id/status` | `ADMIN` | Activate or deactivate member. Blocks deactivation if member has `ACTIVE` or `COMPLETED` enrollments. |
| `POST` | `/api/v1/members/:id/enable-login` | `ADMIN` | Provision or reactivate linked `User` login account. |
| `POST` | `/api/v1/members/:id/disable-login` | `ADMIN` | Disable linked `User` login and immediately revoke all active `sessions`. |
| `GET` | `/api/v1/members/:id/enrollments` | `ADMIN` | List all enrollments (with group summaries) belonging to the member. |
