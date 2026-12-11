# Authentication Flow & Security Guide (Phase 2)

This guide explains how authentication works in `chit-fund-BD` using the actual implemented files.

## 1. Two Authentication Modes
1. **Password Login (`ADMIN` & password-enabled accounts):**
   - Endpoint: `POST /api/v1/auth/login`
   - Normalizes Indian phone number to E.164 (`+919876543210`) via [phone-number.util.ts](../src/common/utils/phone-number.util.ts).
   - Verifies password with `bcrypt` (`comparePassword`, 12–72 UTF-8 bytes) via [password.util.ts](../src/common/utils/password.util.ts).
2. **Development-Only Member OTP (`MEMBER` accounts):**
   - Endpoints: `POST /api/v1/auth/request-otp` and `POST /api/v1/auth/verify-otp`.
   - Uses `MockOtpProvider` ([mock-otp.provider.ts](../src/modules/auth/providers/mock-otp.provider.ts)) behind the `OTP_PROVIDER` interface.
   - Generates a 6-digit code with `crypto.randomInt(100000, 1000000)`, stores only an HMAC-SHA256 hash in `otp_requests`, enforces resend cooldown (`60s`), max attempts (`5`), expiry (`300s`), and atomic single-use consumption (`consumedAt`).
   - Startup fails closed in `validateEnv` if `OTP_PROVIDER=mock` or `OTP_DEV_LOG_ENABLED=true` when `NODE_ENV=production`.

## 2. How Tokens & Sessions Work
- **Access Token (JWT, 15 minutes):** Signed with `JWT_ACCESS_SECRET`, returned in JSON (`data.accessToken`), and kept in frontend memory. Contains `{ sub, role, sid, type: 'access' }`.
- **Refresh Token (JWT, 7 days):** Signed with `JWT_REFRESH_SECRET`, sent in an `HttpOnly` cookie (`sr_refresh_token`, path `/api/v1/auth`), and its HMAC-SHA256 hash is stored in the `sessions` collection.
- **Rotation & Reuse Detection (`SessionService`):** Calling `POST /api/v1/auth/refresh` atomically replaces `refreshTokenHash`. If an older token is presented again (token theft/replay or concurrent double-refresh), the mismatch is detected and the entire session is immediately revoked.
- **Frontend Concurrency Note:** In Phase 7 (`chit-fund-FD`), concurrent `401` responses must share a single in-flight `/auth/refresh` promise (single-flight refresh lock) so two browser requests do not race with the same old refresh cookie.

## 3. How Guards & Decorators Work
- `JwtAuthGuard` ([jwt-auth.guard.ts](../src/common/guards/jwt-auth.guard.ts)) is registered globally in `AppModule`, protecting every route unless decorated with `@Public()`.
- `JwtStrategy.validate()` ([jwt.strategy.ts](../src/modules/auth/strategies/jwt.strategy.ts)) checks both MongoDB `users` (`status === ACTIVE`) and `sessions` (`revokedAt === null && expiresAt > now`), and uses the **current database role**.
- `RolesGuard` ([roles.guard.ts](../src/common/guards/roles.guard.ts)) checks `@Roles(UserRole.ADMIN)` and returns HTTP `403` when a `MEMBER` calls an admin route.
- `@CurrentUser()` extracts the validated `AuthenticatedUser` onto controller parameters.
