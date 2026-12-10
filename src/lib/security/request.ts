import { z } from "zod";
import { apiError } from "@/lib/security/api-response";
import {
  checkRateLimit,
  getClientIdentifier,
} from "@/lib/security/rate-limit";
import {
  getSessionFromRequest,
  type SessionPayload,
} from "@/lib/security/session";

const MAX_BODY_BYTES = 64 * 1024;

export async function readValidatedJson<T>(
  req: Request,
  schema: z.ZodType<T>
): Promise<{ data: T } | { errorResponse: ReturnType<typeof apiError> }> {
  const contentLengthHeader = req.headers.get("content-length");
  if (contentLengthHeader) {
    const len = Number(contentLengthHeader);
    if (Number.isFinite(len) && len > MAX_BODY_BYTES) {
      return {
        errorResponse: apiError(
          "PAYLOAD_TOO_LARGE",
          "Request payload exceeds the 64 KB size limit.",
          413
        ),
      };
    }
  }

  let rawText: string;
  try {
    rawText = await req.text();
  } catch {
    return {
      errorResponse: apiError(
        "INVALID_BODY",
        "Unable to read request body.",
        400
      ),
    };
  }

  if (Buffer.byteLength(rawText, "utf8") > MAX_BODY_BYTES) {
    return {
      errorResponse: apiError(
        "PAYLOAD_TOO_LARGE",
        "Request payload exceeds the 64 KB size limit.",
        413
      ),
    };
  }

  let parsed: unknown;
  try {
    parsed = rawText ? JSON.parse(rawText) : {};
  } catch {
    return {
      errorResponse: apiError(
        "INVALID_JSON",
        "Request body must be valid JSON.",
        400
      ),
    };
  }

  const result = schema.safeParse(parsed);
  if (!result.success) {
    return {
      errorResponse: apiError("VALIDATION_ERROR", "Invalid request input.", 400, {
        issues: result.error.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
      }),
    };
  }

  return { data: result.data };
}

export function enforceRateLimit(
  req: Request,
  bucket: string,
  limit = 20,
  windowMs = 60_000
): ReturnType<typeof apiError> | null {
  const clientId = getClientIdentifier(req.headers);
  const res = checkRateLimit(`${bucket}:${clientId}`, limit, windowMs);
  if (!res.allowed) {
    return apiError(
      "RATE_LIMITED",
      "Too many requests. Please wait a moment before trying again.",
      429,
      { resetAt: new Date(res.resetAt).toISOString() }
    );
  }
  return null;
}

export function requireSession(
  req: Request
): { session: SessionPayload } | { errorResponse: ReturnType<typeof apiError> } {
  const session = getSessionFromRequest(req);
  if (!session) {
    return {
      errorResponse: apiError(
        "UNAUTHORIZED",
        "Authentication required. Sign in to access this resource.",
        401
      ),
    };
  }
  return { session };
}

export function requireAuthenticatedSession(
  req: Request
): { session: SessionPayload } | { errorResponse: ReturnType<typeof apiError> } {
  const session = getSessionFromRequest(req);
  if (!session || session.authMode !== "authenticated" || !session.userId) {
    return {
      errorResponse: apiError(
        "UNAUTHORIZED",
        "Authenticated account session required. Please sign in.",
        401
      ),
    };
  }
  return { session };
}
