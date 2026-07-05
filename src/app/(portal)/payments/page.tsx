import Link from "next/link";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { parseFilters, studentWhere } from "@/lib/filters";
import { FilterBar } from "@/components/FilterBar";

async function recordPayment(formData: FormData) {
  "use server";
  const { session, db } = await requireSession();
  const studentId = String(formData.get("studentId"));
  if (session.role === "STUDENT" && session.studentId !== studentId) return;
  const count = await db.payment.count();
  await db.payment.create({
    data: {
      institutionId: session.institutionId,
      studentId,
      purpose: String(formData.get("purpose")),
      amount: Number(formData.get("amount")),
      method: String(formData.get("method") ?? "ONLINE"),
      receiptNo: `CH-${new Date().getFullYear()}-${String(count + 1).padStart(5, "0")}`,
      reference: `PAY-${Date.now()}`,
    },
  });
  revalidatePath("/payments");
}

export default async function PaymentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { session, db } = await requireSession();
  const filters = parseFilters(await searchParams);
  const studentScope = session.role === "STUDENT" ? { id: session.studentId ?? "" } : {};
  const [payments, students, programmes] = await Promise.all([
    db.payment.findMany({
      where: { student: { ...studentWhere(filters), ...studentScope } },
      include: { student: { include: { programme: true } } },
      orderBy: { paidAt: "desc" },
      take: 200,
    }),
    db.student.findMany({ where: studentScope, orderBy: { matricNo: "asc" }, take: 500 }),
    db.programme.findMany({ orderBy: { name: "asc" } }),
  ]);
  return (
    <div>
      <h1>Payments</h1>
      <p className="sub">Every payment automatically generates a Campus Hub-branded receipt.</p>
      <div className="card no-print">
        <h2 style={{ marginTop: 0 }}>Record a payment</h2>
        <form className="inline" action={recordPayment}>
          <label className="f">Student
            <select name="studentId" required>
              {students.map((s) => <option key={s.id} value={s.id}>{s.matricNo} — {s.name}</option>)}
            </select>
          </label>
          <label className="f">Purpose
            <select name="purpose" required>
              <option>Tuition</option><option>Acceptance Fee</option><option>Exam Fee</option>
              <option>Transcript Fee</option><option>Convocation Fee</option><option>Other</option>
            </select>
          </label>
          <label className="f">Amount (₦)
            <input name="amount" type="number" min="0" step="0.01" required />
          </label>
          <label className="f">Method
            <select name="method"><option>ONLINE</option><option>BANK</option><option>CASH</option></select>
          </label>
          <button>Pay &amp; generate receipt</button>
        </form>
      </div>
      <FilterBar action="/payments" filters={filters} programmes={programmes} showSession={false} />
      <div className="card">
        <table className="data">
          <thead>
            <tr><th>Receipt No</th><th>Matric No</th><th>Student</th><th>Purpose</th><th>Amount</th><th>Date</th><th></th></tr>
          </thead>
          <tbody>
            {payments.map((p) => (
              <tr key={p.id}>
                <td>{p.receiptNo}</td>
                <td>{p.student.matricNo}</td>
                <td>{p.student.name}</td>
                <td>{p.purpose}</td>
                <td>₦{p.amount.toLocaleString()}</td>
                <td>{p.paidAt.toLocaleDateString()}</td>
                <td><Link href={`/payments/${p.id}/receipt`}>View receipt</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
