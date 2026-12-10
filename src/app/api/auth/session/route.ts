import { isSupabaseAuthConfigured } from "@/lib/auth/supabase";
import { apiSuccess } from "@/lib/security/api-response";
import { getSessionFromRequest } from "@/lib/security/session";

export async function GET(req: Request) {
  const existing = getSessionFromRequest(req);
  if (existing && existing.authMode === "authenticated" && existing.userId) {
    return apiSuccess({
      authenticated: true,
      authMode: "authenticated",
      supabaseConfigured: isSupabaseAuthConfigured(),
      user: {
        id: existing.userId,
        email: existing.email,
        fullName: existing.fullName || "BriefReady User",
        supabaseUserId: existing.supabaseUserId ?? null,
      },
    });
  }

  return apiSuccess({
    authenticated: false,
    authMode: "guest",
    supabaseConfigured: isSupabaseAuthConfigured(),
    user: null,
  });
}
