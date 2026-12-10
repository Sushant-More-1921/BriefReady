import {
  createSupabaseServerAuthClient,
  isSupabaseAuthConfigured,
} from "@/lib/auth/supabase";
import { getDb, ProjectNotFoundError } from "@/lib/db";
import { apiSuccess, handleRouteError } from "@/lib/security/api-response";
import {
  enforceRateLimit,
  readValidatedJson,
  requireAuthenticatedSession,
} from "@/lib/security/request";
import {
  attachSessionCookie,
  getSupabaseAccessTokenFromRequest,
} from "@/lib/security/session";
import { UpdateProfileInputSchema } from "@/lib/validators/auth.schema";

export async function GET(req: Request) {
  const auth = requireAuthenticatedSession(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  try {
    const db = getDb();
    const user = await db.user.findUnique({
      where: { id: auth.session.userId },
      select: {
        id: true,
        email: true,
        name: true,
        supabaseUserId: true,
        createdAt: true,
      },
    });
    if (!user) throw new ProjectNotFoundError("User profile not found.");

    return apiSuccess({
      profile: {
        id: user.id,
        email: user.email,
        fullName: user.name,
        supabaseUserId: user.supabaseUserId,
        createdAt: user.createdAt.toISOString(),
      },
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PATCH(req: Request) {
  const auth = requireAuthenticatedSession(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  const rateLimited = enforceRateLimit(req, "auth:profile", 20, 60_000);
  if (rateLimited) return rateLimited;

  try {
    const parsed = await readValidatedJson(req, UpdateProfileInputSchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;

    const db = getDb();
    const updated = await db.user.update({
      where: { id: auth.session.userId },
      data: { name: parsed.data.fullName },
      select: {
        id: true,
        email: true,
        name: true,
        supabaseUserId: true,
        createdAt: true,
      },
    });

    const accessToken = getSupabaseAccessTokenFromRequest(req);
    if (accessToken && isSupabaseAuthConfigured()) {
      try {
        const supabase = createSupabaseServerAuthClient(accessToken);
        await supabase.auth.updateUser({
          data: { full_name: parsed.data.fullName },
        });
      } catch {
        // Non-fatal if access token expired; DB profile is updated
      }
    }

    const res = apiSuccess({
      profile: {
        id: updated.id,
        email: updated.email,
        fullName: updated.name,
        supabaseUserId: updated.supabaseUserId,
        createdAt: updated.createdAt.toISOString(),
      },
    });

    attachSessionCookie(res, {
      ...auth.session,
      fullName: updated.name,
    });
    return res;
  } catch (error) {
    return handleRouteError(error);
  }
}
