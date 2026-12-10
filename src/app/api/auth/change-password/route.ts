import { hashPassword, verifyPassword } from "@/lib/auth/password";
import {
  createSupabaseServerAuthClient,
  isSupabaseAuthConfigured,
} from "@/lib/auth/supabase";
import { getDb, ProjectNotFoundError } from "@/lib/db";
import {
  apiError,
  apiSuccess,
  handleRouteError,
} from "@/lib/security/api-response";
import {
  enforceRateLimit,
  readValidatedJson,
  requireAuthenticatedSession,
} from "@/lib/security/request";
import { getSupabaseAccessTokenFromRequest } from "@/lib/security/session";
import { ChangePasswordInputSchema } from "@/lib/validators/auth.schema";

export async function POST(req: Request) {
  const auth = requireAuthenticatedSession(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  const rateLimited = enforceRateLimit(req, "auth:change-password", 10, 60_000);
  if (rateLimited) return rateLimited;

  try {
    const parsed = await readValidatedJson(req, ChangePasswordInputSchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;

    const db = getDb();
    const user = await db.user.findUnique({
      where: { id: auth.session.userId },
      select: {
        id: true,
        email: true,
        passwordHash: true,
        supabaseUserId: true,
      },
    });
    if (!user) throw new ProjectNotFoundError("User account not found.");

    let verified = false;
    if (user.passwordHash) {
      verified = verifyPassword(parsed.data.currentPassword, user.passwordHash);
    } else if (isSupabaseAuthConfigured()) {
      const supabase = createSupabaseServerAuthClient();
      const { error } = await supabase.auth.signInWithPassword({
        email: user.email,
        password: parsed.data.currentPassword,
      });
      verified = !error;
    }

    if (!verified) {
      return apiError(
        "INVALID_PASSWORD",
        "Current password is incorrect.",
        401
      );
    }

    const accessToken = getSupabaseAccessTokenFromRequest(req);
    if (accessToken && isSupabaseAuthConfigured() && user.supabaseUserId) {
      const supabase = createSupabaseServerAuthClient(accessToken);
      const { error } = await supabase.auth.updateUser({
        password: parsed.data.newPassword,
      });
      if (error) {
        return apiError("PASSWORD_UPDATE_FAILED", error.message, 400);
      }
    }

    await db.user.update({
      where: { id: user.id },
      data: { passwordHash: hashPassword(parsed.data.newPassword) },
    });

    return apiSuccess({
      updated: true,
      message: "Password updated successfully.",
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
