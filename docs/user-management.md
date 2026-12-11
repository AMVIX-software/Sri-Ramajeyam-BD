# User Management Guide (`UsersModule`)

Implemented in `src/modules/users/` and restricted exclusively to `ADMIN` via `@Roles(UserRole.ADMIN)`.

## Endpoints
| Method & Path | Purpose |
| :--- | :--- |
| `GET /api/v1/users` | Paginated search (`search`, `role`, `status`, `page`, `limit`, `sortBy`, `sortOrder`). |
| `POST /api/v1/users` | Creates a `MEMBER` account only (rejects `role` injection with `400`, duplicate phone with `409`). |
| `GET /api/v1/users/:id` | Retrieves one user's `SafeUser` profile by ObjectId. |
| `PATCH /api/v1/users/:id` | Updates only `name` and `email`. Cannot change `role`, `phoneNumber`, or `passwordHash`. |
| `PATCH /api/v1/users/:id/status` | Sets `ACTIVE` or `INACTIVE`. Deactivation revokes all active sessions; prevents self-deactivation and removing the last active `ADMIN`. |

## Administrator Seed (`npm run seed:admin`)
1. Set `ADMIN_SEED_NAME`, `ADMIN_SEED_PHONE`, and `ADMIN_SEED_PASSWORD` (12–72 UTF-8 bytes) in `chit-fund-BD/.env`.
2. Run `npm run seed:admin` inside `chit-fund-BD/`.
3. The script refuses `NODE_ENV=production`, normalizes the phone number, creates the `ADMIN` account if absent, stays idempotent on repeat runs, never overwrites existing passwords or promotes existing `MEMBER` accounts, and never prints passwords.
