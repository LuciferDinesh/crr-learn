# CRR Learn — Security Audit Report

**Institution:** Sir C. R. Reddy College of Engineering (Autonomous), Eluru  
**Application:** `crr-learn` (`v0.1.0`) — Institution-Wide LMS Portal  
**Audit Date:** December 16, 2026  
**Git Checkpoint (Pre-Audit):** `pre-security-audit` (`e907d8f`)  
**Standards Applied:** OWASP Top 10:2025, OWASP ASVS 5.0.0, OWASP API Security Top 10:2023, MITRE/CISA CWE Top 25 (2025), NIST CSF 2.0, OWASP WSTG  

---

## 1. Executive Summary

A full-scope black-box and white-box security assessment, controlled local penetration test, dependency supply-chain audit, and Blue Team code-level remediation were performed against **CRR Learn** (`Next.js 15.5`, TypeScript, Prisma/PostgreSQL, Upstash Redis REST, Vercel Blob storage, and fallback JSON state persistence).

### Initial Security Posture
Prior to remediation, CRR Learn already featured strong foundational authentication primitives (`crypto.scryptSync` per-user salted password hashing, timing-safe HMAC-SHA256 session cookies with `HttpOnly` and `SameSite=lax`, parameterized Prisma ORM queries, and server-side RBAC helpers). However, adversarial inspection and controlled penetration testing uncovered **18 confirmed security vulnerabilities** across authentication hardening, authorization scoping, SSRF, stored XSS/unsafe uploads, CSRF defense, secret fail-closed defaults, CSV safety, and dependency supply chain:

| Severity | Baseline Count | Fixed / Remediated | Accepted / Partial / Deferred | Remaining Unresolved |
|---|---:|---:|---:|---:|
| **Critical** | 2 *(dev/runtime chain)* + 1 *(secret fallback)* | 3 | 0 | 0 |
| **High** | 9 *(code)* + 9 *(npm transitive/build)* | 9 *(code)* | 9 *(deps with breaking major jumps — mitigated)* | 0 *(unmitigated code)* |
| **Medium** | 6 | 5 | 1 *(CSP `unsafe-inline`/`unsafe-eval`)* | 0 |
| **Low** | 2 | 2 | 0 | 0 |
| **Informational** | 2 | 1 | 1 *(local tool availability / remote Vercel scope)* | 0 |

*(Note: Dependency advisories from `npm audit` are tracked granularly in [`DEPENDENCY_AUDIT.md`](./DEPENDENCY_AUDIT.md); application code/configuration findings are tracked as `VULN-01` through `VULN-18` in [`VULNERABILITY_REGISTER.md`](./VULNERABILITY_REGISTER.md).)*

### Final Verification Summary
- **Static Analysis & Types:** `npm run lint` (`eslint .`) passed with 0 errors; `npm run typecheck` (`tsc --noEmit`) passed with 0 errors.
- **Automated Test Suite:** `npm run test` (`vitest run` on `vitest@5.1.2`) passed **13 test files / 50 tests** (including **7 new security regression tests** in `tests/security-hardening.test.ts`).
- **Production Build:** `npm run build` (`next build` on `next@15.5.31`) compiled all static/dynamic pages and middleware (`34.2 kB`) cleanly.
- **Controlled Local Penetration Test Re-Run:** Re-executed against local `next start -p 3099`; verified remediation of missing security headers, missing `Secure` cookie flag, `X-Forwarded-For` brute-force bypass, Vercel Blob SSRF (`400`), webhook default secret acceptance (`503`), fake assignment submission (`404`), path traversal (`400`), cross-site CSRF (`403`), cross-department question/answer-key exposure (`0` items leaked), password-reset token disclosure (`false`), and admin CSV privilege overwrite (`400`).

---

## 2. Phase 1 Application Architecture & Reconnaissance Inventory

### 2.1 Technology Stack
- **Frontend & SSR:** Next.js 15 App Router (`next@15.5.31`), React `19.0.0`, Tailwind CSS v4, Lucide Icons.
- **Backend APIs:** 40 Route Handlers under `src/app/api/v1/**` plus Next.js Edge/Server Middleware (`src/middleware.ts`).
- **Validation:** `zod` (`3.25.76`) schemas in `src/lib/validation.ts` and route-local schemas.
- **Database Layer:** Prisma ORM (`6.19.3`) targeting PostgreSQL (`prisma/schema.prisma`), automatically falling back to signed/JSON persistence via `@vercel/blob` / local `lmsStore` when `DATABASE_URL` is absent.
- **Session & Caching:** Custom HMAC-SHA256 signed cookies (`crr_session`, `HttpOnly`, `SameSite=lax`, `Secure` in production) stored/revoked in-memory and optionally replicated via Upstash Redis REST (`src/lib/redis.ts`).
- **Media Storage:** Native CRR Video Engine (`src/app/api/v1/video/**`) backed by Vercel Private Blob (`@vercel/blob@2.9.0`), HMAC-signed playback URLs (`src/lib/video.ts`), HTTP `206` range streaming, and inline WebVTT captions.

### 2.2 Role Model (`src/lib/rbac.ts`)
1. `STUDENT` — Enrolled cohort learner (`/student`).
2. `TEACHER` — Course instructor / author (`/teacher`).
3. `COORDINATOR` — Department coordinator (`/coordinator`, scoped to assigned department codes).
4. `COLLEGE_ADMIN` — Institutional administrator (`/admin`).
5. `SUPER_ADMIN` — Platform super administrator (`/admin`, elevated governance over admins).

### 2.3 API Surface Map (Observed `next build` Output)
- **Authentication & Sessions (4):** `/api/v1/auth/login`, `/api/v1/auth/logout`, `/api/v1/auth/reset-password`, `/api/v1/auth/revoke-sessions`
- **Admin Governance (8):** `/api/v1/admin/courses`, `/api/v1/admin/courses/review`, `/api/v1/admin/departments`, `/api/v1/admin/enrollments`, `/api/v1/admin/sections`, `/api/v1/admin/settings`, `/api/v1/admin/users`, `/api/v1/admin/users/import-csv`
- **Instructor & Coordinator APIs (5):** `/api/v1/teacher/analytics`, `/api/v1/teacher/assignments`, `/api/v1/teacher/courses`, `/api/v1/teacher/questions`, `/api/v1/teacher/quizzes`
- **Learner, Course & Assessment APIs (15):** `/api/v1/assignments`, `/api/v1/assignments/[id]/submissions`, `/api/v1/catalog/courses`, `/api/v1/certificates` (`410 Gone`), `/api/v1/courses/[id]/announcements`, `/api/v1/courses/[id]/discussions`, `/api/v1/courses/[id]/enroll`, `/api/v1/courses/[id]/sections`, `/api/v1/lessons/[id]/notes`, `/api/v1/lessons/[id]/progress`, `/api/v1/lessons/[id]/resources`, `/api/v1/me`, `/api/v1/notifications`, `/api/v1/quizzes`, `/api/v1/quizzes/[id]/attempts`
- **Native Video Engine (5):** `/api/v1/video/blob-upload`, `/api/v1/video/media/[assetId]`, `/api/v1/video/playback-authorizations`, `/api/v1/video/upload-authorizations`, `/api/v1/video/webhooks/[provider]`
- **Observability & Reports (3):** `/api/v1/audit`, `/api/v1/health`, `/api/v1/reports`

---

## 3. Methodology & Scope Constraints (Strict Rules)

1. **Controlled Local Target:** All active security probes executed strictly against an ephemeral local production server (`node node_modules\next\dist\bin\next start -p 3099`). Zero attacks or destructive requests were sent against `crr-learn.vercel.app` or external infrastructure.
2. **Tooling Limitations:** `npm audit`, Node.js ESM penetration probe scripts, ESLint, TypeScript compiler (`tsc --noEmit`), and Vitest were executed directly. Standalone binaries `semgrep`, `gitleaks`, and `trivy` were checked and confirmed not installed on this workstation; static review and secret pattern inspection were performed manually across `src/` and configuration files.
3. **Cloud Runtime Verification Scope:** Remote Vercel Environment Variables, live Neon/managed PostgreSQL TLS/IAM roles, and remote Upstash Redis instances were not inspected directly because MCP access to the cloud account was unavailable during this audit session. Deployment prerequisites are documented in [`PRODUCTION_SECURITY_CHECKLIST.md`](./PRODUCTION_SECURITY_CHECKLIST.md).

---

## 4. Production Readiness Assessment

| Assessment Domain | Status | Notes |
|---|---|---|
| Authentication & Session Integrity | **Ready (with env config)** | Strong scrypt hashes, HMAC cookies (`Secure` in prod), IP+email throttling, active account enforcement, session revocation. Requires `AUTH_SECRET` set in Vercel env. |
| Authorization & Multi-Role Isolation | **Ready** | Server-side RBAC verified across student media, lesson notes, teacher question/quiz/assignment banks, CSV import, and `SUPER_ADMIN` protections. |
| Input, Upload, SSRF & XSS Defense | **Ready** | Origin/Fetch-Metadata CSRF middleware, strict `*.blob.vercel-storage.com` SSRF check, unsafe HTML/SVG/exe upload blocking, path traversal containment, CSV escaping. |
| Supply Chain & Build Security | **Conditionally Ready** | Zero Critical advisories (`vitest@5.1.2`, `next@15.5.31`). Remaining 10 advisories are `postcss` (via Next 15), `zod@3`, and Prisma CLI build tools — upgrade plans documented. |
| Infrastructure State Persistence | **Depends on Env Setup** | Multi-instance distributed rate limiting and password reset tokens require `UPSTASH_REDIS_REST_URL`/`TOKEN` and `DATABASE_URL` in production. |

**Verdict:** The codebase is **substantially hardened and ready for staging/production deployment** once the mandatory environment variables (`AUTH_SECRET`, `VIDEO_SIGNING_SECRET`, `VIDEO_WEBHOOK_SECRET`, `DATABASE_URL`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `BLOB_READ_WRITE_TOKEN`) listed in [`PRODUCTION_SECURITY_CHECKLIST.md`](./PRODUCTION_SECURITY_CHECKLIST.md) are configured.
