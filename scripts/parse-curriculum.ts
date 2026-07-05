/**
 * Parses the RCM "All Programmes Curriculum" Word document into
 * prisma/rcm-curriculum.json, consumed by the seed script.
 *
 * Usage: npx tsx scripts/parse-curriculum.ts <path-to-docx>
 */
import fs from "node:fs";
import path from "node:path";

type Row = {
  programmeCode: string;
  track: string;
  level: number;
  semester: "FIRST" | "SECOND";
  code: string;
  title: string;
  units: number;
  isCore: boolean;
};

// Section heading → programme + track. Programme codes match prisma/seed.ts.
const SECTIONS: Array<{ match: RegExp; programmeCode: string; track: string }> = [
  { match: /^PGD CHRISTIAN RELIGIOUS STUDIES \(RUN\)$/i, programmeCode: "PGD", track: "RUN" },
  { match: /^PGD MISSIOLOGY \(RCM\)$/i, programmeCode: "PGD", track: "RCM" },
  { match: /^DIPLOMA$/i, programmeCode: "DIP", track: "GEN" },
  { match: /^ADVANCED DIPLOMA/i, programmeCode: "ADIP", track: "GEN" },
  { match: /^CERTIFICATE$/i, programmeCode: "CERT", track: "GEN" },
  { match: /^B\.A\s*[—-]\s*BMAS$/i, programmeCode: "BA", track: "BMAS" },
  { match: /^B\.A\s*[—-]\s*CCMAS$/i, programmeCode: "BA", track: "CCMAS" },
];

const CODE_RE = /([A-Z]{2,4})\s*[- ]\s*(\d{3})/g;

function pickCode(raw: string, semester: "FIRST" | "SECOND"): string | null {
  const matches = [...raw.toUpperCase().matchAll(CODE_RE)].map((m) => {
    const prefixed = /RUN\s*-?\s*$/.test(raw.toUpperCase().slice(0, m.index)) ? "RUN-" :
                     /RCM\s*-?\s*$/.test(raw.toUpperCase().slice(0, m.index)) ? "RCM-" : "";
    return `${prefixed}${m[1]} ${m[2]}`;
  });
  if (matches.length === 0) return null;
  if (matches.length > 1) {
    // Dual "odd / even" codes: one course taught across two semesters —
    // odd-ending code belongs to FIRST semester, even-ending to SECOND.
    const want = semester === "FIRST" ? 1 : 0;
    const hit = matches.find((c) => parseInt(c.slice(-3), 10) % 2 === want);
    return hit ?? matches[0];
  }
  return matches[0];
}

async function main() {
  const docx = process.argv[2];
  if (!docx) throw new Error("usage: tsx scripts/parse-curriculum.ts <curriculum.docx>");
  const mammoth = await import("mammoth");
  const { value } = await mammoth.extractRawText({ path: docx });
  const lines = value.split(/\n+/).map((l) => l.trim()).filter(Boolean);

  const rows: Row[] = [];
  const seen = new Set<string>();
  const skipped: string[] = [];

  let section: { programmeCode: string; track: string } | null = null;
  let level = 0;
  let semester: "FIRST" | "SECOND" = "FIRST";
  let inTable = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const sec = SECTIONS.find((s) => s.match.test(line));
    if (sec) { section = sec; level = 0; inTable = false; continue; }
    const lvl = line.match(/^(\d{3}) LEVEL$/);
    if (lvl) { level = parseInt(lvl[1], 10); continue; }
    if (/^FIRST SEMESTER$/i.test(line)) { semester = "FIRST"; continue; }
    if (/^SECOND SEMESTER$/i.test(line)) { semester = "SECOND"; continue; }
    // "Third/Fourth semester (following session)" = the NEXT level's two semesters.
    if (/^THIRD SEMESTER/i.test(line)) { level += 100; semester = "FIRST"; continue; }
    if (/^FOURTH SEMESTER$/i.test(line)) { semester = "SECOND"; continue; }
    if (/^S\/N$/i.test(line)) { inTable = true; continue; }
    if (/^TOTAL UNITS$/i.test(line)) { inTable = false; continue; }
    if (!section || !inTable || level === 0) continue;

    // A table row is: serial number, code, title, units, status (C/E)
    if (!/^\d{1,2}$/.test(line)) continue;
    const codeRaw = lines[i + 1] ?? "";
    const title = lines[i + 2] ?? "";
    const unitsRaw = lines[i + 3] ?? "";
    const statusRaw = (lines[i + 4] ?? "").toUpperCase();
    if (!/^\d+$/.test(unitsRaw) || !/^[CE]$/.test(statusRaw)) continue;

    let sem = semester;
    // Inline overrides like "GNS 113 (1ST SEMESTER)"
    if (/\(1ST SEMESTER\)/i.test(codeRaw)) sem = "FIRST";
    if (/\(2ND SEMESTER\)/i.test(codeRaw)) sem = "SECOND";

    const code = pickCode(codeRaw, sem);
    if (!code) { skipped.push(`${section.programmeCode}/${section.track} ${level}: ${codeRaw}`); continue; }
    const key = `${section.programmeCode}|${section.track}|${code}`;
    if (seen.has(key)) { skipped.push(`duplicate ${key} (${title})`); continue; }
    seen.add(key);

    rows.push({
      programmeCode: section.programmeCode,
      track: section.track,
      level,
      semester: sem,
      code,
      title: title.replace(/\s+/g, " ").trim(),
      units: parseInt(unitsRaw, 10),
      isCore: statusRaw === "C",
    });
    i += 4;
  }

  const out = path.join(__dirname, "..", "prisma", "rcm-curriculum.json");
  fs.writeFileSync(out, JSON.stringify(rows, null, 1));
  console.log(`Wrote ${rows.length} courses to ${out}`);
  const byProg: Record<string, number> = {};
  for (const r of rows) byProg[`${r.programmeCode}/${r.track}`] = (byProg[`${r.programmeCode}/${r.track}`] ?? 0) + 1;
  console.table(byProg);
  if (skipped.length) console.log(`Skipped ${skipped.length}:`, skipped.slice(0, 15));
}

main();
