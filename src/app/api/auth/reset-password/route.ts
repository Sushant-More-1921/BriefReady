import { hashPassword } from "@/lib/auth/password";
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
import { ResetPasswordInputSchema } from "@/lib/validators/auth.schema";

export async function POST(req: Request) {
  const rateLimited = enforceRateLimit(req, "auth:reset", 10, 60_000);
  if (rateLimited) return rateLimited;

  try {
    const parsed = await readValidatedJson(req, ResetPasswordInputSchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;

    if (!isSupabaseAuthConfigured()) {
      return apiError(
        "EMAIL_RESET_UNAVAILABLE",
        "Supabase password recovery requires NEXT_PUBLIC_SUPABASE_ANON_KEY (Publishable or Anon key) in .env.",
        503
      );
    }

    const supabase = createSupabaseServerAuthClient(parsed.data.accessToken);
    const { data, error } = await supabase.auth.updateUser({
      password: parsed.data.password,
    });

    if (error || !data.user) {
      return apiError(
        "RESET_FAILED",
        error?.message || "Recovery link is invalid or has expired.",
        400
      );
    }

    if (data.user.email) {
      const db = getDb();
      await db.user.updateMany({
        where: {
          OR: [
            { supabaseUserId: data.user.id },
            { email: data.user.email.toLowerCase() },
          ],
        },
        data: {
          passwordHash: hashPassword(parsed.data.password),
          supabaseUserId: data.user.id,
        },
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
