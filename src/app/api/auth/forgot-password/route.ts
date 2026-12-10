import {
  createSupabaseServerAuthClient,
  isSupabaseAuthConfigured,
} from "@/lib/auth/supabase";
import { getDb } from "@/lib/db";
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
        "EMAIL_RESET_UNAVAILABLE",
        "Email password reset requires your Supabase Publishable or Anon API key (NEXT_PUBLIC_SUPABASE_ANON_KEY, not the Legacy JWT secret) in .env. Signed-in users can update their password directly in Account Profile.",
        503
      );
    }

    const normalizedEmail = parsed.data.email.toLowerCase();
    const db = getDb();
    const localAccount = await db.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true, passwordHash: true, supabaseUserId: true },
    });

    if (
      localAccount &&
      localAccount.passwordHash &&
      !localAccount.supabaseUserId
    ) {
      return apiError(
        "ACCOUNT_POSTGRES_ONLY",
        "This account was created in local PostgreSQL Auth before Supabase Auth was enabled, so it is not registered in Supabase Auth yet. Sign in with your current password (you can change it in Account Profile), or Sign Up with this email to link it with Supabase Auth.",
        400
      );
    }

    const origin = new URL(req.url).origin;
    const supabase = createSupabaseServerAuthClient();
    const { error } = await supabase.auth.resetPasswordForEmail(
      normalizedEmail,
      { redirectTo: `${origin}/auth` }
    );

    if (error) {
      return apiError("RESET_FAILED", error.message, 400);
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
