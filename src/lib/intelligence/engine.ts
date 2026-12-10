import type { AICaller } from "@/lib/ai/analyzer";
import { extractJsonFromText } from "@/lib/ai/gemini";
import { callAiStructuredJson } from "@/lib/ai/provider";
import { locateQuoteInSource } from "@/lib/evidence/verifier";
import { RawAIIntelligenceResponseSchema } from "@/lib/validators/intelligence.schema";
import type { VerifiedFinding } from "@/types/analysis";
import type {
  ConflictSeverity,
  DoDItemStatus,
  RiskLevel,
} from "@/types/intelligence";
import {
  buildIntelligenceUserPrompt,
  INTELLIGENCE_SYSTEM_PROMPT,
} from "./prompts";

export interface GeneratedConflictDraft {
  requirementAId: string;
  requirementATitle: string;
  requirementAQuote: string | null;
  requirementBId: string;
  requirementBTitle: string;
  requirementBQuote: string | null;
  explanation: string;
  severity: ConflictSeverity;
  clarificationQuestion: string;
}

export interface GeneratedRiskDraft {
  title: string;
  description: string;
  relatedFindingId: string | null;
  relatedRequirement: string;
  evidenceOrReason: string;
  riskLevel: RiskLevel;
  mitigation: string;
}

export interface GeneratedDoDItemDraft {
  sourceFindingId: string | null;
  relatedRequirement: string;
  criterion: string;
  needsClarification: boolean;
  status: DoDItemStatus;
  sortOrder: number;
}

export interface GeneratedIntelligenceResult {
  conflicts: GeneratedConflictDraft[];
  risks: GeneratedRiskDraft[];
  definitionOfDoneSummary: string;
  definitionOfDoneItems: GeneratedDoDItemDraft[];
}

function verifyQuoteOrNull(
  originalRequest: string,
  quote: string | null | undefined
): string | null {
  if (!quote?.trim()) return null;
  const match = locateQuoteInSource(originalRequest, quote);
  if (!match.matched || !match.matchedRange) return null;
  return originalRequest.slice(match.matchedRange.start, match.matchedRange.end);
}

const CONTRADICTION_RULES: Array<{
  aRegex: RegExp;
  bRegex: RegExp;
  explanation: string;
  severity: ConflictSeverity;
  question: string;
}> = [
  {
    aRegex: /\b(without login|no login|no authentication|guest access|publicly accessible without)\b/i,
    bRegex: /\b(must log\s?in|must login|login required|require login|authentication required|every visitor must log)\b/i,
    explanation:
      "One requirement specifies access without login while another requires visitors to log in.",
    severity: "High",
    question:
      "Should visitors access the site without logging in, or is login mandatory before access?",
  },
  {
    aRegex: /\b(no payment|without payment|not include.*payment|free of charge|no online payment)\b/i,
    bRegex: /\b(online payment|payment gateway|support payment|checkout|accept payments|stripe|razorpay)\b/i,
    explanation:
      "One statement excludes payment functionality while another requests online payment support.",
    severity: "High",
    question:
      "Should online payment functionality be included or excluded from project scope?",
  },
  {
    aRegex: /\b(desktop[- ]only|only on desktop|exclusively on desktop)\b/i,
    bRegex: /\b(mobile|responsive|smartphone|ios|android|mobile devices)\b/i,
    explanation:
      "One requirement restricts the application to desktop only while another expects mobile support.",
    severity: "Medium",
    question:
      "Should the application be strictly desktop-only or responsive/available on mobile devices as well?",
  },
];

function detectRuleBasedConflicts(
  findings: VerifiedFinding[],
  originalRequest: string
): GeneratedConflictDraft[] {
  const detected: GeneratedConflictDraft[] = [];

  for (let i = 0; i < findings.length; i += 1) {
    for (let j = i + 1; j < findings.length; j += 1) {
      const a = findings[i];
      const b = findings[j];
      const aText = `${a.title} ${a.description} ${a.evidence?.quote ?? ""}`;
      const bText = `${b.title} ${b.description} ${b.evidence?.quote ?? ""}`;

      for (const rule of CONTRADICTION_RULES) {
        const forward = rule.aRegex.test(aText) && rule.bRegex.test(bText);
        const reverse = rule.aRegex.test(bText) && rule.bRegex.test(aText);
        if (forward || reverse) {
          detected.push({
            requirementAId: a.id,
            requirementATitle: a.title,
            requirementAQuote: verifyQuoteOrNull(
              originalRequest,
              a.evidence?.quote
            ),
            requirementBId: b.id,
            requirementBTitle: b.title,
            requirementBQuote: verifyQuoteOrNull(
              originalRequest,
              b.evidence?.quote
            ),
            explanation: rule.explanation,
            severity: rule.severity,
            clarificationQuestion: rule.question,
          });
          break;
        }
      }
    }
  }

  return detected;
}

/**
 * Deterministic fallback for conflicts, risks, and Definition of Done.
 */
export function buildDeterministicIntelligence(params: {
  originalRequest: string;
  findings: VerifiedFinding[];
}): GeneratedIntelligenceResult {
  const conflicts = detectRuleBasedConflicts(
    params.findings,
    params.originalRequest
  );

  const risks: GeneratedRiskDraft[] = [];
  for (const f of params.findings) {
    if (f.status === "unclear") {
      risks.push({
        title: `Ambiguous requirement: ${f.title}`,
        description:
          f.clarificationNote ||
          `${f.title} is stated vaguely and could cause rework if interpreted differently.`,
        relatedFindingId: f.id,
        relatedRequirement: f.title,
        evidenceOrReason: f.evidence?.quote
          ? `Ambiguous client phrase: "${f.evidence.quote}"`
          : f.description,
        riskLevel: f.priority === "high" ? "High" : "Medium",
        mitigation:
          "Confirm concrete acceptance parameters and examples with the client before implementation.",
      });
    } else if (f.status === "missing" && f.priority === "high") {
      risks.push({
        title: `Missing decision: ${f.title}`,
        description:
          f.importanceReason ||
          `${f.title} was not addressed in the client request.`,
        relatedFindingId: f.id,
        relatedRequirement: f.title,
        evidenceOrReason: "Critical requirement not specified in original request.",
        riskLevel: "Medium",
        mitigation:
          "Send the generated clarification question to align expectations before signing off scope.",
      });
    }
  }

  for (const c of conflicts) {
    risks.unshift({
      title: `Conflicting requirements: ${c.requirementATitle} vs ${c.requirementBTitle}`,
      description: c.explanation,
      relatedFindingId: c.requirementAId,
      relatedRequirement: `${c.requirementATitle} / ${c.requirementBTitle}`,
      evidenceOrReason: c.clarificationQuestion,
      riskLevel: c.severity,
      mitigation:
        "Resolve the contradiction with the client before building affected modules.",
    });
  }

  const dodItems: GeneratedDoDItemDraft[] = [];
  let sortOrder = 0;

  for (const f of params.findings) {
    if (f.status === "confirmed") {
      dodItems.push({
        sourceFindingId: f.id,
        relatedRequirement: f.title,
        criterion: `${f.title} is implemented and verified against: ${f.description}`,
        needsClarification: false,
        status: "Pending",
        sortOrder: sortOrder++,
      });
    } else if (f.status === "unclear") {
      dodItems.push({
        sourceFindingId: f.id,
        relatedRequirement: f.title,
        criterion: `Clarification needed before completion criteria can be finalized for "${f.title}".`,
        needsClarification: true,
        status: "Pending",
        sortOrder: sortOrder++,
      });
    }
  }

  return {
    conflicts,
    risks: risks.slice(0, 15),
    definitionOfDoneSummary:
      "Completion criteria derived strictly from confirmed requirements; unclear items are flagged for clarification.",
    definitionOfDoneItems: dodItems,
  };
}

export async function generateProjectIntelligence(params: {
  projectName: string;
  originalRequest: string;
  findings: VerifiedFinding[];
  approvedRequirementIds?: string[];
  aiCaller?: AICaller;
}): Promise<GeneratedIntelligenceResult> {
  const aiCaller = params.aiCaller ?? callAiStructuredJson;
  const findingMap = new Map(params.findings.map((f) => [f.id, f]));

  try {
    const userPrompt = buildIntelligenceUserPrompt({
      projectName: params.projectName,
      originalRequest: params.originalRequest,
      findings: params.findings,
      approvedRequirementIds: params.approvedRequirementIds,
    });

    const { rawText } = await aiCaller({
      systemPrompt: INTELLIGENCE_SYSTEM_PROMPT,
      userPrompt,
      model: "qwen/qwen3.8-27b",
    });

    const parsedJson = extractJsonFromText(rawText);
    const zodResult = RawAIIntelligenceResponseSchema.safeParse(parsedJson);
    if (!zodResult.success) {
      throw new Error("Intelligence AI output failed schema validation.");
    }

    const aiData = zodResult.data;

    // 1. Validate conflicts + verify verbatim quotes against originalRequest
    const verifiedConflicts: GeneratedConflictDraft[] = [];
    const conflictPairKeys = new Set<string>();

    for (const c of aiData.conflicts) {
      if (c.requirementAId === c.requirementBId) continue;
      const findingA = findingMap.get(c.requirementAId);
      const findingB = findingMap.get(c.requirementBId);
      if (!findingA || !findingB) continue;

      const pairKey = [c.requirementAId, c.requirementBId].sort().join("::");
      if (conflictPairKeys.has(pairKey)) continue;
      conflictPairKeys.add(pairKey);

      verifiedConflicts.push({
        requirementAId: findingA.id,
        requirementATitle: findingA.title,
        requirementAQuote:
          verifyQuoteOrNull(params.originalRequest, c.requirementAQuote) ??
          verifyQuoteOrNull(params.originalRequest, findingA.evidence?.quote),
        requirementBId: findingB.id,
        requirementBTitle: findingB.title,
        requirementBQuote:
          verifyQuoteOrNull(params.originalRequest, c.requirementBQuote) ??
          verifyQuoteOrNull(params.originalRequest, findingB.evidence?.quote),
        explanation: c.explanation,
        severity: c.severity,
        clarificationQuestion: c.clarificationQuestion,
      });
    }

    // Merge deterministic contradiction checks if AI missed a direct pair
    for (const ruleConflict of detectRuleBasedConflicts(
      params.findings,
      params.originalRequest
    )) {
      const pairKey = [
        ruleConflict.requirementAId,
        ruleConflict.requirementBId,
      ]
        .sort()
        .join("::");
      if (!conflictPairKeys.has(pairKey)) {
        conflictPairKeys.add(pairKey);
        verifiedConflicts.push(ruleConflict);
      }
    }

    // 2. Validate risks
    const verifiedRisks: GeneratedRiskDraft[] = aiData.risks.map((r) => {
      const matched = r.relatedFindingId
        ? findingMap.get(r.relatedFindingId)
        : undefined;
      return {
        title: r.title,
        description: r.description,
        relatedFindingId: matched?.id ?? null,
        relatedRequirement: matched?.title ?? r.relatedRequirement,
        evidenceOrReason: r.evidenceOrReason,
        riskLevel: r.riskLevel,
        mitigation: r.mitigation,
      };
    });

    // 3. Validate Definition of Done items (enforce no invented criteria for unclear/missing)
    const verifiedDoDItems: GeneratedDoDItemDraft[] =
      aiData.definitionOfDoneItems.map((item, idx) => {
        const matched = item.sourceFindingId
          ? findingMap.get(item.sourceFindingId)
          : undefined;
        const isConfirmed =
          matched?.status === "confirmed" ||
          (matched &&
            params.approvedRequirementIds?.includes(matched.id) === true);

        const needsClarification = matched
          ? !isConfirmed || item.needsClarification
          : item.needsClarification;

        return {
          sourceFindingId: matched?.id ?? null,
          relatedRequirement: matched?.title ?? item.relatedRequirement,
          criterion: item.criterion,
          needsClarification,
          status: "Pending",
          sortOrder: idx,
        };
      });

    return {
      conflicts: verifiedConflicts,
      risks: verifiedRisks,
      definitionOfDoneSummary: aiData.definitionOfDoneSummary,
      definitionOfDoneItems: verifiedDoDItems,
    };
  } catch (err) {
    console.warn(
      "[BriefReady Intelligence] Falling back to deterministic intelligence:",
      { reason: err instanceof Error ? err.message : String(err) }
    );
    return buildDeterministicIntelligence({
      originalRequest: params.originalRequest,
      findings: params.findings,
    });
  }
}
