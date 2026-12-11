import { z } from "zod";
import {
  MAX_PROJECT_NAME_LENGTH,
  MAX_REQUEST_LENGTH,
  MIN_REQUEST_LENGTH,
  ProjectBriefSchema,
} from "./analysis.schema";

export const SignUpInputSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, "Full name must be at least 2 characters.")
      .max(100, "Full name cannot exceed 100 characters."),
    email: z.string().trim().email("Please enter a valid email address."),
    password: z
      .string()
      .min(6, "Password must be at least 6 characters.")
      .max(128, "Password cannot exceed 128 characters."),
    confirmPassword: z.string(),
  })
  .refine((val) => val.password === val.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

export const SignInInputSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address."),
  password: z.string().min(1, "Password is required.").max(128),
});

export const ForgotPasswordInputSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address."),
});

export const ResendVerificationInputSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address."),
});

export const OAuthSessionInputSchema = z.object({
  accessToken: z
    .string()
    .trim()
    .min(10, "Invalid OAuth access token."),
});

export const UpdateProfileInputSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters.")
    .max(100, "Full name cannot exceed 100 characters."),
});

export const ResetPasswordInputSchema = z
  .object({
    accessToken: z
      .string()
      .trim()
      .min(10, "Invalid or expired recovery token."),
    password: z
      .string()
      .min(6, "Password must be at least 6 characters.")
      .max(128, "Password cannot exceed 128 characters."),
    confirmPassword: z.string(),
  })
  .refine((val) => val.password === val.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

export const ChangePasswordInputSchema = z
  .object({
    currentPassword: z
      .string()
      .min(1, "Current password is required.")
      .max(128),
    newPassword: z
      .string()
      .min(6, "New password must be at least 6 characters.")
      .max(128, "New password cannot exceed 128 characters."),
    confirmNewPassword: z.string(),
  })
  .refine((val) => val.newPassword === val.confirmNewPassword, {
    message: "New passwords do not match.",
    path: ["confirmNewPassword"],
  });

export const GuestChecklistItemMigrationSchema = z.object({
  id: z.string().trim().optional(),
  title: z.string().trim().min(1).max(240),
  description: z.string().trim().max(1000).optional().default(""),
  completed: z.boolean().default(false),
  sourceFindingId: z.string().trim().nullable().optional().default(null),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
});

export const GuestAnalysisMigrationSchema = z.object({
  id: z.string().trim().optional(),
  version: z.number().int().min(1),
  projectOverview: z.string().trim().min(1).max(4000),
  findings: z.array(z.record(z.string(), z.unknown())).max(150),
  questions: z.array(z.record(z.string(), z.unknown())).max(100),
  brief: ProjectBriefSchema,
  verificationSummary: z.record(z.string(), z.unknown()).optional(),
  modelUsed: z.string().trim().max(120).optional(),
  createdAt: z.string().optional(),
});

export const GuestProjectMigrationSchema = z.object({
  id: z.string().trim().min(1, "Guest project ID is required.").max(120),
  name: z.string().trim().min(1).max(MAX_PROJECT_NAME_LENGTH),
  originalRequest: z
    .string()
    .trim()
    .min(MIN_REQUEST_LENGTH)
    .max(MAX_REQUEST_LENGTH),
  createdAt: z.string().optional(),
  updatedAt: z.string().optional(),
  analyses: z.array(GuestAnalysisMigrationSchema).max(50).default([]),
  checklistItems: z.array(GuestChecklistItemMigrationSchema).max(200).default([]),
});

export const MigrateGuestProjectsSchema = z.object({
  projects: z
    .array(GuestProjectMigrationSchema)
    .min(1, "At least one local project is required to import.")
    .max(50, "Cannot migrate more than 50 projects in a single batch."),
});
