# CRR Learn — Threat Model (STRIDE & Attack Trees)

**Scope:** Sir C. R. Reddy College of Engineering (CRR Learn) LMS  
**Frameworks:** STRIDE Threat Modeling, OWASP API Security Top 10:2023, MITRE ATT&CK / CWE Mapping  

---

## 1. System Trust Boundaries & Assets

### High-Value Protected Assets
1. **Institutional Accounts & Credentials:** Student/Faculty/Admin password hashes (`scrypt`), HMAC signing keys (`AUTH_SECRET`), active session tokens.
2. **Academic Integrity Data:** Quiz question banks, `correctOptionIds`, quiz grading scores, student assignment submissions, and enrollment records.
3. **Proprietary Course Media:** Paid/internal department video lectures and instructional notes hosted on private Vercel Blob storage.
4. **Administrative Controls:** CSV student onboarding engine, user role governance, department management, and course publishing approvals.

### Primary Trust Boundaries
- **TB-1:** Unauthenticated Internet Client <-> Vercel Edge & Next.js Middleware (`Origin` / `Sec-Fetch-Site` / Rate Limiter).
- **TB-2:** Authenticated Browser Cookie <-> Route Handlers (`getServerActor` + `rbac.ts`).
- **TB-3:** Next.js Serverless Runtime <-> Vercel Blob Storage (`isTrustedVercelBlobUrl`) & Video Webhooks (HMAC verification).
- **TB-4:** Application Server <-> Managed PostgreSQL & Upstash Redis (`DATABASE_URL`, `UPSTASH_REDIS_REST_*`).

---

## 2. STRIDE Threat Matrix

| Category | Threat Vector | Target | Existing Mitigations | Residual / Operational Notes |
|---|---|---|---|---|
| **S — Spoofing** | Brute-force & credential stuffing using forged `X-Forwarded-For` headers | `/api/v1/auth/login` | `getClientIp()` ignores spoofed client `XFF`; dual IP (`25/min`) + per-email (`8/min`) rate limiting | Requires `UPSTASH_REDIS_REST_URL`/`TOKEN` for cross-lambda global rate limit counters |
| **S — Spoofing** | Forging `crr_session` or video playback tokens when env secrets are missing | `/api/v1/*` | Hardcoded fallbacks removed in `NODE_ENV === "production"` (`AUTH_SECRET`, `BLOB_READ_WRITE_TOKEN` HMAC, or CSPRNG fallback) | Set dedicated `AUTH_SECRET` and `VIDEO_SIGNING_SECRET` on Vercel so tokens survive cold-start restarts |
| **T — Tampering** | Cross-Site Request Forgery forcing logged-in Admin to create users or edit roles | `/api/v1/admin/*` | `middleware.ts` checks `Sec-Fetch-Site: cross-site` and `Origin === Host` + `SameSite=lax` cookie | Maintain API cookie policy (`SameSite=lax` or `strict`) |
| **T — Tampering** | Student CSV import used by compromised or careless operator to overwrite Admin/Faculty password | `/api/v1/admin/users/import-csv` | Explicitly rejects any row matching non-`STUDENT` email or ID in both Prisma and fallback store | Admin audit event logs all rejected/succeeded batch imports |
| **T — Tampering** | Submitting assignments to forged `assignmentId` values or malicious HTML payloads | `/api/v1/assignments/[id]/submissions` | Validates `assignmentId` belongs to `course.id` (`404`), blocks unsafe extensions (`isSafeUploadFile`), sanitizes filename | None identified |
| **R — Repudiation** | Disputing unauthorized grade modifications, credential resets, or bulk enrollment | `/api/v1/audit`, route handlers | Structured audit log entries capture `requestId`, `actorId`, `action`, `resourceId`, and `outcome` | Persist audit records to managed PostgreSQL / log drain for immutable retention |
| **I — Information Disclosure** | Teacher reading answer keys (`correctOptionIds`) or drafts from other departments/instructors | `/api/v1/teacher/questions`, `quizzes`, `assignments` | `GET` handlers filter results strictly through `canEditCourse(actor, ...)` | Verified via cross-department coordinator probe (`CROSS_DEPT_COUNT: 0`) |
| **I — Information Disclosure** | Unenrolled student enumerating private media or `.vtt` caption transcripts via predictable `assetId` | `/api/v1/video/media/[assetId]` | Cookie fallback enforces `canViewCourseContent` & `lesson.isPreview`; `assetId` sanitized against path traversal | Keep private blob tokens server-side only |
| **I — Information Disclosure** | Server-Side Request Forgery (`blobUrl` pointing to `169.254.169.254` or internal hosts) | `/api/v1/video/blob-upload`, `media/[assetId]` | `isTrustedVercelBlobUrl()` limits remote reads strictly to `https://*.blob.vercel-storage.com` | None identified |
| **D — Denial of Service** | Oversized CSV / inline text uploads or unbounded `activeSessionIds` growth | `/api/v1/admin/users/import-csv`, `login` | Zod string bounds (`500_000` CSV chars, `200_000` inline chars), `25 MB` file limit, max 20 sessions/user | Protect upstream edge with Vercel WAF/rate rules |
| **E — Elevation of Privilege** | `COLLEGE_ADMIN` escalating privileges via `SUPER_ADMIN` modification or HTML stored XSS | `/api/v1/admin/users`, `lessons/[id]/resources` | `COLLEGE_ADMIN` barred from editing/deleting `SUPER_ADMIN`; HTML/SVG uploads blocked; downloads sandboxed (`CSP: sandbox`, `nosniff`) | Continue keeping `SUPER_ADMIN` out of public provisioning schemas |

---

## 3. Attack Tree: Administrative Account Takeover (Blocked Controls)

```mermaid
flowchart TD
    Goal["Objective: Compromise Principal / Admin Account"] --> V1["Credential Stuffing / Brute Force"]
    Goal --> V2["CSV Import Password Overwrite"]
    Goal --> V3["CSRF Admin Session Abuse"]
    Goal --> V4["Password Reset Token Abuse"]
    Goal --> V5["Stored XSS in Course Resource"]

    V1 --> M1["BLOCKED: Per-email 8/min + trusted IP throttling"]
    V2 --> M2["BLOCKED: import-csv rejects non-STUDENT collisions"]
    V3 --> M3["BLOCKED: Sec-Fetch-Site + Origin middleware + SameSite cookie"]
    V4 --> M4["BLOCKED: SHA-256 32-byte tokens, rate limit, no production token leak"]
    V5 --> M5["BLOCKED: HTML/SVG/JS blocked + CSP: sandbox + nosniff"]
```
