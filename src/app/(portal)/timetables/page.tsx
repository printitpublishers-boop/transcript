import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { parseTimetableDocx, parseTimetableXlsx } from "@/lib/parse-files";

async function uploadTimetable(formData: FormData) {
  "use server";
  const { session, db } = await requireRole(["ADMIN"]);
  const file = formData.get("file") as File | null;
  const programmeId = String(formData.get("programmeId"));
  const sessionId = String(formData.get("sessionId"));
  const level = Number(formData.get("level"));
  const semester = String(formData.get("semester"));
  const replaceId = String(formData.get("replaceId") ?? "");
  if (!file || !programmeId || !sessionId || !level) return;

  const buf = Buffer.from(await file.arrayBuffer());
  const entries = file.name.toLowerCase().endsWith(".docx")
    ? await parseTimetableDocx(buf)
    : parseTimetableXlsx(buf);

  if (replaceId) {
    // Update: wipe old entries, keep the same timetable identity.
    await db.timetable.update({
      where: { id: replaceId },
      data: { sourceFileName: file.name, entries: { deleteMany: {} } },
    });
    for (const e of entries) {
      await (db as any).timetableEntry.create({ data: { ...e, timetableId: replaceId } });
    }
  } else {
    const tt = await db.timetable.create({
      data: {
        institutionId: session.institutionId,
        programmeId,
        sessionId,
        level,
        semester,
        name: `${semester === "FIRST" ? "First" : "Second"} Semester Timetable`,
        sourceFileName: file.name,
      },
    });
    for (const e of entries) {
      await (db as any).timetableEntry.create({ data: { ...e, timetableId: tt.id } });
    }
  }
  revalidatePath("/timetables");
  revalidatePath("/register");
}

async function cloneTimetable(formData: FormData) {
  "use server";
  const { session, db } = await requireRole(["ADMIN"]);
  const id = String(formData.get("id"));
  const src = await db.timetable.findUnique({ where: { id }, include: { entries: true } });
  if (!src) return;
  const copy = await db.timetable.create({
    data: {
      institutionId: session.institutionId,
      programmeId: src.programmeId,
      sessionId: src.sessionId,
      level: src.level,
      semester: src.semester,
      name: `${src.name} (copy ${new Date().toLocaleTimeString()})`,
      sourceFileName: src.sourceFileName,
    },
  });
  for (const e of src.entries) {
    await (db as any).timetableEntry.create({
      data: {
        timetableId: copy.id,
        day: e.day, startTime: e.startTime, endTime: e.endTime,
        courseCode: e.courseCode, courseTitle: e.courseTitle,
        lecturerName: e.lecturerName, venue: e.venue,
      },
    });
  }
  revalidatePath("/timetables");
}

async function deleteTimetable(formData: FormData) {
  "use server";
  const { db } = await requireRole(["ADMIN"]);
  await db.timetable.delete({ where: { id: String(formData.get("id")) } });
  revalidatePath("/timetables");
  revalidatePath("/register");
}

export default async function TimetablesPage() {
  const { db } = await requireRole(["ADMIN", "STAFF"]);
  const [timetables, programmes, sessions] = await Promise.all([
    db.timetable.findMany({
      include: { programme: true, session: true, entries: true },
      orderBy: { createdAt: "desc" },
    }),
    db.programme.findMany({ orderBy: { name: "asc" } }),
    db.academicSession.findMany({ orderBy: { name: "desc" } }),
  ]);
  return (
    <div>
      <h1>Timetables</h1>
      <p className="sub">
        Create a semester timetable per programme and level by uploading a Word document (.docx) or
        Excel spreadsheet (.xlsx). Lecturer names are detected automatically and feed the Score
        Register.
      </p>
      <div className="card">
        <h2 style={{ marginTop: 0 }}>Upload timetable</h2>
        <form className="inline" action={uploadTimetable}>
          <label className="f">Programme
            <select name="programmeId" required>
              {programmes.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label className="f">Session
            <select name="sessionId" required>
              {sessions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          <label className="f">Level
            <select name="level" required>
              {[100, 200, 300, 400, 500].map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
          </label>
          <label className="f">Semester
            <select name="semester" required>
              <option value="FIRST">First</option>
              <option value="SECOND">Second</option>
            </select>
          </label>
          <label className="f">Update existing (optional)
            <select name="replaceId" defaultValue="">
              <option value="">— create new —</option>
              {timetables.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.programme.name} {t.level}L {t.session.name} {t.semester}
                </option>
              ))}
            </select>
          </label>
          <label className="f">File (.docx / .xlsx)
            <input type="file" name="file" accept=".docx,.xlsx,.xls" required />
          </label>
          <button>Upload &amp; parse</button>
        </form>
      </div>

      {timetables.map((t) => (
        <div className="card" key={t.id}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <strong>{t.programme.name}</strong> · {t.level} Level · {t.session.name} ·{" "}
              {t.semester === "FIRST" ? "First" : "Second"} Semester
              <span className="sub" style={{ display: "block", fontSize: "0.8rem", color: "var(--muted)" }}>
                {t.name} — source: {t.sourceFileName ?? "manual"} · {t.entries.length} entries
              </span>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <form action={cloneTimetable}><input type="hidden" name="id" value={t.id} /><button className="ghost">Clone</button></form>
              <form action={deleteTimetable}><input type="hidden" name="id" value={t.id} /><button className="danger">Delete</button></form>
            </div>
          </div>
          <table className="data" style={{ marginTop: 10 }}>
            <thead>
              <tr><th>Day</th><th>Time</th><th>Course</th><th>Title</th><th>Lecturer</th><th>Venue</th></tr>
            </thead>
            <tbody>
              {t.entries.map((e) => (
                <tr key={e.id}>
                  <td>{e.day}</td>
                  <td>{e.startTime ? `${e.startTime}–${e.endTime ?? ""}` : "—"}</td>
                  <td>{e.courseCode}</td>
                  <td>{e.courseTitle ?? "—"}</td>
                  <td>{e.lecturerName ?? <span className="badge warn">not detected</span>}</td>
                  <td>{e.venue ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}
