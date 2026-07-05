import { revalidatePath } from "next/cache";
import { requireRole, requireSession } from "@/lib/auth";
import { parseFilters } from "@/lib/filters";
import { FilterBar } from "@/components/FilterBar";

function isoWeekLabel(d = new Date()) {
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

async function addItem(formData: FormData) {
  "use server";
  const { session, db } = await requireRole(["ADMIN", "STAFF"]);
  const url = String(formData.get("url"));
  await db.libraryItem.create({
    data: {
      institutionId: session.institutionId,
      type: url.toLowerCase().endsWith(".pdf") ? "PDF" : "LINK",
      title: String(formData.get("title")),
      author: String(formData.get("author") ?? "") || null,
      url,
      programmeId: String(formData.get("programmeId") ?? "") || null,
      level: Number(formData.get("level")) || null,
    },
  });
  revalidatePath("/library");
}

async function suggestThisWeek(formData: FormData) {
  "use server";
  const { session, db } = await requireRole(["ADMIN", "STAFF"]);
  await db.readingSuggestion.create({
    data: {
      institutionId: session.institutionId,
      programmeId: String(formData.get("programmeId")),
      level: Number(formData.get("level")),
      weekLabel: isoWeekLabel(),
      libraryItemId: String(formData.get("libraryItemId")),
      note: String(formData.get("note") ?? "") || null,
    },
  });
  revalidatePath("/library");
}

export default async function LibraryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { session, db } = await requireSession();
  const filters = parseFilters(await searchParams);
  const week = isoWeekLabel();
  const [items, programmes, suggestions] = await Promise.all([
    db.libraryItem.findMany({
      where: {
        AND: [
          filters.programmeId ? { OR: [{ programmeId: filters.programmeId }, { programmeId: null }] } : {},
          filters.level ? { OR: [{ level: filters.level }, { level: null }] } : {},
          filters.name ? { title: { contains: filters.name } } : {},
        ],
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
    db.programme.findMany({ orderBy: { name: "asc" } }),
    db.readingSuggestion.findMany({
      where: { weekLabel: week },
      include: { libraryItem: true, programme: true },
    }),
  ]);
  const isStaff = session.role !== "STUDENT";
  return (
    <div>
      <h1>e-Library</h1>
      <p className="sub">Downloadable PDFs and curated web materials, with weekly reading suggestions per programme and level.</p>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>This week&apos;s suggested reading ({week})</h2>
        {suggestions.length === 0 ? (
          <p className="sub">No suggestions posted for this week yet.</p>
        ) : (
          <table className="data">
            <thead><tr><th>Programme</th><th>Level</th><th>Material</th><th>Note</th></tr></thead>
            <tbody>
              {suggestions.map((s) => (
                <tr key={s.id}>
                  <td>{s.programme.name}</td>
                  <td>{s.level}</td>
                  <td><a href={s.libraryItem.url} target="_blank">{s.libraryItem.title}</a> <span className="badge info">{s.libraryItem.type}</span></td>
                  <td>{s.note ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {isStaff && (
        <div className="card no-print">
          <h2 style={{ marginTop: 0 }}>Add material</h2>
          <form className="inline" action={addItem}>
            <label className="f">Title<input name="title" required /></label>
            <label className="f">Author<input name="author" /></label>
            <label className="f">URL (PDF link or web page)<input name="url" required placeholder="https://…" /></label>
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
            <button>Add</button>
          </form>
          <h2>Post this week&apos;s suggestion</h2>
          <form className="inline" action={suggestThisWeek}>
            <label className="f">Programme
              <select name="programmeId" required>
                {programmes.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
            <label className="f">Level
              <select name="level" required>
                {[100, 200, 300, 400, 500].map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
            </label>
            <label className="f">Material
              <select name="libraryItemId" required>
                {items.map((i) => <option key={i.id} value={i.id}>{i.title}</option>)}
              </select>
            </label>
            <label className="f">Note<input name="note" placeholder="Why this, this week?" /></label>
            <button>Suggest</button>
          </form>
        </div>
      )}

      <FilterBar action="/library" filters={filters} programmes={programmes} showSession={false} />
      <div className="card">
        <table className="data">
          <thead><tr><th>Title</th><th>Author</th><th>Type</th><th>Scope</th><th></th></tr></thead>
          <tbody>
            {items.map((i) => (
              <tr key={i.id}>
                <td>{i.title}</td>
                <td>{i.author ?? "—"}</td>
                <td><span className={`badge ${i.type === "PDF" ? "ok" : "info"}`}>{i.type}</span></td>
                <td>{i.level ? `${i.level} level` : "All levels"}</td>
                <td><a href={i.url} target="_blank">{i.type === "PDF" ? "Download" : "Open"}</a></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
