# Swagger & Local Testing Guide (Phase 2)

## 1. How to Test Admin Login in Swagger (`http://localhost:5001/docs`)
1. Ensure you have seeded your dev administrator (`npm run seed:admin`).
2. Start the backend (`npm run start:dev`).
3. Open `http://localhost:5001/docs`.
4. Under **Authentication**, open `POST /api/v1/auth/login` → **Try it out** → enter your seeded `phoneNumber` and `password` → **Execute**.
   - The browser automatically receives the `HttpOnly` `sr_refresh_token` cookie.
5. Copy `data.accessToken` from the response.
6. Click **Authorize** at the top right of Swagger UI → paste the token into **JWT-auth** → click **Authorize**.
7. Now you can call protected endpoints such as `GET /api/v1/auth/me`, `POST /api/v1/users`, `GET /api/v1/users`, and `POST /api/v1/auth/change-password`.
8. To test `POST /api/v1/auth/refresh`, execute it directly in the same browser tab — Swagger sends the `sr_refresh_token` cookie automatically.

## 2. How to Test Member OTP Locally (Dev Only)
1. Using your Admin Bearer token in Swagger, create a `MEMBER` via `POST /api/v1/users`.
2. Temporarily set `OTP_DEV_LOG_ENABLED=true` in `chit-fund-BD/.env` and restart `npm run start:dev` (never set this in production).
3. Call `POST /api/v1/auth/request-otp` with the member's phone number.
4. Read the 6-digit `[DEV MOCK OTP]` line from your local backend terminal.
5. Call `POST /api/v1/auth/verify-otp` with `{ "phoneNumber": "...", "otp": "..." }`.

## 3. How to Inspect Collections in MongoDB Atlas
1. Log into MongoDB Atlas → **Database** → **Browse Collections**.
2. Inspect `users`, `sessions`, `otp_requests`, and `rate_limits`.
3. Verify `users` stores `passwordHash` (never plaintext), `sessions` stores `refreshTokenHash` (never raw JWT), and `otp_requests` stores HMAC `otpHash`.
