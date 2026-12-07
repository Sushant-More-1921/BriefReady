import type {
  ClarificationQuestion,
  PriorityLevel,
  RawAIAnalysisResponse,
  VerifiedFinding,
} from "@/types/analysis";

const PRIORITY_RANK: Record<PriorityLevel, number> = {
  high: 0,
  medium: 1,
  low: 2,
};

function normalizeQuestionKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function buildDefaultQuestionForFinding(finding: VerifiedFinding): {
  question: string;
  reason: string;
} {
  if (finding.status === "unclear") {
    const phrase = finding.evidence?.quote
      ? `"${finding.evidence.quote}"`
      : finding.title;
    return {
      question: `Could you clarify what specific expectations or scope you mean by ${phrase} (${finding.title})?`,
      reason:
        finding.clarificationNote ||
        finding.description ||
        `The requirement "${finding.title}" is ambiguous and needs concrete boundaries.`,
    };
  }

  return {
    question: `Could you specify the requirement for ${finding.title.toLowerCase()}?`,
    reason:
      finding.importanceReason ||
      finding.description ||
      `${finding.title} was not provided in the request and is needed before starting work.`,
  };
}

export function generateClarificationQuestions(
  findings: VerifiedFinding[],
  aiQuestions: RawAIAnalysisResponse["questions"] = []
): ClarificationQuestion[] {
  const findingById = new Map(findings.map((f) => [f.id, f]));
  const gapFindings = findings.filter(
    (f) => f.status === "unclear" || f.status === "missing"
  );
  const coveredFindingIds = new Set<string>();
  const seenQuestionKeys = new Set<string>();
  const result: ClarificationQuestion[] = [];

  for (const q of aiQuestions) {
    const related = q.relatedFindingId
      ? findingById.get(q.relatedFindingId)
      : undefined;

    if (related && related.status === "confirmed") {
      continue;
    }

    const key = normalizeQuestionKey(q.question);
    if (!key || seenQuestionKeys.has(key)) {
      continue;
    }

    seenQuestionKeys.add(key);
    if (related) {
      coveredFindingIds.add(related.id);
    }

    result.push({
      id: q.id || `question-${result.length + 1}`,
      question: q.question.trim(),
      priority: q.priority,
      relatedFindingId: related ? related.id : q.relatedFindingId,
      relatedRequirement:
        q.relatedRequirement?.trim() || related?.title || "General Requirement",
      reason:
        q.reason?.trim() ||
        related?.clarificationNote ||
        related?.importanceReason ||
        related?.description ||
        "Clarification is required to eliminate scope ambiguity.",
    });
  }

  for (const finding of gapFindings) {
    if (coveredFindingIds.has(finding.id)) {
      continue;
    }
    const generated = buildDefaultQuestionForFinding(finding);
    const key = normalizeQuestionKey(generated.question);
    if (seenQuestionKeys.has(key)) {
      continue;
    }

    seenQuestionKeys.add(key);
    coveredFindingIds.add(finding.id);

    result.push({
      id: `question-${result.length + 1}`,
      question: generated.question,
      priority: finding.priority,
      relatedFindingId: finding.id,
      relatedRequirement: finding.title,
      reason: generated.reason,
    });
  }

  return result
    .sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority])
    .map((item, idx) => ({
      ...item,
      id: `question-${idx + 1}`,
    }));
}
