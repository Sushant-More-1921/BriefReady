import { classifySupabaseAuthError } from "@/lib/auth/errors";
import {
  createSupabaseServerAuthClient,
  isSupabaseAuthConfigured,
} from "@/lib/auth/supabase";
import { syncAuthenticatedUser } from "@/lib/auth/user-sync";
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
  attachSupabaseAccessCookie,
} from "@/lib/security/session";
import { OAuthSessionInputSchema } from "@/lib/validators/auth.schema";

export async function POST(req: Request) {
  const rateLimited = enforceRateLimit(req, "auth:oauth-session", 20, 60_000);
  if (rateLimited) return rateLimited;

  try {
    const parsed = await readValidatedJson(req, OAuthSessionInputSchema);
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
    let userResult: Awaited<ReturnType<typeof supabase.auth.getUser>>;
    try {
      userResult = await supabase.auth.getUser(parsed.data.accessToken);
    } catch (networkErr) {
      const classified = classifySupabaseAuthError(networkErr, "oauth");
      return apiError(classified.code, classified.message, classified.status, {
        retryable: classified.retryable,
      });
    }

    const { data, error } = userResult;
    if (error || !data.user || !data.user.email) {
      const classified = classifySupabaseAuthError(
        error || { message: "Invalid OAuth session" },
        "oauth"
      );
      return apiError(classified.code, classified.message, classified.status, {
        retryable: classified.retryable,
      });
    }

    const fullName =
      typeof data.user.user_metadata?.full_name === "string"
        ? data.user.user_metadata.full_name
        : typeof data.user.user_metadata?.name === "string"
          ? data.user.user_metadata.name
          : undefined;

    const dbUser = await syncAuthenticatedUser({
      supabaseUserId: data.user.id,
      email: data.user.email,
      fullName,
      emailVerified: Boolean(
        data.user.email_confirmed_at ||
          (data.user as { confirmed_at?: string | null }).confirmed_at ||
          data.user.app_metadata?.provider === "google"
      ),
    });

    const res = apiSuccess({
      authenticated: true,
      user: {
        id: dbUser.id,
        email: dbUser.email,
        fullName: dbUser.name,
        supabaseUserId: dbUser.supabaseUserId,
        createdAt: dbUser.createdAt.toISOString(),
      },
    });

    attachSessionCookie(res, {
      userId: dbUser.id,
      email: dbUser.email,
      fullName: dbUser.name,
      supabaseUserId: dbUser.supabaseUserId,
      authMode: "authenticated",
      issuedAt: Date.now(),
    });
    attachSupabaseAccessCookie(res, parsed.data.accessToken);
    return res;
  } catch (error) {
    return handleRouteError(error);
  }
}
