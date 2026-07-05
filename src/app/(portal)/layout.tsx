import Link from "next/link";
import { redirect } from "next/navigation";
import { destroySession, requireSession } from "@/lib/auth";

async function logout() {
  "use server";
  await destroySession();
  redirect("/login");
}

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const { session } = await requireSession();
  const isStaff = session.role === "ADMIN" || session.role === "STAFF";
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="logo">
          Campus Hub
          <small>{session.institutionName}</small>
        </div>
        <Link href="/dashboard">Dashboard</Link>
        <div className="section">Academics</div>
        <Link href="/students">Students</Link>
        <Link href="/results">Results</Link>
        <Link href="/transcripts">Transcripts</Link>
        {isStaff && <Link href="/register">Score Register</Link>}
        {isStaff && <Link href="/timetables">Timetables</Link>}
        {isStaff && <Link href="/progression">Progression</Link>}
        {isStaff && <Link href="/analysis">AI Analysis</Link>}
        <div className="section">Campus Life</div>
        <Link href="/payments">Payments</Link>
        <Link href="/library">e-Library</Link>
        <Link href="/games">Games &amp; Quizzes</Link>
        <Link href="/alerts">School Alert</Link>
        <div className="section" />
        <form action={logout}>
          <button className="ghost" style={{ width: "100%", background: "transparent", color: "#cdd5e8", borderColor: "#39415e" }}>
            Sign out — {session.name.split(" ")[0]}
          </button>
        </form>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
