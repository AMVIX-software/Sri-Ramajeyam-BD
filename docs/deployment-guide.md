# Deployment Guide

## Pre-Production Checklist (Required Before Real Financial Data)
- Set `NODE_ENV=production`, `SWAGGER_ENABLED=false`, and `OTP_PROVIDER=disabled` (until approved production auth is implemented).
- Use strong random 32+ char secrets for `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`.
- Connect a dedicated MongoDB Atlas production cluster (with replica set enabled for multi-document transactions and automated backups).
- Restrict `FRONTEND_URL` CORS origin strictly to the deployed frontend HTTPS URL.
- Review legal/regulatory compliance for chit/savings record-keeping before onboarding real member data.
