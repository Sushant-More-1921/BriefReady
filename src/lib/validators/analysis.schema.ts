import { z } from "zod";

export const MAX_PROJECT_NAME_LENGTH = 120;
export const MIN_REQUEST_LENGTH = 10;
export const MAX_REQUEST_LENGTH = 15000;

export const FindingCategorySchema = z.enum([
  "objective",
  "deliverable",
  "feature",
  "page",
  "design",
  "technical",
  "timeline",
  "budget",
  "responsibility",
  "dependency",
  "acceptance_criteria",
]);

export const FindingStatusSchema = z.enum(["confirmed", "unclear", "missing"]);

export const PriorityLevelSchema = z.enum(["high", "medium", "low"]);

export const FindingEvidenceSchema = z
  .object({
    quote: z.string().trim().min(1),
  })
  .nullable();

export const RawFindingSchema = z.object({
  id: z.string().trim().min(1),
  title: z.string().trim().min(1).max(200),
  category: FindingCategorySchema,
  status: FindingStatusSchema,
  description: z.string().trim().min(1).max(1000),
  clarificationNote: z.string().trim().max(500).nullable().optional(),
  importanceReason: z.string().trim().max(500).nullable().optional(),
  evidence: FindingEvidenceSchema,
  translatedQuote: z.string().trim().max(500).nullable().optional(),
  priority: PriorityLevelSchema,
});

export const RawAIQuestionSchema = z.object({
  id: z.string().trim().min(1),
  question: z.string().trim().min(5).max(500),
  priority: PriorityLevelSchema,
  relatedFindingId: z.string().trim().min(1).nullable(),
  relatedRequirement: z.string().trim().max(200).optional(),
  reason: z.string().trim().max(500).optional(),
});

export const RawAIAnalysisResponseSchema = z.object({
  projectOverview: z.string().trim().min(1).max(2000),
  findings: z.array(RawFindingSchema).min(1).max(100),
  questions: z.array(RawAIQuestionSchema).max(50),
});

export const AnalyzeInputSchema = z.object({
  projectName: z
    .string()
    .trim()
    .min(2, "Project name must be at least 2 characters.")
    .max(
      MAX_PROJECT_NAME_LENGTH,
      `Project name must be at most ${MAX_PROJECT_NAME_LENGTH} characters.`
    ),
  originalRequest: z
    .string()
    .trim()
    .min(
      MIN_REQUEST_LENGTH,
      `Client request must be at least ${MIN_REQUEST_LENGTH} characters to analyze.`
    )
    .max(
      MAX_REQUEST_LENGTH,
      `Client request cannot exceed ${MAX_REQUEST_LENGTH} characters.`
    ),
});

export const CreateProjectInputSchema = AnalyzeInputSchema.extend({
  runAnalysis: z.boolean().optional().default(true),
});

export const UpdateProjectInputSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Project name must be at least 2 characters.")
      .max(MAX_PROJECT_NAME_LENGTH)
      .optional(),
    originalRequest: z
      .string()
      .trim()
      .min(MIN_REQUEST_LENGTH)
      .max(MAX_REQUEST_LENGTH)
      .optional(),
  })
  .refine(
    (val) => val.name !== undefined || val.originalRequest !== undefined,
    { message: "At least one field (name or originalRequest) must be provided." }
  );

export const ReanalyzeInputSchema = z.object({
  originalRequest: z
    .string()
    .trim()
    .min(MIN_REQUEST_LENGTH)
    .max(MAX_REQUEST_LENGTH)
    .optional(),
  projectName: z
    .string()
    .trim()
    .min(2)
    .max(MAX_PROJECT_NAME_LENGTH)
    .optional(),
});

export const ProjectBriefSchema = z.object({
  projectName: z.string().trim().min(1).max(200),
  projectOverview: z.string().trim().min(1).max(4000),
  objectives: z.array(z.string().trim().min(1).max(500)).max(50),
  confirmedScope: z.array(z.string().trim().min(1).max(500)).max(100),
  deliverables: z.array(z.string().trim().min(1).max(500)).max(100),
  technicalRequirements: z.array(z.string().trim().min(1).max(500)).max(50),
  timeline: z.string().trim().min(1).max(1000),
  budget: z.string().trim().min(1).max(1000),
  responsibilities: z.array(z.string().trim().min(1).max(500)).max(50),
  dependencies: z.array(z.string().trim().min(1).max(500)).max(50),
  acceptanceCriteria: z.array(z.string().trim().min(1).max(500)).max(50),
  unresolvedDecisions: z.array(z.string().trim().min(1).max(500)).max(100),
  disclaimer: z.string().trim().min(1).max(1000),
});

export const ChecklistPatchActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("add"),
    title: z.string().trim().min(1).max(240),
    description: z.string().trim().max(1000).optional().default(""),
  }),
  z.object({
    action: z.literal("update"),
    itemId: z.string().trim().min(1),
    title: z.string().trim().min(1).max(240).optional(),
    description: z.string().trim().max(1000).optional(),
    completed: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("delete"),
    itemId: z.string().trim().min(1),
  }),
  z.object({
    action: z.literal("replace_all"),
    items: z
      .array(
        z.object({
          id: z.string().trim().optional(),
          title: z.string().trim().min(1).max(240),
          description: z.string().trim().max(1000).optional().default(""),
          completed: z.boolean().default(false),
          sourceFindingId: z.string().trim().nullable().optional().default(null),
        })
      )
      .max(150),
  }),
]);

/**
 * Normalizes whitespace and line endings so unchanged client requests compare identically.
 */
export function normalizeClientRequest(text: string): string {
  return text.trim().replace(/\r\n/g, "\n").replace(/\s+/g, " ");
}
