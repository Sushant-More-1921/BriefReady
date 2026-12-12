import {
  ensureDemoWorkspaceSession,
  isDemoEmail,
  resetDemoWorkspace,
} from "@/lib/demo/repository";
import { apiError, apiSuccess, handleRouteError } from "@/lib/security/api-response";
import { enforceRateLimit } from "@/lib/security/request";
import {
  attachSessionCookie,
  getSessionFromRequest,
  SB_ACCESS_COOKIE_NAME,
} from "@/lib/security/session";

export async function POST(req: Request) {
  const rateLimited = enforceRateLimit(req, "auth:demo", 15, 60_000);
  if (rateLimited) return rateLimited;

  try {
    let action = "enter";
    try {
      const body = (await req.json()) as { action?: string } | null;
      if (body?.action === "reset") {
        action = "reset";
      }
    } catch {
      // Empty body defaults to entering demo mode
    }

    const existing = getSessionFromRequest(req);

    if (action === "reset") {
      if (
        !existing ||
        existing.authMode !== "demo" ||
        !existing.userId ||
        !isDemoEmail(existing.email)
      ) {
        return apiError(
          "UNAUTHORIZED",
          "Active Demo Mode session is required to reset demo data.",
          401
        );
      }
      const demoUser = await resetDemoWorkspace(existing.userId);
      return apiSuccess({
        isDemo: true,
        reset: true,
        projectId: demoUser.projectId ?? null,
        projects: demoUser.projects,
        initialProject: demoUser.initialProject ?? null,
        user: {
          id: demoUser.id,
          email: demoUser.email,
          fullName: demoUser.name,
        },
      });
    }

    const demoUser = await ensureDemoWorkspaceSession(existing);
    const res = apiSuccess({
      isDemo: true,
      authenticated: false,
      projectId: demoUser.projectId ?? null,
      projects: demoUser.projects,
      initialProject: demoUser.initialProject ?? null,
      user: {
        id: demoUser.id,
        email: demoUser.email,
        fullName: demoUser.name,
        supabaseUserId: null,
      },
    });

    attachSessionCookie(res, {
      userId: demoUser.id,
      email: demoUser.email,
      fullName: demoUser.name,
      authMode: "demo",
      issuedAt: Date.now(),
    });
    // Ensure no stale Supabase access token remains attached during Demo Mode
    res.cookies.set(SB_ACCESS_COOKIE_NAME, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 0,
    });
    return res;
  } catch (error) {
    return handleRouteError(error);
  }
}
