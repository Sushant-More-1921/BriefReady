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
} from "@/lib/security/request";
import { ResetPasswordInputSchema } from "@/lib/validators/auth.schema";

export async function POST(req: Request) {
  const rateLimited = enforceRateLimit(req, "auth:reset", 10, 60_000);
  if (rateLimited) return rateLimited;

  try {
    const parsed = await readValidatedJson(req, ResetPasswordInputSchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;

    if (!isSupabaseAuthConfigured()) {
      return apiError(
        "AUTH_UNAVAILABLE",
        "Authentication is temporarily unavailable. Please try again later or continue using Try BriefReady.",
        503,
        { retryable: true }
      );
    }

    const supabase = createSupabaseServerAuthClient(parsed.data.accessToken);
    let updateResult: Awaited<ReturnType<typeof supabase.auth.updateUser>>;
    try {
      updateResult = await supabase.auth.updateUser({
        password: parsed.data.password,
      });
    } catch (networkErr) {
      const classified = classifySupabaseAuthError(networkErr, "reset");
      return apiError(classified.code, classified.message, classified.status, {
        retryable: classified.retryable,
      });
    }

    if (updateResult.error || !updateResult.data.user) {
      const classified = classifySupabaseAuthError(
        updateResult.error || { code: "invalid_reset_link" },
        "reset"
      );
      return apiError(classified.code, classified.message, classified.status, {
        retryable: classified.retryable,
      });
    }

    return apiSuccess({
      reset: true,
      message: "Password updated successfully. You can now sign in.",
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
