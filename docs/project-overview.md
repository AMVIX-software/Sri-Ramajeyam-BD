# Project Overview

**Sri Ramajeyam** (`ஸ்ரீ ராமஜெயம் சிறுசேமிப்பு சீட்டு`) is a private, invitation-only chit and savings group management system for members in Tamil Nadu, India.

- **Currency:** INR (`₹`), stored strictly as integer **paise** (`100 paise = ₹1`).
- **Timezone:** `Asia/Kolkata` (`DD/MM/YYYY` display; UTC timestamps in DB).
- **Roles:** `ADMIN` and `MEMBER` only (no public registration).
- **Workspaces:**
  - `chit-fund-FD`: Next.js App Router frontend (`http://localhost:3000`).
  - `chit-fund-BD`: NestJS + Mongoose REST backend (`http://localhost:5001/api/v1`).
- **Current Phase:** Phase 1 — Backend Foundation (`HealthModule`, global validation, CORS, Helmet, Swagger, error filter, response interceptor, environment validation).
