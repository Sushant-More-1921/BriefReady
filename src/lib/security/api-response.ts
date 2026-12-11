import { NextResponse } from "next/server";
import { ZodError } from "zod";
import {
  GeminiApiError,
  GeminiConfigError,
  GeminiInvalidResponseError,
  GeminiRateLimitError,
  GeminiTimeoutError,
} from "@/lib/ai/gemini";
import { AccountConflictError } from "@/lib/auth/errors";
import { SupabaseAuthConfigError } from "@/lib/auth/supabase";
import {
  CollaborationTargetNotFoundError,
  DuplicateSubmissionError,
  ShareTokenExpiredError,
  ShareTokenInvalidError,
  ShareTokenRevokedError,
} from "@/lib/collaboration/errors";
import {
  DatabaseConfigError,
  isTransientConnectionError,
  ProjectForbiddenError,
  ProjectNotFoundError,
} from "@/lib/db";
import type { ApiErrorResponse, ApiSuccessResponse } from "@/types/project";

export function apiSuccess<T>(data: T, status = 200): NextResponse {
  const body: ApiSuccessResponse<T> = { success: true, data };
  return NextResponse.json(body, { status });
}

export function apiError(
  code: string,
  message: string,
  status = 400,
  details?: unknown
): NextResponse {
  const body: ApiErrorResponse = {
    success: false,
    error: {
      code,
      message,
      ...(details !== undefined ? { details } : {}),
    },
  };
  return NextResponse.json(body, { status });
}

export function handleRouteError(error: unknown): NextResponse {
  if (error instanceof ZodError) {
    return apiError("VALIDATION_ERROR", "Invalid request payload.", 400, {
      issues: error.issues.map((i) => ({
        path: i.path.join("."),
        message: i.message,
      })),
    });
  }

  if (error instanceof ProjectNotFoundError) {
    return apiError("NOT_FOUND", error.message, 404);
  }

  if (error instanceof ProjectForbiddenError) {
    return apiError("FORBIDDEN", error.message, 403);
  }

  if (error instanceof ShareTokenInvalidError) {
    return apiError("SHARE_TOKEN_INVALID", error.message, 404);
  }

  if (error instanceof ShareTokenRevokedError) {
    return apiError("SHARE_TOKEN_REVOKED", error.message, 410);
  }

  if (error instanceof ShareTokenExpiredError) {
    return apiError("SHARE_TOKEN_EXPIRED", error.message, 410);
  }

  if (error instanceof DuplicateSubmissionError) {
    return apiError("DUPLICATE_SUBMISSION", error.message, 409);
  }

  if (error instanceof CollaborationTargetNotFoundError) {
    return apiError("NOT_FOUND", error.message, 404);
  }

  if (error instanceof AccountConflictError) {
    return apiError("ACCOUNT_CONFLICT", error.message, 409);
  }

  if (error instanceof SupabaseAuthConfigError) {
    return apiError("SUPABASE_AUTH_NOT_CONFIGURED", error.message, 503);
  }

  if (error instanceof DatabaseConfigError) {
    return apiError("DATABASE_NOT_CONFIGURED", error.message, 503);
  }

  if (error instanceof GeminiConfigError) {
    return apiError("AI_NOT_CONFIGURED", error.message, 503);
  }

  if (error instanceof GeminiRateLimitError) {
    return apiError("AI_RATE_LIMITED", error.message, 429);
  }

  if (error instanceof GeminiTimeoutError) {
    return apiError("AI_TIMEOUT", error.message, 504);
  }

  if (error instanceof GeminiInvalidResponseError) {
    return apiError("AI_INVALID_RESPONSE", error.message, 502);
  }

  if (error instanceof GeminiApiError) {
    return apiError("AI_UPSTREAM_ERROR", error.message, error.statusCode);
  }

  const message = error instanceof Error ? error.message : String(error);
  const lower = message.toLowerCase();
  if (
    isTransientConnectionError(error) ||
    lower.includes("prisma") ||
    lower.includes("database")
  ) {
    console.error("[BriefReady DB Error]", {
      name: error instanceof Error ? error.name : "DatabaseError",
      message: message.replace(/postgres(?:ql)?:\/\/[^\s"']+/gi, "[redacted]"),
    });
    return apiError(
      "DATABASE_ERROR",
      "Database service is unavailable. Verify DATABASE_URL and database connectivity.",
      503
    );
  }

  console.error("[BriefReady API Error]", {
    name: error instanceof Error ? error.name : "UnknownError",
    message: error instanceof Error ? error.message : "Unhandled error",
  });

  return apiError(
    "INTERNAL_SERVER_ERROR",
    "An unexpected server error occurred. Please try again.",
    500
  );
}
