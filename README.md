# Campus Hub — Results Portal

Multi-tenant academic management platform: results, transcripts (Campus Hub Transcript Generator), timetables, lecturer score register, payments & branded receipts, e-Library, School Alert, games & quizzes, and Claude-powered results analysis.

Full feature list, phases and pitch plan: see [ROADMAP.md](./ROADMAP.md).

## Quick start

```bash
npm install
cp .env.example .env          # set AUTH_SECRET; optionally ANTHROPIC_API_KEY
npx prisma db push            # create the SQLite dev database
npm run db:seed               # RCM (full real curriculum: 5 programmes, 427 courses) + UNITY demo
npm run dev                   # http://localhost:3000
```

To load the full RCM score history (31k rows, creates ~770 students):

```bash
npx tsx scripts/import-real-scores.ts docs/source-files/RCM_Students_Score_Sheet_For_Transcript.xlsx RCM PGD
```

The same import is available in the portal (Results → "Import full score history"). Source
documents (curricula, legacy transcript generator, score-sheet template) live in
`docs/source-files/` — regenerate the curriculum JSON with
`npx tsx scripts/parse-curriculum.ts docs/source-files/RCM_All_Programmes_Curriculum.docx`.

Demo logins (password `password123`, works in either institution code `RCM` or `UNITY`):

| Role | Email |
|---|---|
| Admin | admin@demo.edu |
| Staff | staff@demo.edu |
| Student | student@demo.edu |

Log in with code `RCM` and again with code `UNITY` to see tenant isolation: the same email sees completely different data in each institution.

## Institution data protection

Every table carries `institutionId` and all queries run through the tenant guard in `src/lib/tenant.ts`, which injects the institution filter into every read and write and blocks cross-tenant updates/deletes. See ROADMAP.md → "Data protection between institutions".

## Key modules

| Area | Where |
|---|---|
| Tenant isolation | `src/lib/tenant.ts` |
| Grading & GPA | `src/lib/grading.ts` |
| Admission→Graduation automation | `src/lib/progression.ts` |
| Score-sheet / timetable parsing (.xlsx/.docx) | `src/lib/parse-files.ts` |
| Claude analysis | `src/lib/claude.ts`, page `src/app/(portal)/analysis` |
| Transcript Generator | `src/app/(portal)/transcripts` |
| Timetables (upload/create/update/clone/delete) | `src/app/(portal)/timetables` |
| Lecturer Score Register | `src/app/(portal)/register` |
| Payments & receipts | `src/app/(portal)/payments` |
| e-Library & weekly suggestions | `src/app/(portal)/library` |
| School Alert | `src/app/(portal)/alerts` |
| Games & quizzes | `src/app/(portal)/games` |
