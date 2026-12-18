# Member Search & Cursor Pagination Strategy

## Purpose
Prevent loading entire `members` collections into the browser and avoid unbounded regex collection scans (`COLLSCAN`) during bulk member enrollment.

## Endpoint
- `GET /api/v1/members/search` (Admin-only)
- Query parameters (`MemberSearchQueryDto`):
  - `q` / `search` (max 64 chars): prefix match across member name tokens, `memberCode`, and normalized/local `phoneNumber`.
  - `cursor` (optional, max 512 chars): base64url-encoded keyset `{ n: name, id: _id }`.
  - `limit` (default `20`, min `1`, max `50`).
  - `status` (default `ACTIVE`).
  - `groupId` (optional): includes `existingGroupEnrollmentCount` per member in the current page using a single `$match` + `$group` aggregation over `enrollments` restricted to the page's `<= 50` member IDs (no N+1 queries).

## MongoDB Index & Search Strategy (`MemberSchema`)
- Derived lowercase metadata populated automatically in `MemberSchema.pre('save')` and `MembersService.create`/`update`:
  - `nameLower`: trimmed lowercase name.
  - `searchPrefixes`: deduplicated array of lowercase name words, full lowercase name, lowercase `memberCode` (plus numeric suffix), normalized phone (`+91...`), and 10-digit phone.
- Indexes on `members`:
  - `{ status: 1, searchPrefixes: 1 }`
  - `{ searchPrefixes: 1 }`
  - `{ status: 1, name: 1, _id: 1 }`
  - `{ name: 1, _id: 1 }`
  - Unique `{ memberCode: 1 }`, `{ phoneNumber: 1 }`, partial `{ userId: 1 }`
- Anchored prefix regex (`^<escapedLowerTerm>`) against `searchPrefixes` executes a bounded B-tree index range scan (`IXSCAN`), with a scoped fallback clause `{ searchPrefixes: { $exists: false }, $or: [...] }` only for legacy unmigrated records.
- Projection returns only `{ _id, memberCode, name, phoneNumber, status }` with `.lean()`.

## Keyset Pagination & Frontend Integration
- Stable sort: `{ name: 1, _id: 1 }`.
- Fetches `limit + 1` records to compute `hasMore` and `nextCursor` without an extra `countDocuments()` query.
- Frontend uses TanStack Query `useInfiniteQuery` with `AbortSignal` cancellation, 300ms search debounce, 30s cache staleTime, page deduplication by member `id`, and preserved selection state across queries.
