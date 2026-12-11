# Phase 10C — Implementation Report

Date: 2026-12-11 · Scope: remaining development, then staging deployment preparation. No deployment, no commits, no E2E, no browser testing, no database access.

## 1. Notifications (in-app only) — IMPLEMENTED

- **Collection** `notifications`: recipientUserId, memberId, groupId, type, category, title, message (English fallback), translationKey/translationParams (EN/TA rendering on the frontend), referenceType/referenceId, actionUrl (relative routes only), isRead/readAt, dedupeKey. Indexes: `dedupeKey` unique, `{recipientUserId, createdAt}`, `{recipientUserId, isRead, createdAt}`.
- **Created only after commit.** `runInTransaction` gained an `afterCommit(session, cb)` registry, which is reset on every retry attempt. `AuditService.record` publishes a domain event through it, so every audited financial action produces at most one event, and only once its transaction has committed. Listeners run detached, and their errors are logged and swallowed. A notification failure therefore cannot fail, roll back or duplicate a financial posting. Inserts are upserts on `dedupeKey`, so retries never duplicate notifications.
- **Events mapped** (`notification-events.service.ts`): enrollment created, group activated (all enrolled members), Fund Chit term activated, payment recorded/reversed, payout request submitted (admins), approved/rejected/disbursed, fund request submitted (admins), member acceptance required, fund agreement approved/rejected, fund distribution recorded, fund interest due, penalty assessed/waived, maturity settlement approved, maturity payment recorded, announcement published.
- **API:** `GET /notifications/me` (paginated, `unreadOnly`), `GET /notifications/me/unread-count`, `PATCH /notifications/me/read-all`, `PATCH /notifications/:id/read`. All queries are filtered by the caller's user id; another user's id returns 404. `POST /notifications/reminders/generate` (admin only) creates in-app payment reminders on demand: one per member per IST day, honouring member opt-out.
- **Frontend:** bell with unread badge in both shells (60 s polling, no WebSockets), dropdown, full list pages with All/Unread filter, pagination, mark read/all, navigation, loading/error/empty states, EN/TA.
- **Not implemented (needs an approved scheduler):** automatic daily reminders, and "outstanding payment" nudges beyond the manual reminder button.

## 2. Settings — IMPLEMENTED within confirmed scope

- `organization_settings` (single `DEFAULT` doc): names EN/TA, contact, email, address, default language, receipt header/footer. These override the env fallbacks, and receipts use them. Timezone (Asia/Kolkata) and currency (INR) are fixed and read-only. Updates are admin only, transactional and audited (`ORGANIZATION_SETTINGS_UPDATED`).
- `user_preferences`: language, notifyAnnouncements, notifyPaymentReminders.
- Profile: view; email editable by all, mirrored to the Member record; name editable by admin only; audited (`USER_PROFILE_UPDATED`). Password change and logout use the existing flows.
- **No global financial settings were added.** Contribution, increment, savings, interest, penalty and schedule values stay in group/term workflows. Environment variables are never exposed. Logo upload is not supported; `BUSINESS_LOGO_PATH` still applies.

## 3. Announcements — IMPLEMENTED

- Module `announcements`, collection `announcements` (code `ANN-xxxx` via counter). Audience is `ALL_MEMBERS` or `SELECTED_GROUPS`, covering Regular and Fund Chit groups with ids validated. Status moves DRAFT → PUBLISHED → ARCHIVED. Only drafts are editable, there is no delete endpoint, and every step is audited.
- Endpoints: `POST /announcements`, `GET /announcements` (admin), `GET /announcements/me`, `GET /announcements/target-groups` (admin), `GET /announcements/:id` (a member outside the audience gets 404), `PATCH /:id`, `POST /:id/publish`, `POST /:id/archive`.
- XSS: the content is plain text with length limits, and React escapes it on render. No HTML rendering is used.
- Publishing notifies the targeted members in-app. Nothing is sent by WhatsApp, SMS or email.

## 4. Member dashboard optimization

`member-dashboard.service.ts`:
- **Summary:** payments and payouts are now totalled by `$group` aggregation, not loaded as documents. Pending payout requests use `countDocuments`. Advance allocations are aggregated for the member's enrollments only; previously the **entire** allocations collection was loaded.
- **Enrollments:** groups, Fund Chit groups, terms and cycles are fetched only for the member's own ids (`$in`), with `lean` and projections. Previously all groups, terms and cycles were loaded and filtered in memory. Maps replace nested filters.
- Response contracts, rounding and ownership checks are unchanged, and existing indexes are used. **No new indexes on existing collections.** No performance figures are claimed because nothing was benchmarked. Verify equality of figures manually (inventory #66).

## 5. Dependency security (npm audit, 2026-12-11) — NOT resolved by upgrade

| Package | Severity | Exposure | Fix available | Decision |
|---|---|---|---|---|
| mongodb (via mongoose 8.24 → driver 6.20) | critical/high | runtime | mongoose 9 (major) | **Release blocker** (F-02); needs regression plan |
| tar (via bcrypt 5 → node-pre-gyp) | critical | install-time only | bcrypt 6 (major) | Deferred; low runtime exposure |
| exceljs (unzipper, archiver/uuid) | high | export path (write only; no untrusted XLSX read) | none compatible | Deferred; monitor |
| next 15.5 bundled postcss | high | build-time | Next 16 (major) | Deferred |
| zod 3.25 | high | client-side validation | zod 4 (major) | Deferred |
| jest/glob/@nestjs/cli | moderate | dev only | majors | Deferred |

`npm audit fix --force` was not run, and no package versions changed.

## 6. Localization — page bodies completed

There are 1,654 keys each in en/ta with full parity, and every static `t("…")` key resolves. All admin, member, auth, public, shared and Fund Chit screens now go through `t()`.

**Intentionally English:** backend enum values (shown translated where a `status.*`/`methods.*` key exists), names, notes, codes, API error messages, and backend-generated report column headers and warnings. Zod validation messages from `src/lib/validators/schemas.ts` are also English, except on the change-password pages, which map known messages. Notes sent to the API stay English.

**Tamil terms for owner review** (consolidated):
- Ledger "கணக்கேடு" / "பேரேடு"; posting "பதிவேற்றுக"; obligation "கடமை" vs "கடப்பாடு" vs "செலுத்த வேண்டியவை" (**inconsistent: pick one**); catch-up "ஈடுசெய் கடமைகள்".
- Voucher "வவுச்சர்" (alt. "பற்றுச்சீட்டு"); drawdown "பெறுதொகை"; offsets "ஈடுசெய்தல்"; advance "முன்பணம்"; Idempotency Key (transliterated, **two spellings: unify**).
- Accrual "சேர்ந்த வருவாய்" / "சேர்மானம்" (accountant to confirm); settlement "தீர்வு"; benefit "பலன்"; nominee "வாரிசுதாரர்" vs "நியமனதாரர்"; role "பணிகள்" vs "பங்கு" (**unify**).
- Interest footer "முழு ரூபாய்க்கு மேல்நோக்கிப் பூர்த்தி" (check against `interest-rounding-policy.md`); report names "இலாப நட்டம் (நிர்வாகம்)", "நிதி நிலை (தற்காலிகம்)", "சோதனை இருப்பு", "பணப் புத்தகம்".
- "Net Profit / Loss" label on the accrual P&L card: already existing, translated only. Confirm it never denotes collections − payouts.
- Payout voucher title changed to "சீட்டுத் தொகை ரசீது".

## 7. Staging preparation (Stage 2)

See `hosting-provider-comparison.md`, `deployment-guide.md`, `deployment-environment-variables.md`, `database-backup-recovery.md` §6, and `final-release-readiness.md`. Code and config changes:
- FD `next.config.ts`: optional same-origin proxy (`BACKEND_PROXY_ORIGIN`, https enforced in production) with relative `NEXT_PUBLIC_API_BASE_URL=/api/v1`. The CSP is adjusted. Direct mode is unchanged for development.
- FD `netlify.toml` and `.node-version`; BD `render.yaml` (free, Singapore, `autoDeploy: false`, `OTP_PROVIDER=disabled`, Swagger off) and `.node-version`.
- No production guard was weakened. Mock OTP, real money, Swagger and the Fund Chit synthetic flags are still rejected or forced off in production.

## 8. New collections (created empty by Mongoose on first start)

`notifications`, `announcements`, `organization_settings`, `user_preferences`. The counter key `ANNOUNCEMENT` was added. Existing indexes are unchanged, and no `syncIndexes` or migration is required.
