import * as XLSX from "xlsx";
import { parseTimetableXlsx, parseScoreSheetXlsx } from "../src/lib/parse-files";
import { getTenantDb } from "../src/lib/tenant";
import { runProgression } from "../src/lib/progression";
import { prisma } from "../src/lib/db";

async function main() {
  // 1. Timetable xlsx parsing (admin's upload format)
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([
    ["DAY", "TIME", "COURSE", "TITLE", "LECTURER", "VENUE"],
    ["MONDAY", "8:00 - 10:00", "CSC 101", "Introduction to Computing", "Dr. Adaeze Okafor", "LT 1"],
    ["", "10:00 - 12:00", "MTH 101", "General Mathematics I", "Mrs. Grace Eze", "Hall B"],
    ["TUESDAY", "9:00 - 11:00", "CSC 102", "Programming Fundamentals", "Mr. Tunde Bello", "Lab 2"],
  ]);
  XLSX.utils.book_append_sheet(wb, ws, "100L First Semester");
  const ttBuf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
  const entries = parseTimetableXlsx(ttBuf as Buffer);
  console.log("Timetable parse:", JSON.stringify(entries, null, 1));

  // 2. Score sheet parsing (RCM score-sheet-like format)
  const wb2 = XLSX.utils.book_new();
  const ws2 = XLSX.utils.aoa_to_sheet([
    ["S/N", "MATRIC NO", "NAME OF STUDENT", "CA (30)", "EXAM (70)", "TOTAL (100)"],
    [1, "RCM/25/001", "Chinonso Ibe", 25, 55, 80],
    [2, "RCM/25/002", "Fatima Yusuf", 18, 40, 58],
  ]);
  XLSX.utils.book_append_sheet(wb2, ws2, "Sheet1");
  const scoreBuf = XLSX.write(wb2, { type: "buffer", bookType: "xlsx" });
  console.log("Score sheet parse:", parseScoreSheetXlsx(scoreBuf as Buffer));

  // 3. Progression automation for RCM
  const inst = await prisma.institution.findUnique({ where: { code: "RCM" } });
  const session = await prisma.academicSession.findFirst({ where: { institutionId: inst!.id } });
  const db = getTenantDb(inst!.id);
  const summary = await runProgression(db, session!.id, inst!.id, inst!.code);
  console.log("Progression summary:", summary);
  const students = await db.student.findMany({ select: { matricNo: true, level: true, status: true, cgpa: true } });
  console.log(students);
}

main().finally(() => prisma.$disconnect());
