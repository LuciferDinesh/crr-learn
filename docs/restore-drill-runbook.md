# CRR Learn — Backup & Restore Drill Runbook (Vercel Postgres / Neon PITR)

Per `backup-and-disaster-recovery.md` and `docs/vercel-deploy.md`:

1. **Scope of Backups**
   - PostgreSQL database (users, `passwordHash`, enrollments, curriculum metadata, progress, quizzes, grades, certificates, audit events) via Vercel Marketplace Neon / Prisma Postgres PITR snapshots.
   - Video assets & private course documents stored in Vercel Blob (`crr-learn-assets`) and tracked by `assetId` / `lessonAssetMap`.
2. **Isolated Restore Drill Procedure (Vercel + Neon/Prisma Postgres)**
   - Create a point-in-time recovery (PITR) branch or restore snapshot from before a test write into an isolated staging branch.
   - Point staging `DATABASE_URL` to the restored branch and run `npx prisma migrate status` to confirm `0001_init` + `0002_auth_csv_native_video` schema parity.
   - Verify CSV-provisioned users (`regd number,name,mail id`), enrolled courses, and `CRRE-2026-*` certificates query cleanly.
   - Verify `GET /api/v1/health` returns `"databaseConnected": true`, `"videoProvider": "crr-native"`, and `"blobConfigured": true`.
   - Record measured RPO (data loss window) and RTO (recovery duration) before approving production cutover.
