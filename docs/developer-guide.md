# CRR Learn — Developer Documentation

Comprehensive technical reference for developing, testing, securing, and operating **CRR Learn** (Sir C. R. Reddy College of Engineering LMS).

---

## 1. Repository Structure

```text
crr-learn/
├── .github/workflows/ci.yml           # GitHub Actions CI (prisma generate, lint, typecheck, test, build)
├── docs/
│   ├── developer-guide.md             # This developer documentation
│   ├── vercel-deploy.md               # Vercel provisioning & deploy steps
│   ├── restore-drill-runbook.md       # PostgreSQL PITR backup & restore drill
│   ├── pilot-go-no-go.md              # Launch readiness checklist
│   └── decision-log.md                # Key architectural decisions
├── e2e/crr-learn.spec.ts              # Playwright Desktop & Mobile E2E journeys
├── k6/load-test.js                    # Staged load test script (100 -> 1,500 VUs)
├── prisma/
│   ├── schema.prisma                  # PostgreSQL relational schema
│   ├── seed.ts                        # Dev/Production institutional database seeder
│   └── migrations/
│       ├── 0001_init/                 # Initial core LMS schema
│       ├── 0002_auth_csv_native_video/# User.passwordHash for CSV & scrypt logins
│       └── 0003_full_persistence/     # LearnerNote, PlatformSetting, PasswordResetToken, VideoAsset.blobUrl
├── public/images/
│   ├── crr-logo.png                   # Official Sir C. R. Reddy College of Engineering crest
│   └── crr-code.png                   # CRRE college code graphic
├── src/
│   ├── app/
│   │   ├── globals.css                # CRRE brand CSS tokens & Tailwind v4 setup
│   │   ├── layout.tsx                 # Root fonts (Montserrat / Poppins) & metadata
│   │   ├── page.tsx                   # Unified single Sign-In & Password Reset screen
│   │   ├── forbidden/page.tsx         # 403 Unauthorized screen
│   │   ├── verify/[code]/page.tsx     # Public SSR Certificate Verification page
│   │   ├── student/{layout,page}.tsx  # Student Portal (guarded for STUDENT)
│   │   ├── teacher/{layout,page}.tsx  # Teacher Studio (guarded for TEACHER, COORDINATOR)
│   │   ├── coordinator/{layout,page}.tsx # Dept Coordinator Portal (COORDINATOR, ADMIN)
│   │   ├── admin/{layout,page}.tsx    # College Admin Console (COLLEGE_ADMIN, SUPER_ADMIN)
│   │   └── api/v1/...                 # 34 RESTful Route Handlers (Node.js runtime)
│   ├── components/
│   │   ├── AppShell.tsx               # Responsive sidebar/mobile tabs shell & Sign Out
│   │   └── VideoPlayer.tsx            # Self-hosted HTML5/Canvas lecture player
│   ├── data/
│   │   └── crr-demo-store.ts          # Institution metadata, JNTUK R23 departments & seed structures
│   └── lib/
│       ├── audit.ts                   # PII-redacted audit logger (Postgres + memory ring buffer)
│       ├── auth.ts                    # Signed HTTP-only HMAC cookie resolution (`getServerActor`)
│       ├── db.ts                      # Lazy pooled `getPrisma()` client (Vercel serverless safe)
│       ├── lms-service.ts             # In-memory store, completion math & roll-to-branch mapper
│       ├── password.ts                # Node scrypt salted hashing & constant-time verification
│       ├── portal-guard.ts            # Server Component RBAC route guard (`requirePortalAccess`)
│       ├── rate-limit.ts              # Async Upstash Redis / sync memory sliding-window rate limiter
│       ├── rbac.ts                    # Role & scope authorization helpers
│       ├── redis.ts                   # Zero-dependency Upstash Redis REST pipeline client
│       ├── repository.ts              # Dual-mode PostgreSQL / in-memory CRUD repository
│       ├── session.ts                 # HMAC-SHA256 session tokens & Redis-backed revocation
│       ├── validation.ts              # Zod request schemas
│       └── video.ts                   # HMAC playback/upload token signing & webhook verification
├── tests/                             # 11 Vitest unit & API integration suites (38 tests)
├── .env.example                       # Template environment variables
├── .gitignore                         # Ignores node_modules, .next, .vercel, .env*
├── next.config.ts                     # Security headers (DENY framing, nosniff, Referrer-Policy)
├── package.json                       # `postinstall` & `vercel-build` run `prisma generate`
├── playwright.config.ts               # Playwright Desktop Chrome + Mobile Safari viewports
├── tsconfig.json                      # Strict TypeScript (`noUncheckedIndexedAccess: true`)
├── vercel.json                        # Region `bom1`, `maxDuration: 30`, `no-store` API headers
└── vitest.config.ts                   # `@` path alias & Node test environment
```

---

## 2. Authentication, Security & RBAC

### Credential & Session Flow (`src/lib/password.ts`, `src/lib/session.ts`, `src/lib/auth.ts`)
1. **Password Hashing:** `hashPassword()` generates a 16-byte random salt and derives a 64-byte key with `crypto.scryptSync`. `verifyPassword()` compares keys using `crypto.timingSafeEqual`.
2. **Signed Stateless Sessions:** `POST /api/v1/auth/login` verifies credentials against PostgreSQL (`User.passwordHash` when `DATABASE_URL` is configured) or `lmsStore.users`, creates a session token `{ sid, userId, role, exp }` signed with HMAC-SHA256 (`AUTH_SECRET`, 24-hour TTL), and sets the HTTP-only `crr_session` cookie (`SameSite=Lax`).
3. **Fail-Closed Resolution:** `getServerActor()` **only** trusts a valid, unrevoked `crr_session` HMAC cookie. Unauthenticated requests receive an empty Guest context (`userId: ""`, `roles: []`) so all protected API routes reject access with `401` or `403`.
4. **Revocation & Rate Limiting:**
   - `POST /api/v1/auth/logout` and `POST /api/v1/auth/revoke-sessions` revoke session IDs (`sid`) via `revokeSessionAsync()`, writing `revoked_sess:<sid>` to Upstash Redis (`SETEX`) when `UPSTASH_REDIS_REST_URL` is configured so revocations take effect immediately across all serverless functions.
   - `checkRateLimitAsync()` applies sliding-window IP rate limits on `POST /api/v1/auth/login`.
5. **Server Layout Route Guards:** `src/lib/portal-guard.ts` runs inside `layout.tsx` (`force-dynamic`) on `/student`, `/teacher`, `/coordinator`, and `/admin`:
   - Unauthenticated users → `redirect("/")`
   - Authenticated user without required role → `redirect("/forbidden")`
6. **CSV Provisioning (`POST /api/v1/admin/users/import-csv`):**
   - Expects CSV rows shaped `regd number,name,mail id` (optional header automatically skipped).
   - Accepts any valid email domain.
   - Sets each student's initial password to their uppercase `regd number` hashed with `hashPassword()`.
   - Maps CRR roll codes via `inferDepartmentFromRegdNo()` (`01`=CIV, `02`=EEE, `03`=MEC, `04`=ECE, `05`=CSE, `12`=IT, `42`=CSM, `44`=CAD, `46`=CSC), falling back to `defaultDepartmentCode`.

---

## 3. Database & Dual-Mode Repository

### Pooled Connection Safety (`src/lib/db.ts`)
- Reads `DATABASE_URL_POOLED ?? POSTGRES_PRISMA_URL ?? DATABASE_URL` so Vercel Functions use PgBouncer/pooler connections while `npx prisma migrate deploy` uses direct `DATABASE_URL`.
- Uses a lazy `getPrisma()` initializer without a `Proxy` wrapper so `next build` succeeds safely even before database env vars exist.
- All LMS routes operate in **dual mode** via `isDatabaseConfigured()` (`src/lib/repository.ts` + direct `getPrisma()` handlers):
  - **PostgreSQL Mode (`DATABASE_URL` configured):** Full persistent CRUD across courses, sections, lessons, enrollments, lesson/course progress, quiz bank/attempts, assignments/submissions, notes, discussions, announcements, notifications, certificates, settings, password reset tokens, video assets, and audit events.
  - **In-Memory Fallback (`DATABASE_URL` absent):** Runs in-memory against `lmsStore` for isolated unit tests and zero-dependency local evaluation.

### Database Migrations

| Migration | Purpose |
|---|---|
| `0001_init` | Core LMS tables (`User`, `UserRole`, `Session`, `Department`, `Category`, `Course`, `CourseSection`, `Lesson`, `VideoAsset`, `Quiz`, `Question`, `QuizAttempt`, `Assignment`, `Submission`, `Certificate`, `Announcement`, `NotificationRecipient`, `DiscussionThread`, `AuditEvent`) |
| `0002_auth_csv_native_video` | Adds `User.passwordHash` (`TEXT`) for scrypt credential & CSV auth |
| `0003_full_persistence` | Adds `VideoAsset.blobUrl`, `Question.correctText`, `DiscussionThread.authorName`/`reply`, `LearnerNote`, `PlatformSetting`, and `PasswordResetToken` |

---

## 4. Self-Hosted Video Engine (`crr-native` + Vercel Blob)

CRR Learn streams video **without** Mux or Cloudflare accounts:

1. **Upload Authorization (`POST /api/v1/video/upload-authorizations`):**
   - Verifies instructor/admin edit rights (`canEditCourse`).
   - Returns signed `uploadToken` + `providerUploadUrl` (`/api/v1/video/media/[assetId]?uploadToken=...`) AND `blobUploadEnabled` + `blobHandleUploadUrl` (`/api/v1/video/blob-upload`).
2. **Upload Path:**
   - **Production on Vercel (`BLOB_READ_WRITE_TOKEN` set):** Browser calls `upload()` from `@vercel/blob/client` (`multipart: true`, `access: "private"`) against `/api/v1/video/blob-upload` (`handleUpload`), uploading up to **4 GB** directly to Vercel Blob storage without hitting Vercel's `4.5 MB` serverless body limit. On completion, `onUploadCompleted` calls `persistNativeVideoReady()` to save `blobUrl` + `status: "READY"` in PostgreSQL (`VideoAsset`).
   - **Localhost / Fallback (no Blob token):** Browser `PUT`s file to `/api/v1/video/media/[assetId]`, persisting to `os.tmpdir()/crr-videos` + memory cache.
3. **Signed Playback (`POST /api/v1/video/playback-authorizations` → `GET /api/v1/video/media/[assetId]`):**
   - Verifies enrollment (`canViewCourseContent` or `lesson.isPreview`) and checks `videoStatus === "READY"`.
   - Issues an HMAC-signed short-lived playback URL (default `15` min TTL from `PlatformSetting.signedPlaybackTtlMinutes`).
   - `GET /api/v1/video/media/[assetId]?token=...&uid=...` verifies the HMAC signature + expiration, serves private Vercel Blob streams (`get(..., { access: "private" })`) or HTTP `206 Partial Content` byte-range streams locally, and serves WebVTT subtitles on `&track=vtt`.
4. **Video Player Component (`src/components/VideoPlayer.tsx`):**
   - Renders HTML5 `<video>` with `<track kind="subtitles">` when uploaded media exists, or the branded lecture player canvas otherwise.
   - Controls: Play/Pause, `±10s` skip, timeline scrub, `0.75x–2x` speed, Mute, `CC`, Picture-in-Picture, Fullscreen, keyboard shortcuts (`Space`, `←`, `→`, `M`, `F`), and throttled 5-second progress saving (`POST /api/v1/lessons/[id]/progress`).

---

## 5. REST API Reference (`/api/v1/*`)

All `/api/v1/*` routes return `Cache-Control: no-store, no-cache, must-revalidate` via `vercel.json`.

| Domain | Endpoint | Methods | Access |
|---|---|---|---|
| **Health** | `/api/v1/health` | `GET` | Public |
| **Auth** | `/api/v1/auth/login`, `/logout`, `/reset-password` | `POST` | Public (`reset-password` / `login`) / Auth (`logout`) |
| **Session** | `/api/v1/auth/revoke-sessions`, `/api/v1/me` | `POST` / `GET` | Authenticated (`revoke` Admin or Self) |
| **Catalog** | `/api/v1/catalog/courses` | `GET` | Public published courses |
| **Courses** | `/api/v1/courses/[id]/enroll`, `/sections`, `/announcements`, `/discussions` | `GET`, `POST`, `PATCH` | Enrolled / Instructor / Admin |
| **Lessons** | `/api/v1/lessons/[id]/progress`, `/notes`, `/resources` | `GET`, `POST` | Enrolled / Instructor |
| **Quizzes** | `/api/v1/quizzes`, `/api/v1/quizzes/[id]/attempts` | `GET`, `POST` | Enrolled Student (no answer keys leaked) |
| **Assignments** | `/api/v1/assignments`, `/api/v1/assignments/[id]/submissions` | `GET`, `POST`, `PATCH` | Student submit / Teacher grade |
| **Certificates** | `/api/v1/certificates` | `GET`, `POST`, `PATCH` | Student claim / Admin revoke |
| **Notifications** | `/api/v1/notifications` | `GET`, `PATCH` | Authenticated user |
| **Teacher Studio** | `/api/v1/teacher/courses`, `/questions`, `/quizzes`, `/assignments`, `/analytics` | `GET`, `POST`, `PATCH` | Teacher / Coordinator / Admin |
| **Admin** | `/api/v1/admin/users`, `/users/import-csv`, `/departments`, `/courses`, `/courses/review`, `/enrollments`, `/settings` | `GET`, `POST`, `PATCH` | College Admin / Coordinator (`review`, `GET courses`) |
| **Reports & Audit** | `/api/v1/reports` (`?format=csv`), `/api/v1/audit` | `GET` | Coordinator/Teacher/Admin (`reports`) · Admin (`audit`) |
| **Video Engine** | `/api/v1/video/upload-authorizations`, `/blob-upload`, `/media/[assetId]`, `/playback-authorizations`, `/webhooks/[provider]` | `GET`, `POST`, `PUT` | Signed HMAC tokens / Instructor / Enrolled Student |

---

## 6. Environment Variables

See [`.env.example`](../.env.example):

| Variable | Required in Production | Purpose |
|---|---|---|
| `DATABASE_URL` | **Yes** | Direct PostgreSQL URL (migrations & seed) |
| `DATABASE_URL_POOLED` | Recommended | Pooled PostgreSQL URL for Vercel Functions |
| `AUTH_SECRET` | **Yes** | 32+ byte secret signing `crr_session` HMAC cookies |
| `VIDEO_SIGNING_PRIVATE_KEY` | **Yes** | Secret signing `crr-native` upload/playback URLs |
| `BLOB_READ_WRITE_TOKEN` | **Yes** (for >4.5 MB video uploads on Vercel) | Private Vercel Blob store token |
| `UPSTASH_REDIS_REST_URL` / `_TOKEN` | Recommended | Serverless distributed rate limit & session revocation |
| `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` | **Yes** (during prod seed) | Production Admin account bootstrap (`NODE_ENV=production`) |
| `VIDEO_WEBHOOK_SECRET` | Optional (if using Mux/Cloudflare) | HMAC verification for external transcode webhooks |

---

## 7. Localhost Workflow & Verification Suite

```powershell
# Run local dev server
npm run dev

# Full pre-deploy verification suite
npm run lint        # ESLint (0 warnings)
npm run typecheck   # Strict tsc --noEmit
npm run test        # Vitest (tests/*.test.ts — 11 files, 38 tests)
npm run build       # Production Next.js build (`prisma generate` runs on postinstall & vercel-build)
```

Before production launch:
1. Execute [`k6/load-test.js`](../k6/load-test.js) against your staging deployment URL (`k6 run -e BASE_URL=... k6/load-test.js`).
2. Complete the PostgreSQL PITR restore drill in [`docs/restore-drill-runbook.md`](restore-drill-runbook.md) and review [`docs/pilot-go-no-go.md`](pilot-go-no-go.md).
