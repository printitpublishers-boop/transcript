import { revalidatePath } from "next/cache";
import { requireRole, requireSession } from "@/lib/auth";
import { parseFilters, studentWhere } from "@/lib/filters";
import { FilterBar } from "@/components/FilterBar";
import { parseScoreSheetXlsx } from "@/lib/parse-files";
import { gradeOf } from "@/lib/grading";

async function importScores(formData: FormData) {
  "use server";
  const { session, db } = await requireRole(["ADMIN", "STAFF"]);
  const courseId = String(formData.get("courseId"));
  const sessionId = String(formData.get("sessionId"));
  const file = formData.get("file") as File | null;
  if (!file || !courseId || !sessionId) return;
  const course = await db.course.findUnique({ where: { id: courseId } });
  if (!course) return;
  const rows = parseScoreSheetXlsx(Buffer.from(await file.arrayBuffer()));
  for (const row of rows) {
    const student = await db.student.findFirst({ where: { matricNo: row.matricNo } });
    if (!student) continue;
    const total = row.total ?? (row.ca ?? 0) + (row.exam ?? 0);
    const { grade, point } = gradeOf(total);
    const data = {
      ca: row.ca ?? null,
      exam: row.exam ?? null,
      total,
      grade,
      gradePoint: point,
      submittedBy: course.lecturerName ?? session.name,
      submittedAt: new Date(),
      semester: course.semester,
    };
    const existing = await db.enrollment.findFirst({ where: { studentId: student.id, courseId, sessionId } });
    if (existing) await db.enrollment.update({ where: { id: existing.id }, data });
    else
      await db.enrollment.create({
        data: { ...data, institutionId: session.institutionId, studentId: student.id, courseId, sessionId },
      });
  }
  revalidatePath("/results");
}

export default async function ResultsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { session, db } = await requireSession();
  const sp = await searchParams;
  const filters = parseFilters(sp);
  const isStaff = session.role !== "STUDENT";
  const where = {
    ...(filters.sessionId ? { sessionId: filters.sessionId } : {}),
    ...(sp.courseId ? { courseId: sp.courseId } : {}),
    student: {
      ...studentWhere(filters),
      ...(session.role === "STUDENT" ? { id: session.studentId ?? "" } : {}),
    },
  };
  const [enrollments, programmes, sessions, courses] = await Promise.all([
    db.enrollment.findMany({
      where,
      include: { student: true, course: true, session: true },
      orderBy: [{ course: { code: "asc" } }, { student: { matricNo: "asc" } }],
      take: 300,
    }),
    db.programme.findMany({ orderBy: { name: "asc" } }),
    db.academicSession.findMany({ orderBy: { name: "desc" } }),
    db.course.findMany({ orderBy: { code: "asc" } }),
  ]);
  return (
    <div>
      <h1>Results</h1>
      <p className="sub">Course scores with automatic grading (A–F, 5-point scale).</p>
      {isStaff && (
        <div className="card no-print">
          <h2 style={{ marginTop: 0 }}>Import score sheet (Excel)</h2>
          <p className="sub">
            Upload a lecturer&apos;s score sheet (e.g. the RCM Students Score Sheet format). Columns
            for matric number, CA, exam and total are detected automatically.
          </p>
          <form className="inline" action={importScores}>
            <label className="f">
              Course
              <select name="courseId" required>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>{c.code} — {c.title}</option>
                ))}
              </select>
            </label>
            <label className="f">
              Session
              <select name="sessionId" required>
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </label>
            <label className="f">
              Score sheet (.xlsx)
              <input type="file" name="file" accept=".xlsx,.xls" required />
            </label>
            <button>Import scores</button>
          </form>
        </div>
      )}
      <FilterBar action="/results" filters={filters} programmes={programmes} sessions={sessions} />
      <div className="card">
        <table className="data">
          <thead>
            <tr>
              <th>Matric No</th><th>Student</th><th>Course</th><th>Session</th>
              <th>CA</th><th>Exam</th><th>Total</th><th>Grade</th><th>Submitted by</th>
            </tr>
          </thead>
          <tbody>
            {enrollments.map((e) => (
              <tr key={e.id}>
                <td>{e.student.matricNo}</td>
                <td>{e.student.name}</td>
                <td>{e.course.code}</td>
                <td>{e.session.name}</td>
                <td>{e.ca ?? "—"}</td>
                <td>{e.exam ?? "—"}</td>
                <td>{e.total ?? "—"}</td>
                <td>{e.grade ? <span className={`badge ${e.gradePoint! >= 3 ? "ok" : e.gradePoint! > 0 ? "warn" : "bad"}`}>{e.grade}</span> : <span className="badge info">pending</span>}</td>
                <td>{e.submittedBy ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
