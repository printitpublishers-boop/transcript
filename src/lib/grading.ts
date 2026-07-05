// Grading scale + GPA math. Nigerian 5-point scale (adjust per institution later).

export function gradeOf(total: number): { grade: string; point: number } {
  if (total >= 70) return { grade: "A", point: 5 };
  if (total >= 60) return { grade: "B", point: 4 };
  if (total >= 50) return { grade: "C", point: 3 };
  if (total >= 45) return { grade: "D", point: 2 };
  if (total >= 40) return { grade: "E", point: 1 };
  return { grade: "F", point: 0 };
}

// Classification thresholds mirror the RCM/RUN transcript engine.
export function classOfDegree(cgpa: number): string {
  if (cgpa >= 4.5) return "First Class";
  if (cgpa >= 3.5) return "Second Class (Honours) Upper Division";
  if (cgpa >= 2.4) return "Second Class (Honours) Lower Division";
  if (cgpa >= 1.5) return "Third Class";
  if (cgpa >= 1.0) return "Pass";
  return "Fail";
}

export type GradedEnrollment = {
  total: number | null;
  gradePoint: number | null;
  course: { creditUnits: number; isCore: boolean; code: string };
};

export function computeGPA(rows: GradedEnrollment[]): {
  gpa: number;
  creditsAttempted: number;
  creditsEarned: number;
} {
  let qualityPoints = 0;
  let creditsAttempted = 0;
  let creditsEarned = 0;
  for (const r of rows) {
    if (r.gradePoint == null) continue;
    creditsAttempted += r.course.creditUnits;
    qualityPoints += r.gradePoint * r.course.creditUnits;
    if (r.gradePoint > 0) creditsEarned += r.course.creditUnits;
  }
  return {
    gpa: creditsAttempted ? Math.round((qualityPoints / creditsAttempted) * 100) / 100 : 0,
    creditsAttempted,
    creditsEarned,
  };
}
