# Sri Ramajeyam Backend (`chit-fund-BD`)

Beginner-friendly, production-structured **NestJS + MongoDB (Mongoose)** REST API for the **Sri Ramajeyam Chit & Savings Management System** (`ஸ்ரீ ராமஜெயம் சிறுசேமிப்பு சீட்டு`).

- **Default Port:** `5001` (avoids macOS AirPlay Receiver conflict on port `5000`)
- **API Base URL:** `http://localhost:5001/api/v1`
- **Swagger Docs:** `http://localhost:5001/docs`
- **Health Check:** `GET http://localhost:5001/api/v1/health`
- **Frontend Sibling App:** `../chit-fund-FD` (running on `http://localhost:3000`)

---

## Quick Start

```bash
cp .env.example .env
# Update MONGODB_URI, JWT_ACCESS_SECRET, and JWT_REFRESH_SECRET in .env
npm install
npm run start:dev
```

## Available Scripts

- `npm run start:dev` — Start NestJS with hot reload on port `5001`
- `npm run seed:admin` — Create the initial development `ADMIN` account (reads `ADMIN_SEED_*` from `.env`, refuses `production`)
- `npm run build` — Compile TypeScript to `dist/`
- `npm run lint` — Run ESLint + Prettier checks
- `npm run typecheck` — Strict TypeScript check (`tsc --noEmit`)
- `npm test` — Run Jest unit tests
- `npm run test:e2e` — Run Supertest end-to-end tests (isolated `MongoMemoryServer`)

## Documentation (`docs/`)

1. [docs/project-overview.md](./docs/project-overview.md)
2. [docs/backend-architecture.md](./docs/backend-architecture.md) — NestJS concepts explained for React/Next.js developers
3. [docs/frontend-backend-mapping.md](./docs/frontend-backend-mapping.md) — Frontend routes, forms, and API mapping
4. [docs/database-design.md](./docs/database-design.md) — MongoDB collections, relationships & indexes
5. [docs/api-documentation.md](./docs/api-documentation.md) — REST contract & Swagger guide
6. [docs/authentication-flow.md](./docs/authentication-flow.md) — JWT, refresh rotation, guards & dev mock OTP
7. [docs/authentication-api.md](./docs/authentication-api.md) — Phase 2 auth endpoints & rate limits
8. [docs/user-management.md](./docs/user-management.md) — Users module & admin seed guide
9. [docs/swagger-testing-guide.md](./docs/swagger-testing-guide.md) — Step-by-step Swagger & MongoDB Atlas testing
10. [docs/business-rules.md](./docs/business-rules.md) — Fixed Chit & Amavasai rules (integer paise)
11. [docs/development-setup.md](./docs/development-setup.md) — Local setup, MongoDB Atlas, and debugging common errors
12. [docs/testing-guide.md](./docs/testing-guide.md) — Unit & Supertest E2E testing
13. [docs/deployment-guide.md](./docs/deployment-guide.md) — Production checklist & backups
14. [docs/development-progress.md](./docs/development-progress.md) — Phase-by-phase tracker
