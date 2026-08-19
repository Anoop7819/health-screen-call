import { REPORT_SYSTEM_PROMPT } from "./promptTemplates.js";
import { generateReportJson } from "./openaiClient.js";

const FALLBACK_REPORT = {
  callerName: "Not reported",
  mainConcern: "Not reported",
  duration: "Not reported",
  severity: "Not reported",
  relatedSymptoms: [],
  redFlags: [],
  summary:
    "The call ended before enough information could be collected to generate a summary. No screening data is available.",
  recommendedFollowUp: "Re-attempt the screening call when possible.",
  callQuality: "minimal",
};

export async function buildReport(session) {
  // No real conversation happened at all (e.g. call started then immediately ended).
  if (!session.turns.length) {
    return { ...FALLBACK_REPORT };
  }

  const transcript = session.turns
    .map((t) => `${t.role === "user" ? "Caller" : "Agent"}: ${t.text}`)
    .join("\n");

  const messages = [
    { role: "system", content: REPORT_SYSTEM_PROMPT },
    {
      role: "user",
      content: `Structured fields collected during the call:\n${JSON.stringify(
        session.fields,
        null,
        2
      )}\n\nFull transcript:\n${transcript}`,
    },
  ];

  try {
    const report = await generateReportJson(messages);
    if (!report) throw new Error("empty report from model");
    return normalizeReport(report, session);
  } catch (err) {
    console.error("[report] generation failed, falling back to raw fields:", err.message);
    // Graceful degradation: build a basic report straight from collected fields
    // rather than losing everything if the LLM call fails.
    return {
      callerName: session.fields.name || "Not reported",
      mainConcern: session.fields.mainConcern || "Not reported",
      duration: session.fields.duration || "Not reported",
      severity: session.fields.severity || "Not reported",
      relatedSymptoms: session.fields.relatedSymptoms,
      redFlags: session.fields.redFlags,
      summary:
        session.turns.length < 3
          ? "Call ended early. Limited information was collected - see fields above for what was captured."
          : "Automated summary unavailable; showing raw collected fields instead.",
      recommendedFollowUp:
        session.fields.redFlags.length > 0
          ? "Possible urgent symptoms mentioned - clinician should review before the visit."
          : "Routine follow-up.",
      callQuality: session.turns.length < 3 ? "minimal" : "partial",
    };
  }
}

function normalizeReport(report, session) {
  return {
    callerName: report.callerName || session.fields.name || "Not reported",
    mainConcern: report.mainConcern || session.fields.mainConcern || "Not reported",
    duration: report.duration || session.fields.duration || "Not reported",
    severity: report.severity || session.fields.severity || "Not reported",
    relatedSymptoms: Array.isArray(report.relatedSymptoms)
      ? report.relatedSymptoms
      : session.fields.relatedSymptoms,
    redFlags: Array.isArray(report.redFlags) ? report.redFlags : session.fields.redFlags,
    summary: report.summary || "No summary available.",
    recommendedFollowUp: report.recommendedFollowUp || "Routine follow-up.",
    callQuality: ["complete", "partial", "minimal"].includes(report.callQuality)
      ? report.callQuality
      : session.turns.length >= 6
      ? "complete"
      : session.turns.length >= 3
      ? "partial"
      : "minimal",
  };
}
