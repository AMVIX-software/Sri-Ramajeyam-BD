# Dashboard Socket.IO Real-Time Events & Hosting Transport Strategy

## Backend Socket.IO Architecture (`chit-fund-BD`)
- **Gateway**: `RealtimeGateway` (`namespace: /realtime`, `path: /socket.io`), configured via `AuthenticatedSocketIoAdapter` using strict `FRONTEND_URL` origin allowlist (`parseAllowedOrigins`, no wildcards).
- **No Redis**: Runs single-instance in-memory with MongoDB-backed session verification and `DASHBOARD_SNAPSHOT` version counter.
- **Authentication & Room Security**:
  - Rejects any connection containing tokens in URL query parameters (`token`, `accessToken`, `refreshToken`, `jwt`, `authorization`).
  - Reads short-lived Bearer JWT `accessToken` strictly from `handshake.auth.token` (or `Authorization` header).
  - Verifies signature, `type === 'access'`, active user status, active MongoDB `Session` (`isSessionActive`), and active `Member` profile (for `MEMBER` role).
  - Assigns server-validated rooms only: `user:<userId>`, `admin:dashboard` (Admin only), `member:<memberId>` + `members:announcements` (Member only).
  - `group:subscribe` verifies membership (`OCCUPIED_ENROLLMENT_STATUSES`) before joining `group:<groupId>`.
  - Supports in-band `auth:refresh` on token rotation, enforces JWT expiry timer, and immediately disconnects sockets when `SessionService.revokeSession` or `revokeAllUserSessions` fires (logout, password change, replay detection, or deactivation).

## Post-Commit Domain Events (`RealtimeEventsService`)
- Subscribes to `subscribeDomainEvents` (`afterCommit` only — never emitted before commit or on rolled-back transactions).
- Emits compact invalidation payloads (`{ eventId, type, groupId, affectedMemberIds, snapshotVersion, occurredAt }`) without leaking sensitive financial balances:
  - `member.created`, `member.updated`
  - `enrollment.created`, `enrollment.bulk_created`
  - `group.activated`, `obligation.generated`
  - `collection.posted`, `collection.reversed`
  - `payout.requested`, `payout.approved`, `payout.rejected`, `payout.cancelled`, `payout.reserved`, `payout.reservation_released`, `payout.disbursed`
  - `borrowing.received`, `borrowing.interest_paid`, `borrowing.principal_repaid`
  - `fund_chit.distribution_posted`, `fund_chit.interest_paid`, `fund_chit.principal_repaid`, `fund_chit.expense_posted`
  - `maturity.settled`, `maturity.reviewed`, `announcement.published`
- Targets `admin:dashboard` and only `member:<affectedMemberId>` rooms (never broadcasts one member's financial activity to other members).

## Netlify & Render Hosting Transport Analysis
- **Local Development**: Frontend (`http://localhost:3000`) connects directly to Backend (`http://localhost:5001/realtime`) using `NEXT_PUBLIC_API_BASE_URL` origin (`websocket` + `polling`).
- **Hosted Staging (Netlify OpenNext + Render Free Tier)**:
  - Netlify's `/api/v1/*` rewrite (`next.config.ts`) proxies HTTP/REST requests to `BACKEND_PROXY_ORIGIN` so the `HttpOnly SameSite=Lax` refresh cookie remains first-party.
  - Next.js / Netlify OpenNext rewrites **do not** support WebSocket upgrades (`wss://`), and serverless functions cannot preserve Socket.IO sticky HTTP polling sessions.
  - **Safe Default for Public Staging**: When `NEXT_PUBLIC_API_BASE_URL=/api/v1` and `NEXT_PUBLIC_SOCKET_ENABLED` is unset or `false`, the frontend keeps Socket.IO **disabled** (`polling-fallback`) and uses a conservative, visibility-aware 60s polling interval (`refetchIntervalInBackground: false`) without weakening cookie or CSRF protections.
  - **Optional Direct WSS on Render**: Render natively supports WebSockets on `https://` services. Setting `NEXT_PUBLIC_SOCKET_ENABLED=true` and `NEXT_PUBLIC_SOCKET_URL=https://<BACKEND_HOST>` enables direct `wss://` (`transports: ['websocket']`, `withCredentials: false`, CSP `connect-src` updated at build time in `next.config.ts`, authenticated strictly via in-memory access token in `handshake.auth.token`).

## Frontend Lifecycle, Coalescing & Recovery (`RealtimeProvider`)
- Single shared connection per authenticated tab.
- Deduplicates `eventId`s (bounded 200-entry ring buffer) and discards out-of-order stale `snapshotVersion`s.
- Coalesces rapid bursts (`350ms` window) into targeted TanStack Query invalidations.
- Reconnects with exponential backoff (`2s` to `30s`) and reconciles via REST once on reconnect or tab `visibilitychange` when stale.
