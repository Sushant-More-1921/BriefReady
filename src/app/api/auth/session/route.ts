import {
  getSupabaseConfig,
  isSupabaseAuthConfigured,
} from "@/lib/auth/supabase";
import { apiSuccess } from "@/lib/security/api-response";
import { getSessionFromRequest } from "@/lib/security/session";

export async function GET(req: Request) {
  const configured = isSupabaseAuthConfigured();
  const publicConfig = configured ? getSupabaseConfig() : null;
  const existing = getSessionFromRequest(req);

  if (existing && existing.authMode === "authenticated" && existing.userId) {
    return apiSuccess({
      authenticated: true,
      authMode: "authenticated",
      supabaseConfigured: configured,
      supabasePublicConfig: publicConfig,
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
    supabaseConfigured: configured,
    supabasePublicConfig: publicConfig,
    user: null,
  });
}
