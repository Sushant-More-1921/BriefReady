import { classifySupabaseAuthError } from "@/lib/auth/errors";
import {
  createSupabaseServerAuthClient,
  isSupabaseAuthConfigured,
} from "@/lib/auth/supabase";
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
import { attachSupabaseAccessCookie } from "@/lib/security/session";
import { ChangePasswordInputSchema } from "@/lib/validators/auth.schema";

export async function POST(req: Request) {
  const auth = requireAuthenticatedSession(req);
  if ("errorResponse" in auth) return auth.errorResponse;

  const rateLimited = enforceRateLimit(req, "auth:change-password", 10, 60_000);
  if (rateLimited) return rateLimited;

  try {
    const parsed = await readValidatedJson(req, ChangePasswordInputSchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;

    if (!isSupabaseAuthConfigured()) {
      return apiError(
        "AUTH_UNAVAILABLE",
        "Authentication is temporarily unavailable. Please try again later or continue using Try BriefReady.",
        503,
        { retryable: true }
      );
    }

    const supabase = createSupabaseServerAuthClient();
    let verifyResult: Awaited<
      ReturnType<typeof supabase.auth.signInWithPassword>
    >;
    try {
      verifyResult = await supabase.auth.signInWithPassword({
        email: auth.session.email,
        password: parsed.data.currentPassword,
      });
    } catch (networkErr) {
      const classified = classifySupabaseAuthError(
        networkErr,
        "change-password"
      );
      return apiError(classified.code, classified.message, classified.status, {
        retryable: classified.retryable,
      });
    }

    if (verifyResult.error || !verifyResult.data.session?.access_token) {
      return apiError(
        "INVALID_PASSWORD",
        "Current password is incorrect.",
        401
      );
    }

    const authedSupabase = createSupabaseServerAuthClient(
      verifyResult.data.session.access_token
    );
    const { error } = await authedSupabase.auth.updateUser({
      password: parsed.data.newPassword,
    });

    if (error) {
      const classified = classifySupabaseAuthError(error, "change-password");
      return apiError(classified.code, classified.message, classified.status, {
        retryable: classified.retryable,
      });
    }

    const res = apiSuccess({
      updated: true,
      message: "Password updated successfully.",
    });
    attachSupabaseAccessCookie(res, verifyResult.data.session.access_token);
    return res;
  } catch (error) {
    return handleRouteError(error);
  }
}
