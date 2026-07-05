# Campus Hub × Results Portal — Product Roadmap

A single multi-tenant platform that takes an institution from **Admission → Results → Transcript → Graduation → Certification**, with the Results Portal and Transcript Generator (formerly "GradeVerse", now **Campus Hub Transcript Generator**) built in.

## Tech stack

| Layer | Choice | Why |
|---|---|---|
| Framework | **Next.js 15 (App Router, TypeScript, Server Actions)** | Same stack as CampusHub; one deployable app, no separate API server |
| Database | **Prisma ORM — SQLite in dev, PostgreSQL in production** | One-line provider switch; Prisma client extension enforces tenancy |
| Auth | Signed JWT session cookie (jose) + bcrypt, role-based (ADMIN / STAFF / STUDENT) | Simple, serverless-friendly; swap to NextAuth/SSO later |
| Tenancy | `institutionId` on every table + a **query-level tenant guard** (`src/lib/tenant.ts`) | Isolation enforced in the data layer, not per-page discipline |
| AI | **Claude API (claude-sonnet-5)** via `@anthropic-ai/sdk` | Results analysis & board-ready report generation; only anonymised aggregates sent |
| File parsing | SheetJS (`xlsx`) for Excel, `mammoth` for Word | Score-sheet import, timetable upload (.docx/.xlsx) |
| Documents | Print-optimised HTML (transcript, receipt, certificate) → browser "Save as PDF" | Zero heavy PDF dependencies for v1; server-side PDF in Phase 3 |
| Hosting | Vercel or a VPS (Docker) + managed Postgres (Neon/Supabase) | Cheap to start, scales per-institution |

## Data protection between institutions

- Every domain table carries `institutionId`; unique keys (matric no, course code, email) are **unique per institution**, not global.
- All app queries go through `getTenantDb(institutionId)` — a Prisma extension that injects the tenant filter into every read/write and rejects cross-tenant `update`/`delete`. A forgotten `where` clause cannot leak another school's data.
- Login requires the **institution code**, so even identical emails in two institutions resolve to separate accounts.
- Production hardening (Phase 2): per-tenant encryption of PII columns, Postgres **row-level security** as a second fence, audit log for admin reads.

## Automation: Admission → Graduation → Certification

Encoded in `src/lib/progression.ts`, driven by each programme's curriculum (courses per level/semester, core-course flags, min credits, min CGPA):

1. **Admitted** student + first enrollment → auto-**activated**.
2. Semester results imported → grades & GPA computed automatically (A–F, 5-point scale).
3. Level complete → auto-**promoted**; CGPA < 1.0 → **probation**.
4. Final level + credits ≥ programme minimum + CGPA ≥ minimum + **all core courses passed** → auto-**graduated**, class of degree computed, **certificate issued automatically** with serial number.
5. Every decision is written to an audit trail (`ProgressionLog`).

## Phases

### Phase 1 — MVP (done in this repo)
- ✅ Next.js conversion of the Results Portal (multi-tenant, role-based)
- ✅ Results entry + **Excel score-sheet import** (auto-detects matric/CA/exam/total columns — the RCM score-sheet format)
- ✅ **Campus Hub Transcript Generator** (GradeVerse renamed): per-session tables, GPA/CGPA, class of degree, print-to-PDF
- ✅ Timetable module: admin uploads **Word or Excel**, per programme + level + semester; **create / update / clone / delete**
- ✅ **Lecturer Score Register** auto-built from timetable lecturer names vs submitted scores
- ✅ Branded **payment receipts** generated on every payment
- ✅ e-Library (PDF + web links) with **weekly reading suggestions** per programme & level
- ✅ **School Alert** (security/medical/fire/info alerts, raise & resolve)
- ✅ Games & quizzes with saved attempts
- ✅ Universal filter bar (programme, level, session, matric no, name) on data pages
- ✅ Claude-powered results analysis & report generation
- ✅ Admission→Graduation→Certification automation with audit trail

### Phase 1.5 — Real RCM data (done)
- ✅ Full RCM curriculum loaded: all 5 programmes / 7 curricula / 427 courses parsed from
  `RCM_All_Programmes_Curriculum.docx` (`scripts/parse-curriculum.ts` → `prisma/rcm-curriculum.json`)
- ✅ Long-format score-sheet importer matching the real RCM sheet
  (31,554 rows → 769 students, 16 sessions; idempotent re-import) — Results page + `scripts/import-real-scores.ts`
- ✅ Grading & classification aligned with the legacy RCM/RUN transcript engine
  (A≥70 … E≥40; First Class ≥4.50 … Pass ≥1.00)
- ✅ Legacy GradeVerse assets preserved in `docs/source-files/`, rebranded Campus Hub

### Phase 2 — Pilot-ready (next 4–6 weeks)
- Dual-award transcript presets (RUN copy: semesters 1–2 only; RCM copy: all semesters), as in the legacy engine
- Remita payment integration + Google Form/Sheet sync + admin vetting email (see `docs/source-files/Campus_Hub_Legacy_Deployment_Guide.md`)
- Timetable upload tuning against RCM's real timetable files
- PostgreSQL + row-level security; nightly backups; per-institution subdomains (rcm.campushub.app)
- Payment gateway (Paystack/Flutterwave) → auto-receipt on webhook
- PDF file uploads to object storage (S3/R2) for the e-Library
- Email/SMS notifications (results released, alert raised, receipt issued)
- Course registration by students (currently admin-seeded enrollments)
- Password reset, 2FA for admins, session audit log

### Phase 3 — Scale
- Server-side PDF generation + QR-verified transcripts/certificates (public verify page)
- Claude-powered: per-student advising notes, at-risk early-warning, timetable conflict detection, natural-language admin queries
- Mobile app (Expo) reusing the API; offline score capture for lecturers
- NUC/accreditation report exports; multi-campus support per institution

## Pitch plan (one real institution)
1. **Target**: the institution behind the RCM score sheet — they already have the data format we import natively.
2. **Demo script** (15 min): login as their registrar → import their actual Excel score sheet → show grades auto-computed → open a student's transcript → run graduation automation → print a certificate + receipt → generate the Claude analysis report for the academic board.
3. **Offer**: free one-semester pilot for one programme, their data pre-loaded; success = transcripts issued from the portal at semester end.
4. **Pricing after pilot**: per-student-per-session fee (e.g. ₦500–₦1,000) or flat annual licence; transcript-fee revenue share as an alternative.

## What to build first (if starting from here)
1. Load their real score sheets & timetable → fix parser edge cases (highest-risk unknown).
2. Postgres migration + deploy to a public URL with their branding.
3. Payment gateway integration (receipts are already automatic).
4. Student course-registration flow.
