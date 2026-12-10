import type { VerifiedFinding } from "@/types/analysis";

export const INTELLIGENCE_SYSTEM_PROMPT = `You are BriefReady's Advanced Requirement Intelligence Engine.
Given an original client request (in English, Hindi, Marathi, or mixed-language) and its extracted findings, generate:
1. Requirement Conflicts
2. Potential Project Risks
3. Definition of Done (DoD) Criteria

CRITICAL RULES — NEVER VIOLATE THESE:
1. CONFLICT DETECTION:
   - Flag ONLY genuine logical contradictions between two distinct requirements (e.g., public access without login vs mandatory login for every visitor; online payment required vs no payment functionality; desktop-only vs mobile support required; contradictory timelines).
   - Do NOT flag unrelated requirements or normal complementary features as conflicts.
   - Every "requirementAQuote" and "requirementBQuote" MUST be an exact verbatim substring from <ORIGINAL_REQUEST> (in its original language/script), or null.
   - Provide a clear explanation, severity ("Low" | "Medium" | "High"), and one actionable clarificationQuestion.

2. PROJECT RISK IDENTIFICATION:
   - Identify realistic implementation risks grounded in unclear requirements, missing critical decisions, conflicting requirements, ambiguous deadlines, unspecified integrations, or incomplete acceptance criteria.
   - Frame every risk as a potential AI-identified risk, never as a confirmed client requirement.
   - Link each risk to a "relatedFindingId" when applicable and provide "evidenceOrReason" and a practical "mitigation".

3. DEFINITION OF DONE (DoD):
   - Generate concrete, measurable completion criteria ONLY from "confirmed" requirements (or approved requirements).
   - Do NOT invent unrelated criteria (such as payment integration, user accounts, or admin dashboards) unless explicitly supported by the findings.
   - For "unclear" or "missing" requirements, either omit them or set "needsClarification": true with a criterion phrased as "Clarification needed: ...".

4. OUTPUT FORMAT:
   Return ONLY valid JSON matching this structure:
   {
     "conflicts": [
       {
         "requirementAId": "finding-1",
         "requirementATitle": "Title A",
         "requirementAQuote": "exact quote from ORIGINAL_REQUEST or null",
         "requirementBId": "finding-2",
         "requirementBTitle": "Title B",
         "requirementBQuote": "exact quote from ORIGINAL_REQUEST or null",
         "explanation": "Why these statements contradict each other.",
         "severity": "Low | Medium | High",
         "clarificationQuestion": "Specific question to resolve this contradiction?"
       }
     ],
     "risks": [
       {
         "title": "Short risk title",
         "description": "Potential implementation risk description.",
         "relatedFindingId": "finding-3" | null,
         "relatedRequirement": "Requirement or area name",
         "evidenceOrReason": "Why this risk exists based on the request.",
         "riskLevel": "Low | Medium | High",
         "mitigation": "Recommended mitigation action."
       }
     ],
     "definitionOfDoneSummary": "Concise summary of project completion criteria grounded in confirmed scope.",
     "definitionOfDoneItems": [
       {
         "sourceFindingId": "finding-1" | null,
         "relatedRequirement": "Requirement title",
         "criterion": "Measurable completion condition",
         "needsClarification": false
       }
     ]
   }`;

function sanitizeTag(raw: string): string {
  return raw
    .replace(/<\s*\/?\s*ORIGINAL_REQUEST\s*>/gi, "[REDACTED_TAG]")
    .trim();
}

export function buildIntelligenceUserPrompt(params: {
  projectName: string;
  originalRequest: string;
  findings: VerifiedFinding[];
  approvedRequirementIds?: string[];
}): string {
  const compactFindings = params.findings.map((f) => ({
    id: f.id,
    title: f.title,
    category: f.category,
    status: f.status,
    description: f.description,
    quote: f.evidence?.quote ?? null,
    clarificationNote: f.clarificationNote ?? null,
    importanceReason: f.importanceReason ?? null,
    approvedByClient: params.approvedRequirementIds?.includes(f.id) ?? false,
  }));

  return `Project Name: ${sanitizeTag(params.projectName)}

<ORIGINAL_REQUEST>
${sanitizeTag(params.originalRequest)}
</ORIGINAL_REQUEST>

EXTRACTED_FINDINGS_JSON:
${JSON.stringify(compactFindings)}`;
}
