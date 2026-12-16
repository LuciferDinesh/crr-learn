# CRR Learn — Blue Team Remediation Report

**Target Branch / Baseline:** `main` (remediated on top of Git tag `pre-security-audit` @ `e907d8f`)  
**Verification Date:** December 16, 2026  

---

## 1. Remediation Principles Applied

All fixes were engineered strictly to satisfy Phase 6/7 requirements without altering LMS user journeys, breaking React UI flows, or dropping existing features:
1. **Fail Closed in Production:** Never fall back to known cryptographic secrets when `NODE_ENV === "production"`.
2. **Centralized Security Primitives:** Consolidated reusable IP extraction, URL allowlisting, path containment, upload safety, filename sanitization, CSV escaping, and password strength helpers inside [`src/lib/security.ts`](../src/lib/security.ts) to prevent duplicated ad-hoc checks.
3. **Dual-Mode Consistency:** Applied RBAC, validation, and privilege guards identically across both Prisma PostgreSQL code paths and `lmsStore` JSON fallback code paths.

---

## 2. Code Changes Implemented by File

### Security Core & Middleware
- **[`src/lib/security.ts`](../src/lib/security.ts)** *(New Module)*:
  - `getClientIp(req)`: Prefers trusted platform headers (`x-vercel-forwarded-for`, `cf-connecting-ip`, `x-real-ip`) and extracts the rightmost `x-forwarded-for` entry to prevent client spoofing.
  - `isTrustedVercelBlobUrl(rawUrl)`: Enforces `https:`, rejects userinfo/non-443 ports, and restricts hosts strictly to `blob.vercel-storage.com` / `*.blob.vercel-storage.com`.
  - `sanitizeAssetId(raw)` & `resolveContainedPath(baseDir, fileName)`: Strict regex `^[a-zA-Z0-9_-]{2,80}$` + canonical `path.resolve` containment check blocking `..`, slashes, and NUL bytes.
  - `isSafeUploadFile(fileName, mimeType)` & `sanitizeDownloadFilename(...)`: Blocks `.html`, `.htm`, `.xhtml`, `.svg`, `.svgz`, `.js`, `.mjs`, `.cjs`, `.ts`, `.jsx`, `.tsx`, `.exe`, `.dll`, `.bat`, `.cmd`, `.sh`, `.ps1`, `.php`, `.jsp`, `.asp`, `.aspx`, `.msi`, `.scr` and unsafe HTML/SVG/JS/script MIME types.
  - `escapeCsvCell(value)`: Neutralizes `=`, `+`, `-`, `@`, `\t`, `\r` spreadsheet formula prefixes with a leading single quote and RFC-4180 quotes cells.
  - `isStrongPassword(password)`: Enforces 8–128 characters requiring at least one letter and one numeric or special character.
- **[`src/middleware.ts`](../src/middleware.ts)** *(New File)*:
  - Intercepts mutating requests (`POST`, `PUT`, `PATCH`, `DELETE`) on `/api/v1/:path*` (excluding HMAC-authenticated `/api/v1/video/webhooks/*`).
  - Blocks `Sec-Fetch-Site: cross-site` (`403`) and verifies matching `Origin` host against `x-forwarded-host` / `host` (`403` on mismatch, `400` on malformed URL).
- **[`next.config.ts`](../next.config.ts)**:
  - Added global HTTP security headers across all routes (`/:path*`): `Content-Security-Policy`, `Strict-Transport-Security` (`max-age=63072000; includeSubDomains; preload`), `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin`, `X-DNS-Prefetch-Control: off`, alongside existing `X-Frame-Options: DENY` and `X-Content-Type-Options: nosniff`.

### Cryptography, Auth, Sessions & Governance
- **[`src/lib/session.ts`](../src/lib/session.ts)** & **[`src/lib/video.ts`](../src/lib/video.ts)**:
  - Removed hardcoded production secret strings; uses configured secrets, HMAC-SHA256 derived keys from `BLOB_READ_WRITE_TOKEN` (when only Blob token is provisioned), or ephemeral CSPRNG per runtime instance.
- **[`src/lib/lms-service.ts`](../src/lib/lms-service.ts)** & **[`src/lib/auth.ts`](../src/lib/auth.ts)**:
  - Added `isActive?: boolean` support to `ManagedUserRecord` and enforced `isActive === false` denial in `buildActorForUser()` across database and fallback lookups.
- **[`src/app/api/v1/auth/login/route.ts`](../src/app/api/v1/auth/login/route.ts)**:
  - Replaced naive `x-forwarded-for` parsing with `getClientIp(req)`.
  - Added dual IP throttling and per-email throttling (`8 attempts / 60s`).
  - Blocked login (`403`) if `isActive === false`.
  - Enforced bounded session tracking (FIFO cap of 20 active session IDs per user) and set `secure: process.env.NODE_ENV === "production"` on the `crr_session` cookie.
- **[`src/app/api/v1/auth/reset-password/route.ts`](../src/app/api/v1/auth/reset-password/route.ts)**:
  - Added IP & per-email rate limits (`checkRateLimitAsync`) on `REQUEST` and IP limits on `CONFIRM`.
  - Replaced predictable random formatting with 32-byte CSPRNG tokens stored hashed (`SHA-256`) in memory and Prisma.
  - Enforced `isStrongPassword` and revoked prior sessions on password change.
  - Restricted `demoResetToken` exposure strictly to `NODE_ENV === "test"`.
- **[`src/lib/validation.ts`](../src/lib/validation.ts)**:
  - Enforced `isStrongPassword` validation on `adminUserUpdateSchema.newPassword`.
- **[`src/app/api/v1/admin/users/route.ts`](../src/app/api/v1/admin/users/route.ts)**:
  - Enforced `isStrongPassword` when creating users with explicit passwords.
  - Prevented `COLLEGE_ADMIN` from modifying or deleting `SUPER_ADMIN` accounts (`403`).
  - Automatically called `revokeSessionAsync()` on all active sessions whenever a user's `role`, `email`, or password changes, or upon deletion.
- **[`src/app/api/v1/admin/users/import-csv/route.ts`](../src/app/api/v1/admin/users/import-csv/route.ts)**:
  - Blocked CSV rows from overwriting non-`STUDENT` accounts in both `lmsStore` and Prisma.

### Media, Uploads, Courses & Reports
- **[`src/app/api/v1/video/webhooks/[provider]/route.ts`](../src/app/api/v1/video/webhooks/[provider]/route.ts)**: Fails closed (`503`) in production if `VIDEO_WEBHOOK_SECRET` is unset.
- **[`src/app/api/v1/video/blob-upload/route.ts`](../src/app/api/v1/video/blob-upload/route.ts)**: Enforces `isTrustedVercelBlobUrl(body.blobUrl)` and `sanitizeAssetId` on `PUT`.
- **[`src/app/api/v1/video/media/[assetId]/route.ts`](../src/app/api/v1/video/media/[assetId]/route.ts)**: Enforces `sanitizeAssetId`, `resolveContainedPath`, `isSafeUploadFile`, `isTrustedVercelBlobUrl`, and `canViewCourseContent`/`lesson.isPreview` BOLA validation on cookie fallback requests and `?track=vtt` caption fetches.
- **[`src/app/api/v1/lessons/[id]/resources/route.ts`](../src/app/api/v1/lessons/[id]/resources/route.ts)**: Rejects dangerous extensions/MIME types across both multipart and JSON upload modes, sanitizes filenames, verifies `isTrustedVercelBlobUrl`, and adds `"X-Content-Type-Options": "nosniff"` + `"Content-Security-Policy": "sandbox"` headers on downloads.
- **[`src/app/api/v1/lessons/[id]/notes/route.ts`](../src/app/api/v1/lessons/[id]/notes/route.ts)**: Enforces `canViewCourseContent` on `POST`.
- **[`src/app/api/v1/teacher/questions/route.ts`](../src/app/api/v1/teacher/questions/route.ts)**, **[`src/app/api/v1/teacher/quizzes/route.ts`](../src/app/api/v1/teacher/quizzes/route.ts)**, **[`src/app/api/v1/teacher/assignments/route.ts`](../src/app/api/v1/teacher/assignments/route.ts)**: Scoped `GET` queries via `canEditCourse(actor, ...)` in both Prisma and fallback modes so teachers cannot read other instructors' courses or quiz answer keys.
- **[`src/app/api/v1/assignments/[id]/submissions/route.ts`](../src/app/api/v1/assignments/[id]/submissions/route.ts)**: Verified `assignmentId` exists and belongs to `course.id` (`404` otherwise) in both DB and fallback modes, blocked unsafe file extensions (`isSafeUploadFile`), and sanitized filenames.
- **[`src/app/api/v1/reports/route.ts`](../src/app/api/v1/reports/route.ts)**: Applied `escapeCsvCell` to every cell and `X-Content-Type-Options: nosniff` on CSV exports.

---

## 3. Regression & Security Verification Matrix

| Check | Command | Latest Outcome | Scope Verified |
|---|---|---|---|
| **Linting** | `npm run lint` (`eslint .`) | **PASS (0 errors)** | Entire TypeScript/TSX codebase & new test files |
| **Type Safety** | `npm run typecheck` (`tsc --noEmit`) | **PASS (0 errors)** | All modules, Next route handlers, middleware, and tests |
| **Unit & Integration Tests** | `npm run test` (`vitest run` v5.1.2) | **PASS (13/13 files, 50/50 tests, 6.16s)** | Functional LMS suites (12 files, 43 tests) + Security suite (`tests/security-hardening.test.ts`, 7 tests) |
| **Production Build** | `npm run build` (`next build`) | **PASS (33 pages + 40 API routes + middleware)** | Full Next.js 15.5.31 production compilation |
| **Controlled Local Pentest** | `pentest-probe.mjs` on `next start -p 3099` | **PASS (All 13 probes remediated/verified)** | Headers, Secure cookie, XFF brute-force, SSRF, BOLA, Fake Assignment, Webhook, CSRF, Traversal, CSV Overwrite, Reset token leak |
