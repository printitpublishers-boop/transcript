import type { TenantDb } from "./tenant";
import { computeGPA, classOfDegree } from "./grading";

/**
 * Automation engine: Admission → Active → Promotion → Graduation → Certification.
 *
 * Driven by each programme's curriculum: level courses, core-course flags,
 * minimum credits and minimum CGPA on the Programme record. Run per session
 * (typically after second-semester results are in). Every decision is written
 * to ProgressionLog for auditing.
 */
export async function runProgression(
  db: TenantDb,
  sessionId: string,
  institutionId: string,
  institutionCode: string
) {
  const students = await db.student.findMany({
    where: { status: { in: ["ADMITTED", "ACTIVE", "PROBATION"] } },
    include: {
      programme: { include: { courses: true } },
      enrollments: { include: { course: true } },
    },
  });

  const summary = { promoted: 0, graduated: 0, probation: 0, activated: 0, unchanged: 0 };

  for (const s of students) {
    const graded = s.enrollments.filter((e) => e.gradePoint != null);
    const { gpa: cgpa, creditsEarned } = computeGPA(graded as never);
    await db.student.update({ where: { id: s.id }, data: { cgpa } });

    // Admitted students with any enrollment become ACTIVE automatically.
    if (s.status === "ADMITTED") {
      if (s.enrollments.length > 0) {
        await db.student.update({ where: { id: s.id }, data: { status: "ACTIVE" } });
        await db.progressionLog.create({
          data: { institutionId, studentId: s.id, sessionId, action: "ACTIVATED", details: "Enrolled in first courses" },
        });
        summary.activated++;
      } else summary.unchanged++;
      continue;
    }

    // Final level = highest level in the programme's curriculum (PGD spans
    // 700–800, Advanced Diploma 300–400, B.A 100–400, ...).
    const finalLevel = Math.max(...s.programme.courses.map((c) => c.level), s.level);
    const passedCourseIds = new Set(
      graded.filter((e) => (e.gradePoint ?? 0) > 0).map((e) => e.courseId)
    );
    const coreCourses = s.programme.courses.filter((c) => c.isCore && c.level <= s.level);
    const failedCores = coreCourses.filter((c) => !passedCourseIds.has(c.id));

    // Graduation check — the certification requirements of the curriculum.
    if (s.level >= finalLevel) {
      const meets =
        creditsEarned >= s.programme.minCreditsForGraduation &&
        cgpa >= s.programme.minCGPA &&
        failedCores.length === 0;
      if (meets) {
        const degreeClass = classOfDegree(cgpa);
        await db.student.update({ where: { id: s.id }, data: { status: "GRADUATED" } });
        await db.certificate.create({
          data: {
            institutionId,
            studentId: s.id,
            type: "CERTIFICATE",
            serialNo: `${institutionCode}-CERT-${Date.now()}-${s.matricNo.replace(/\W/g, "")}`,
            classOfDegree: degreeClass,
          },
        });
        await db.progressionLog.create({
          data: {
            institutionId,
            studentId: s.id,
            sessionId,
            action: "GRADUATED",
            details: `CGPA ${cgpa} — ${degreeClass}; ${creditsEarned} credits earned; certificate issued automatically`,
          },
        });
        summary.graduated++;
      } else {
        await db.progressionLog.create({
          data: {
            institutionId,
            studentId: s.id,
            sessionId,
            action: "HELD",
            details: `Graduation requirements not met: ${[
              creditsEarned < s.programme.minCreditsForGraduation
                ? `credits ${creditsEarned}/${s.programme.minCreditsForGraduation}`
                : null,
              cgpa < s.programme.minCGPA ? `CGPA ${cgpa} < ${s.programme.minCGPA}` : null,
              failedCores.length ? `outstanding core courses: ${failedCores.map((c) => c.code).join(", ")}` : null,
            ]
              .filter(Boolean)
              .join("; ")}`,
          },
        });
        summary.unchanged++;
      }
      continue;
    }

    // Promotion / probation for non-final levels.
    if (cgpa < 1.0 && graded.length > 0) {
      await db.student.update({ where: { id: s.id }, data: { status: "PROBATION" } });
      await db.progressionLog.create({
        data: { institutionId, studentId: s.id, sessionId, action: "PROBATION", details: `CGPA ${cgpa} below 1.00` },
      });
      summary.probation++;
      continue;
    }

    const currentLevelCourses = s.programme.courses.filter((c) => c.level === s.level);
    const gradedThisLevel = graded.filter((e) => e.course.level === s.level);
    const levelComplete =
      currentLevelCourses.length > 0 && gradedThisLevel.length >= currentLevelCourses.length;

    if (levelComplete) {
      const newLevel = s.level + 100;
      await db.student.update({
        where: { id: s.id },
        data: { level: newLevel, status: "ACTIVE" },
      });
      await db.progressionLog.create({
        data: {
          institutionId,
          studentId: s.id,
          sessionId,
          action: "PROMOTED",
          details: `Promoted ${s.level} → ${newLevel} level (CGPA ${cgpa})`,
        },
      });
      summary.promoted++;
    } else {
      summary.unchanged++;
    }
  }

  return summary;
}
