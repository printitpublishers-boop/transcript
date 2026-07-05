/**
 * CLI import of a long-format score sheet into an institution.
 * Usage: npx tsx scripts/import-real-scores.ts <file.xlsx> [institutionCode] [programmeCode]
 */
import fs from "node:fs";
import { prisma } from "../src/lib/db";
import { getTenantDb } from "../src/lib/tenant";
import { parseLongScoreSheet } from "../src/lib/parse-files";
import { importLongScoreSheet } from "../src/lib/import-scores";

async function main() {
  const [file, instCode = "RCM", progCode = "PGD"] = process.argv.slice(2);
  if (!file) throw new Error("usage: tsx scripts/import-real-scores.ts <file.xlsx> [inst] [prog]");
  const inst = await prisma.institution.findUnique({ where: { code: instCode } });
  if (!inst) throw new Error(`institution ${instCode} not found`);
  const prog = await prisma.programme.findFirst({
    where: { institutionId: inst.id, code: progCode },
  });
  if (!prog) throw new Error(`programme ${progCode} not found`);

  const rows = parseLongScoreSheet(fs.readFileSync(file));
  console.log(`Parsed ${rows.length} score rows`);
  const db = getTenantDb(inst.id);
  const t0 = Date.now();
  const summary = await importLongScoreSheet(db, inst.id, prog.id, rows, "Bulk import");
  console.log(`Done in ${((Date.now() - t0) / 1000).toFixed(1)}s`, summary);
}

main().finally(() => prisma.$disconnect());
