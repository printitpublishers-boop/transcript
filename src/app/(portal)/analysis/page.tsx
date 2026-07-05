import { requireRole } from "@/lib/auth";
import { generateResultsAnalysis } from "@/lib/claude";

export default async function AnalysisPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { session, db } = await requireRole(["ADMIN", "STAFF"]);
  const sp = await searchParams;
  const [programmes, sessions] = await Promise.all([
    db.programme.findMany({ orderBy: { name: "asc" } }),
    db.academicSession.findMany({ orderBy: { name: "desc" } }),
  ]);
  const programme = programmes.find((p) => p.id === sp.programmeId) ?? programmes[0];
  const acadSession = sessions.find((s) => s.id === sp.sessionId) ?? sessions.find((s) => s.isCurrent) ?? sessions[0];
  const semester = sp.semester === "SECOND" ? "SECOND" : "FIRST";

  let report: string | null = null;
  if (sp.generate === "1" && programme && acadSession) {
    const courses = await db.course.findMany({ where: { programmeId: programme.id, semester } });
    const courseStats = [];
    for (const c of courses) {
      const enrollments = await db.enrollment.findMany({
        where: { courseId: c.id, sessionId: acadSession.id, total: { not: null } },
        select: { total: true, grade: true },
      });
      const totals = enrollments.map((e) => e.total!) ?? [];
      const gradeCounts: Record<string, number> = {};
      for (const e of enrollments) gradeCounts[e.grade ?? "?"] = (gradeCounts[e.grade ?? "?"] ?? 0) + 1;
      courseStats.push({
        courseCode: c.code,
        courseTitle: c.title,
        graded: enrollments.length,
        average: totals.length ? Math.round((totals.reduce((a, b) => a + b, 0) / totals.length) * 10) / 10 : null,
        passRate: totals.length ? totals.filter((t) => t >= 40).length / totals.length : null,
        gradeCounts,
      });
    }
    report = await generateResultsAnalysis({
      institutionName: session.institutionName,
      programmeName: programme.name,
      sessionName: acadSession.name,
      semester: semester === "FIRST" ? "First" : "Second",
      courseStats,
    });
  }

  return (
    <div>
      <h1>AI Results Analysis</h1>
      <p className="sub">
        Claude analyses the semester&apos;s aggregated course statistics and writes a board-ready
        report. Only anonymised aggregates are sent — never names or matric numbers.
      </p>
      <div className="card">
        <form className="inline" method="get">
          <label className="f">Programme
            <select name="programmeId" defaultValue={programme?.id}>
              {programmes.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label className="f">Session
            <select name="sessionId" defaultValue={acadSession?.id}>
              {sessions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          <label className="f">Semester
            <select name="semester" defaultValue={semester}>
              <option value="FIRST">First</option><option value="SECOND">Second</option>
            </select>
          </label>
          <input type="hidden" name="generate" value="1" />
          <button>Generate report</button>
        </form>
      </div>
      {report && (
        <div className="card">
          <h2 style={{ marginTop: 0 }}>Report — {programme?.name}, {acadSession?.name}</h2>
          <div className="report">{report}</div>
        </div>
      )}
    </div>
  );
}
