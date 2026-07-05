import * as XLSX from "xlsx";

export type ParsedTimetableEntry = {
  day: string;
  startTime?: string;
  endTime?: string;
  courseCode: string;
  courseTitle?: string;
  lecturerName?: string;
  venue?: string;
};

const DAYS = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"];
const TIME_RE = /(\d{1,2}[:.]\d{2}\s*(?:AM|PM)?)\s*[-–—to]+\s*(\d{1,2}[:.]\d{2}\s*(?:AM|PM)?)/i;
const COURSE_CODE_RE = /\b([A-Z]{2,4})\s?-?(\d{3})\b/;

function normalizeRow(cells: string[]): ParsedTimetableEntry | null {
  const joined = cells.join(" | ");
  const codeMatch = joined.match(COURSE_CODE_RE);
  if (!codeMatch) return null;
  const day =
    cells.map((c) => c.trim().toUpperCase()).find((c) => DAYS.some((d) => c.startsWith(d))) ?? "";
  const timeMatch = joined.match(TIME_RE);
  // Lecturer heuristics: a cell that looks like a person name (contains a title
  // or 2+ capitalised words) and is not the course title cell.
  const lecturer = cells.find((c) =>
    /(?:Dr|Prof|Mr|Mrs|Ms|Rev|Pst|Engr|Barr)\.?\s+\w/i.test(c.trim())
  );
  const codeIdx = cells.findIndex((c) => COURSE_CODE_RE.test(c));
  const title = codeIdx >= 0 && cells[codeIdx + 1] && !TIME_RE.test(cells[codeIdx + 1])
      ? cells[codeIdx + 1].trim()
      : undefined;
  return {
    day: day ? day.split(/\s/)[0] : "UNSPECIFIED",
    startTime: timeMatch?.[1]?.trim(),
    endTime: timeMatch?.[2]?.trim(),
    courseCode: `${codeMatch[1]} ${codeMatch[2]}`,
    courseTitle: title && !/(?:Dr|Prof|Mr|Mrs)\.?/i.test(title) ? title : undefined,
    lecturerName: lecturer?.trim(),
    venue: cells.find((c) => /(hall|room|lab|lt|theatre|venue)/i.test(c))?.trim(),
  };
}

/** Parse an Excel timetable: each row with a course code becomes an entry. */
export function parseTimetableXlsx(buf: Buffer): ParsedTimetableEntry[] {
  const wb = XLSX.read(buf, { type: "buffer" });
  const out: ParsedTimetableEntry[] = [];
  for (const name of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json<string[]>(wb.Sheets[name], {
      header: 1,
      defval: "",
    }) as unknown as unknown[][];
    let currentDay = "";
    for (const raw of rows) {
      const cells = raw.map((c) => String(c ?? ""));
      const dayCell = cells
        .map((c) => c.trim().toUpperCase())
        .find((c) => DAYS.includes(c.split(/\s/)[0]));
      if (dayCell) currentDay = dayCell.split(/\s/)[0];
      const entry = normalizeRow(cells);
      if (entry) {
        if (entry.day === "UNSPECIFIED" && currentDay) entry.day = currentDay;
        out.push(entry);
      }
    }
  }
  return out;
}

/** Parse a Word (.docx) timetable via mammoth text extraction, line by line. */
export async function parseTimetableDocx(buf: Buffer): Promise<ParsedTimetableEntry[]> {
  const mammoth = await import("mammoth");
  const { value } = await mammoth.extractRawText({ buffer: buf });
  const out: ParsedTimetableEntry[] = [];
  let currentDay = "";
  for (const line of value.split(/\n+/)) {
    const upper = line.trim().toUpperCase();
    const day = DAYS.find((d) => upper.startsWith(d));
    if (day) currentDay = day;
    const entry = normalizeRow(line.split(/\t|\s{2,}|\|/));
    if (entry) {
      if (entry.day === "UNSPECIFIED" && currentDay) entry.day = currentDay;
      out.push(entry);
    }
  }
  return out;
}

export type LongScoreRow = {
  matricNo: string;
  name?: string;
  semester: "FIRST" | "SECOND";
  sessionName: string; // e.g. "2011/2012"
  level: number;
  courseCode: string;
  score: number;
  isCore: boolean;
};

/**
 * Parse the RCM long-format score sheet (one row per student/course/score):
 * matric_no, [name], semester (1|2), academic_session, registration_level,
 * course_code, score, status (C|E). Works for .xlsx and .csv exports.
 */
export function parseLongScoreSheet(buf: Buffer): LongScoreRow[] {
  const wb = XLSX.read(buf, { type: "buffer" });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
  const out: LongScoreRow[] = [];
  for (const row of rows) {
    const get = (...names: string[]) => {
      const k = Object.keys(row).find((k) =>
        names.some((n) => k.toLowerCase().replace(/[\s_]/g, "") === n)
      );
      return k != null ? row[k] : undefined;
    };
    const matricNo = String(get("matricno", "matric", "regno") ?? "").trim();
    const courseCode = String(get("coursecode", "course") ?? "").trim().toUpperCase();
    const score = Number(get("score", "total", "mark"));
    const sessionName = String(get("academicsession", "session") ?? "").trim();
    if (!matricNo || !courseCode || !sessionName || !Number.isFinite(score)) continue;
    const semRaw = String(get("semester", "sem") ?? "1").trim();
    const name = String(get("name", "studentname", "nameofstudent") ?? "").trim();
    out.push({
      matricNo,
      name: name || undefined,
      semester: semRaw === "2" || /second/i.test(semRaw) ? "SECOND" : "FIRST",
      sessionName,
      level: Number(get("registrationlevel", "level")) || 100,
      courseCode: courseCode.replace(/\s+/g, " "),
      score,
      isCore: !/^e/i.test(String(get("status") ?? "C")),
    });
  }
  return out;
}

export type ParsedScoreRow = {
  matricNo: string;
  name?: string;
  ca?: number;
  exam?: number;
  total?: number;
};

/**
 * Parse a score sheet spreadsheet (e.g. RCM Students Score Sheet).
 * Header detection is fuzzy: looks for matric/reg-no, name, CA, exam, total.
 */
export function parseScoreSheetXlsx(buf: Buffer): ParsedScoreRow[] {
  const wb = XLSX.read(buf, { type: "buffer" });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
  const out: ParsedScoreRow[] = [];
  for (const row of rows) {
    const keys = Object.keys(row);
    const find = (patterns: RegExp[]) =>
      keys.find((k) => patterns.some((p) => p.test(k.toLowerCase())));
    const matricKey = find([/matric/, /reg/, /admission\s*no/, /student\s*id/]);
    const nameKey = find([/name/]);
    const caKey = find([/\bca\b/, /continuous/, /assessment/, /test/]);
    const examKey = find([/exam/]);
    const totalKey = find([/total/, /score/, /mark/]);
    if (!matricKey) continue;
    const matricNo = String(row[matricKey]).trim();
    if (!matricNo || /matric|reg/i.test(matricNo)) continue;
    const num = (k?: string) => {
      if (!k) return undefined;
      const v = Number(row[k]);
      return Number.isFinite(v) ? v : undefined;
    };
    out.push({
      matricNo,
      name: nameKey ? String(row[nameKey]).trim() : undefined,
      ca: num(caKey),
      exam: num(examKey),
      total: num(totalKey),
    });
  }
  return out;
}
