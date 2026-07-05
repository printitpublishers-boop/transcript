import { revalidatePath } from "next/cache";
import { requireRole, requireSession } from "@/lib/auth";

async function raiseAlert(formData: FormData) {
  "use server";
  const { session, db } = await requireSession();
  await db.alert.create({
    data: {
      institutionId: session.institutionId,
      type: String(formData.get("type")),
      title: String(formData.get("title")),
      message: String(formData.get("message")),
      location: String(formData.get("location") ?? "") || null,
      createdById: session.userId,
    },
  });
  revalidatePath("/alerts");
}

async function resolveAlert(formData: FormData) {
  "use server";
  const { db } = await requireRole(["ADMIN", "STAFF"]);
  await db.alert.update({
    where: { id: String(formData.get("id")) },
    data: { status: "RESOLVED", resolvedAt: new Date() },
  });
  revalidatePath("/alerts");
}

export default async function AlertsPage() {
  const { session, db } = await requireSession();
  const alerts = await db.alert.findMany({
    include: { createdBy: true },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  const isStaff = session.role !== "STUDENT";
  return (
    <div>
      <h1>School Alert</h1>
      <p className="sub">
        Campus security & emergency alerts. Anyone — student or staff — can raise an alert;
        campus security sees it instantly on their dashboard.
      </p>
      <div className="card" style={{ borderColor: "var(--bad)" }}>
        <h2 style={{ marginTop: 0, color: "var(--bad)" }}>Raise an alert</h2>
        <form className="inline" action={raiseAlert}>
          <label className="f">Type
            <select name="type" required>
              <option value="SECURITY">Security threat</option>
              <option value="MEDICAL">Medical emergency</option>
              <option value="FIRE">Fire</option>
              <option value="INFO">Information</option>
            </select>
          </label>
          <label className="f">Title<input name="title" required placeholder="Short summary" /></label>
          <label className="f">Location<input name="location" placeholder="e.g. Hostel B" /></label>
          <label className="f" style={{ flex: 1 }}>Details<input name="message" required placeholder="What is happening?" /></label>
          <button className="danger">Send alert</button>
        </form>
      </div>
      <div className="card">
        <table className="data">
          <thead><tr><th>When</th><th>Type</th><th>Title</th><th>Location</th><th>Raised by</th><th>Status</th>{isStaff && <th></th>}</tr></thead>
          <tbody>
            {alerts.map((a) => (
              <tr key={a.id}>
                <td>{a.createdAt.toLocaleString()}</td>
                <td><span className={`badge ${a.type === "INFO" ? "info" : "bad"}`}>{a.type}</span></td>
                <td>{a.title}<div style={{ fontSize: "0.8rem", color: "var(--muted)" }}>{a.message}</div></td>
                <td>{a.location ?? "—"}</td>
                <td>{a.createdBy.name}</td>
                <td><span className={`badge ${a.status === "OPEN" ? "warn" : "ok"}`}>{a.status}</span></td>
                {isStaff && (
                  <td>
                    {a.status === "OPEN" && (
                      <form action={resolveAlert}>
                        <input type="hidden" name="id" value={a.id} />
                        <button className="ghost">Resolve</button>
                      </form>
                    )}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
