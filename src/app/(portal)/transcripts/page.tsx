import Link from "next/link";
import { requireSession } from "@/lib/auth";
import { parseFilters, studentWhere } from "@/lib/filters";
import { FilterBar } from "@/components/FilterBar";

export default async function TranscriptsIndex({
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
    db.student.findMany({ where, include: { programme: true, _count: { select: { enrollments: true } } }, orderBy: { matricNo: "asc" }, take: 200 }),
    db.programme.findMany({ orderBy: { name: "asc" } }),
  ]);
  return (
    <div>
      <h1>Campus Hub Transcript Generator</h1>
      <p className="sub">Generate an official academic transcript for any student. Use your browser&apos;s Print → Save as PDF for a signed copy.</p>
      <FilterBar action="/transcripts" filters={filters} programmes={programmes} showSession={false} />
      <div className="card">
        <table className="data">
          <thead>
            <tr><th>Matric No</th><th>Name</th><th>Programme</th><th>Courses graded</th><th></th></tr>
          </thead>
          <tbody>
            {students.map((s) => (
              <tr key={s.id}>
                <td>{s.matricNo}</td>
                <td>{s.name}</td>
                <td>{s.programme.name}</td>
                <td>{s._count.enrollments}</td>
                <td><Link className="btn ghost" href={`/transcripts/${s.id}`}>Generate transcript</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
