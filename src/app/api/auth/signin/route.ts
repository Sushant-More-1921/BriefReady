import { verifyPassword } from "@/lib/auth/password";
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
import { SignInInputSchema } from "@/lib/validators/auth.schema";

export async function POST(req: Request) {
  const rateLimited = enforceRateLimit(req, "auth:signin", 15, 60_000);
  if (rateLimited) return rateLimited;

  try {
    const parsed = await readValidatedJson(req, SignInInputSchema);
    if ("errorResponse" in parsed) return parsed.errorResponse;

    const normalizedEmail = parsed.data.email.toLowerCase();

    if (isSupabaseAuthConfigured()) {
      const supabase = createSupabaseServerAuthClient();
      const { data, error } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password: parsed.data.password,
      });

      if (!error && data.user && data.session && data.user.email) {
        const fullName =
          typeof data.user.user_metadata?.full_name === "string"
            ? data.user.user_metadata.full_name
            : undefined;

        const dbUser = await syncAuthenticatedUser({
          supabaseUserId: data.user.id,
          email: data.user.email,
          fullName,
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
      }

      // Allow pre-existing PostgreSQL fallback accounts (created before Supabase Auth was enabled)
      const db = getDb();
      const legacyUser = await db.user.findUnique({
        where: { email: normalizedEmail },
        select: {
          id: true,
          email: true,
          name: true,
          passwordHash: true,
          supabaseUserId: true,
          createdAt: true,
        },
      });

      if (
        !legacyUser ||
        legacyUser.supabaseUserId ||
        !legacyUser.passwordHash ||
        !verifyPassword(parsed.data.password, legacyUser.passwordHash)
      ) {
        return apiError(
          "INVALID_CREDENTIALS",
          error?.message || "Invalid email or password.",
          401
        );
      }

      const res = apiSuccess({
        authenticated: true,
        user: {
          id: legacyUser.id,
          email: legacyUser.email,
          fullName: legacyUser.name,
          supabaseUserId: null,
          createdAt: legacyUser.createdAt.toISOString(),
        },
      });

      attachSessionCookie(res, {
        userId: legacyUser.id,
        email: legacyUser.email,
        fullName: legacyUser.name,
        authMode: "authenticated",
        issuedAt: Date.now(),
      });
      return res;
    }

    // Prisma PostgreSQL authentication fallback when Supabase Anon Key is not configured
    const db = getDb();
    const user = await db.user.findUnique({
      where: { email: normalizedEmail },
      select: {
        id: true,
        email: true,
        name: true,
        passwordHash: true,
        createdAt: true,
      },
    });

    if (
      !user ||
      !user.passwordHash ||
      !verifyPassword(parsed.data.password, user.passwordHash)
    ) {
      return apiError(
        "INVALID_CREDENTIALS",
        "Invalid email or password.",
        401
      );
    }

    const res = apiSuccess({
      authenticated: true,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.name,
        supabaseUserId: null,
        createdAt: user.createdAt.toISOString(),
      },
    });

    attachSessionCookie(res, {
      userId: user.id,
      email: user.email,
      fullName: user.name,
      authMode: "authenticated",
      issuedAt: Date.now(),
    });
    return res;
  } catch (error) {
    return handleRouteError(error);
  }
}
