# Development Setup & Troubleshooting Guide

## 1. Local Setup
1. Copy `.env.example` to `.env` inside `chit-fund-BD/`.
2. Set `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` (at least 16+ characters in dev, 32+ in production).
3. Install dependencies: `npm install`.
4. Start dev server: `npm run start:dev`.
5. Verify health endpoint: `http://localhost:5001/api/v1/health`.
6. Open Swagger UI: `http://localhost:5001/docs`.

## 2. Connecting MongoDB Atlas
1. Create a free-tier `M0` cluster on MongoDB Atlas (replica set enabled, supporting MongoDB transactions).
2. Create a database user with read/write access to your database (`sri_ramajeyam_dev`).
3. Allowlist your local IP (or `0.0.0.0/0` temporarily during dev testing only).
4. Copy the SRV connection string into `MONGODB_URI`:
   ```env
   MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/sri_ramajeyam_dev?retryWrites=true&w=majority
   ```

## 3. How Frontend and Backend Communicate
- `chit-fund-FD` runs on `http://localhost:3000`.
- `chit-fund-BD` runs on `http://localhost:5001` and sets `Access-Control-Allow-Origin: http://localhost:3000` via `FRONTEND_URL`.
- In Phase 7, `chit-fund-FD` will set `NEXT_PUBLIC_API_BASE_URL=http://localhost:5001/api/v1` and call the API via TanStack Query service functions.

## 4. Debugging Common Errors
- **`Error: listen EADDRINUSE :::5000` on macOS:** macOS AirPlay Receiver listens on port `5000` by default. Either disable AirPlay Receiver in System Settings → General → AirDrop & Handoff, or set `PORT=5001` in `.env`.
- **`Environment validation failed` on startup:** Check `.env` exists and `MONGODB_URI`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` are non-empty.
- **`Security error: OTP_PROVIDER=mock is strictly forbidden when NODE_ENV=production`:** Set `OTP_PROVIDER=disabled` in production.
- **CORS blocked in browser:** Ensure `FRONTEND_URL` in `chit-fund-BD/.env` matches the exact frontend origin (`http://localhost:3000`).
- **Swagger 404:** Ensure `SWAGGER_ENABLED=true` and `NODE_ENV` is not `production`.
