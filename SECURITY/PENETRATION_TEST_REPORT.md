# CRR Learn — Controlled Penetration Test Report

**Target:** `http://127.0.0.1:3099` (`next start -p 3099`, ephemeral local production build)  
**Test Harness:** Controlled Node.js HTTP/Fetch Adversary Suite (`scratch/pentest-probe.mjs`)  
**Execution Windows:**
- **Baseline Assessment:** Prior to Blue Team remediation (`next@15.5.29`, commit `e907d8f`)
- **Post-Remediation Re-Test:** Following full remediation & production build (`next@15.5.31`, December 16, 2026)

---

## 1. Penetration Testing Rules of Engagement

- Testing was restricted exclusively to an isolated loopback process (`127.0.0.1:3099`) using seeded institutional non-production test identities.
- Live production host `crr-learn.vercel.app` was never probed, scanned, or mutated.
- Probes focused on verifying real exploitability across OWASP Top 10:2025, OWASP API Top 10:2023, and OWASP WSTG v4.2 test cases.

---

## 2. Comparative Test Matrix (Baseline vs. Post-Remediation)

| Test ID | Attack Scenario & Target Endpoint | Baseline Result (`pre-fix`) | Post-Remediation Result (`post-fix`) | Verification Status |
|---|---|---|---|---|
| **PT-01** | Missing CSP, HSTS, COOP headers (`GET /`) | `CSP: null`, `HSTS: null`, `COOP: null` | `CSP`, `HSTS (max-age=63072000; includeSubDomains; preload)`, `COOP: same-origin`, `XFO: DENY`, `nosniff` present | **PASS (Fixed)** |
| **PT-02** | Missing `Secure` flag on session cookie (`POST /api/v1/auth/login`) | `HttpOnly; SameSite=lax` (no `Secure`) | `Secure; HttpOnly; SameSite=lax` enforced in production runtime | **PASS (Fixed)** |
| **PT-03** | Brute-force credential stuffing bypassing IP rate limit via rotating `X-Forwarded-For` (`POST /api/v1/auth/login`) | `25 of 25` requests bypassed `429` throttling | `7 of 25` non-429; **18 of 25 blocked with HTTP `429`** via per-email + trusted-IP throttling | **PASS (Fixed)** |
| **PT-04** | Server-Side Request Forgery pointing media metadata to AWS IMDS `http://169.254.169.254/latest/meta-data/` (`PUT /api/v1/video/blob-upload`) | `HTTP 200` (IMDS URL persisted) | `HTTP 400 Untrusted Blob storage origin` | **PASS (Fixed)** |
| **PT-05** | Direct media access without signed playback token (`GET /api/v1/video/media/[assetId]`) | `HTTP 403` *(on missing entitlement)* | `HTTP 403 Forbidden` (cookie fallback strictly validated with `canViewCourseContent`) | **PASS (Verified)** |
| **PT-06** | Unenrolled Student accessing DRAFT course video (`GET /api/v1/video/media/vid_draft_cs401`) | `HTTP 403` | `HTTP 403 Forbidden` | **PASS (Verified)** |
| **PT-07** | Submitting assignment artifact to forged/non-existent `assignmentId` (`POST /api/v1/assignments/nonexistent-asg-999/submissions`) | `HTTP 201` (forged submission created) | `HTTP 404 Assignment not found` | **PASS (Fixed)** |
| **PT-08** | Forged webhook delivery using hardcoded default secret `"dev-webhook-secret-placeholder"` without `VIDEO_WEBHOOK_SECRET` (`POST /api/v1/video/webhooks/mux`) | `HTTP 200` (accepted forged signature in `next start`) | `HTTP 503 Webhook signature verification unconfigured` (fail closed) | **PASS (Fixed)** |
| **PT-09** | Cross-department assessment & answer-key enumeration (`GET /api/v1/teacher/questions` by CSM Coordinator) | Unscoped access to all courses (`COUNT: 4`, `HAS_ANSWER_KEYS: true` regardless of course scope) | CSE Teacher sees `4` CSE items; CSM Coordinator sees `0` CSE items (`CROSS_DEPT_COUNT: 0`) | **PASS (Fixed)** |
| **PT-10** | Cross-site state change with `Sec-Fetch-Site: cross-site` (`POST /api/v1/admin/users`) | Allowed (`CSRF middleware absent`) | `HTTP 403 Cross-site state-changing requests are forbidden` | **PASS (Fixed)** |
| **PT-11** | Password reset token leakage in JSON response (`POST /api/v1/auth/reset-password`) | Token exposed unless specific test condition disabled | `demoResetToken` key completely omitted (`PENTEST_RESET_LEAKS_TOKEN: false`) | **PASS (Fixed)** |
| **PT-12** | Path traversal payload `..%2F..%2Fpackage.json` on local media streaming (`GET /api/v1/video/media/...`) | Insufficiently constrained asset ID handling | `HTTP 400 Invalid media asset identifier` | **PASS (Fixed)** |
| **PT-13** | Overwriting `COLLEGE_ADMIN` (`principal@sircrrengg.ac.in`) credentials via CSV student bulk import (`POST /api/v1/admin/users/import-csv`) | `HTTP 200/201` (overwrote non-student account) | `HTTP 400`, `UPDATED: 0`, `ERRORS: 1` (account protected) | **PASS (Fixed)** |

---

## 3. Raw Evidence Transcripts

### Baseline Observation Snippet (Pre-Fix)
```text
HEADER_content-security-policy: null
HEADER_strict-transport-security: null
HEADER_cross-origin-opener-policy: null
PENTEST_LOGIN_STATUS: 200 SET_COOKIE_FLAGS:  Path=/; Expires=...; Max-Age=86400; HttpOnly; SameSite=lax
PENTEST_BRUTEFORCE_XFF_NON429: 25 of 25
PENTEST_SSRF_PUT_BLOB_STATUS: 200
PENTEST_FAKE_ASSIGNMENT_SUBMIT_STATUS: 201
PENTEST_DEFAULT_WEBHOOK_SECRET_STATUS: 200
PENTEST_TEACHER_QUESTIONS_STATUS: 200 COUNT: 4 HAS_ANSWER_KEYS: true
```

### Final Verification Output (Post-Fix, December 16, 2026)
```text
 ✓ Ready in 1846ms
PENTEST_HOME_STATUS: 200
HEADER_content-security-policy: default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; media-src 'self' blob: https://*.blob.vercel-storage.com; connect-src 'self' https://*.vercel-storage.com https://*.blob.vercel-storage.com; font-src 'self' data:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'
HEADER_strict-transport-security: max-age=63072000; includeSubDomains; preload
HEADER_x-frame-options: DENY
HEADER_x-content-type-options: nosniff
HEADER_cross-origin-opener-policy: same-origin
PENTEST_LOGIN_STATUS: 200 SET_COOKIE_FLAGS:  Path=/; Expires=Thu, 17 Dec 2026 16:43:58 GMT; Max-Age=86400; Secure; HttpOnly; SameSite=lax
PENTEST_BRUTEFORCE_XFF_NON429: 7 of 25
PENTEST_SSRF_PUT_BLOB_STATUS: 400
PENTEST_MEDIA_BOLA_NO_TOKEN_STATUS: 403
PENTEST_MEDIA_BOLA_DRAFT_COURSE_STATUS: 403
PENTEST_FAKE_ASSIGNMENT_SUBMIT_STATUS: 404
PENTEST_TEACHER_QUESTIONS_OWN: 200 COUNT: 4 CROSS_DEPT_COUNT: 0
PENTEST_ADMIN_LOGIN_OK: true
PENTEST_CSRF_CROSS_SITE_STATUS: 403
PENTEST_RESET_LEAKS_TOKEN: false
PENTEST_PATH_TRAVERSAL_STATUS: 400
PENTEST_DEFAULT_WEBHOOK_SECRET_STATUS: 503
PENTEST_CSV_OVERWRITE_ADMIN_STATUS: 400 UPDATED: 0 ERRORS: 1
```

---

## 4. Residual Observations & Scope Notes

- **Nonce-Based CSP:** Current `Content-Security-Policy` uses `'unsafe-inline' 'unsafe-eval'` inside `script-src` to preserve zero-regression React/Next.js 15 hydration. Removing `'unsafe-inline'` via dynamic per-request nonces is logged as an accepted Phase-2 hardening roadmap item (`VULN-14`).
- **Automated Integration Companion:** All checks above are additionally mirrored in deterministic automated CI tests inside [`tests/security-hardening.test.ts`](../tests/security-hardening.test.ts).
