/**
 * Shared filter model: every listing page in Campus Hub supports
 * sorting/filtering by programme, level, session, matric number and name.
 * Parse them once from URL search params.
 */
export type PortalFilters = {
  programmeId?: string;
  level?: number;
  sessionId?: string;
  matricNo?: string;
  name?: string;
  sort?: string;
};

export function parseFilters(searchParams: Record<string, string | string[] | undefined>): PortalFilters {
  const s = (k: string) => {
    const v = searchParams[k];
    const val = Array.isArray(v) ? v[0] : v;
    return val && val.trim() !== "" ? val.trim() : undefined;
  };
  const level = s("level");
  return {
    programmeId: s("programmeId"),
    level: level ? Number(level) : undefined,
    sessionId: s("sessionId"),
    matricNo: s("matricNo"),
    name: s("name"),
    sort: s("sort"),
  };
}

/** Prisma where fragment for models related to a Student. */
export function studentWhere(f: PortalFilters) {
  return {
    ...(f.programmeId ? { programmeId: f.programmeId } : {}),
    ...(f.level ? { level: f.level } : {}),
    ...(f.matricNo ? { matricNo: { contains: f.matricNo } } : {}),
    ...(f.name ? { name: { contains: f.name } } : {}),
  };
}
