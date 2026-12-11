# Security Configuration Reference

Applies to `chit-fund-BD` (API) and `chit-fund-FD` (web). Values below are **names and rules only** — never put real secrets in docs, tickets or chat.
Findings and rationale: [phase-10a-security-audit.md](phase-10a-security-audit.md).

## 1. Backend environment variables

Validated at startup by `src/config/env.validation.ts`; the process refuses to start on violation.

| Variable | Dev / test | Production rule |
|---|---|---|
| `NODE_ENV` | `development` / `test` | `production` |
| `MONGODB_URI` | separate dev/test database | dedicated prod cluster + least-privilege user; must not contain `tls=false`, `ssl=false`, `tlsAllowInvalid*=true`, `tlsInsecure=true` |
| `FRONTEND_URL` | `http://localhost:3000` | comma-separated **bare `https://` origins**, no wildcard, no path/trailing slash |
| `TRUST_PROXY` | `false` | `false` if clients connect directly; otherwise the exact number of trusted proxy hops (1–9). `true` is rejected |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `OTP_HASH_SECRET` | ≥16 chars, all distinct | ≥32 random chars, all distinct, no placeholder words |
| `JWT_ACCESS_EXPIRES_IN` / `JWT_REFRESH_EXPIRES_IN` | `15m` / `7d` | unchanged (approved durations) |
| `JWT_ISSUER` / `JWT_AUDIENCE` | defaults | set explicitly per environment |
| `OTP_PROVIDER` | `mock` | **`disabled`** (mock rejected) until an approved provider exists → member OTP endpoints return 503 |
| `OTP_DEV_LOG_ENABLED` | `false` (set `true` only locally for testing; only logs when `NODE_ENV=development`) | must be `false` |
| `SWAGGER_ENABLED` | `true` | forced off in production |
| `ALLOW_SYNTHETIC_*`, `REAL_MONEY_OPERATIONS_ENABLED` | synthetic allowed | synthetic flags rejected; real-money flag rejected until legal/accounting sign-off |
| `LOGIN_MAX_ATTEMPTS`, `LOGIN_RATE_LIMIT_WINDOW_SECONDS`, `OTP_*` limits | defaults | see §4 |
| `ADMIN_SEED_*` | local only | **unset** in production (seed refuses production) |

Generate secrets: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`.

## 2. Frontend environment

Only `NEXT_PUBLIC_APP_NAME`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_API_BASE_URL` are exposed to the browser; no secret may use the `NEXT_PUBLIC_` prefix. `NEXT_PUBLIC_API_BASE_URL` also feeds the CSP `connect-src` at build time — rebuild after changing it.

## 3. Authentication, cookies, CSRF

- Access token: JSON response body, kept in JS memory only, sent as `Authorization: Bearer`, HS256, 15 min.
- Refresh token: cookie `sr_refresh_token`, `HttpOnly`, `Secure` (prod), `SameSite=Lax`, `Path=/api/v1/auth`; rotated on every refresh; reuse revokes the session.
- CSRF: bearer-token APIs are not CSRF-exposed. Cookie endpoints (`login`, `verify-otp`, `refresh`, `logout`) reject requests whose `Origin` is not in `FRONTEND_URL`; `SameSite=Lax` blocks cross-site POST cookies. CORS is **not** relied on as CSRF protection.
- Cross-tab: FD serializes refresh via Web Locks so two tabs never replay the same token.

**Deployment topology (decide in Phase 10C):**
- *Same site* (e.g. `app.example.in` + `api.example.in`): keep `SameSite=Lax`. Recommended.
- *Different sites* (e.g. two unrelated hosting domains): browsers will not send a `Lax` cookie on cross-site XHR, so refresh breaks. Would need `SameSite=None; Secure` **plus** the existing Origin check (and ideally a CSRF token) — do not switch without review. Third-party-cookie blocking may still break it; prefer a shared parent domain or a reverse-proxy path (`/api`) on the frontend host.

## 4. Rate limits

| Control | Store | Default | Proposed production |
|---|---|---|---|
| Global API throttle | in-memory (per instance) | 100 req/min/IP | keep; MongoDB store if >1 instance |
| Exports & receipt PDF/print | in-memory | 20 req/min/IP | keep |
| Admin login | MongoDB | 5 fails/phone, 15/IP per 15 min | keep |
| OTP request | MongoDB | 5/phone, 15/IP per hour + 60 s cooldown | keep |
| OTP verify | MongoDB | 5 attempts/OTP, 15 fails/IP per 15 min | keep |
| Change password | MongoDB | 5 fails/user per 15 min | keep |

Per-IP limits are only correct when `TRUST_PROXY` matches the real proxy chain.

## 5. HTTP security headers

- **API (Helmet):** default Helmet headers; HSTS (180 days, includeSubDomains) only in production; `Cache-Control: no-store` on all responses (downloads: `private, no-store`); CORS exact origins with credentials, exposes `Content-Disposition`.
- **Web (`next.config.ts`):** CSP `default-src 'self'`; `script-src 'self' 'unsafe-inline'` (+ `'unsafe-eval'` dev only); `style-src 'self' 'unsafe-inline'`; `img-src 'self' data: blob:`; `connect-src 'self' <API origin>` (+ `ws:` dev); `frame-src 'self' blob:`; `object-src 'none'`; `base-uri 'self'`; `form-action 'self'`; `frame-ancestors 'none'`; plus `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`; HSTS in production builds only.
- CSP exceptions are required because Next.js App Router emits inline bootstrap scripts (no nonce middleware) and Recharts/receipt previews use inline styles. A nonce-based CSP is a possible future improvement.

## 6. PDF rendering

Headless Chrome (`puppeteer-core`, `PDF_CHROME_EXECUTABLE_PATH`) renders server-generated, escaped HTML with JavaScript disabled, all non-`data:` requests blocked and a 30 s timeout. `--no-sandbox` remains for container compatibility; run the API as a non-root user in an isolated container.

## 7. Logging

- Never logged: passwords, tokens, OTPs (except opt-in local dev), secrets, connection strings.
- Unhandled errors log message + stack server-side; clients get a generic 500 in production.
- Audit log is append-only and stores actor, action, resource, reason and correlation data.

## 8. Health

- `GET /api/v1/health` — liveness, always 200, reports DB state (public, no secrets).
- `GET /api/v1/health/ready` — readiness, 503 unless MongoDB connected.

## 9. Git hygiene

Both `.gitignore` files exclude `.env*` (except `.env.example`), `*credentials*`, keys, dumps, logs, Playwright auth state and build output. Before the first commit run `git status --ignored` and confirm `atlas-credentials.env` and `.env` are ignored. If a secret is ever committed: rotate it first, then clean history.
