import Anthropic from "@anthropic-ai/sdk";

/**
 * Claude-powered analysis & report generation.
 * Only aggregated, de-identified data is sent to the API — no student
 * names or matric numbers leave the portal.
 */
export async function generateResultsAnalysis(input: {
  institutionName: string;
  programmeName: string;
  sessionName: string;
  semester: string;
  courseStats: Array<{
    courseCode: string;
    courseTitle: string;
    graded: number;
    average: number | null;
    passRate: number | null;
    gradeCounts: Record<string, number>;
  }>;
}): Promise<string> {
  if (!process.env.ANTHROPIC_API_KEY) {
    return [
      "AI analysis is not configured yet.",
      "Set ANTHROPIC_API_KEY in .env to enable Claude-powered analysis and report generation.",
      "",
      "Raw statistics computed by the portal:",
      ...input.courseStats.map(
        (c) =>
          `- ${c.courseCode} ${c.courseTitle}: avg ${c.average ?? "n/a"}, pass rate ${
            c.passRate != null ? Math.round(c.passRate * 100) + "%" : "n/a"
          } (${c.graded} graded)`
      ),
    ].join("\n");
  }

  const client = new Anthropic();
  const msg = await client.messages.create({
    model: "claude-sonnet-5",
    max_tokens: 2000,
    system:
      "You are an academic results analyst for a higher-education results portal. " +
      "Write clear, professional reports for academic boards. Use markdown with short " +
      "sections: Executive Summary, Course-by-Course Highlights, Concerns, Recommendations. " +
      "Never invent data not present in the statistics provided.",
    messages: [
      {
        role: "user",
        content:
          `Prepare an end-of-semester results analysis report.\n` +
          `Institution: ${input.institutionName}\nProgramme: ${input.programmeName}\n` +
          `Session: ${input.sessionName}, ${input.semester} semester.\n\n` +
          `Course statistics (aggregated, anonymised):\n` +
          JSON.stringify(input.courseStats, null, 2),
      },
    ],
  });
  return msg.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("\n");
}
