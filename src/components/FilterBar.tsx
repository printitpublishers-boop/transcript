import type { PortalFilters } from "@/lib/filters";

/**
 * The universal Campus Hub filter bar: programme, level, session,
 * matric number and name — available on every data page.
 */
export function FilterBar({
  action,
  filters,
  programmes,
  sessions,
  levels = [100, 200, 300, 400, 500, 600],
  showSession = true,
}: {
  action: string;
  filters: PortalFilters;
  programmes: Array<{ id: string; name: string }>;
  sessions?: Array<{ id: string; name: string }>;
  levels?: number[];
  showSession?: boolean;
}) {
  return (
    <form className="filterbar no-print" method="get" action={action}>
      <label className="f">
        Programme
        <select name="programmeId" defaultValue={filters.programmeId ?? ""}>
          <option value="">All programmes</option>
          {programmes.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label className="f">
        Level
        <select name="level" defaultValue={filters.level ?? ""}>
          <option value="">All levels</option>
          {levels.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>
      </label>
      {showSession && sessions && (
        <label className="f">
          Session
          <select name="sessionId" defaultValue={filters.sessionId ?? ""}>
            <option value="">All sessions</option>
            {sessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="f">
        Matric No
        <input name="matricNo" defaultValue={filters.matricNo ?? ""} placeholder="Search matric no" />
      </label>
      <label className="f">
        Name
        <input name="name" defaultValue={filters.name ?? ""} placeholder="Search name" />
      </label>
      <button>Filter</button>
    </form>
  );
}
