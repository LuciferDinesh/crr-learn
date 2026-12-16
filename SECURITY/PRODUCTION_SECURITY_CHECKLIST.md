# CRR Learn — Production Security Checklist (Vercel Deployment)

Use this pre-flight checklist before promoting **CRR Learn** to production on Vercel or onboarding live student/faculty data for Sir C. R. Reddy College of Engineering.

---

## 1. Mandatory Environment Secrets (Vercel Dashboard -> Settings -> Environment Variables)

Generate independent cryptographically random secrets (`openssl rand -hex 32` or 256-bit base64) for **Production** and **Preview**:

- [ ] **`AUTH_SECRET`** — Required (min 32+ random bytes). Ensures HMAC-SHA256 `crr_session` cookies validate consistently across all serverless cold starts and Edge regions.
- [ ] **`VIDEO_SIGNING_SECRET`** — Required (min 32+ random bytes). Distinct from `AUTH_SECRET`; signs native playback tokens and state fallback blobs.
- [ ] **`VIDEO_WEBHOOK_SECRET`** — Required whenever external video transcode callbacks hit `/api/v1/video/webhooks/[provider]`. Without it, production webhooks intentionally fail closed (`503`).
- [ ] **`DATABASE_URL`** (and **`DIRECT_URL`** if pooled) — Managed PostgreSQL connection string enforcing SSL/TLS (`?sslmode=require`) with least-privilege DB role credentials (no superuser credentials in runtime app pool).
- [ ] **`BLOB_READ_WRITE_TOKEN`** — Vercel Private Blob store token (`access: "private"` enforced for media & notes).
- [ ] **`UPSTASH_REDIS_REST_URL` & `UPSTASH_REDIS_REST_TOKEN`** — Required in multi-instance Vercel serverless production so login brute-force counters, password-reset limits, and revoked session IDs synchronize globally across all lambdas.
- [ ] **`SEED_ON_BOOT`** — Must remain unset or `"false"` in production once initial seed accounts are migrated.

---

## 2. Database & Credential Hygiene Before Student Onboarding

- [ ] **Run Migrations:** Execute `npx prisma migrate deploy` against the production database (`prisma/schema.prisma`).
- [ ] **Rotate All Seeded Passwords:** Replace default/demo passwords on `principal@sircrrengg.ac.in`, faculty, coordinator, and sample student accounts before releasing public URLs.
- [ ] **Enable PITR & Encrypted Backups:** Enable Point-in-Time Recovery (PITR) and automated daily snapshots on the managed PostgreSQL provider.
- [ ] **Protect Admin Panels:** Verify only authorized institutional operators hold `COLLEGE_ADMIN` or `SUPER_ADMIN` roles in the `UserRole` table.

---

## 3. Edge, Transport & Platform Hardening

- [ ] **HTTPS / HSTS Enforcement:** Confirm Vercel automatic TLS certificates are active (`https://crr-learn.vercel.app` or custom `*.sircrrengg.ac.in` domain) so `Strict-Transport-Security` and `Secure` cookies apply everywhere.
- [ ] **Vercel Deployment Protection / WAF:** Enable Vercel Attack Challenge Mode or WAF rate rules as an outer perimeter over `/api/v1/auth/*` and `/api/v1/admin/users/import-csv`.
- [ ] **Audit Log Retention:** Attach a Vercel Log Drain (or query `AuditLog` in Postgres) to retain `USER_LOGIN_FAILED`, `USER_CREDENTIAL_UPDATED`, `ADMIN_BULK_CSV_IMPORT`, and `SESSIONS_REVOKED` events for at least 90–180 days.
- [ ] **Scheduled Dependency Audits:** Run `npm audit` weekly and review [`DEPENDENCY_AUDIT.md`](./DEPENDENCY_AUDIT.md) for upstream `zod@4` / `next@16` / `prisma` upgrades.
- [ ] **CSP Nonce Roadmap:** Schedule migration of `next.config.ts` `script-src` from `'unsafe-inline' 'unsafe-eval'` to per-request cryptographic nonces when convenient.
