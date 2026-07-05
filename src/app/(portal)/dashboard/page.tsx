import Link from "next/link";
import { requireSession } from "@/lib/auth";

export default async function Dashboard() {
  const { session, db } = await requireSession();
  const [students, programmes, graduates, openAlerts, payments, pendingScores] = await Promise.all([
    db.student.count(),
    db.programme.count(),
    db.student.count({ where: { status: { in: ["GRADUATED", "CERTIFIED"] } } }),
    db.alert.count({ where: { status: "OPEN" } }),
    db.payment.aggregate({ _sum: { amount: true } }),
    db.enrollment.count({ where: { total: null } }),
  ]);
  return (
    <div>
      <h1>{session.institutionName}</h1>
      <p className="sub">
        Signed in as {session.name} ({session.role.toLowerCase()}) — data shown is your
        institution&apos;s only.
      </p>
      <div className="grid cols3">
        <div className="card"><div className="stat">{students}</div><div className="stat-label">Students</div></div>
        <div className="card"><div className="stat">{programmes}</div><div className="stat-label">Programmes</div></div>
        <div className="card"><div className="stat">{graduates}</div><div className="stat-label">Graduates</div></div>
        <div className="card"><div className="stat">{pendingScores}</div><div className="stat-label">Scores awaiting entry</div></div>
        <div className="card"><div className="stat">₦{(payments._sum.amount ?? 0).toLocaleString()}</div><div className="stat-label">Payments received</div></div>
        <div className="card">
          <div className="stat" style={{ color: openAlerts ? "var(--bad)" : "var(--ok)" }}>{openAlerts}</div>
          <div className="stat-label"><Link href="/alerts">Open security alerts</Link></div>
        </div>
      </div>
      <h2>Quick actions</h2>
      <div className="card">
        <p>
          <Link href="/results">Enter or import results</Link> ·{" "}
          <Link href="/register">Check lecturer score register</Link> ·{" "}
          <Link href="/progression">Run promotion &amp; graduation automation</Link> ·{" "}
          <Link href="/analysis">Generate AI results report</Link>
        </p>
      </div>
    </div>
  );
}
