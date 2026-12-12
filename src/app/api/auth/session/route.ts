import {
  getSupabaseConfig,
  isSupabaseAuthConfigured,
} from "@/lib/auth/supabase";
import { warmDbPool } from "@/lib/db";
import { apiSuccess } from "@/lib/security/api-response";
import { getSessionFromRequest } from "@/lib/security/session";

export async function GET(req: Request) {
  warmDbPool();
  const configured = isSupabaseAuthConfigured();
  const publicConfig = configured ? getSupabaseConfig() : null;
  const existing = getSessionFromRequest(req);

  if (existing && existing.authMode === "authenticated" && existing.userId) {
    return apiSuccess({
      authenticated: true,
      isDemo: false,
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

  if (existing && existing.authMode === "demo" && existing.userId) {
    return apiSuccess({
      authenticated: false,
      isDemo: true,
      authMode: "demo",
      supabaseConfigured: configured,
      supabasePublicConfig: publicConfig,
      user: {
        id: existing.userId,
        email: existing.email,
        fullName: existing.fullName || "Demo Account",
        supabaseUserId: null,
      },
    });
  }

  return apiSuccess({
    authenticated: false,
    isDemo: false,
    authMode: "guest",
    supabaseConfigured: configured,
    supabasePublicConfig: publicConfig,
    user: null,
  });
}
