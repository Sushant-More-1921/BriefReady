import { z } from "zod";
import { isDatabaseConfigured } from "@/lib/db";
import { findOrCreateWorkspaceUser } from "@/lib/projects/repository";
import {
  apiError,
  apiSuccess,
  handleRouteError,
} from "@/lib/security/api-response";
import {
  enforceRateLimit,
  readValidatedJson,
} from "@/lib/security/request";
import {
  attachSessionCookie,
  getSessionFromRequest,
  type SessionPayload,
} from "@/lib/security/session";

const SessionPostSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address.").optional(),
});

export async function GET(req: Request) {
  try {
    if (!isDatabaseConfigured()) {
      return apiError(
        "DATABASE_NOT_CONFIGURED",
        "DATABASE_URL is not configured. Set a valid Supabase PostgreSQL connection string in .env.",
        503
      );
    }

    const existing = getSessionFromRequest(req);
    const headerEmail = req.headers
      .get("x-briefready-workspace-email")
      ?.trim()
      .toLowerCase();
    const validHeaderEmail =
      headerEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(headerEmail)
        ? headerEmail
        : undefined;

    const user = await findOrCreateWorkspaceUser({
      userId: existing?.userId,
      email: existing?.email ?? validHeaderEmail,
    });

    const payload: SessionPayload = {
      userId: user.id,
      email: user.email,
      issuedAt: Date.now(),
    };

    const res = apiSuccess({
      user: { id: user.id, email: user.email },
    });

    if (!existing || existing.userId !== user.id) {
      attachSessionCookie(res, payload);
    }

    return res;
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(req: Request) {
  const rateLimited = enforceRateLimit(req, "auth:session", 20, 60_000);
  if (rateLimited) return rateLimited;

  try {
    const parsed = await readValidatedJson(req, SessionPostSchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;

    const user = await findOrCreateWorkspaceUser({
      email: parsed.data.email,
    });

    const payload: SessionPayload = {
      userId: user.id,
      email: user.email,
      issuedAt: Date.now(),
    };

    const res = apiSuccess({
      user: { id: user.id, email: user.email },
    });
    attachSessionCookie(res, payload);
    return res;
  } catch (error) {
    return handleRouteError(error);
  }
}
