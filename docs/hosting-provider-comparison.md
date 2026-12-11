# Hosting Provider Comparison (Phase 10C, checked 2026-12-11)

Scope: **zero-cost staging / synthetic-data demonstration only.** No provider below is suitable for real-money production without a paid plan, legal review and the release gates in `final-release-readiness.md`. Free tiers change without notice; none is "permanently free". Re-check the linked pages before creating any account.

## Frontend (Next.js 15 App Router)

| | **Netlify Free** (recommended) | Vercel Hobby |
|---|---|---|
| Next.js App Router | Supported (auto-detected adapter) | Native |
| Commercial use | Allowed on Free per Netlify's web-apps page (no hosting resale) | **Hobby is restricted to personal / non-commercial use** (Vercel Terms); a business's chit-fund system is commercial even in staging → not recommended |
| Limits | 300 credits / month, **hard cap, no auto-recharge** — site pauses when exhausted (≈15 credits per production deploy; functions billed per GB-hour) | Fair-use ranges (≈100 GB transfer, 1M invocations, 4 active-CPU h); Hobby team can be paused for 30 days if exceeded |
| Surprise billing | None on Free (hard cap) | None on Hobby (pause instead) |
| HTTPS / URL | `*.netlify.app` with TLS | `*.vercel.app` with TLS |
| External rewrites (same-origin API proxy) | Supported | Supported |

Implication: budget deploys (each production deploy costs credits) — use `autoDeploy`-free manual deploys during manual testing.

## Backend (NestJS 11, Node 22, long-running Express server)

| | **Render Free Web Service** (recommended) | Koyeb Free Instance |
|---|---|---|
| Runtime | Native Node; Docker also allowed | Docker / buildpacks |
| Resources | 512 MB RAM, shared CPU | 512 MB RAM, **0.1 vCPU**, 1 instance per org, Frankfurt or Washington only |
| Sleep / cold start | Spins down after **15 min** idle; ≈1 min to wake | Scales to zero after 1 h idle |
| Monthly allowance | 750 instance-hours per workspace; suspended until next month if exceeded | One free instance |
| Filesystem | Ephemeral (lost on spin-down / deploy) | Ephemeral; no volumes on free |
| Outbound IPs | Shared, not dedicated on free → Atlas allow-list cannot be a single IP | Same issue |
| Region | Singapore available (closest to Tamil Nadu) | Not in Asia |
| Health checks | `healthCheckPath` supported | Supported |

Koyeb's 0.1 vCPU is too small for Nest start-up plus Chromium PDF rendering; Render is recommended.

## Database — MongoDB Atlas M0 (Free)

- 512 MB storage incl. indexes, 500 connections, 10 GB in / 10 GB out per rolling 7 days, one free cluster per project, idle clusters may be paused.
- M0 is a 3-node replica set, which is what multi-document transactions require; **transaction behaviour on the staging cluster must still be confirmed in the first manual test** (any payment posting).
- **Backups:** free-cluster snapshots are documented as *private preview* (daily, last 4 retained, no on-demand) — **do not assume they exist**; use the logical backup procedure in `database-backup-recovery.md`.
- No private endpoints / peering on M0 → network access is by IP allow-list only (see "Network access" below).

## Recommendation

| Layer | Choice | Status |
|---|---|---|
| Frontend | Netlify Free, same-origin `/api/v1` proxy (`BACKEND_PROXY_ORIGIN`) | Config prepared (`chit-fund-FD/netlify.toml`, `next.config.ts`) |
| Backend | Render Free web service, Singapore, `autoDeploy: false` | Config prepared (`chit-fund-BD/render.yaml`) |
| Database | Dedicated Atlas M0 project + cluster for staging, dedicated DB user | Owner action |

### Known free-tier limitations to accept (or upgrade later, with owner approval)
1. **Cold start ≈1 min** after 15 min idle. The first proxied request may time out at the frontend proxy; open `https://<BACKEND_HOST>/api/v1/health/ready` first and wait for 200.
2. **PDF export / receipt PDF** needs Chromium (`puppeteer-core`). Render's native Node runtime has no Chrome → PDF endpoints fail on staging; HTML receipt preview, print-to-PDF from the browser, Excel and CSV still work. Running Chromium would need a Docker image and likely > 512 MB RAM → treat as a paid-tier item.
3. **Network access:** without fixed egress IPs, Atlas would need a broad allow-list (`0.0.0.0/0`). That exposes the cluster endpoint to the internet, protected only by TLS + a strong, least-privilege user. Acceptable **only** for a synthetic-data staging cluster; never for production. Do not change Atlas network settings without explicit owner approval.
4. **Rate limiting by IP** sits behind two proxies (Netlify → Render). `TRUST_PROXY=1` trusts only Render's hop; login rate-limit buckets may group users by Netlify egress IP. Verify manually (manual inventory #66).

Sources: [Vercel Terms](https://vercel.com/legal/terms) · [Vercel fair use](https://vercel.com/docs/limits/fair-use-guidelines) · [Netlify credit-based plans](https://docs.netlify.com/manage/accounts-and-billing/billing/billing-for-credit-based-plans/credit-based-pricing-plans/) · [Netlify web apps (commercial use)](https://www.netlify.com/solutions/web-applications/) · [Render FAQ / free instances](https://render.com/docs/faq) · [Render cold starts](https://render.com/articles/do-render-apps-sleep-or-have-cold-starts) · [Koyeb instances](https://www.koyeb.com/docs/reference/instances) · [Atlas free cluster limits](https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/) · [Atlas free cluster backups](https://www.mongodb.com/docs/atlas/backup/cloud-backup/free-cluster-backup/)
