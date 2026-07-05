import type { TenantDb } from "./tenant";
import { gradeOf } from "./grading";
import type { LongScoreRow } from "./parse-files";

const norm = (code: string) => code.toUpperCase().replace(/\s+/g, "");

/**
 * Import a long-format score sheet (matric_no / session / course_code / score).
 * Idempotent: existing enrollments are updated, new ones created in bulk.
 * Missing sessions and students are created; unknown course codes are added
 * to the selected programme so no score is silently dropped.
 */
export async function importLongScoreSheet(
  db: TenantDb,
  institutionId: string,
  programmeId: string,
  rows: LongScoreRow[],
  submittedBy: string
) {
  const summary = {
    rows: rows.length,
    studentsCreated: 0,
    coursesCreated: 0,
    sessionsCreated: 0,
    scoresCreated: 0,
    scoresUpdated: 0,
  };

  const sessions = new Map(
    (await db.academicSession.findMany()).map((s) => [s.name, s.id])
  );
  for (const name of new Set(rows.map((r) => r.sessionName))) {
    if (!sessions.has(name)) {
      const s = await db.academicSession.create({ data: { institutionId, name } });
      sessions.set(name, s.id);
      summary.sessionsCreated++;
    }
  }

  const students = new Map(
    (await db.student.findMany({ select: { id: true, matricNo: true } })).map((s) => [s.matricNo, s.id])
  );
  for (const r of rows) {
    if (students.has(r.matricNo)) continue;
    const s = await db.student.create({
      data: {
        institutionId,
        programmeId,
        matricNo: r.matricNo,
        name: r.name ?? r.matricNo,
        level: r.level,
        status: "ACTIVE",
      },
    });
    students.set(r.matricNo, s.id);
    summary.studentsCreated++;
  }

  // Course lookup: this programme first, then any programme (shared GNS/GST codes).
  const allCourses = await db.course.findMany({
    select: { id: true, code: true, programmeId: true, semester: true },
  });
  const courses = new Map<string, string>();
  for (const c of allCourses) if (c.programmeId !== programmeId) courses.set(norm(c.code), c.id);
  for (const c of allCourses) if (c.programmeId === programmeId) courses.set(norm(c.code), c.id);
  for (const r of rows) {
    if (courses.has(norm(r.courseCode))) continue;
    const c = await db.course.create({
      data: {
        institutionId,
        programmeId,
        code: r.courseCode,
        title: r.courseCode,
        creditUnits: 2,
        level: r.level,
        semester: r.semester,
        isCore: r.isCore,
        track: "IMPORTED",
      },
    });
    courses.set(norm(r.courseCode), c.id);
    summary.coursesCreated++;
  }

  const existing = new Map(
    (
      await db.enrollment.findMany({ select: { id: true, studentId: true, courseId: true, sessionId: true } })
    ).map((e) => [`${e.studentId}|${e.courseId}|${e.sessionId}`, e.id])
  );

  const toCreate: Array<Record<string, unknown>> = [];
  const pendingIdx = new Map<string, number>(); // dedupe repeated rows within the file
  for (const r of rows) {
    const studentId = students.get(r.matricNo)!;
    const courseId = courses.get(norm(r.courseCode))!;
    const sessionId = sessions.get(r.sessionName)!;
    const { grade, point } = gradeOf(r.score);
    const data = {
      total: r.score,
      grade,
      gradePoint: point,
      semester: r.semester,
      submittedBy,
      submittedAt: new Date(),
    };
    const key = `${studentId}|${courseId}|${sessionId}`;
    const existingId = existing.get(key);
    if (existingId) {
      await db.enrollment.update({ where: { id: existingId }, data });
      summary.scoresUpdated++;
    } else if (pendingIdx.has(key)) {
      // Same student/course/session appears twice in the file — last row wins.
      toCreate[pendingIdx.get(key)!] = { ...data, institutionId, studentId, courseId, sessionId };
    } else {
      pendingIdx.set(key, toCreate.length);
      toCreate.push({ ...data, institutionId, studentId, courseId, sessionId });
      summary.scoresCreated++;
    }
  }
  for (let i = 0; i < toCreate.length; i += 500) {
    await db.enrollment.createMany({ data: toCreate.slice(i, i + 500) as never });
  }

  // Keep each student's level at the highest registration level seen.
  const maxLevel = new Map<string, number>();
  for (const r of rows) {
    maxLevel.set(r.matricNo, Math.max(maxLevel.get(r.matricNo) ?? 0, r.level));
  }
  for (const [matricNo, level] of maxLevel) {
    await db.student.updateMany({
      where: { matricNo, level: { lt: level } },
      data: { level },
    });
  }

  return summary;
}
