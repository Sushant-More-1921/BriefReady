import { z } from "zod";
import {
  MAX_PROJECT_NAME_LENGTH,
  MAX_REQUEST_LENGTH,
  MIN_REQUEST_LENGTH,
  ProjectBriefSchema,
} from "./analysis.schema";

export const CreateRequestVersionInputSchema = z.object({
  projectId: z.string().trim().min(1, "Project ID is required."),
  updatedRequest: z
    .string()
    .trim()
    .min(
      MIN_REQUEST_LENGTH,
      `Updated request must be at least ${MIN_REQUEST_LENGTH} characters.`
    )
    .max(
      MAX_REQUEST_LENGTH,
      `Updated request cannot exceed ${MAX_REQUEST_LENGTH} characters.`
    ),
  projectName: z
    .string()
    .trim()
    .min(2)
    .max(MAX_PROJECT_NAME_LENGTH)
    .optional(),
});

export const CompareVersionsInputSchema = z
  .object({
    projectId: z.string().trim().min(1, "Project ID is required."),
    previousVersionId: z.string().trim().min(1, "Previous version ID is required."),
    currentVersionId: z.string().trim().min(1, "Current version ID is required."),
    forceRefresh: z.boolean().optional().default(false),
  })
  .refine((val) => val.previousVersionId !== val.currentVersionId, {
    message: "Select two different versions to compare.",
  });

export const CreateBriefVersionInputSchema = z.object({
  projectId: z.string().trim().min(1, "Project ID is required."),
  requestVersionId: z.string().trim().min(1, "Request version ID is required."),
  brief: ProjectBriefSchema,
  changeNote: z.string().trim().max(500).optional().default(""),
});

export const UpdateScopeChangeReviewSchema = z.object({
  projectId: z.string().trim().min(1, "Project ID is required."),
  scopeChangeId: z.string().trim().min(1, "Scope change ID is required."),
  reviewStatus: z.enum(["Pending Review", "Reviewed", "No Action Needed"]),
});

export const RawAIComparisonItemSchema = z.object({
  previousFindingId: z.string().trim().min(1).nullable(),
  currentFindingId: z.string().trim().min(1).nullable(),
  title: z.string().trim().min(1).max(200),
  category: z.string().trim().min(1).max(60).optional().default("feature"),
  status: z.enum(["Added", "Removed", "Modified", "Unchanged", "Needs Review"]),
  classification: z.enum([
    "Scope Change",
    "Minor Wording",
    "Clarification",
    "Ambiguous Review",
  ]),
  impactType: z.enum([
    "Adds Work",
    "Removes Work",
    "Changes Deliverable",
    "No Scope Impact",
    "Needs Review",
  ]),
  previousRequirement: z.string().trim().max(1000).nullable(),
  updatedRequirement: z.string().trim().max(1000).nullable(),
  explanation: z.string().trim().min(1).max(1000),
  previousQuote: z.string().trim().max(500).nullable(),
  updatedQuote: z.string().trim().max(500).nullable(),
  affectedDeliverables: z.array(z.string().trim().min(1).max(200)).max(20).default([]),
  needsOwnerReview: z.boolean(),
  explicitlyRemoved: z.boolean().optional().default(false),
});

export const RawAIComparisonResponseSchema = z.object({
  summaryText: z.string().trim().min(1).max(2000),
  items: z.array(RawAIComparisonItemSchema).max(150),
});
