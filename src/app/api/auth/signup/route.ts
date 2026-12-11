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
import { SignUpInputSchema } from "@/lib/validators/auth.schema";

export async function POST(req: Request) {
  const rateLimited = enforceRateLimit(req, "auth:signup", 10, 60_000);
  if (rateLimited) return rateLimited;

  try {
    const parsed = await readValidatedJson(req, SignUpInputSchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;

    if (!isSupabaseAuthConfigured()) {
      return apiError(
        "AUTH_AND_EMAIL_UNAVAILABLE",
        "We're currently unable to authenticate your account or send verification emails. Please try again later or continue using Try BriefReady.",
        503
      );
    }

    const normalizedEmail = parsed.data.email.toLowerCase();
    const origin = new URL(req.url).origin;
    const supabase = createSupabaseServerAuthClient();

    let signUpResult: Awaited<ReturnType<typeof supabase.auth.signUp>>;
    try {
      signUpResult = await supabase.auth.signUp({
        email: normalizedEmail,
        password: parsed.data.password,
        options: {
          emailRedirectTo: `${origin}/auth/callback?next=/dashboard`,
          data: {
            full_name: parsed.data.fullName,
          },
        },
      });
    } catch (networkErr) {
      const classified = classifySupabaseAuthError(networkErr, "signup");
      return apiError(classified.code, classified.message, classified.status, {
        retryable: classified.retryable,
      });
    }

    const { data, error } = signUpResult;
    if (error) {
      const classified = classifySupabaseAuthError(error, "signup");
      return apiError(classified.code, classified.message, classified.status, {
        retryable: classified.retryable,
      });
    }

    if (!data.user || !data.user.email) {
      return apiError(
        "SIGNUP_FAILED",
        "Account could not be created. Please try again.",
        400,
        { retryable: true }
      );
    }

    // Supabase returns an obfuscated user with empty identities array when email already exists
    if (
      Array.isArray(data.user.identities) &&
      data.user.identities.length === 0
    ) {
      return apiError(
        "ACCOUNT_EXISTS",
        "An account with this email already exists. Please sign in.",
        409
      );
    }

    if (!data.session) {
      return apiSuccess(
        {
          authenticated: false,
          needsEmailVerification: true,
          message:
            "Account created! Check your inbox for the verification email before signing in.",
        },
        201
      );
    }

    const dbUser = await syncAuthenticatedUser({
      supabaseUserId: data.user.id,
      email: data.user.email,
      fullName: parsed.data.fullName,
      emailVerified: Boolean(
        data.user.email_confirmed_at ||
          (data.user as { confirmed_at?: string | null }).confirmed_at
      ),
    });

    const res = apiSuccess(
      {
        authenticated: true,
        needsEmailVerification: false,
        user: {
          id: dbUser.id,
          email: dbUser.email,
          fullName: dbUser.name,
          supabaseUserId: dbUser.supabaseUserId,
          createdAt: dbUser.createdAt.toISOString(),
        },
      },
      201
    );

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
