import { verifyFindings } from "@/lib/evidence/verifier";
import { generateProjectBrief } from "@/lib/generators/brief";
import { generateDeliverablesChecklist } from "@/lib/generators/checklist";
import { generateClarificationQuestions } from "@/lib/generators/questions";
import { detectClientRequestLanguage } from "@/lib/intelligence/language";
import { RawAIAnalysisResponseSchema } from "@/lib/validators/analysis.schema";
import type { ValidatedAnalysisResult } from "@/types/analysis";
import {
  extractJsonFromText,
  GeminiInvalidResponseError,
  type GeminiGenerateOptions,
  type GeminiGenerateResult,
} from "./gemini";
import { callAiStructuredJson } from "./provider";
import { ANALYSIS_SYSTEM_PROMPT, buildAnalysisUserPrompt } from "./prompts";

export type AICaller = (
  options: GeminiGenerateOptions
) => Promise<GeminiGenerateResult>;

export interface AnalyzeRequestParams {
  projectName: string;
  originalRequest: string;
  aiCaller?: AICaller;
}

export async function analyzeClientRequest({
  projectName,
  originalRequest,
  aiCaller = callAiStructuredJson,
}: AnalyzeRequestParams): Promise<ValidatedAnalysisResult> {
  const languageAnalysis = detectClientRequestLanguage(originalRequest);
  const userPrompt = buildAnalysisUserPrompt(projectName, originalRequest);

  const { rawText, modelUsed } = await aiCaller({
    systemPrompt: ANALYSIS_SYSTEM_PROMPT,
    userPrompt,
  });

  const parsedJson = extractJsonFromText(rawText);
  const zodResult = RawAIAnalysisResponseSchema.safeParse(parsedJson);

  if (!zodResult.success) {
    const issueSummary = zodResult.error.issues
      .slice(0, 3)
      .map((i) => `${i.path.join(".") || "root"}: ${i.message}`)
      .join("; ");
    throw new GeminiInvalidResponseError(
      `AI output failed schema validation (${issueSummary}).`
    );
  }

  const validatedRaw = zodResult.data;

  const { findings: verifiedFindings, summary: verificationSummary } =
    verifyFindings(validatedRaw.findings, originalRequest);

  const questions = generateClarificationQuestions(
    verifiedFindings,
    validatedRaw.questions
  );
  const brief = generateProjectBrief(
    projectName,
    validatedRaw.projectOverview,
    verifiedFindings
  );
  const checklistDraft = generateDeliverablesChecklist(verifiedFindings);

  return {
    projectOverview: validatedRaw.projectOverview,
    findings: verifiedFindings,
    questions,
    brief,
    checklistDraft,
    verificationSummary,
    modelUsed,
    analyzedAt: new Date().toISOString(),
    languageAnalysis,
  };
}
