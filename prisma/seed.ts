import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

function gradeOf(total: number) {
  if (total >= 70) return { grade: "A", point: 5 };
  if (total >= 60) return { grade: "B", point: 4 };
  if (total >= 50) return { grade: "C", point: 3 };
  if (total >= 45) return { grade: "D", point: 2 };
  if (total >= 40) return { grade: "E", point: 1 };
  return { grade: "F", point: 0 };
}

async function seedInstitution(opts: {
  name: string;
  code: string;
  motto: string;
  brandColor: string;
  matricPrefix: string;
}) {
  const inst = await prisma.institution.create({
    data: {
      name: opts.name,
      code: opts.code,
      motto: opts.motto,
      brandColor: opts.brandColor,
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
      minCreditsForGraduation: 24, // small demo curriculum
      minCGPA: 1.5,
    },
  });

  const theo = await prisma.programme.create({
    data: {
      institutionId: inst.id,
      name: "Theology",
      code: "THE",
      durationYears: 4,
      degreeAwarded: "B.Th.",
      minCreditsForGraduation: 24,
      minCGPA: 1.5,
    },
  });

  const courseDefs = [
    { code: `${opts.code}-CSC101`, title: "Introduction to Computing", units: 3, level: 100, sem: "FIRST", lect: "Dr. Adaeze Okafor" },
    { code: `${opts.code}-CSC102`, title: "Programming Fundamentals", units: 3, level: 100, sem: "SECOND", lect: "Mr. Tunde Bello" },
    { code: `${opts.code}-MTH101`, title: "General Mathematics I", units: 2, level: 100, sem: "FIRST", lect: "Mrs. Grace Eze" },
    { code: `${opts.code}-CSC201`, title: "Data Structures", units: 3, level: 200, sem: "FIRST", lect: "Dr. Adaeze Okafor" },
    { code: `${opts.code}-CSC202`, title: "Database Systems", units: 3, level: 200, sem: "SECOND", lect: "Prof. Sam Danladi" },
  ];
  const courses = [] as { id: string; code: string; level: number; sem: string; units: number; lect: string; title: string }[];
  for (const c of courseDefs) {
    const row = await prisma.course.create({
      data: {
        institutionId: inst.id,
        programmeId: prog.id,
        code: c.code,
        title: c.title,
        creditUnits: c.units,
        level: c.level,
        semester: c.sem,
        isCore: true,
        lecturerName: c.lect,
      },
    });
    courses.push({ id: row.id, ...c });
  }

  const studentDefs = [
    { matric: `${opts.matricPrefix}/25/001`, name: "Chinonso Ibe", level: 100 },
    { matric: `${opts.matricPrefix}/25/002`, name: "Fatima Yusuf", level: 100 },
    { matric: `${opts.matricPrefix}/24/003`, name: "Emeka Nwosu", level: 200 },
    { matric: `${opts.matricPrefix}/24/004`, name: "Blessing Adeyemi", level: 200 },
  ];
  const students = [] as { id: string; level: number; name: string }[];
  for (const s of studentDefs) {
    const row = await prisma.student.create({
      data: {
        institutionId: inst.id,
        programmeId: prog.id,
        matricNo: s.matric,
        name: s.name,
        level: s.level,
        status: "ACTIVE",
        admissionYear: 2024,
      },
    });
    students.push({ id: row.id, level: s.level, name: s.name });
  }

  // Score every 100-level student on 100-level courses etc.
  let base = 42;
  for (const st of students) {
    for (const c of courses.filter((c) => c.level <= st.level)) {
      const total = Math.min(95, base + Math.floor(Math.random() * 40));
      const { grade, point } = gradeOf(total);
      await prisma.enrollment.create({
        data: {
          institutionId: inst.id,
          studentId: st.id,
          courseId: c.id,
          sessionId: session.id,
          semester: c.sem,
          ca: Math.round(total * 0.3),
          exam: total - Math.round(total * 0.3),
          total,
          grade,
          gradePoint: point,
          submittedBy: c.lect,
          submittedAt: new Date(),
        },
      });
      base = (base + 7) % 55 + 40;
    }
  }

  const admin = await prisma.user.create({
    data: {
      institutionId: inst.id,
      role: "ADMIN",
      name: `${opts.code} Registrar`,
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

  // Timetable with lecturer names → feeds the Score Register.
  const tt = await prisma.timetable.create({
    data: {
      institutionId: inst.id,
      programmeId: prog.id,
      sessionId: session.id,
      level: 100,
      semester: "FIRST",
      name: "First Semester Timetable",
      sourceFileName: "seeded-demo.xlsx",
    },
  });
  await prisma.timetableEntry.createMany({
    data: [
      { timetableId: tt.id, day: "MONDAY", startTime: "9:00", endTime: "11:00", courseCode: `${opts.code}-CSC101`, courseTitle: "Introduction to Computing", lecturerName: "Dr. Adaeze Okafor", venue: "LT 1" },
      { timetableId: tt.id, day: "TUESDAY", startTime: "12:00", endTime: "14:00", courseCode: `${opts.code}-MTH101`, courseTitle: "General Mathematics I", lecturerName: "Mrs. Grace Eze", venue: "Hall B" },
    ],
  });

  await prisma.payment.create({
    data: {
      institutionId: inst.id,
      studentId: students[0].id,
      receiptNo: `CH-2026-${opts.code}-00001`,
      purpose: "Tuition",
      amount: 150000,
      method: "ONLINE",
      reference: `PAY-${opts.code}-1`,
    },
  });

  const item = await prisma.libraryItem.create({
    data: {
      institutionId: inst.id,
      type: "LINK",
      title: "Structure and Interpretation of Computer Programs",
      author: "Abelson & Sussman",
      url: "https://mitp-content-server.mit.edu/books/content/sectbyfn/books_pres_0/6515/sicp.zip/index.html",
      programmeId: prog.id,
      level: 100,
    },
  });
  await prisma.readingSuggestion.create({
    data: {
      institutionId: inst.id,
      programmeId: prog.id,
      level: 100,
      weekLabel: (() => {
        const d = new Date();
        const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
        const dayNum = date.getUTCDay() || 7;
        date.setUTCDate(date.getUTCDate() + 4 - dayNum);
        const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
        const week = Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
        return `${date.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
      })(),
      note: "Foundation reading for Programming Fundamentals.",
      libraryItemId: item.id,
    },
  });

  await prisma.quiz.create({
    data: {
      institutionId: inst.id,
      title: "Computing Basics Quiz",
      programmeId: prog.id,
      level: 100,
      questionsJson: JSON.stringify([
        { q: "What does CPU stand for?", options: ["Central Processing Unit", "Computer Power Unit", "Core Program Utility"], answerIndex: 0 },
        { q: "Binary 101 equals?", options: ["3", "5", "7"], answerIndex: 1 },
        { q: "Which is NOT a programming language?", options: ["Python", "HTML", "Java"], answerIndex: 1 },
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

  console.log(`Seeded ${opts.name} (${opts.code})`);
}

async function main() {
  await seedInstitution({
    name: "RCM College",
    code: "RCM",
    motto: "Knowledge with Character",
    brandColor: "#1d4ed8",
    matricPrefix: "RCM",
  });
  await seedInstitution({
    name: "Unity Polytechnic",
    code: "UNITY",
    motto: "Skills for Nationhood",
    brandColor: "#0f766e",
    matricPrefix: "UP",
  });
  console.log("\nDemo logins (any institution): admin@demo.edu / staff@demo.edu / student@demo.edu — password: password123");
  console.log("Institution codes: RCM or UNITY — same emails exist in both, but each login only ever sees its own institution's data.");
}

main().finally(() => prisma.$disconnect());
