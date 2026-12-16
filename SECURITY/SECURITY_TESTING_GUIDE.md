# CRR Learn — Security Testing Guide

This guide documents how engineering and QA teams continuously test security controls inside **CRR Learn** after code modifications, dependency updates, or Vercel environment changes.

---

## 1. Automated Security Regression Suite

The dedicated security regression suite resides at [`tests/security-hardening.test.ts`](../tests/security-hardening.test.ts) and executes alongside 12 functional suites via Vitest (`vitest@5.1.2`).

### Run Commands
```powershell
# Run ESLint static checks
npm run lint

# Run strict TypeScript type-checking
npm run typecheck

# Run all 13 test suites (50 tests including security controls)
npm run test

# Run security regression suite alone
npx vitest run tests/security-hardening.test.ts
```

### Controls Covered by `tests/security-hardening.test.ts`
1. **CSRF & Fetch-Metadata Middleware (`src/middleware.ts`):** Verifies `Sec-Fetch-Site: cross-site` and cross-origin `Origin` mutations receive `403`, while same-origin requests and HMAC webhooks proceed.
2. **SSRF Allowlisting (`isTrustedVercelBlobUrl`, `PUT /api/v1/video/blob-upload`):** Blocks `http://169.254.169.254/...`, localhost URLs, userinfo tricks, and lookalike attacker domains (`400`).
3. **Path Traversal (`sanitizeAssetId`, `resolveContainedPath`, `GET /api/v1/video/media/[assetId]`):** Rejects `../`, `/`, `\`, and NUL sequences (`400`).
4. **Stored XSS & File Upload Filtering (`lessons/[id]/resources`, `assignments/[id]/submissions`):** Rejects `.html`, `.svg`, `.js`, `.exe` payloads (`400`) in both FormData and JSON modes; rejects invalid `assignmentId` submissions (`404`).
5. **CSV Formula Injection (`escapeCsvCell`):** Prefixes `=`, `+`, `-`, `@` payloads cleanly.
6. **Multi-Role BOLA & Course Isolation:** Verifies unenrolled students receive `403` on private media/captions/notes, and isolated teachers/coordinators receive `0` cross-course questions, quizzes, or assignments.
7. **Privilege Escalation Prevention:** Blocks student CSV bulk import from overwriting `COLLEGE_ADMIN` or `TEACHER` accounts (`400`), blocks `COLLEGE_ADMIN` edits/deletions on `SUPER_ADMIN` (`403`), rejects weak passwords (`400`), and confirms session revocation on credential changes.
8. **Brute-Force Rate Limiting & Fail-Closed Production Guards:** Validates `429` throttling despite rotating `X-Forwarded-For`, hides `demoResetToken` under `NODE_ENV=production`, fails closed (`503`) on unconfigured webhooks, and verifies session token HMAC integrity.

---

## 2. Local Ephemeral Penetration Verification

Before releasing changes, test a compiled Next.js production build locally on loopback (`127.0.0.1`) — **never against live production URLs**:

```powershell
# 1. Compile production bundle
npm run build

# 2. Launch local server cleanly, probe endpoints, and stop in finally block
$p = Start-Process -FilePath "node" -ArgumentList "node_modules\next\dist\bin\next start -p 3099" -PassThru -NoNewWindow
try {
  # Probe headers, cookies, rate limits, CSRF, SSRF, BOLA, and fail-closed webhooks
  node "<path-to-your-local-probe-script>"
} finally {
  if ($p -and -not $p.HasExited) { Stop-Process -Id $p.Id -Force }
}
```

### Expected Assertions
- Root route `/` emits `Content-Security-Policy`, `Strict-Transport-Security`, `Cross-Origin-Opener-Policy`, `X-Frame-Options: DENY`, and `X-Content-Type-Options: nosniff`.
- `/api/v1/auth/login` sets `Secure; HttpOnly; SameSite=lax` on `crr_session` and enforces HTTP `429` after 8 attempts per email/min even with varying `X-Forwarded-For` headers.
- `/api/v1/video/webhooks/mux` returns HTTP `503` when `VIDEO_WEBHOOK_SECRET` is missing in production mode.
- `/api/v1/auth/reset-password` never returns `demoResetToken` outside `NODE_ENV=test`.

---

## 3. Recommended Additional Tooling for CI/CD

When expanding CI pipelines (`.github/workflows/ci.yml`), add:
- **Gitleaks / TruffleHog:** Scan commits for accidental API keys, `BLOB_READ_WRITE_TOKEN`, or `DATABASE_URL` leakage.
- **Semgrep / ESLint Security:** Add TypeScript/React AST rules scanning for unsafe sinks (`dangerouslySetInnerHTML`, `eval`, raw SQL).
- **Dependency Audit Gate:** `npm audit --omit=dev --audit-level=critical` to block critical runtime vulnerabilities prior to merge.
