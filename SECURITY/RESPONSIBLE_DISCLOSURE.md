# CRR Learn — Coordinated Responsible Disclosure Policy

**Institution:** Sir C. R. Reddy College of Engineering (Autonomous), Eluru  
**System:** CRR Learn LMS Portal (`crr-learn`)

---

## 1. Scope & Authorization

We welcome responsible security research aimed at protecting student privacy, academic records, and institutional availability on CRR Learn.

### In Scope
- Web application UI routes (`/`, `/student`, `/teacher`, `/coordinator`, `/admin`)
- Application APIs (`/api/v1/*`)
- Authentication, session handling, RBAC boundaries, and file/media upload security

### Out of Scope
- Automated vulnerability scanners generating heavy traffic (rate-limiting triggers / Denial of Service)
- Social engineering, phishing, or physical attacks against students, faculty, or college IT staff
- Accessing, exfiltrating, modifying, or deleting another student's or faculty member's real academic data
- Testing third-party cloud infrastructure outside CRR Learn (Vercel platform internals, DNS registrars, student personal email providers)

---

## 2. How to Report a Vulnerability

Please report discovered vulnerabilities confidentially to the CRR Learn Security & Institutional IT Maintainers:

- **Primary Maintainer Contact:** Institutional LMS Administrator / College Principal IT Cell (`principal@sircrrengg.ac.in`) — **or via the official GitHub Private Vulnerability Advisory tab** on the repository (`LuciferDinesh/crr-learn`).
- **Do Not:** Open public GitHub Issues or social media posts containing unpatched exploit details, credentials, or PII.

### Recommended Report Contents
1. Clear vulnerability summary and affected endpoint / UI view.
2. Step-by-step minimal Proof of Concept (HTTP request/response trace using your own test account — never targeting real student accounts).
3. Assessment of potential security impact and suggested remediation if known.

---

## 3. Response Targets & Safe Harbor

| Milestone | Target SLA |
|---|---|
| Acknowledgement of Receipt | Within **48 hours** |
| Initial Triage & Severity Classification | Within **5 business days** |
| Critical / High Fix Target | Within **7 days** (or immediate mitigation/feature flag) |
| Medium / Low Fix Target | Within **30 days** |

We commit to **not** pursuing legal or disciplinary action against students, researchers, or community members who discover and report vulnerabilities in strict good faith according to this policy, stop immediately upon encountering sensitive personal data, and allow reasonable time for remediation before any public disclosure.
