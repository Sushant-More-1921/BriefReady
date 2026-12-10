import { extractJsonFromText } from "@/lib/ai/gemini";
import { callAiStructuredJson } from "@/lib/ai/provider";
import type { AICaller } from "@/lib/ai/analyzer";
import { locateQuoteInSource } from "@/lib/evidence/verifier";
import { RawAIComparisonResponseSchema } from "@/lib/validators/versions.schema";
import type { ProjectBrief, VerifiedFinding } from "@/types/analysis";
import type {
  BriefDiffDTO,
  BriefListDiff,
  BriefScalarDiff,
  ComparisonStatus,
  RequirementDiffItem,
  ScopeClassification,
  ScopeImpactType,
} from "@/types/versions";
import {
  buildComparisonUserPrompt,
  COMPARISON_SYSTEM_PROMPT,
} from "./prompts";

export interface VersionComparisonInput {
  versionNumber: number;
  requestText: string;
  findings: VerifiedFinding[];
}

export interface ComparisonEngineResult {
  summaryText: string;
  items: RequirementDiffItem[];
  addedCount: number;
  removedCount: number;
  modifiedCount: number;
  unchangedCount: number;
  needsReviewCount: number;
  scopeImpactCount: number;
  affectedDeliverables: string[];
}

function normalizeTitleKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function findMatchingFinding(
  target: VerifiedFinding,
  pool: VerifiedFinding[],
  usedIds: Set<string>
): VerifiedFinding | null {
  const exactId = pool.find((f) => f.id === target.id && !usedIds.has(f.id));
  if (exactId) return exactId;

  const targetKey = normalizeTitleKey(target.title);
  const byTitle = pool.find(
    (f) => !usedIds.has(f.id) && normalizeTitleKey(f.title) === targetKey
  );
  if (byTitle) return byTitle;

  const targetWords = new Set(
    targetKey.split(" ").filter((w) => w.length > 2)
  );
  if (targetWords.size === 0) return null;

  let best: VerifiedFinding | null = null;
  let bestScore = 0;
  for (const candidate of pool) {
    if (usedIds.has(candidate.id)) continue;
    if (candidate.category !== target.category) continue;
    const candWords = normalizeTitleKey(candidate.title)
      .split(" ")
      .filter((w) => w.length > 2);
    if (candWords.length === 0) continue;
    const overlap = candWords.filter((w) => targetWords.has(w)).length;
    const union = new Set([...targetWords, ...candWords]).size;
    const jaccard = union > 0 ? overlap / union : 0;
    if (jaccard >= 0.6 && jaccard > bestScore) {
      best = candidate;
      bestScore = jaccard;
    }
  }
  return best;
}

const EXPLICIT_REMOVAL_PATTERNS = [
  /\b(remove|removed|drop|dropped|cancel|cancelled|canceled|exclude|excluded|skip|no longer need|don't need|do not need|without)\b/i,
];

function hasExplicitRemovalSignal(
  findingTitle: string,
  updatedRequestText: string
): string | null {
  const sentences = updatedRequestText.split(/[\n.!?]+/);
  const words = normalizeTitleKey(findingTitle)
    .split(" ")
    .filter((w) => w.length > 2);

  for (const sentence of sentences) {
    const trimmed = sentence.trim();
    if (!trimmed) continue;
    const hasRemovalWord = EXPLICIT_REMOVAL_PATTERNS.some((rx) =>
      rx.test(trimmed)
    );
    if (!hasRemovalWord) continue;
    const lower = trimmed.toLowerCase();
    if (words.some((w) => lower.includes(w))) {
      return trimmed;
    }
  }
  return null;
}

/**
 * Deterministic fallback comparator when AI comparison is unavailable or to
 * fill any findings omitted by the AI response.
 */
export function buildDeterministicComparison(
  previous: VersionComparisonInput,
  current: VersionComparisonInput
): {
  summaryText: string;
  rawItems: Array<{
    previousFindingId: string | null;
    currentFindingId: string | null;
    title: string;
    category: string;
    status: ComparisonStatus;
    classification: ScopeClassification;
    impactType: ScopeImpactType;
    previousRequirement: string | null;
    updatedRequirement: string | null;
    explanation: string;
    previousQuote: string | null;
    updatedQuote: string | null;
    affectedDeliverables: string[];
    needsOwnerReview: boolean;
    explicitlyRemoved: boolean;
  }>;
} {
  const usedCurrIds = new Set<string>();
  const rawItems: Array<{
    previousFindingId: string | null;
    currentFindingId: string | null;
    title: string;
    category: string;
    status: ComparisonStatus;
    classification: ScopeClassification;
    impactType: ScopeImpactType;
    previousRequirement: string | null;
    updatedRequirement: string | null;
    explanation: string;
    previousQuote: string | null;
    updatedQuote: string | null;
    affectedDeliverables: string[];
    needsOwnerReview: boolean;
    explicitlyRemoved: boolean;
  }> = [];

  for (const prev of previous.findings) {
    const match = findMatchingFinding(prev, current.findings, usedCurrIds);
    if (match) {
      usedCurrIds.add(match.id);
      const sameStatus = prev.status === match.status;
      const sameDesc =
        prev.description.trim().toLowerCase() ===
        match.description.trim().toLowerCase();
      const sameQuote =
        (prev.evidence?.quote ?? "").trim().toLowerCase() ===
        (match.evidence?.quote ?? "").trim().toLowerCase();

      if (sameStatus && (sameDesc || sameQuote)) {
        rawItems.push({
          previousFindingId: prev.id,
          currentFindingId: match.id,
          title: match.title,
          category: match.category,
          status: "Unchanged",
          classification: "Minor Wording",
          impactType: "No Scope Impact",
          previousRequirement: prev.description,
          updatedRequirement: match.description,
          explanation: "Requirement remained consistent between versions.",
          previousQuote: prev.evidence?.quote ?? null,
          updatedQuote: match.evidence?.quote ?? null,
          affectedDeliverables: [],
          needsOwnerReview: false,
          explicitlyRemoved: false,
        });
      } else {
        const isScopeImpact =
          prev.status !== match.status ||
          match.category === "deliverable" ||
          match.category === "feature" ||
          match.category === "page";
        rawItems.push({
          previousFindingId: prev.id,
          currentFindingId: match.id,
          title: match.title,
          category: match.category,
          status: "Modified",
          classification: isScopeImpact ? "Scope Change" : "Clarification",
          impactType: isScopeImpact
            ? match.category === "deliverable"
              ? "Changes Deliverable"
              : "Adds Work"
            : "No Scope Impact",
          previousRequirement: prev.description,
          updatedRequirement: match.description,
          explanation: `Requirement updated from "${prev.status}" to "${match.status}" with revised client details.`,
          previousQuote: prev.evidence?.quote ?? null,
          updatedQuote: match.evidence?.quote ?? null,
          affectedDeliverables:
            match.category === "deliverable" ? [match.title] : [],
          needsOwnerReview: match.status === "unclear",
          explicitlyRemoved: false,
        });
      }
    } else {
      const removalQuote = hasExplicitRemovalSignal(
        prev.title,
        current.requestText
      );
      if (removalQuote) {
        rawItems.push({
          previousFindingId: prev.id,
          currentFindingId: null,
          title: prev.title,
          category: prev.category,
          status: "Removed",
          classification: "Scope Change",
          impactType: "Removes Work",
          previousRequirement: prev.description,
          updatedRequirement: null,
          explanation: `Client explicitly requested removal in Version ${current.versionNumber}.`,
          previousQuote: prev.evidence?.quote ?? null,
          updatedQuote: removalQuote,
          affectedDeliverables:
            prev.category === "deliverable" ? [prev.title] : [],
          needsOwnerReview: true,
          explicitlyRemoved: true,
        });
      } else {
        rawItems.push({
          previousFindingId: prev.id,
          currentFindingId: null,
          title: prev.title,
          category: prev.category,
          status: "Needs Review",
          classification: "Ambiguous Review",
          impactType: "Needs Review",
          previousRequirement: prev.description,
          updatedRequirement: null,
          explanation: `Present in Version ${previous.versionNumber} but not mentioned in Version ${current.versionNumber}. Confirm with the client before removing from scope.`,
          previousQuote: prev.evidence?.quote ?? null,
          updatedQuote: null,
          affectedDeliverables:
            prev.category === "deliverable" ? [prev.title] : [],
          needsOwnerReview: true,
          explicitlyRemoved: false,
        });
      }
    }
  }

  for (const curr of current.findings) {
    if (usedCurrIds.has(curr.id)) continue;
    rawItems.push({
      previousFindingId: null,
      currentFindingId: curr.id,
      title: curr.title,
      category: curr.category,
      status: "Added",
      classification:
        curr.status === "missing" ? "Ambiguous Review" : "Scope Change",
      impactType: curr.status === "missing" ? "Needs Review" : "Adds Work",
      previousRequirement: null,
      updatedRequirement: curr.description,
      explanation: `New requirement identified in Version ${current.versionNumber}.`,
      previousQuote: null,
      updatedQuote: curr.evidence?.quote ?? null,
      affectedDeliverables:
        curr.category === "deliverable" ? [curr.title] : [],
      needsOwnerReview: curr.status !== "confirmed",
      explicitlyRemoved: false,
    });
  }

  const added = rawItems.filter((i) => i.status === "Added").length;
  const removed = rawItems.filter((i) => i.status === "Removed").length;
  const modified = rawItems.filter((i) => i.status === "Modified").length;
  const review = rawItems.filter((i) => i.needsOwnerReview).length;

  return {
    summaryText: `Compared v${previous.versionNumber} and v${current.versionNumber}: ${added} added, ${removed} explicitly removed, ${modified} modified, and ${review} item(s) flagged for owner review.`,
    rawItems,
  };
}

/**
 * Verifies quotes against the exact request version text and enforces
 * evidence-first / anti-silent-removal rules on every comparison item.
 */
export function verifyAndNormalizeComparison(
  previous: VersionComparisonInput,
  current: VersionComparisonInput,
  rawSummaryText: string,
  rawItems: Array<{
    previousFindingId: string | null;
    currentFindingId: string | null;
    title: string;
    category?: string;
    status: ComparisonStatus;
    classification: ScopeClassification;
    impactType: ScopeImpactType;
    previousRequirement: string | null;
    updatedRequirement: string | null;
    explanation: string;
    previousQuote: string | null;
    updatedQuote: string | null;
    affectedDeliverables?: string[];
    needsOwnerReview: boolean;
    explicitlyRemoved?: boolean;
  }>
): ComparisonEngineResult {
  const seenPrevIds = new Set<string>();
  const seenCurrIds = new Set<string>();
  const verifiedItems: RequirementDiffItem[] = [];

  rawItems.forEach((item, idx) => {
    if (item.previousFindingId) seenPrevIds.add(item.previousFindingId);
    if (item.currentFindingId) seenCurrIds.add(item.currentFindingId);

    const prevMatch = item.previousQuote
      ? locateQuoteInSource(previous.requestText, item.previousQuote)
      : { matched: false, matchedRange: null };
    const currMatch = item.updatedQuote
      ? locateQuoteInSource(current.requestText, item.updatedQuote)
      : { matched: false, matchedRange: null };

    const previousQuote =
      prevMatch.matched && prevMatch.matchedRange
        ? previous.requestText.slice(
            prevMatch.matchedRange.start,
            prevMatch.matchedRange.end
          )
        : null;
    const updatedQuote =
      currMatch.matched && currMatch.matchedRange
        ? current.requestText.slice(
            currMatch.matchedRange.start,
            currMatch.matchedRange.end
          )
        : null;

    let status: ComparisonStatus = item.status;
    let classification: ScopeClassification = item.classification;
    let impactType: ScopeImpactType = item.impactType;
    let explanation = item.explanation;
    let needsOwnerReview = item.needsOwnerReview;
    const explicitlyRemoved = Boolean(item.explicitlyRemoved);

    // Enforce: never classify as Removed unless explicitly removed with verified quote in current request
    if (status === "Removed" && (!explicitlyRemoved || !updatedQuote)) {
      status = "Needs Review";
      classification = "Ambiguous Review";
      impactType = "Needs Review";
      needsOwnerReview = true;
      explanation = `${explanation} (Flagged for review: no explicit cancellation quote was verified in Version ${current.versionNumber}.)`;
    }

    // Flag unverified AI quotes for review
    if (
      (item.previousQuote && !previousQuote) ||
      (item.updatedQuote && !updatedQuote)
    ) {
      needsOwnerReview = true;
    }

    verifiedItems.push({
      id: `diff-${idx + 1}`,
      previousFindingId: item.previousFindingId,
      currentFindingId: item.currentFindingId,
      title: item.title,
      category: item.category || "feature",
      status,
      classification,
      impactType,
      previousRequirement: item.previousRequirement,
      updatedRequirement: item.updatedRequirement,
      explanation,
      previousQuote,
      updatedQuote,
      previousQuoteVerified: Boolean(previousQuote),
      updatedQuoteVerified: Boolean(updatedQuote),
      affectedDeliverables: item.affectedDeliverables ?? [],
      needsOwnerReview,
      explicitlyRemoved: status === "Removed" && explicitlyRemoved,
    });
  });

  // Guarantee complete traceability for any findings missed by AI
  const fallback = buildDeterministicComparison(previous, current);
  for (const fb of fallback.rawItems) {
    const prevMissing =
      fb.previousFindingId !== null && !seenPrevIds.has(fb.previousFindingId);
    const currMissing =
      fb.currentFindingId !== null && !seenCurrIds.has(fb.currentFindingId);

    if (prevMissing && (!fb.currentFindingId || currMissing)) {
      verifiedItems.push({
        id: `diff-${verifiedItems.length + 1}`,
        previousFindingId: fb.previousFindingId,
        currentFindingId: fb.currentFindingId,
        title: fb.title,
        category: fb.category,
        status: fb.status,
        classification: fb.classification,
        impactType: fb.impactType,
        previousRequirement: fb.previousRequirement,
        updatedRequirement: fb.updatedRequirement,
        explanation: fb.explanation,
        previousQuote: fb.previousQuote,
        updatedQuote: fb.updatedQuote,
        previousQuoteVerified: Boolean(
          fb.previousQuote &&
            locateQuoteInSource(previous.requestText, fb.previousQuote).matched
        ),
        updatedQuoteVerified: Boolean(
          fb.updatedQuote &&
            locateQuoteInSource(current.requestText, fb.updatedQuote).matched
        ),
        affectedDeliverables: fb.affectedDeliverables,
        needsOwnerReview: fb.needsOwnerReview,
        explicitlyRemoved: fb.explicitlyRemoved,
      });
    } else if (!fb.previousFindingId && currMissing) {
      verifiedItems.push({
        id: `diff-${verifiedItems.length + 1}`,
        previousFindingId: null,
        currentFindingId: fb.currentFindingId,
        title: fb.title,
        category: fb.category,
        status: fb.status,
        classification: fb.classification,
        impactType: fb.impactType,
        previousRequirement: null,
        updatedRequirement: fb.updatedRequirement,
        explanation: fb.explanation,
        previousQuote: null,
        updatedQuote: fb.updatedQuote,
        previousQuoteVerified: false,
        updatedQuoteVerified: Boolean(
          fb.updatedQuote &&
            locateQuoteInSource(current.requestText, fb.updatedQuote).matched
        ),
        affectedDeliverables: fb.affectedDeliverables,
        needsOwnerReview: fb.needsOwnerReview,
        explicitlyRemoved: false,
      });
    }
  }

  const addedCount = verifiedItems.filter((i) => i.status === "Added").length;
  const removedCount = verifiedItems.filter((i) => i.status === "Removed").length;
  const modifiedCount = verifiedItems.filter(
    (i) => i.status === "Modified"
  ).length;
  const unchangedCount = verifiedItems.filter(
    (i) => i.status === "Unchanged"
  ).length;
  const needsReviewCount = verifiedItems.filter(
    (i) => i.status === "Needs Review" || i.needsOwnerReview
  ).length;

  const scopeImpactCount = verifiedItems.filter(
    (i) =>
      i.status !== "Unchanged" &&
      (i.classification === "Scope Change" ||
        i.classification === "Ambiguous Review" ||
        i.impactType !== "No Scope Impact")
  ).length;

  const affectedDeliverables = Array.from(
    new Set(verifiedItems.flatMap((i) => i.affectedDeliverables))
  );

  return {
    summaryText: rawSummaryText,
    items: verifiedItems,
    addedCount,
    removedCount,
    modifiedCount,
    unchangedCount,
    needsReviewCount,
    scopeImpactCount,
    affectedDeliverables,
  };
}

export async function compareRequestVersions(params: {
  previous: VersionComparisonInput;
  current: VersionComparisonInput;
  aiCaller?: AICaller;
}): Promise<ComparisonEngineResult> {
  const aiCaller = params.aiCaller ?? callAiStructuredJson;

  try {
    const userPrompt = buildComparisonUserPrompt({
      previousVersionNumber: params.previous.versionNumber,
      previousRequestText: params.previous.requestText,
      previousFindings: params.previous.findings,
      currentVersionNumber: params.current.versionNumber,
      currentRequestText: params.current.requestText,
      currentFindings: params.current.findings,
    });

    const { rawText } = await aiCaller({
      systemPrompt: COMPARISON_SYSTEM_PROMPT,
      userPrompt,
      model: "qwen/qwen3.8-27b",
    });

    const parsedJson = extractJsonFromText(rawText);
    const zodResult = RawAIComparisonResponseSchema.safeParse(parsedJson);
    if (!zodResult.success) {
      throw new Error("Comparison AI output failed schema validation.");
    }

    return verifyAndNormalizeComparison(
      params.previous,
      params.current,
      zodResult.data.summaryText,
      zodResult.data.items
    );
  } catch (err) {
    console.warn("[BriefReady Comparison] Falling back to deterministic comparison:", {
      reason: err instanceof Error ? err.message : String(err),
    });
    const fallback = buildDeterministicComparison(
      params.previous,
      params.current
    );
    return verifyAndNormalizeComparison(
      params.previous,
      params.current,
      fallback.summaryText,
      fallback.rawItems
    );
  }
}

export function computeBriefDiff(params: {
  previousBriefVersionId: string;
  currentBriefVersionId: string;
  previousVersionNumber: number;
  currentVersionNumber: number;
  previousBrief: ProjectBrief;
  currentBrief: ProjectBrief;
}): BriefDiffDTO {
  const scalarFields: Array<{
    field: keyof Pick<
      ProjectBrief,
      "projectName" | "projectOverview" | "timeline" | "budget"
    >;
    label: string;
  }> = [
    { field: "projectName", label: "Project Name" },
    { field: "projectOverview", label: "Project Overview" },
    { field: "timeline", label: "Timeline" },
    { field: "budget", label: "Budget" },
  ];

  const scalarDiffs: BriefScalarDiff[] = scalarFields.map(({ field, label }) => {
    const prevVal = params.previousBrief[field] ?? "";
    const currVal = params.currentBrief[field] ?? "";
    return {
      field,
      label,
      previousValue: prevVal,
      currentValue: currVal,
      changed: prevVal.trim() !== currVal.trim(),
    };
  });

  const listFields: Array<{
    field: keyof Pick<
      ProjectBrief,
      | "objectives"
      | "confirmedScope"
      | "deliverables"
      | "technicalRequirements"
      | "responsibilities"
      | "dependencies"
      | "acceptanceCriteria"
      | "unresolvedDecisions"
    >;
    label: string;
  }> = [
    { field: "objectives", label: "Objectives" },
    { field: "confirmedScope", label: "Confirmed Scope" },
    { field: "deliverables", label: "Deliverables" },
    { field: "technicalRequirements", label: "Technical Requirements" },
    { field: "responsibilities", label: "Responsibilities" },
    { field: "dependencies", label: "Dependencies" },
    { field: "acceptanceCriteria", label: "Acceptance Criteria" },
    { field: "unresolvedDecisions", label: "Unresolved Decisions" },
  ];

  const listDiffs: BriefListDiff[] = listFields.map(({ field, label }) => {
    const prevItems = params.previousBrief[field] ?? [];
    const currItems = params.currentBrief[field] ?? [];
    const prevSet = new Set(prevItems.map((s) => s.trim().toLowerCase()));
    const currSet = new Set(currItems.map((s) => s.trim().toLowerCase()));

    const added = currItems.filter(
      (item) => !prevSet.has(item.trim().toLowerCase())
    );
    const removed = prevItems.filter(
      (item) => !currSet.has(item.trim().toLowerCase())
    );
    const unchanged = currItems.filter((item) =>
      prevSet.has(item.trim().toLowerCase())
    );

    return {
      field,
      label,
      added,
      removed,
      unchanged,
      hasChanges: added.length > 0 || removed.length > 0,
    };
  });

  const totalChangedFields =
    scalarDiffs.filter((s) => s.changed).length +
    listDiffs.filter((l) => l.hasChanges).length;

  return {
    previousBriefVersionId: params.previousBriefVersionId,
    currentBriefVersionId: params.currentBriefVersionId,
    previousVersionNumber: params.previousVersionNumber,
    currentVersionNumber: params.currentVersionNumber,
    scalarDiffs,
    listDiffs,
    totalChangedFields,
  };
}
