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
import { SignInInputSchema } from "@/lib/validators/auth.schema";

export async function POST(req: Request) {
  const rateLimited = enforceRateLimit(req, "auth:signin", 15, 60_000);
  if (rateLimited) return rateLimited;

  try {
    const parsed = await readValidatedJson(req, SignInInputSchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;

    if (!isSupabaseAuthConfigured()) {
      return apiError(
        "AUTH_UNAVAILABLE",
        "Authentication is temporarily unavailable. Please try again later or continue using Try BriefReady.",
        503
      );
    }

    const normalizedEmail = parsed.data.email.toLowerCase();
    const supabase = createSupabaseServerAuthClient();

    let signInResult: Awaited<
      ReturnType<typeof supabase.auth.signInWithPassword>
    >;
    try {
      signInResult = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password: parsed.data.password,
      });
    } catch (networkErr) {
      const classified = classifySupabaseAuthError(networkErr, "signin");
      return apiError(classified.code, classified.message, classified.status, {
        retryable: classified.retryable,
      });
    }

    const { data, error } = signInResult;
    if (error || !data.user || !data.session || !data.user.email) {
      const classified = classifySupabaseAuthError(
        error || { code: "invalid_credentials" },
        "signin"
      );
      return apiError(classified.code, classified.message, classified.status, {
        retryable: classified.retryable,
        needsEmailVerification: Boolean(classified.needsEmailVerification),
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
          (data.user as { confirmed_at?: string | null }).confirmed_at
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
    attachSupabaseAccessCookie(res, data.session.access_token);
    return res;
  } catch (error) {
    return handleRouteError(error);
  }
}
