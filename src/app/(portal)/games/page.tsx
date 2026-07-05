import Link from "next/link";
import { revalidatePath } from "next/cache";
import { requireRole, requireSession } from "@/lib/auth";

async function createQuiz(formData: FormData) {
  "use server";
  const { session, db } = await requireRole(["ADMIN", "STAFF"]);
  const lines = String(formData.get("questions"))
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  // Format per line: Question? | option1 ; option2 ; option3 | correctIndex(1-based)
  const questions = lines
    .map((line) => {
      const [q, opts, ans] = line.split("|").map((s) => s.trim());
      if (!q || !opts) return null;
      const options = opts.split(";").map((o) => o.trim()).filter(Boolean);
      const answerIndex = Math.min(Math.max((Number(ans) || 1) - 1, 0), options.length - 1);
      return { q, options, answerIndex };
    })
    .filter(Boolean);
  if (!questions.length) return;
  await db.quiz.create({
    data: {
      institutionId: session.institutionId,
      title: String(formData.get("title")),
      programmeId: String(formData.get("programmeId") ?? "") || null,
      level: Number(formData.get("level")) || null,
      questionsJson: JSON.stringify(questions),
    },
  });
  revalidatePath("/games");
}

export default async function GamesPage() {
  const { session, db } = await requireSession();
  const [quizzes, programmes, attempts] = await Promise.all([
    db.quiz.findMany({ orderBy: { title: "asc" } }),
    db.programme.findMany({ orderBy: { name: "asc" } }),
    session.studentId
      ? (async () => {
          const db2 = db as any;
          return db2.quizAttempt.findMany({
            where: { studentId: session.studentId },
            include: { quiz: true },
            orderBy: { takenAt: "desc" },
            take: 20,
          });
        })()
      : Promise.resolve([]),
  ]);
  const isStaff = session.role !== "STUDENT";
  return (
    <div>
      <h1>Games &amp; Quizzes</h1>
      <p className="sub">Educational quizzes and brain games for revision — scores are saved per student.</p>
      {isStaff && (
        <div className="card">
          <h2 style={{ marginTop: 0 }}>Create a quiz</h2>
          <form action={createQuiz}>
            <div className="inline">
              <label className="f">Title<input name="title" required /></label>
              <label className="f">Programme
                <select name="programmeId" defaultValue="">
                  <option value="">All</option>
                  {programmes.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </label>
              <label className="f">Level
                <select name="level" defaultValue="">
                  <option value="">All</option>
                  {[100, 200, 300, 400, 500].map((l) => <option key={l} value={l}>{l}</option>)}
                </select>
              </label>
            </div>
            <label className="f" style={{ display: "block", marginBottom: 8 }}>
              Questions — one per line: <code>Question? | option A ; option B ; option C | 2</code> (2 = correct option)
              <textarea name="questions" rows={4} style={{ width: "100%" }} required />
            </label>
            <button>Create quiz</button>
          </form>
        </div>
      )}
      <div className="grid cols3">
        {quizzes.map((q) => (
          <div className="card" key={q.id}>
            <strong>{q.title}</strong>
            <p className="sub">{JSON.parse(q.questionsJson).length} questions{q.level ? ` · ${q.level} level` : ""}</p>
            <Link className="btn" href={`/games/${q.id}`}>Play</Link>
          </div>
        ))}
        {quizzes.length === 0 && <p className="sub">No quizzes yet.</p>}
      </div>
      {attempts.length > 0 && (
        <>
          <h2>Your recent attempts</h2>
          <div className="card">
            <table className="data">
              <thead><tr><th>Quiz</th><th>Score</th><th>When</th></tr></thead>
              <tbody>
                {attempts.map((a: any) => (
                  <tr key={a.id}><td>{a.quiz.title}</td><td>{a.score}/{a.total}</td><td>{new Date(a.takenAt).toLocaleString()}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
