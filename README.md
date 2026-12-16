# CRR Learn — Sir C. R. Reddy College of Engineering LMS

Institution-wide, Udemy-style learning management system built for **Sir C. R. Reddy College of Engineering (Autonomous), Eluru, Andhra Pradesh** (Est. 1989 · EAPCET Code: `CRRE` · Affiliated to JNTUK, Kakinada · NAAC & NBA Accredited).

> **Product Scope Boundary:** Course delivery, video lectures, lesson resources, timestamped notes, Q&A discussions, announcements, server-timed quizzes, assignments & grading, and verifiable certificates (`/verify/[code]`). **Attendance and timetable modules are explicitly excluded.**

---

## Key Features

- **Single Production Sign-In & Strict RBAC (`/`):**
  - One unified credential sign-in form supporting **any email address** (`@gmail.com`, `@outlook.com`, institutional mail, etc.).
  - Password hashing via Node `crypto.scryptSync` + constant-time `timingSafeEqual`.
  - Signed HTTP-only HMAC-SHA256 session cookies (`crr_session`) + password reset (`15`-minute tokens) + admin/self session revocation.
  - Server-side Next.js route layout guards (`src/app/{student,teacher,coordinator,admin}/layout.tsx`) redirect unauthenticated visitors to `/` and cross-role access to `/forbidden` (`403`).
- **Bulk CSV Student Provisioning:**
  - Admin CSV import (`regd number,name,mail id`) creates/updates hundreds of student accounts at once with **any email domain** and assigns each student's **Registration Number as their initial password**, auto-inferring JNTUK branch codes (`05` → `CSE`, `42` → `CSM`, `44` → `CAD`, `46` → `CSC`, `12` → `IT`, `04` → `ECE`, `02` → `EEE`, `03` → `MEC`, `01` → `CIV`).
- **Self-Hosted Video Platform (`crr-native` + Vercel Blob):**
  - Built-in from scratch with **no external Mux or Cloudflare account required**.
  - Supports direct browser-to-Vercel-Blob multipart uploads (`@vercel/blob/client`, up to `4 GB`, bypassing the `4.5 MB` Vercel serverless payload limit) when `BLOB_READ_WRITE_TOKEN` is configured, and local signed `PUT` storage for local runs.
  - HMAC-signed short-lived playback URLs (`15` min default TTL), HTTP `206 Partial Content` byte-range streaming, WebVTT (`?track=vtt`) captions, custom HTML5 `<video>` controls (`±10s`, `0.75x–2x` speed, Mute, `CC`, Picture-in-Picture, Fullscreen, keyboard shortcuts), and 5-second progress tracking.
- **Four Role Portals:**
  - **Student (`/student`):** Catalog search & JNTUK department filters, self-enrollment, video player, resources, notes, Q&A, announcements, server-timed multi-type quizzes (`SINGLE_MCQ`, `MULTI_SELECT`, `TRUE_FALSE`, `SHORT_ANSWER`, `DESCRIPTIVE`), assignment submissions, verifiable certificates (`/verify/[code]`), notifications, and session management.
  - **Teacher Studio (`/teacher`):** Course creation wizard, curriculum builder with up/down lesson reordering & free preview toggles, video library with `.mp4`/`.webm`/`.mov` upload, publish video-readiness gate, Question Bank, Quiz & Assignment builders, grading queue, unit completion funnel analytics, announcements, and Q&A faculty replies.
  - **Department Coordinator (`/coordinator`):** Department-scoped courses, moderation queue (`Approve` / `Request Changes`), and department completion reports + CSV export.
  - **College Admin (`/admin`):** Individual user invite, bulk CSV student import, role assignment, active session revocation, department & category management, course approval queue, catalog lifecycle (`Publish` / `Unpublish` / `Archive`), mandatory cohort enrollment, certificate revocation, CSV exports, immutable audit logs, and platform governance settings.

---

## Tech Stack

- **Framework:** Next.js 15 (App Router), React 19, TypeScript (strict mode + `noUncheckedIndexedAccess`), Tailwind CSS v4
- **Database:** PostgreSQL + Prisma 6 (`prisma/schema.prisma`, migrations `0001_init` → `0003_full_persistence`)
- **Storage & Caching (Vercel Native):** `@vercel/blob` (private lecture videos up to `4 GB`) + Upstash Redis REST API (`UPSTASH_REDIS_REST_*` for distributed rate limiting & session revocation)
- **Validation & Testing:** Zod, Vitest (`11` test files, `38` tests), ESLint, Playwright E2E (`e2e/crr-learn.spec.ts`), `k6` load script (`k6/load-test.js`)

---

## Run on Localhost

### Prerequisites
- **Node.js 20+** (Node 22 recommended) and `npm`
- **Optional:** A PostgreSQL database (local PostgreSQL or Neon/Prisma Postgres). Without `DATABASE_URL`, the app starts cleanly using its in-memory store for local evaluation/tests.

### Step-by-Step Local Setup

```powershell
# 1. Open the project directory
cd C:\Users\dines\.gemini\antigravity\scratch\crr-learn

# 2. Install dependencies and generate Prisma Client
npm install
npx prisma generate

# 3. (Optional) Configure PostgreSQL for persistent local runs
copy .env.example .env
# Edit .env with your local DATABASE_URL, AUTH_SECRET, and VIDEO_SIGNING_PRIVATE_KEY
# Then apply database migrations and seed non-production test accounts:
npx prisma migrate deploy
npx tsx prisma/seed.ts
```

#### Development Server (`http://localhost:3000`)

```powershell
npm run dev
```

#### Production Build & Local Server (`http://localhost:3005`)

```powershell
npm run build
npm run start -- -p 3005
```

Verify health telemetry at `http://localhost:3005/api/v1/health`.

### Non-Production Local Accounts
When running locally **without** `NODE_ENV=production` (using `lmsStore` or non-prod `prisma/seed.ts`), sign in at `/` with:

| Role | Email | Password | Portal |
|---|---|---|---|
| **College Admin** | `principal@sircrrengg.ac.in` | `CrrAdmin@2026` | `/admin` |
| **Teacher** | `ksrinivas@sircrrengg.ac.in` | `CrrTeacher@2026` | `/teacher` |
| **Coordinator (CSM)** | `plakshmi@sircrrengg.ac.in` | `CrrCoord@2026` | `/coordinator` |
| **Student** | `22b81a0512@sircrrengg.ac.in` | `CrrStudent@2026` | `/student` |

*(Never use these placeholder credentials in production — see `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` below.)*

---

## Deploy to Vercel (Production)

Full details are in [`docs/vercel-deploy.md`](docs/vercel-deploy.md) and [`docs/developer-guide.md`](docs/developer-guide.md).

### 1. Push Code & Link Vercel Project

```bash
git add .
git commit -m "feat: CRR Learn LMS"
npx vercel link
```

### 2. Provision Vercel Marketplace Storage
No third-party Mux or Cloudflare account is required:

```bash
npx vercel integration add neon        # or `prisma` (Managed PostgreSQL with PITR)
npx vercel integration add upstash     # Serverless Redis for rate limiting & session revocation
npx vercel blob create-store crr-learn-assets --access private
```

This injects `DATABASE_URL`, `DATABASE_URL_POOLED`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, and `BLOB_READ_WRITE_TOKEN`.

### 3. Add Production Secrets

```bash
npx vercel env add AUTH_SECRET production
npx vercel env add VIDEO_SIGNING_PRIVATE_KEY production
```

### 4. Run Database Migrations & Production Admin Seed

```bash
npx vercel env pull .env.local --yes
npx prisma migrate deploy
SEED_ADMIN_EMAIL="admin@crrengg.ac.in" SEED_ADMIN_NAME="Dr. K. Ramesh" SEED_ADMIN_PASSWORD="REPLACE_WITH_STRONG_PASSWORD" NODE_ENV=production npx tsx prisma/seed.ts
```

*(In `NODE_ENV=production`, `prisma/seed.ts` seeds only departments, categories, platform settings, and your explicit Admin account — no sample student/teacher accounts are created.)*

### 5. Deploy & Verify

```bash
npx vercel deploy --prod
curl https://<your-domain>.vercel.app/api/v1/health
```

Confirm `"ok": true`, `"databaseConfigured": true`, `"databaseConnected": true`, `"redisConfigured": true`, `"blobConfigured": true`, `"videoProvider": "crr-native"`, and `"deploymentRegion": "bom1"`.

---

## Verification & Testing

```powershell
npm run lint       # ESLint check
npm run typecheck  # Strict TypeScript check
npm run test       # Vitest unit & route integration suite (11 files, 38 tests)
npm run build      # Next.js optimized production build
```

- **E2E Suite:** Update/set `E2E_BASE_URL` and run Playwright against [`e2e/crr-learn.spec.ts`](e2e/crr-learn.spec.ts) (`npx playwright test`).
- **Load Test:** Run [`k6/load-test.js`](k6/load-test.js) against staging (`100 → 1,500` VUs):
  ```bash
  k6 run -e BASE_URL=https://<your-staging-url>.vercel.app k6/load-test.js
  ```

---

## Documentation Index

- **[Developer Guide](docs/developer-guide.md)** — Full architecture, security/RBAC internals, database schema, video streaming internals, API reference, and operations guide
- **[Vercel Deployment Guide](docs/vercel-deploy.md)** — Step-by-step Vercel CLI & Marketplace deployment
- **[Backup & Restore Drill Runbook](docs/restore-drill-runbook.md)** — PostgreSQL PITR recovery drill steps
- **[Pilot Go/No-Go Checklist](docs/pilot-go-no-go.md)** — Launch readiness gates
- **[Decision Log](docs/decision-log.md)** — Architecture & product boundary decisions
