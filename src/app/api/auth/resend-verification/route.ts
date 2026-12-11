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
import { ResendVerificationInputSchema } from "@/lib/validators/auth.schema";

export async function POST(req: Request) {
  const rateLimited = enforceRateLimit(req, "auth:resend", 5, 60_000);
  if (rateLimited) return rateLimited;

  try {
    const parsed = await readValidatedJson(req, ResendVerificationInputSchema);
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

    let resendResult: Awaited<ReturnType<typeof supabase.auth.resend>>;
    try {
      resendResult = await supabase.auth.resend({
        type: "signup",
        email: normalizedEmail,
        options: {
          emailRedirectTo: `${origin}/auth/callback?next=/dashboard`,
        },
      });
    } catch (networkErr) {
      const classified = classifySupabaseAuthError(networkErr, "resend");
      return apiError(classified.code, classified.message, classified.status, {
        retryable: classified.retryable,
      });
    }

    if (resendResult.error) {
      const classified = classifySupabaseAuthError(
        resendResult.error,
        "resend"
      );
      return apiError(classified.code, classified.message, classified.status, {
        retryable: classified.retryable,
      });
    }

    return apiSuccess({
      sent: true,
      message:
        "Verification email sent. Please check your inbox and spam folder.",
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
