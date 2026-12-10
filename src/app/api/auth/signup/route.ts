import { hashPassword } from "@/lib/auth/password";
import {
  createSupabaseServerAuthClient,
  isSupabaseAuthConfigured,
} from "@/lib/auth/supabase";
import { syncAuthenticatedUser } from "@/lib/auth/user-sync";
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

    const normalizedEmail = parsed.data.email.toLowerCase();

    if (isSupabaseAuthConfigured()) {
      const origin = new URL(req.url).origin;
      const supabase = createSupabaseServerAuthClient();
      const { data, error } = await supabase.auth.signUp({
        email: normalizedEmail,
        password: parsed.data.password,
        options: {
          emailRedirectTo: `${origin}/auth`,
          data: {
            full_name: parsed.data.fullName,
          },
        },
      });

      if (error) {
        const lower = error.message.toLowerCase();
        const status =
          lower.includes("already") || lower.includes("registered") ? 409 : 400;
        return apiError("SIGNUP_FAILED", error.message, status);
      }

      if (!data.user || !data.user.email) {
        return apiError(
          "SIGNUP_FAILED",
          "Account could not be created. Please try again.",
          400
        );
      }

      if (!data.session) {
        return apiSuccess(
          {
            authenticated: false,
            needsEmailVerification: true,
            message:
              "Account created! Please verify your email address before signing in.",
          },
          201
        );
      }

      const dbUser = await syncAuthenticatedUser({
        supabaseUserId: data.user.id,
        email: data.user.email,
        fullName: parsed.data.fullName,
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
    }

    // Prisma PostgreSQL authentication fallback when Supabase Anon Key is not configured
    const db = getDb();
    const existing = await db.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true, passwordHash: true },
    });

    if (existing && existing.passwordHash) {
      return apiError(
        "SIGNUP_FAILED",
        "An account with this email already exists. Please sign in.",
        409
      );
    }

    const passwordHash = hashPassword(parsed.data.password);
    const dbUser = existing
      ? await db.user.update({
          where: { id: existing.id },
          data: {
            name: parsed.data.fullName,
            passwordHash,
          },
          select: { id: true, email: true, name: true, createdAt: true },
        })
      : await db.user.create({
          data: {
            email: normalizedEmail,
            name: parsed.data.fullName,
            passwordHash,
          },
          select: { id: true, email: true, name: true, createdAt: true },
        });

    const res = apiSuccess(
      {
        authenticated: true,
        needsEmailVerification: false,
        user: {
          id: dbUser.id,
          email: dbUser.email,
          fullName: dbUser.name,
          supabaseUserId: null,
          createdAt: dbUser.createdAt.toISOString(),
        },
      },
      201
    );

    attachSessionCookie(res, {
      userId: dbUser.id,
      email: dbUser.email,
      fullName: dbUser.name,
      authMode: "authenticated",
      issuedAt: Date.now(),
    });
    return res;
  } catch (error) {
    return handleRouteError(error);
  }
}
