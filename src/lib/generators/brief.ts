import type { ProjectBrief, VerifiedFinding } from "@/types/analysis";

const TO_BE_CONFIRMED = "To be confirmed";

export const BRIEF_DISCLAIMER =
  "Generated from verified client evidence only. Unresolved or unverified items are marked 'To be confirmed' and require client approval before treating as agreed scope.";

function formatConfirmedEntry(finding: VerifiedFinding): string {
  const quote = finding.evidence?.quote
    ? ` (Evidence: "${finding.evidence.quote}")`
    : "";
  return `${finding.title}: ${finding.description}${quote}`;
}

function formatUnresolvedEntry(finding: VerifiedFinding): string {
  const label = finding.status === "unclear" ? "Unclear" : "Missing";
  const detail =
    finding.status === "unclear"
      ? finding.clarificationNote || finding.description
      : finding.importanceReason || finding.description;
  return `[${label}] ${finding.title} — ${detail}`;
}

function dedupeStrings(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of values) {
    const trimmed = v.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(trimmed);
    }
  }
  return out;
}

export function generateProjectBrief(
  projectName: string,
  projectOverview: string,
  findings: VerifiedFinding[]
): ProjectBrief {
  const verifiedConfirmed = findings.filter(
    (f) => f.status === "confirmed" && f.verification.verified
  );
  const unresolved = findings.filter((f) => f.status !== "confirmed");

  const objectives = verifiedConfirmed
    .filter((f) => f.category === "objective")
    .map(formatConfirmedEntry);

  const deliverables = verifiedConfirmed
    .filter((f) => f.category === "deliverable")
    .map(formatConfirmedEntry);

  const confirmedScope = verifiedConfirmed
    .filter((f) =>
      ["deliverable", "feature", "page", "design"].includes(f.category)
    )
    .map(formatConfirmedEntry);

  const technicalRequirements = verifiedConfirmed
    .filter((f) => f.category === "technical")
    .map(formatConfirmedEntry);

  const timelineFindings = verifiedConfirmed.filter(
    (f) => f.category === "timeline"
  );
  const timeline =
    timelineFindings.length > 0
      ? timelineFindings.map(formatConfirmedEntry).join("; ")
      : TO_BE_CONFIRMED;

  const budgetFindings = verifiedConfirmed.filter(
    (f) => f.category === "budget"
  );
  const budget =
    budgetFindings.length > 0
      ? budgetFindings.map(formatConfirmedEntry).join("; ")
      : TO_BE_CONFIRMED;

  const responsibilities = verifiedConfirmed
    .filter((f) => f.category === "responsibility")
    .map(formatConfirmedEntry);

  const dependencies = verifiedConfirmed
    .filter((f) => f.category === "dependency")
    .map(formatConfirmedEntry);

  const acceptanceCriteria = verifiedConfirmed
    .filter((f) => f.category === "acceptance_criteria")
    .map(formatConfirmedEntry);

  const unresolvedDecisions = dedupeStrings(
    unresolved.map(formatUnresolvedEntry)
  );

  return {
    projectName: projectName.trim() || TO_BE_CONFIRMED,
    projectOverview: projectOverview.trim() || TO_BE_CONFIRMED,
    objectives: objectives.length > 0 ? dedupeStrings(objectives) : [TO_BE_CONFIRMED],
    confirmedScope:
      confirmedScope.length > 0 ? dedupeStrings(confirmedScope) : [TO_BE_CONFIRMED],
    deliverables:
      deliverables.length > 0 ? dedupeStrings(deliverables) : [TO_BE_CONFIRMED],
    technicalRequirements:
      technicalRequirements.length > 0
        ? dedupeStrings(technicalRequirements)
        : [TO_BE_CONFIRMED],
    timeline,
    budget,
    responsibilities:
      responsibilities.length > 0
        ? dedupeStrings(responsibilities)
        : [TO_BE_CONFIRMED],
    dependencies:
      dependencies.length > 0 ? dedupeStrings(dependencies) : [TO_BE_CONFIRMED],
    acceptanceCriteria:
      acceptanceCriteria.length > 0
        ? dedupeStrings(acceptanceCriteria)
        : [TO_BE_CONFIRMED],
    unresolvedDecisions,
    disclaimer: BRIEF_DISCLAIMER,
  };
}
