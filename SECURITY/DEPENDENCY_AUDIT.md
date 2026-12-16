# CRR Learn — Dependency & Supply Chain Audit

**Package Manifest:** [`package.json`](../package.json) & [`package-lock.json`](../package-lock.json)  
**Audit Tooling:** `npm audit --json` against the official npm Advisory Registry (December 16, 2026)  
**Total Installed Packages Audited:** `419`

---

## 1. Executive Summary (Before vs. After Upgrades)

| Metric | Baseline (`pre-audit`) | Post-Patch (`vitest@5.1.2`, `next@15.5.31`) | Delta |
|---|---:|---:|---:|
| **Critical** | **2** | **0** | **-2 (100% Eliminated)** |
| **High** | 9 | 9 | 0 *(upstream major jumps)* |
| **Moderate** | 2 | 1 | **-1** |
| **Low / Info** | 0 | 0 | 0 |
| **Total Advisories** | **13** | **10** | **-3** |

---

## 2. Remediated Dependencies

1. **`vitest`: `3.2.7` -> `5.1.2` (`devDependencies`)**
   - Eliminated **Critical** Prototype Pollution / Remote Code Execution advisories in transitive `tinypool <= 2.1.1` (`GHSA-5gmw-xhrv-c9v3`, `GHSA-85c8-ppgw-ccpr`; `CWE-94`, `CWE-1321`).
   - Eliminated **Moderate** Path Traversal / Arbitrary File Read & Code Injection advisories in `@vitest/mocker <= 4.1.11` (`GHSA-82fw-gwwq-j7x9`, `GHSA-qxg6-89mg-rqv8`; `CWE-22`, `CWE-94`, `CWE-116`, `CWE-306`).
   - Full Vitest compatibility verified (`13` suites / `50` tests passing).
2. **`next`: `15.5.29` -> `15.5.31` (`dependencies`)**
   - Updated to the latest compatible Next.js `15.5.x` security patch release without introducing breaking Next 16 App Router / React 19 changes.

---

## 3. Remaining Advisories, Risk Assessment & Upstream Upgrade Plan

All remaining `10` advisories (`1` Moderate, `9` High) stem from upstream semver-major upgrade requirements where forced upgrades (`npm audit fix --force`) either break framework/schema compatibility or downgrade core runtime SDKs:

| Package & Transitive Chain | Severity | Advisory / CWE | Reachability & Mitigations in CRR Learn | Planned Upgrade Path |
|---|---|---|---|---|
| **`zod` (`3.25.76`)** & `@vercel/blob@2.9.0 -> @vercel/oidc -> @vercel/cli-config -> zod` | High | `GHSA-mrhx-c7xc-m3w5` (`CWE-770`, resource exhaustion on oversized constrained collections) | `npm audit fix --force` proposes incompatible `zod@4.6.7` AND downgrading `@vercel/blob` from `2.9.0` to `2.4.0`. Mitigated by explicit `.max(...)` length caps on every Zod array/string schema (`csvText <= 500KB`, `textContent <= 200KB`, arrays `<= 25`). | Schedule controlled Zod v3 -> v4 migration once `@vercel/oidc` / `@vercel/blob` publish a release built on `zod >= 4.6.6`. |
| **`next` (`15.5.31`) -> `postcss` (`<= 8.5.22`)** | High (`postcss`) / Moderate (`next`) | `GHSA-qx2v-qp2m-jg93` (`CWE-79`), `GHSA-6g55-p6wh-862q` (`CWE-22`, `CWE-200`), `GHSA-fxqj-rqcc-2cmp` (`CWE-22`, `CWE-200`), `GHSA-r28c-9q8g-f849` (`CWE-22`) | **Build-time CSS compiler only.** User-uploaded CSS is never compiled through PostCSS at runtime. Upstream patch bundles inside Next.js `16.5.2` (major version). | Evaluate Next.js `16.5.x` upgrade in an isolated branch with full E2E verification. |
| **`prisma` (`6.19.3`) -> `@prisma/config` -> `deepmerge-ts` (`<8.0.0`), `effect` (`<=3.22.0`)** | High | `deepmerge-ts` `GHSA-ggr8-5vv4-36mx` (`CWE-674` stack exhaustion), `effect` `GHSA-7589-6fvf-x4pw` (`CWE-1333` ReDoS in `Schema.TemplateLiteral`) | **CLI / schema migration tooling only** — does not execute in request handlers at runtime. Non-forced `npm audit fix` attempted to downgrade `prisma` CLI to `6.12.0` out of version alignment with `@prisma/client@6.19.3`. | Upgrade both `prisma` and `@prisma/client` together to Prisma v7/v8 when upstream `@prisma/config` removes vulnerable transitive ranges. |

---

## 4. Supply-Chain Hygiene Controls

- **Lockfile Pinning:** [`package-lock.json`](../package-lock.json) commits deterministic integrity hashes (`sha512-...`) for reproducible builds on Vercel.
- **CI Integration:** Maintain `.github/workflows/ci.yml` to run `npm ci`, `npm run lint`, `npm run typecheck`, `npm run test`, and periodic `npm audit --audit-level=critical` checks.
- **Zero Untrusted Scripts / CDNs:** All UI assets, icons, and video streaming handlers run from first-party Next.js bundles and allowlisted `*.blob.vercel-storage.com` storage.
