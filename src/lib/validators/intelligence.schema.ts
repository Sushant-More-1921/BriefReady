import { z } from "zod";

export const IntelligenceRunInputSchema = z.object({
  projectId: z.string().trim().min(1, "Project ID is required."),
  analysisId: z.string().trim().min(1).optional(),
  forceRefresh: z.boolean().optional().default(false),
});

export const UpdateConflictStatusSchema = z.object({
  projectId: z.string().trim().min(1, "Project ID is required."),
  conflictId: z.string().trim().min(1, "Conflict ID is required."),
  status: z.enum(["Detected", "Under Review", "Resolved", "Unresolved"]),
  resolutionNote: z.string().trim().max(1000).nullable().optional(),
});

export const UpdateRiskStatusSchema = z.object({
  projectId: z.string().trim().min(1, "Project ID is required."),
  riskId: z.string().trim().min(1, "Risk ID is required."),
  status: z.enum(["Open", "In Progress", "Resolved"]),
});

export const DoDPatchInputSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("toggle"),
    projectId: z.string().trim().min(1),
    itemId: z.string().trim().min(1),
    status: z.enum(["Pending", "Completed"]),
  }),
  z.object({
    action: z.literal("edit"),
    projectId: z.string().trim().min(1),
    itemId: z.string().trim().min(1),
    criterion: z
      .string()
      .trim()
      .min(3, "Criterion must be at least 3 characters.")
      .max(500),
    relatedRequirement: z.string().trim().min(1).max(200).optional(),
  }),
  z.object({
    action: z.literal("add"),
    projectId: z.string().trim().min(1),
    definitionOfDoneId: z.string().trim().min(1),
    criterion: z
      .string()
      .trim()
      .min(3, "Criterion must be at least 3 characters.")
      .max(500),
    relatedRequirement: z
      .string()
      .trim()
      .min(1, "Related requirement is required.")
      .max(200),
    sourceFindingId: z.string().trim().nullable().optional().default(null),
  }),
  z.object({
    action: z.literal("delete"),
    projectId: z.string().trim().min(1),
    itemId: z.string().trim().min(1),
  }),
]);

export const RawAIConflictSchema = z.object({
  requirementAId: z.string().trim().min(1),
  requirementATitle: z.string().trim().min(1).max(200),
  requirementAQuote: z.string().trim().max(500).nullable().optional(),
  requirementBId: z.string().trim().min(1),
  requirementBTitle: z.string().trim().min(1).max(200),
  requirementBQuote: z.string().trim().max(500).nullable().optional(),
  explanation: z.string().trim().min(1).max(1000),
  severity: z.enum(["Low", "Medium", "High"]),
  clarificationQuestion: z.string().trim().min(5).max(500),
});

export const RawAIRiskSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().min(1).max(1000),
  relatedFindingId: z.string().trim().min(1).nullable().optional(),
  relatedRequirement: z.string().trim().min(1).max(200),
  evidenceOrReason: z.string().trim().min(1).max(500),
  riskLevel: z.enum(["Low", "Medium", "High"]),
  mitigation: z.string().trim().min(1).max(1000),
});

export const RawAIDoDItemSchema = z.object({
  sourceFindingId: z.string().trim().min(1).nullable().optional(),
  relatedRequirement: z.string().trim().min(1).max(200),
  criterion: z.string().trim().min(3).max(500),
  needsClarification: z.boolean().default(false),
});

export const RawAIIntelligenceResponseSchema = z.object({
  conflicts: z.array(RawAIConflictSchema).max(30),
  risks: z.array(RawAIRiskSchema).max(30),
  definitionOfDoneSummary: z.string().trim().min(1).max(1000),
  definitionOfDoneItems: z.array(RawAIDoDItemSchema).max(80),
});
