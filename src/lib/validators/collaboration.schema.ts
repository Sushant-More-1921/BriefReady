import { z } from "zod";

function sanitizeInputText(value: string): string {
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
}

export const CreateShareInputSchema = z.object({
  projectId: z.string().trim().min(1, "Project ID is required."),
  analysisId: z.string().trim().min(1).optional(),
  expiresInDays: z
    .number()
    .int()
    .min(1, "Expiration must be at least 1 day.")
    .max(365, "Expiration cannot exceed 365 days.")
    .nullable()
    .optional(),
});

export const RevokeShareInputSchema = z.object({
  projectId: z.string().trim().min(1, "Project ID is required."),
  shareId: z.string().trim().min(1).optional(),
});

export const ClientResponseInputSchema = z.object({
  token: z.string().trim().min(1, "Sharing token is required."),
  questionId: z.string().trim().min(1, "Question ID is required.").max(120),
  responseText: z
    .string()
    .transform(sanitizeInputText)
    .pipe(
      z
        .string()
        .min(1, "Please enter a response before submitting.")
        .max(4000, "Response cannot exceed 4000 characters.")
    ),
  responderName: z
    .string()
    .transform(sanitizeInputText)
    .pipe(z.string().max(100, "Name cannot exceed 100 characters."))
    .optional(),
});

export const RequirementApprovalInputSchema = z.object({
  token: z.string().trim().min(1, "Sharing token is required."),
  requirementId: z.string().trim().min(1, "Requirement ID is required.").max(120),
  decision: z.enum(["Approved", "Rejected"]),
  comment: z
    .string()
    .transform(sanitizeInputText)
    .pipe(z.string().max(2000, "Comment cannot exceed 2000 characters."))
    .nullable()
    .optional(),
  decisionMaker: z
    .string()
    .transform(sanitizeInputText)
    .pipe(z.string().max(100, "Name cannot exceed 100 characters."))
    .optional(),
});
