import { requireRole } from "@/lib/auth";

/**
 * Score Submission Register.
 * Lecturer names are auto-detected from the uploaded timetables; each row
 * shows whether that lecturer has submitted scores for the course they teach
 * in the selected session/semester.
 */
export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { db } = await requireRole(["ADMIN", "STAFF"]);
  const sp = await searchParams;
  const sessions = await db.academicSession.findMany({ orderBy: { name: "desc" } });
  const current = sessions.find((s) => s.id === sp.sessionId) ?? sessions.find((s) => s.isCurrent) ?? sessions[0];
  const semester = sp.semester === "SECOND" ? "SECOND" : "FIRST";
  if (!current) return <p>No academic sessions yet.</p>;

  const timetables = await db.timetable.findMany({
    where: { sessionId: current.id, semester },
    include: { entries: true, programme: true },
  });
  const courses = await db.course.findMany();
  // Course codes repeat across programmes/tracks — resolve within the
  // timetable's programme first, falling back to any programme.
  const norm = (code: string) => code.toUpperCase().replace(/\s+/g, "");
  const byCode = new Map(courses.map((c) => [`${c.programmeId}|${norm(c.code)}`, c]));
  const byCodeAny = new Map(courses.map((c) => [norm(c.code), c]));

  const rows: Array<{
    courseCode: string;
    courseTitle: string;
    lecturer: string;
    programme: string;
    level: number;
    enrolled: number;
    graded: number;
  }> = [];
  const seen = new Set<string>();

  for (const tt of timetables) {
    for (const entry of tt.entries) {
      const key = `${tt.programmeId}|${entry.courseCode}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const course =
        byCode.get(`${tt.programmeId}|${norm(entry.courseCode)}`) ??
        byCodeAny.get(norm(entry.courseCode));
      const [enrolled, graded] = course
        ? await Promise.all([
            db.enrollment.count({ where: { courseId: course.id, sessionId: current.id } }),
            db.enrollment.count({ where: { courseId: course.id, sessionId: current.id, total: { not: null } } }),
          ])
        : [0, 0];
      rows.push({
        courseCode: entry.courseCode,
        courseTitle: entry.courseTitle ?? course?.title ?? "—",
        lecturer: entry.lecturerName ?? course?.lecturerName ?? "Unknown (not detected on timetable)",
        programme: tt.programme.name,
        level: tt.level,
        enrolled,
        graded,
      });
    }
  }

  const status = (r: (typeof rows)[number]) =>
    r.enrolled === 0 ? ["warn", "No enrollments"] :
    r.graded === 0 ? ["bad", "Not submitted"] :
    r.graded < r.enrolled ? ["warn", `Partial ${r.graded}/${r.enrolled}`] :
    ["ok", "Submitted"];

  return (
    <div>
      <h1>Lecturer Score Register</h1>
      <p className="sub">
        Auto-built from the uploaded timetables for {current.name},{" "}
        {semester === "FIRST" ? "first" : "second"} semester.
      </p>
      <form className="filterbar" method="get">
        <label className="f">Session
          <select name="sessionId" defaultValue={current.id}>
            {sessions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <label className="f">Semester
          <select name="semester" defaultValue={semester}>
            <option value="FIRST">First</option>
            <option value="SECOND">Second</option>
          </select>
        </label>
        <button>Apply</button>
      </form>
      <div className="card">
        {rows.length === 0 ? (
          <p className="sub">No timetable uploaded for this session/semester yet — upload one under Timetables.</p>
        ) : (
          <table className="data">
            <thead>
              <tr><th>Course</th><th>Title</th><th>Lecturer (from timetable)</th><th>Programme</th><th>Level</th><th>Scores</th><th>Status</th></tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const [cls, label] = status(r);
                return (
                  <tr key={i}>
                    <td>{r.courseCode}</td>
                    <td>{r.courseTitle}</td>
                    <td>{r.lecturer}</td>
                    <td>{r.programme}</td>
                    <td>{r.level}</td>
                    <td>{r.graded}/{r.enrolled}</td>
                    <td><span className={`badge ${cls}`}>{label}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
