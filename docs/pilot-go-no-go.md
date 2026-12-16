# CRR Learn — Pilot Go / No-Go Checklist

Aligned with `release-and-rollout-plan.md` and `acceptance-criteria.md`.

| Gate | Requirement | Owner | Status |
|---|---|---|---|
| 1. Figma Design Approval | All 8 pages, 70+ Desktop/Mobile frames, states & prototypes approved | Mentor / College | Approved (Artifact) |
| 2. Auth & Provisioning | Open any-email CSV roster upload (`regd number,name,mail id`) with `regd number` as initial student password (scrypt + HMAC sessions) | Engineering / Admin | Implemented |
| 3. Video Platform & Budget | Self-hosted **CRR Native Stream** (browser upload -> Vercel Blob/range stream, HMAC signed 15m playback + WebVTT captions, zero Mux/Cloudflare account needed) | Engineering | Implemented |
| 4. Security & RBAC Tests | Cross-student, unassigned teacher, forged upload/playback token, and admin gates tested | Engineering | Automated (Vitest) |
| 5. Database & Backup | Managed Vercel Postgres / Neon (`0001_init` + `0002_auth_csv_native_video`) with automated PITR & branch restore drill | Ops | Runbook Ready (`docs/vercel-deploy.md`) |
| 6. 1,000-User Load Evidence | Run `k6/load-test.js` on staging; confirm p95 < 500ms, error rate < 1% | QA / Engg | Pending Staging |
| 7. Scope Compliance | Verify zero attendance or timetable UI/APIs/tables exist | Engineering | Verified |
