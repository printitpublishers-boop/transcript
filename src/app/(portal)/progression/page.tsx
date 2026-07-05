import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { runProgression } from "@/lib/progression";
import { prisma } from "@/lib/db";

async function run(formData: FormData) {
  "use server";
  const { session, db } = await requireRole(["ADMIN"]);
  const sessionId = String(formData.get("sessionId"));
  const institution = await prisma.institution.findUnique({ where: { id: session.institutionId } });
  await runProgression(db, sessionId, session.institutionId, institution?.code ?? "CH");
  revalidatePath("/progression");
  revalidatePath("/students");
}

export default async function ProgressionPage() {
  const { db } = await requireRole(["ADMIN", "STAFF"]);
  const [sessions, logs, certificates] = await Promise.all([
    db.academicSession.findMany({ orderBy: { name: "desc" } }),
    db.progressionLog.findMany({
      include: { student: true },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
    db.certificate.findMany({ include: { student: true }, orderBy: { issuedAt: "desc" }, take: 50 }),
  ]);
  return (
    <div>
      <h1>Progression &amp; Graduation Automation</h1>
      <p className="sub">
        One click applies each programme&apos;s curriculum rules to every student: admitted students
        are activated on first enrollment, completed levels are promoted, low CGPAs flagged for
        probation, and students meeting the graduation requirements (credits, CGPA, all core
        courses passed) are graduated and issued a certificate automatically.
      </p>
      <div className="card">
        <form className="inline" action={run}>
          <label className="f">Academic session
            <select name="sessionId" required>
              {sessions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          <button>Run automation now</button>
        </form>
      </div>

      <h2>Certificates issued</h2>
      <div className="card">
        <table className="data">
          <thead><tr><th>Serial No</th><th>Student</th><th>Type</th><th>Class of Degree</th><th>Issued</th></tr></thead>
          <tbody>
            {certificates.map((c) => (
              <tr key={c.id}>
                <td>{c.serialNo}</td>
                <td>{c.student.name} ({c.student.matricNo})</td>
                <td>{c.type}</td>
                <td>{c.classOfDegree ?? "—"}</td>
                <td>{c.issuedAt.toLocaleDateString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2>Audit trail</h2>
      <div className="card">
        <table className="data">
          <thead><tr><th>When</th><th>Student</th><th>Action</th><th>Details</th></tr></thead>
          <tbody>
            {logs.map((l) => (
              <tr key={l.id}>
                <td>{l.createdAt.toLocaleString()}</td>
                <td>{l.student.name}</td>
                <td>
                  <span className={`badge ${l.action === "GRADUATED" ? "ok" : l.action === "PROBATION" || l.action === "HELD" ? "warn" : "info"}`}>
                    {l.action}
                  </span>
                </td>
                <td>{l.details}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
