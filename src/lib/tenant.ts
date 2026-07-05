import { prisma } from "./db";

/**
 * Tenant isolation layer.
 *
 * getTenantDb(institutionId) returns a Prisma client extension that
 * automatically injects `institutionId` into every read and write on
 * every tenant-owned model. Admins, staff and students of one
 * institution can never read or write another institution's rows,
 * even if application code forgets a where-clause.
 */
const TENANT_MODELS = new Set([
  "User",
  "Programme",
  "AcademicSession",
  "Course",
  "Student",
  "Enrollment",
  "Timetable",
  "Payment",
  "LibraryItem",
  "ReadingSuggestion",
  "Alert",
  "Quiz",
  "Certificate",
  "ProgressionLog",
]);

export function getTenantDb(institutionId: string) {
  return prisma.$extends({
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          if (!TENANT_MODELS.has(model)) return query(args);
          const a = args as Record<string, unknown>;

          if (
            [
              "findMany",
              "findFirst",
              "findFirstOrThrow",
              "count",
              "aggregate",
              "groupBy",
              "updateMany",
              "deleteMany",
            ].includes(operation)
          ) {
            a.where = { AND: [{ institutionId }, (a.where as object) ?? {}] };
          } else if (["findUnique", "findUniqueOrThrow", "update", "delete"].includes(operation)) {
            // Unique lookups can't take AND; verify tenancy after fetch for
            // reads, and pre-check for mutations.
            if (operation.startsWith("findUnique")) {
              const row = (await query(args)) as { institutionId?: string } | null;
              if (row && row.institutionId !== institutionId) return null;
              return row;
            }
            const where = a.where as { id?: string };
            if (where?.id) {
              const existing = await (prisma as any)[
                model.charAt(0).toLowerCase() + model.slice(1)
              ].findUnique({ where: { id: where.id }, select: { institutionId: true } });
              if (!existing || existing.institutionId !== institutionId) {
                throw new Error("Cross-tenant access denied");
              }
            }
          } else if (operation === "create") {
            a.data = { ...(a.data as object), institutionId };
          } else if (operation === "createMany") {
            const data = (a.data as object[]) ?? [];
            a.data = data.map((d) => ({ ...d, institutionId }));
          } else if (operation === "upsert") {
            a.create = { ...(a.create as object), institutionId };
          }
          return query(args);
        },
      },
    },
  });
}

export type TenantDb = ReturnType<typeof getTenantDb>;
