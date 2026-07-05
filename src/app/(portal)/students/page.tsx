import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { parseFilters, studentWhere } from "@/lib/filters";
import { FilterBar } from "@/components/FilterBar";

const badge = (status: string) =>
  status === "GRADUATED" || status === "CERTIFIED" ? "ok" : status === "PROBATION" ? "warn" : status === "WITHDRAWN" ? "bad" : "info";

export default async function StudentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { session, db } = await requireSession();
  const filters = parseFilters(await searchParams);
  const where = {
    ...studentWhere(filters),
    ...(session.role === "STUDENT" ? { id: session.studentId ?? "" } : {}),
  };
  const [students, programmes] = await Promise.all([
    db.student.findMany({
      where,
      include: { programme: true },
      orderBy:
        filters.sort === "name" ? { name: "asc" } : filters.sort === "cgpa" ? { cgpa: "desc" } : { matricNo: "asc" },
      take: 200,
    }),
    db.programme.findMany({ orderBy: { name: "asc" } }),
  ]);
  return (
    <div>
      <h1>Students</h1>
      <p className="sub">{students.length} shown — filter or sort by programme, level, matric number or name.</p>
      <FilterBar action="/students" filters={filters} programmes={programmes} showSession={false} />
      <div className="card">
        <table className="data">
          <thead>
            <tr>
              <th><a href="?sort=matric">Matric No</a></th>
              <th><a href="?sort=name">Name</a></th>
              <th>Programme</th>
              <th>Level</th>
              <th><a href="?sort=cgpa">CGPA</a></th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {students.map((s) => (
              <tr key={s.id}>
                <td>{s.matricNo}</td>
                <td>{s.name}</td>
                <td>{s.programme.name}</td>
                <td>{s.level}</td>
                <td>{s.cgpa?.toFixed(2) ?? "—"}</td>
                <td><span className={`badge ${badge(s.status)}`}>{s.status}</span></td>
                <td><Link href={`/transcripts/${s.id}`}>Transcript</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
