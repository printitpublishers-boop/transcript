import { PrismaClient } from "@prisma/client";

// Raw client. Do NOT query domain tables with this directly from pages —
// use getTenantDb() from tenant.ts so every query is institution-scoped.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = globalForPrisma.prisma ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
