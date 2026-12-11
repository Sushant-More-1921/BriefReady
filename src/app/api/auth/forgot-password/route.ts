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
import { ForgotPasswordInputSchema } from "@/lib/validators/auth.schema";

export async function POST(req: Request) {
  const rateLimited = enforceRateLimit(req, "auth:forgot", 5, 60_000);
  if (rateLimited) return rateLimited;

  try {
    const parsed = await readValidatedJson(req, ForgotPasswordInputSchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;

    if (!isSupabaseAuthConfigured()) {
      return apiError(
        "AUTH_AND_EMAIL_UNAVAILABLE",
        "We're currently unable to authenticate your account or send verification emails. Please try again later or continue using Try BriefReady.",
        503,
        { retryable: true }
      );
    }

    const normalizedEmail = parsed.data.email.toLowerCase();
    const origin = new URL(req.url).origin;
    const supabase = createSupabaseServerAuthClient();

    let resetResult: Awaited<
      ReturnType<typeof supabase.auth.resetPasswordForEmail>
    >;
    try {
      resetResult = await supabase.auth.resetPasswordForEmail(normalizedEmail, {
        redirectTo: `${origin}/auth/callback?type=recovery&next=/auth`,
      });
    } catch (networkErr) {
      const classified = classifySupabaseAuthError(networkErr, "forgot");
      return apiError(classified.code, classified.message, classified.status, {
        retryable: classified.retryable,
      });
    }

    if (resetResult.error) {
      const classified = classifySupabaseAuthError(resetResult.error, "forgot");
      return apiError(classified.code, classified.message, classified.status, {
        retryable: classified.retryable,
      });
    }

    return apiSuccess({
      sent: true,
      message:
        "If an account exists for that email address, a password reset link has been sent.",
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
