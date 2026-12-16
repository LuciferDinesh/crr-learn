# CRR Learn — Architecture Decision Log

| ID | Date | Title | Decision | Rationale & Impact |
|---|---|---|---|---|
| DEC-01 | 2026-12-15 | Official College Branding | Adopted `sircrrengg.ac.in` palette (`#EC5D0E`, `#2C3E50`, `#3498DB`), `Montserrat` + `Poppins`, official crest & `CRRE` badge | Consistent institutional identity across all 3 panels and certificates |
| DEC-02 | 2026-12-15 | Video Offload Architecture | Direct browser-to-provider upload + signed short-lived HLS playback | Prevents Vercel function payload/timeout bottlenecks at 1,000+ viewers |
| DEC-03 | 2026-12-15 | Attendance & Timetable Exclusion | Excluded attendance/timetable routes, UI, and Prisma models | Keeps platform focused as an Udemy-style LMS rather than a full ERP |
| DEC-04 | 2026-12-15 | Offline-Resilient Font Loading | Switched Google Fonts import from build-time fetch to CSS `@import` | Ensures reproducible `next build` in air-gapped/sandboxed CI environments |
