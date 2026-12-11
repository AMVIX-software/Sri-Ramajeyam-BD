# Authentication API Reference

All endpoints are prefixed with `/api/v1` and wrapped by `ResponseInterceptor` and `HttpExceptionFilter`.

| Method & Path | Access | Description |
| :--- | :--- | :--- |
| `POST /api/v1/auth/login` | Public | Phone + password login; returns `{ accessToken, expiresIn, user }` and sets `HttpOnly` `sr_refresh_token` cookie. |
| `POST /api/v1/auth/request-otp` | Public | Requests 6-digit dev OTP for active `MEMBER` accounts; returns generic `{ expiresIn, resendAfter }`. |
| `POST /api/v1/auth/verify-otp` | Public | Verifies & atomically consumes OTP; returns `{ accessToken, expiresIn, user }` and sets refresh cookie. |
| `POST /api/v1/auth/refresh` | Public (Cookie) | Validates `sr_refresh_token` cookie + Origin, rotates refresh token atomically, returns `{ accessToken, expiresIn }`. |
| `POST /api/v1/auth/logout` | Public (Cookie) | Revokes session in MongoDB and clears `sr_refresh_token` cookie. |
| `GET /api/v1/auth/me` | Bearer JWT | Returns current sanitized `SafeUser` profile (never `passwordHash`). |
| `POST /api/v1/auth/change-password` | Bearer JWT | Verifies `currentPassword`, hashes `newPassword` (12–72 UTF-8 bytes), updates `passwordChangedAt`, revokes all user sessions, clears cookie. |

## Rate Limits (MongoDB `rate_limits` + NestJS `ThrottlerGuard`)
- Password login failures: `LOGIN_MAX_ATTEMPTS=5` per phone within `900s` (and `15` per IP), returning HTTP `429`.
- OTP requests: `OTP_MAX_REQUESTS_PER_HOUR=5` per phone per hour (`3600s`) + `60s` resend cooldown.
- OTP verification: `5` incorrect attempts invalidates the challenge; IP throttle returns HTTP `429`.
