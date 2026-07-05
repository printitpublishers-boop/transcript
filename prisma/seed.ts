import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import fs from "node:fs";
import path from "node:path";

const prisma = new PrismaClient();

function gradeOf(total: number) {
  if (total >= 70) return { grade: "A", point: 5 };
  if (total >= 60) return { grade: "B", point: 4 };
  if (total >= 50) return { grade: "C", point: 3 };
  if (total >= 45) return { grade: "D", point: 2 };
  if (total >= 40) return { grade: "E", point: 1 };
  return { grade: "F", point: 0 };
}

type CurriculumRow = {
  programmeCode: string;
  track: string;
  level: number;
  semester: string;
  code: string;
  title: string;
  units: number;
  isCore: boolean;
};

// The five RCM programmes; curricula come from prisma/rcm-curriculum.json
// (parsed from RCM_All_Programmes_Curriculum.docx by scripts/parse-curriculum.ts).
const RCM_PROGRAMMES = [
  {
    code: "PGD",
    name: "Dual Postgraduate Diploma in Missiology and Christian Religious Studies",
    degreeAwarded: "PGD Missiology (RCM) & PGD Christian Religious Studies (RUN)",
    durationYears: 2, // 700 level + following-session semester (800)
  },
  {
    code: "BA",
    name: "Dual Bachelor of Arts Degree in Christian Religious Studies",
    degreeAwarded: "B.A. Christian Religious Studies (BMAS & CCMAS)",
    durationYears: 4,
  },
  {
    code: "DIP",
    name: "Dual Diploma in Missiology and Christian Religious Studies",
    degreeAwarded: "Diploma in Missiology & Christian Religious Studies",
    durationYears: 2,
  },
  {
    code: "ADIP",
    name: "Advanced Diploma in Missiology",
    degreeAwarded: "Advanced Diploma in Cross-Cultural Missions",
    durationYears: 2, // 300 level + following-session semester (400)
  },
  {
    code: "CERT",
    name: "Foundational Certificate in Cross-Cultural Missions",
    degreeAwarded: "Certificate in Cross-Cultural Missions",
    durationYears: 2,
  },
];

async function seedRCM() {
  const inst = await prisma.institution.create({
    data: {
      name: "The Redeemed College of Missions",
      code: "RCM",
      motto: "In Affiliation with Redeemer's University, Ede",
      address: "P.M.B. 220, Ede, Osun State, Nigeria",
      brandColor: "#7f1d1d",
    },
  });
  const hash = await bcrypt.hash("password123", 10);

  const curriculum: CurriculumRow[] = JSON.parse(
    fs.readFileSync(path.join(__dirname, "rcm-curriculum.json"), "utf8")
  );

  const programmes = new Map<string, { id: string }>();
  for (const p of RCM_PROGRAMMES) {
    const rows = curriculum.filter((r) => r.programmeCode === p.code);
    const coreUnits = rows.filter((r) => r.isCore).reduce((a, r) => a + r.units, 0);
    const prog = await prisma.programme.create({
      data: {
        institutionId: inst.id,
        name: p.name,
        code: p.code,
        durationYears: p.durationYears,
        degreeAwarded: p.degreeAwarded,
        minCreditsForGraduation: coreUnits,
        minCGPA: 1.0,
      },
    });
    programmes.set(p.code, prog);
    await prisma.course.createMany({
      data: rows.map((r) => ({
        institutionId: inst.id,
        programmeId: prog.id,
        code: r.code,
        title: r.title,
        creditUnits: r.units,
        level: r.level,
        semester: r.semester,
        isCore: r.isCore,
        track: r.track,
      })),
    });
    console.log(`  ${p.code}: ${rows.length} courses (min credits ${coreUnits})`);
  }

  const currentSession = await prisma.academicSession.create({
    data: { institutionId: inst.id, name: "2025/2026", isCurrent: true },
  });

  // Demo students in the B.A programme (real students arrive via the
  // long-format score-sheet import on the Results page).
  const ba = programmes.get("BA")!;
  const studentDefs = [
    { matric: "25SBA001", name: "OHAZULIKE Emmanuel Anthony", level: 100 },
    { matric: "25SBA002", name: "ADESINA Ruth Oluwaseun", level: 100 },
    { matric: "24SBA003", name: "OKONKWO Peter Chidi", level: 200 },
  ];
  const students: Array<{ id: string; name: string; level: number }> = [];
  for (const s of studentDefs) {
    const row = await prisma.student.create({
      data: {
        institutionId: inst.id,
        programmeId: ba.id,
        matricNo: s.matric,
        name: s.name,
        level: s.level,
        status: "ACTIVE",
        admissionYear: 2025,
      },
    });
    students.push({ id: row.id, name: s.name, level: s.level });
  }

  // Score the demo students on their level's BMAS-track first-semester courses.
  const baCourses = await prisma.course.findMany({
    where: { programmeId: ba.id, track: "BMAS", semester: "FIRST" },
  });
  let base = 47;
  for (const st of students) {
    for (const c of baCourses.filter((c) => c.level <= st.level).slice(0, 10)) {
      const total = Math.min(92, base + Math.floor(Math.random() * 35));
      const { grade, point } = gradeOf(total);
      await prisma.enrollment.create({
        data: {
          institutionId: inst.id,
          studentId: st.id,
          courseId: c.id,
          sessionId: currentSession.id,
          semester: c.semester,
          ca: Math.round(total * 0.3),
          exam: total - Math.round(total * 0.3),
          total,
          grade,
          gradePoint: point,
          submittedBy: "Seeded demo",
          submittedAt: new Date(),
        },
      });
      base = ((base + 9) % 50) + 42;
    }
  }

  const admin = await prisma.user.create({
    data: {
      institutionId: inst.id,
      role: "ADMIN",
      name: "RCM Registrar",
      email: "admin@demo.edu",
      passwordHash: hash,
    },
  });
  await prisma.user.create({
    data: {
      institutionId: inst.id,
      role: "STAFF",
      name: "Dr. Adaeze Okafor",
      email: "staff@demo.edu",
      passwordHash: hash,
    },
  });
  await prisma.user.create({
    data: {
      institutionId: inst.id,
      role: "STUDENT",
      name: students[0].name,
      email: "student@demo.edu",
      passwordHash: hash,
      studentId: students[0].id,
    },
  });

  // Demo timetable (B.A 100L, first semester) — feeds the Score Register.
  const tt = await prisma.timetable.create({
    data: {
      institutionId: inst.id,
      programmeId: ba.id,
      sessionId: currentSession.id,
      level: 100,
      semester: "FIRST",
      name: "First Semester Timetable",
      sourceFileName: "seeded-demo",
    },
  });
  await prisma.timetableEntry.createMany({
    data: [
      { timetableId: tt.id, day: "MONDAY", startTime: "9:00", endTime: "11:00", courseCode: "CRS 101", courseTitle: "Intro to History of Israel & Archaeology", lecturerName: "Dr. Adaeze Okafor", venue: "LT 1" },
      { timetableId: tt.id, day: "TUESDAY", startTime: "12:00", endTime: "14:00", courseCode: "GST 101", courseTitle: "Use of English I", lecturerName: "Mrs. Grace Eze", venue: "Hall B" },
      { timetableId: tt.id, day: "WEDNESDAY", startTime: "9:00", endTime: "11:00", courseCode: "BAM 101", courseTitle: "Introductory Missions", lecturerName: "Rev. Samuel Adeboye", venue: "LT 2" },
    ],
  });

  await prisma.payment.create({
    data: {
      institutionId: inst.id,
      studentId: students[0].id,
      receiptNo: "CH-2026-RCM-00001",
      purpose: "Transcript Fee",
      amount: 15000,
      method: "ONLINE",
      reference: "PAY-RCM-1",
    },
  });

  const item = await prisma.libraryItem.create({
    data: {
      institutionId: inst.id,
      type: "LINK",
      title: "Transforming Mission: Paradigm Shifts in Theology of Mission",
      author: "David J. Bosch",
      url: "https://archive.org/details/transformingmiss0000bosc",
      programmeId: ba.id,
      level: 100,
    },
  });
  const weekLabel = (() => {
    const d = new Date();
    const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const dayNum = date.getUTCDay() || 7;
    date.setUTCDate(date.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
    const week = Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
    return `${date.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
  })();
  await prisma.readingSuggestion.create({
    data: {
      institutionId: inst.id,
      programmeId: ba.id,
      level: 100,
      weekLabel,
      note: "Foundation reading for Introductory Missions (BAM 101).",
      libraryItemId: item.id,
    },
  });

  await prisma.quiz.create({
    data: {
      institutionId: inst.id,
      title: "Missions Foundations Quiz",
      programmeId: ba.id,
      level: 100,
      questionsJson: JSON.stringify([
        { q: "Which apostle is known as the apostle to the Gentiles?", options: ["Peter", "Paul", "John"], answerIndex: 1 },
        { q: "The Great Commission is recorded in…", options: ["Matthew 28", "Genesis 1", "Psalm 23"], answerIndex: 0 },
        { q: "ATR stands for…", options: ["African Traditional Religion", "Ancient Text Reading", "Apostolic Teaching Rule"], answerIndex: 0 },
      ]),
    },
  });

  await prisma.alert.create({
    data: {
      institutionId: inst.id,
      type: "INFO",
      title: "Semester begins",
      message: "First semester lectures start Monday. Check your timetable on Campus Hub.",
      createdById: admin.id,
      status: "RESOLVED",
      resolvedAt: new Date(),
    },
  });

  console.log("Seeded The Redeemed College of Missions (RCM)");
}

// Small second institution proving tenant isolation.
async function seedUnity() {
  const inst = await prisma.institution.create({
    data: {
      name: "Unity Polytechnic",
      code: "UNITY",
      motto: "Skills for Nationhood",
      brandColor: "#0f766e",
      address: "P.M.B. 100, University Road",
    },
  });
  const hash = await bcrypt.hash("password123", 10);
  const session = await prisma.academicSession.create({
    data: { institutionId: inst.id, name: "2025/2026", isCurrent: true },
  });
  const prog = await prisma.programme.create({
    data: {
      institutionId: inst.id,
      name: "Computer Science",
      code: "CSC",
      durationYears: 4,
      degreeAwarded: "B.Sc. Computer Science",
      minCreditsForGraduation: 24,
      minCGPA: 1.0,
    },
  });
  const course = await prisma.course.create({
    data: {
      institutionId: inst.id,
      programmeId: prog.id,
      code: "CSC 101",
      title: "Introduction to Computing",
      creditUnits: 3,
      level: 100,
      semester: "FIRST",
      lecturerName: "Dr. Tunde Bello",
    },
  });
  const student = await prisma.student.create({
    data: {
      institutionId: inst.id,
      programmeId: prog.id,
      matricNo: "UP/25/001",
      name: "Fatima Yusuf",
      level: 100,
      status: "ACTIVE",
    },
  });
  await prisma.enrollment.create({
    data: {
      institutionId: inst.id,
      studentId: student.id,
      courseId: course.id,
      sessionId: session.id,
      semester: "FIRST",
      total: 72,
      grade: "A",
      gradePoint: 5,
      submittedBy: "Dr. Tunde Bello",
      submittedAt: new Date(),
    },
  });
  await prisma.user.create({
    data: { institutionId: inst.id, role: "ADMIN", name: "UNITY Registrar", email: "admin@demo.edu", passwordHash: hash },
  });
  console.log("Seeded Unity Polytechnic (UNITY)");
}

async function main() {
  await seedRCM();
  await seedUnity();
  console.log("\nLogins (password: password123)");
  console.log("  RCM   admin@demo.edu / staff@demo.edu / student@demo.edu");
  console.log("  UNITY admin@demo.edu");
  console.log("Same emails in both institutions — each login only sees its own institution.");
}

main().finally(() => prisma.$disconnect());
