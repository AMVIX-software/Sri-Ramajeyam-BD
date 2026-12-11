# Deployment Environment Variables

Placeholders only. Real values live in the hosting dashboard (Render / Netlify) or local untracked `.env` files — never in Git, docs, tickets or chat. `.env`, `*.env` (including `atlas-credentials.env`) are git-ignored in both repos; `.env.example` is the only tracked file.

Legend: **D** = local development, **S** = hosted staging (synthetic data), **P** = future production (blocked).

## Backend (`chit-fund-BD`, Render)

| Variable | D | S | P | Notes |
|---|---|---|---|---|
| `NODE_ENV` | `development` | `production` | `production` | `production` activates all startup guards in `src/config/env.validation.ts` |
| `PORT` | `5001` | *(set by Render)* | host-provided | Nest listens on all interfaces |
| `API_PREFIX` | `api/v1` | `api/v1` | `api/v1` | Health: `/api/v1/health`, readiness `/api/v1/health/ready` |
| `MONGODB_URI` | local/test DB | `mongodb+srv://<STAGING_USER>:<PASSWORD>@<STAGING_CLUSTER>/<sri_ramajeyam_staging>?retryWrites=true&w=majority` | separate cluster | Explicit DB name; TLS required (guard rejects `tls=false` / invalid certs) |
| `FRONTEND_URL` | `http://localhost:3000` | `https://<FRONTEND_HOST>` | prod origin | Exact origins, comma-separated, no wildcard / path; `https` enforced |
| `TRUST_PROXY` | `false` | `1` | hop count | Render adds one proxy hop |
| `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` / `OTP_HASH_SECRET` | random | **new** random ≥ 32 chars, all distinct | new | Generate: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`. Never reuse dev values |
| `JWT_ACCESS_EXPIRES_IN` / `JWT_REFRESH_EXPIRES_IN` | `15m` / `7d` | same | same | |
| `JWT_ISSUER` / `JWT_AUDIENCE` | defaults | defaults | defaults | |
| `BCRYPT_SALT_ROUNDS` | `12` | `12` | `12` | |
| `OTP_PROVIDER` | `mock` | **`disabled`** | `disabled` until an approved provider exists | `mock` is rejected in production → member OTP login returns 503 on staging |
| `OTP_DEV_LOG_ENABLED` | `false` | `false` | `false` | `true` rejected in production |
| `OTP_*` limits, `LOGIN_MAX_ATTEMPTS`, `LOGIN_RATE_LIMIT_WINDOW_SECONDS` | defaults | defaults | review | Rate-limit/lockout state is stored in MongoDB (no Redis) |
| `SWAGGER_ENABLED` | `true` | `false` | `false` | |
| `ALLOW_SYNTHETIC_FUND_CHIT_OPERATIONS` / `ALLOW_SYNTHETIC_INTER_GROUP_FUNDING` | `true` | `false` (forced off by `NODE_ENV=production`) | `false` | Consequence: Fund Chit postings and inter-group funding are **disabled on staging** |
| `REAL_MONEY_OPERATIONS_ENABLED` | `false` | `false` | `false` | `true` rejected until legal & accounting sign-off |
| `WHATSAPP_ENABLED` | `false` | `false` | `false` | |
| `APP_TIMEZONE` / `APP_CURRENCY` | `Asia/Kolkata` / `INR` | same | same | Fixed financial semantics |
| `BUSINESS_DISPLAY_NAME` / `BUSINESS_TAMIL_NAME` | optional | optional | optional | Fallback only; Settings → Organization profile overrides them |
| `BUSINESS_LOGO_PATH` | optional | empty | path in image | Ephemeral FS on free hosts |
| `PDF_CHROME_EXECUTABLE_PATH` | optional | empty (no Chrome on Render native runtime) | set in Docker image | |
| `REPORT_EXPORT_MAX_ROWS` | `5000` | `5000` | review | Memory bound on 512 MB instances |
| `ADMIN_SEED_*` | local only | **not set on Render** | not set | Seed script refuses production |

## Frontend (`chit-fund-FD`, Netlify)

| Variable | D | S | Notes |
|---|---|---|---|
| `NEXT_PUBLIC_APP_NAME` | `Sri Ramajeyam` | same | public |
| `NEXT_PUBLIC_APP_URL` | `http://localhost:3000` | `https://<FRONTEND_HOST>` | public |
| `NEXT_PUBLIC_API_BASE_URL` | `http://localhost:5001/api/v1` | **`/api/v1`** | Relative → same-origin proxy mode |
| `BACKEND_PROXY_ORIGIN` | *(unset)* | `https://<BACKEND_HOST>` | Server-side only, read at build time by `next.config.ts` rewrites; must be `https` bare origin |
| `NODE_VERSION` | — | `22` (in `netlify.toml`) | |

`NEXT_PUBLIC_*` values are embedded in the browser bundle — never put secrets in them. No backend secret is needed by the frontend.
