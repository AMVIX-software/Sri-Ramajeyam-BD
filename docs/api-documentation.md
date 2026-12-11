# API Documentation & Swagger Guide

## 1. Response Envelopes

**Success:**
```json
{
  "success": true,
  "message": "Service is healthy",
  "data": {}
}
```

**Paginated Success:**
```json
{
  "success": true,
  "message": "Data retrieved successfully",
  "data": [],
  "meta": { "page": 1, "limit": 10, "total": 0, "totalPages": 0 }
}
```

**Error:**
```json
{
  "success": false,
  "statusCode": 400,
  "message": "Validation failed",
  "errors": ["field error details"],
  "timestamp": "2026-12-09T05:25:00.000Z",
  "path": "/api/v1/groups"
}
```

## 2. Phase 1 Available Endpoints
- `GET /api/v1/health` (Public) — Returns service health, uptime, `Asia/Kolkata` timezone, `INR` currency, and Mongoose connection state.

## 3. How to Test in Swagger
1. Start the backend (`npm run start:dev`).
2. Open `http://localhost:5001/docs` in your browser.
3. Expand the **Health** tag → click `GET /api/v1/health` → **Try it out** → **Execute**.
4. In Phase 2+, click the **Authorize** button at the top right and paste your Bearer JWT access token to test protected endpoints.
