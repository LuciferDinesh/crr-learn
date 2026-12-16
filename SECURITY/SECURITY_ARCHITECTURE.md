# CRR Learn — Security Architecture

**Application:** CRR Learn LMS (`Next.js 15.5.31` / React `19` / TypeScript / Prisma / PostgreSQL / Vercel Blob / Upstash Redis)  
**Target Environment:** Vercel Serverless Edge + Node.js Runtime  

---

## 1. High-Level Trust Architecture

```mermaid
flowchart TD
    Browser["Learner / Faculty / Admin Browser"] -->|"HTTPS TLS 1.3 + CSP/HSTS/XFO Headers"| Edge["Vercel Edge & Next.js Middleware"]
    Edge -->|"CSRF Guard: Sec-Fetch-Site + Origin Match (api/v1/*)"| Routes["Next.js App Router API Handlers"]
    Routes -->|"getServerActor() + HMAC-SHA256 Session Verify"| RBAC["RBAC & Object Ownership Policy (src/lib/rbac.ts)"]
    RBAC -->|"Parameterized Queries (Prisma ORM)"| Postgres["Managed PostgreSQL (DATABASE_URL)"]
    RBAC -->|"Upstash Redis REST (Rate Limits & Revoked Sessions)"| Redis["Upstash Redis"]
    Routes -->|"Allowlisted *.blob.vercel-storage.com + Private Blob Token"| Blob["Vercel Private Blob Storage"]
    WebhookProvider["Video Transcode Provider"] -->|"HMAC-SHA256 Signed POST (fail closed 503 if unconfigured)"| Routes
```

---

## 2. Defense-in-Depth Security Layers

### Layer 1: Transport & Browser Boundary
- **HTTP Response Hardening (`next.config.ts`):** Every route emits `Content-Security-Policy`, `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin`, and `X-DNS-Prefetch-Control: off`.
- **CSRF Protection (`src/middleware.ts`):** All state-changing `/api/v1/*` routes reject `Sec-Fetch-Site: cross-site` or mismatched `Origin` headers with HTTP `403`, except webhook endpoints authenticated purely by cryptographic HMAC signatures.

### Layer 2: Authentication & Session Lifecycle
- **Password Storage (`src/lib/password.ts`):** Uses `crypto.scryptSync` with 16-byte random CSPRNG salts (`N=16384`, 64-byte derived key) verified with `crypto.timingSafeEqual`.
- **Complexity Enforcement (`src/lib/security.ts`, `src/lib/validation.ts`):** Admin password resets, self-service password reset confirmations, and explicit credential updates enforce `isStrongPassword` (8–128 chars, alphabetic + numeric/symbol).
- **Session Tokens (`src/lib/session.ts`):** Signed HMAC-SHA256 compact tokens (`base64url(payload).sig`) validated with `crypto.timingSafeEqual`, TTL expiry checks (`86400s`), active-account status validation (`isActive`), and revocation checks against in-memory and Upstash Redis revocation sets.
- **Session Cookie Hardening (`src/app/api/v1/auth/login/route.ts`):** Sets `HttpOnly: true`, `SameSite: "lax"`, `Path: "/"`, and `Secure: true` when `NODE_ENV === "production"`.
- **Session Cap & Forced Invalidation:** Active session arrays are FIFO-capped at 20 per user; password resets, role edits, email updates, and account deletions immediately revoke active session IDs.

### Layer 3: Authorization & Multi-Tenant Scoping (`src/lib/rbac.ts`)
- Central role matrix separates `STUDENT`, `TEACHER`, `COORDINATOR`, `COLLEGE_ADMIN`, and `SUPER_ADMIN`.
- Object-level authorization (`canViewCourseContent`, `canEditCourse`, `canReviewCourse`) verifies enrollment, instructor assignment, or department coordination before allowing media streaming, WebVTT caption delivery, learner note creation, assignment submission, or question bank access.
- `COLLEGE_ADMIN` accounts are blocked from tampering with `SUPER_ADMIN` records or using student bulk CSV imports to overwrite non-student credentials.

### Layer 4: Media, Upload, Export & Database Security
- **Native Video Engine (`src/lib/video.ts`, `src/app/api/v1/video/**`):** Issues short-lived HMAC-signed playback URLs bound to `userId`, `courseId`, `lessonId`, `assetId`, and `exp`. Streaming enforces `sanitizeAssetId` and `resolveContainedPath` for local storage, plus `isTrustedVercelBlobUrl` (`https://*.blob.vercel-storage.com`) for remote blobs.
- **File Uploads & Downloads:** Executable and active script/markup extensions (`.html`, `.svg`, `.js`, `.exe`, `.ps1`, etc.) and dangerous MIME types are rejected; resource downloads carry sanitized filenames, `X-Content-Type-Options: nosniff`, and `Content-Security-Policy: sandbox`.
- **SQL & CSV Injection Controls:** Prisma ORM uses parameterized prepared queries across PostgreSQL operations; CSV department exports sanitize formula-injection triggers (`escapeCsvCell`).

### Layer 5: Security Telemetry & Rate Limiting
- **Rate Limiting (`src/lib/rate-limit.ts`):** Uses atomic Upstash Redis `INCR`/`EXPIRE` counters when configured (sliding-window fallback locally), keyed by platform-verified client IP (`getClientIp`) and target login email (`8/min`).
- **Audit Logging (`src/lib/audit.ts`):** Captures `requestId`, `actorId`, `action`, `resource`, `resourceId`, `outcome`, and non-secret `safeMeta` on login failures, credential updates, CSV imports, uploads, and session revocations.
